import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { appendAudit } from "@/lib/audit";
import { loanProposalSchema, evaluateVote } from "@/lib/domain";
import { errorResponse, HttpError, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { createHash } from "node:crypto";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireUser(request);
    const [settings, loans] = await Promise.all([
      prisma.groupSettings.findUniqueOrThrow({ where: { id: "group" } }),
      prisma.loanProposal.findMany({
        include: {
          member: true,
          votes: { include: { member: true } },
          approvals: { include: { member: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return NextResponse.json({
      loans: loans.map((loan) => ({
        ...loan,
        memberName: loan.member.name,
        decision: evaluateVote(loan.votes, settings, loan.emergency),
      })),
      settings,
      members: await prisma.member.findMany({ select: { id: true, name: true } }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = loanProposalSchema.parse(await readJson(request));
    const requestFingerprint = createHash("sha256").update(JSON.stringify({
      memberName: input.memberName,
      amountPaise: input.amountPaise,
      purpose: input.purpose,
      emergency: input.emergency,
    })).digest("hex");
    if (user.role === "MEMBER" && user.memberName !== input.memberName) {
      throw new HttpError(403, "Members can request a loan only for themselves.");
    }
    const proposal = await prisma.$transaction(async (tx) => {
      const settings = await tx.groupSettings.findUniqueOrThrow({ where: { id: "group" } });
      const existing = await tx.loanProposal.findUnique({ where: { idempotencyKey: input.requestId } });
      if (existing) {
        if (existing.requestFingerprint !== requestFingerprint) {
          throw new HttpError(409, "This request identifier was already used for different loan details.");
        }
        const rules = existing.amountPaise > settings.approvalLimitPaise
          ? "Group vote required."
          : "Treasurer and authorized co-signer approval required.";
        return { ...existing, rules };
      }
      const member = await tx.member.findUnique({ where: { name: input.memberName } });
      if (!member) throw new Error(`Unknown group member: ${input.memberName}`);
      const created = await tx.loanProposal.create({
        data: {
          idempotencyKey: input.requestId,
          requestFingerprint,
          memberId: member.id,
          amountPaise: input.amountPaise,
          purpose: input.purpose,
          emergency: input.emergency,
        },
      });
      await appendAudit(tx, {
        actor: user.memberName ?? user.username,
        eventType: "LOAN_PROPOSAL_CREATED",
        entityRef: created.id,
        payload: { member: member.name, amountPaise: created.amountPaise, purpose: created.purpose },
      });
      return { ...created, rules: created.amountPaise > settings.approvalLimitPaise ? "Group vote required." : "Treasurer and authorized co-signer approval required." };
    });
    return NextResponse.json({ proposal }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
