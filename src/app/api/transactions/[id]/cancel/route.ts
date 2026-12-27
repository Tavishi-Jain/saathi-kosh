import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { appendAudit } from "@/lib/audit";
import { calculateBalance, cancelTransactionSchema } from "@/lib/domain";
import { errorResponse, HttpError, readJson } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request, ["TREASURER", "ADMIN"]);
    const { id } = await params;
    const { reason } = cancelTransactionSchema.parse(await readJson(request));
    const actor = user.memberName ?? user.username;
    const transaction = await prisma.$transaction(async (tx) => {
      const existing = await tx.transactionEntry.findUnique({
        where: { id },
        include: { member: true },
      });
      if (!existing) throw new Error("Transaction not found.");
      if (existing.cancelledAt) throw new Error("Transaction is already cancelled.");
      if (existing.type === "LOAN_DISBURSEMENT" && existing.loanProposalId) {
        throw new HttpError(409, "Loan disbursements cannot be cancelled; use the approved repayment or correction workflow.");
      }
      const settings = await tx.groupSettings.findUniqueOrThrow({ where: { id: "group" } });
      const allEntries = await tx.transactionEntry.findMany();
      const balanceAfterCancel = calculateBalance(
        settings.openingBalancePaise,
        allEntries.map((entry) => entry.id === existing.id ? { ...entry, cancelledAt: new Date() } : entry),
      );
      if (balanceAfterCancel < 0) {
        throw new HttpError(409, "Cancelling this entry would make group cash negative; record a reviewed correction instead.");
      }
      const cancelled = await tx.transactionEntry.update({
        where: { id },
        data: {
          cancelledAt: new Date(),
          cancelledBy: actor,
          cancellationReason: reason,
        },
        include: { member: true },
      });
      if (existing.type === "LOAN_REPAYMENT" && existing.loanProposalId) {
        const loan = await tx.loanProposal.findUniqueOrThrow({ where: { id: existing.loanProposalId } });
        if (loan.status === "CLOSED") {
          await tx.loanProposal.update({ where: { id: loan.id }, data: { status: "DISBURSED" } });
          await appendAudit(tx, {
            actor,
            eventType: "LOAN_REOPENED_AFTER_REPAYMENT_CANCELLATION",
            entityRef: loan.id,
            payload: { cancelledTransactionId: existing.id, reason },
          });
        }
      }
      await appendAudit(tx, {
        actor,
        eventType: "TRANSACTION_CANCELLED",
        entityRef: cancelled.id,
        payload: {
          member: cancelled.member.name,
          amountPaise: cancelled.amountPaise,
          reason,
          originalActor: cancelled.actor,
        },
      });
      return cancelled;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ transaction });
  } catch (error) {
    return errorResponse(error);
  }
}
