import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAudit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { calculateBalance } from "@/lib/domain";
import { prisma } from "@/lib/db";
import { errorResponse, HttpError, readJson } from "@/lib/http";

export const runtime = "nodejs";

const disbursementSchema = z.object({
  amountPaise: z.number().int().positive().max(100_000_000),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request, ["TREASURER", "ADMIN"]);
    const { id } = await params;
    const { amountPaise } = disbursementSchema.parse(await readJson(request));
    const actor = user.memberName ?? user.username;
    const result = await prisma.$transaction(async (tx) => {
      const proposal = await tx.loanProposal.findUnique({ where: { id }, include: { member: true } });
      if (!proposal) throw new Error("Loan proposal not found.");
      if (proposal.amountPaise !== amountPaise) {
        throw new HttpError(400, "The disbursement amount must exactly match the approved principal.");
      }

      const idempotencyKey = `loan-disbursement:${proposal.id}`;
      const fingerprint = createHash("sha256").update(`${proposal.id}:${amountPaise}`).digest("hex");
      const existing = await tx.transactionEntry.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.requestFingerprint !== fingerprint || proposal.status !== "DISBURSED" && proposal.status !== "CLOSED") {
          throw new HttpError(409, "The loan already has a conflicting disbursement record.");
        }
        return { transaction: existing, duplicate: true, status: proposal.status };
      }
      if (proposal.status !== "APPROVED") {
        throw new HttpError(409, "Only an approved loan can be disbursed.");
      }
      const [settings, entries] = await Promise.all([
        tx.groupSettings.findUniqueOrThrow({ where: { id: "group" } }),
        tx.transactionEntry.findMany(),
      ]);
      const balancePaise = calculateBalance(settings.openingBalancePaise, entries);
      if (balancePaise < amountPaise) {
        throw new HttpError(409, "The group does not have enough cash to disburse this approved loan.");
      }

      const updated = await tx.loanProposal.updateMany({
        where: { id: proposal.id, status: "APPROVED" },
        data: { status: "DISBURSED" },
      });
      if (!updated.count) throw new HttpError(409, "The loan state changed before disbursement.");
      const transaction = await tx.transactionEntry.create({
        data: {
          idempotencyKey,
          requestFingerprint: fingerprint,
          memberId: proposal.memberId,
          type: "LOAN_DISBURSEMENT",
          amountPaise,
          occurredAt: new Date(),
          description: `Approved loan disbursement: ${proposal.purpose}`,
          source: "approved-loan",
          actor,
          loanProposalId: proposal.id,
        },
      });
      await appendAudit(tx, {
        actor,
        eventType: "LOAN_DISBURSED",
        entityRef: proposal.id,
        payload: { member: proposal.member.name, amountPaise, transactionId: transaction.id },
      });
      return { transaction, duplicate: false, status: "DISBURSED" as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
