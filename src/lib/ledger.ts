import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { appendAudit } from "@/lib/audit";
import { cashEffect, calculateBalance } from "@/lib/domain";
import { HttpError } from "@/lib/http";
import type { AuthenticatedUser } from "@/lib/auth";
import type { ParsedEntry } from "@/lib/domain";

function fingerprint(entry: ParsedEntry) {
  const canonical = JSON.stringify({
    memberName: entry.memberName,
    type: entry.type,
    amountPaise: entry.amountPaise,
    occurredAt: entry.occurredAt ?? null,
    description: entry.description,
    adjustmentDirection: entry.adjustmentDirection ?? null,
    correctionOfId: entry.correctionOfId ?? null,
    loanProposalId: entry.loanProposalId ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function actorName(user: AuthenticatedUser) {
  return user.memberName ?? user.username;
}

export async function createConfirmedTransactions(
  requestId: string,
  entries: ParsedEntry[],
  user: AuthenticatedUser,
  source = "voice",
) {
  return prisma.$transaction(async (tx) => {
    const created = [];
    const settings = await tx.groupSettings.findUniqueOrThrow({ where: { id: "group" } });
    const existingEntries = await tx.transactionEntry.findMany();
    let balancePaise = calculateBalance(settings.openingBalancePaise, existingEntries);
    for (const [index, entry] of entries.entries()) {
      const idempotencyKey = `${requestId}:${index}`;
      const requestFingerprint = fingerprint(entry);
      const existing = await tx.transactionEntry.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.requestFingerprint !== requestFingerprint) {
          throw new HttpError(409, "This request identifier was already used for different transaction details.");
        }
        created.push(existing);
        continue;
      }
      const member = await tx.member.findUnique({ where: { name: entry.memberName } });
      if (!member) throw new Error(`Unknown group member: ${entry.memberName}`);
      if (entry.type === "DEPOSIT") {
        if (user.memberId === member.id) {
          throw new HttpError(403, "Another authorized person must confirm a member's deposit.");
        }
        if (user.role !== "ADMIN") {
          const authorizer = user.memberId
            ? await tx.member.findUnique({
              where: { id: user.memberId },
              select: { role: true, authorized: true },
            })
            : null;
          if (!authorizer?.authorized || !["Treasurer", "Co-signer"].includes(authorizer.role)) {
            throw new HttpError(403, "Only an authorized treasurer or co-signer can confirm another member's deposit.");
          }
        }
      }
      if (user.role === "MEMBER") {
        if (entry.memberName !== user.memberName || !["DEPOSIT", "LOAN_REPAYMENT"].includes(entry.type)) {
          throw new HttpError(403, "Members can record only their own deposits or loan repayments.");
        }
      } else if (!["TREASURER", "CO_SIGNER", "ADMIN"].includes(user.role)) {
        throw new HttpError(403, "You do not have permission to record ledger entries.");
      }
      if (entry.type === "LOAN_DISBURSEMENT") {
        throw new HttpError(400, "Loan disbursements must use the approved-loan workflow.");
      }
      if (entry.correctionOfId) {
        const original = await tx.transactionEntry.findUnique({
          where: { id: entry.correctionOfId },
          select: { id: true, memberId: true, cancelledAt: true },
        });
        if (!original) throw new Error("Correction reference not found.");
        if (entry.type !== "ADJUSTMENT") throw new Error("A correction must use the adjustment transaction type.");
        if (original.memberId !== member.id || original.cancelledAt) {
          throw new HttpError(400, "A correction must reference an active transaction for the same member.");
        }
      }
      let loanProposalId = entry.loanProposalId;
      if (entry.type === "LOAN_REPAYMENT") {
        const openLoans = await tx.loanProposal.findMany({
          where: { memberId: member.id, status: "DISBURSED" },
          orderBy: { createdAt: "asc" },
          select: { id: true, amountPaise: true },
        });
        if (!loanProposalId && openLoans.length === 1) loanProposalId = openLoans[0]!.id;
        if (!loanProposalId || !openLoans.some((loan) => loan.id === loanProposalId)) {
          throw new HttpError(400, openLoans.length > 1
            ? "Choose which open loan this repayment belongs to."
            : "This member has no disbursed loan to repay.");
        }
        const loan = openLoans.find((candidate) => candidate.id === loanProposalId)!;
        const repayments = await tx.transactionEntry.findMany({
          where: { loanProposalId, type: "LOAN_REPAYMENT", cancelledAt: null },
          select: { amountPaise: true },
        });
        const outstandingPaise = loan.amountPaise - repayments.reduce((total, row) => total + row.amountPaise, 0);
        if (entry.amountPaise > outstandingPaise) {
          throw new HttpError(400, "The repayment cannot exceed the loan's outstanding principal.");
        }
      }
      const nextBalance = balancePaise + cashEffect({
        type: entry.type,
        amountPaise: entry.amountPaise,
        adjustmentDirection: entry.adjustmentDirection,
      });
      if (nextBalance < 0) throw new HttpError(400, "The group does not have enough cash for this transaction.");

      const actor = actorName(user);
      const transaction = await tx.transactionEntry.create({
        data: {
          idempotencyKey,
          requestFingerprint,
          memberId: member.id,
          type: entry.type,
          amountPaise: entry.amountPaise,
          occurredAt: entry.occurredAt ? new Date(entry.occurredAt) : new Date(),
          description: entry.description,
          adjustmentDirection: entry.type === "ADJUSTMENT" ? entry.adjustmentDirection ?? "IN" : null,
          correctionOfId: entry.correctionOfId,
          loanProposalId,
          source,
          actor,
        },
        include: { member: true },
      });
      balancePaise = nextBalance;
      await appendAudit(tx, {
        actor,
        eventType: "TRANSACTION_CONFIRMED",
        entityRef: transaction.id,
        payload: {
          member: member.name,
          type: transaction.type,
          amountPaise: transaction.amountPaise,
          occurredAt: transaction.occurredAt.toISOString(),
          source: transaction.source,
          requestId,
          correctionOfId: transaction.correctionOfId,
        },
      });
      if (entry.type === "LOAN_REPAYMENT" && loanProposalId) {
        const loan = await tx.loanProposal.findUniqueOrThrow({ where: { id: loanProposalId } });
        const repayments = await tx.transactionEntry.findMany({
          where: { loanProposalId, type: "LOAN_REPAYMENT", cancelledAt: null },
          select: { amountPaise: true },
        });
        const repaidPaise = repayments.reduce((total, row) => total + row.amountPaise, 0);
        if (repaidPaise === loan.amountPaise) {
          await tx.loanProposal.update({ where: { id: loanProposalId }, data: { status: "CLOSED" } });
          await appendAudit(tx, {
            actor,
            eventType: "LOAN_CLOSED",
            entityRef: loanProposalId,
            payload: { repaidPaise, transactionId: transaction.id },
          });
        }
      }
      created.push(transaction);
    }
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createManualTransaction(
  entry: ParsedEntry,
  user: AuthenticatedUser,
) {
  return createConfirmedTransactions(randomUUID(), [entry], user, "manual").then((rows) => rows[0]);
}
