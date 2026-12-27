-- CreateTable
CREATE TABLE "AuthUser" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "memberId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AuthUser_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AuthUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "attemptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_TransactionEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "occurredAt" DATETIME NOT NULL,
    "memberId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "adjustmentDirection" TEXT,
    "description" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "actor" TEXT NOT NULL DEFAULT 'Treasurer',
    "confirmationStatus" TEXT NOT NULL DEFAULT 'confirmed',
    "cancelledAt" DATETIME,
    "cancelledBy" TEXT,
    "cancellationReason" TEXT,
    "bankReference" TEXT,
    "correctionOfId" TEXT,
    "loanProposalId" TEXT,
    CONSTRAINT "TransactionEntry_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TransactionEntry_correctionOfId_fkey" FOREIGN KEY ("correctionOfId") REFERENCES "TransactionEntry" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "TransactionEntry_loanProposalId_fkey" FOREIGN KEY ("loanProposalId") REFERENCES "LoanProposal" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_TransactionEntry" ("actor", "adjustmentDirection", "amountPaise", "bankReference", "cancellationReason", "cancelledAt", "cancelledBy", "confirmationStatus", "correctionOfId", "createdAt", "description", "id", "idempotencyKey", "memberId", "occurredAt", "source", "type") SELECT "actor", "adjustmentDirection", "amountPaise", "bankReference", "cancellationReason", "cancelledAt", "cancelledBy", "confirmationStatus", "correctionOfId", "createdAt", "description", "id", "idempotencyKey", "memberId", "occurredAt", "source", "type" FROM "TransactionEntry";
DROP TABLE "TransactionEntry";
ALTER TABLE "new_TransactionEntry" RENAME TO "TransactionEntry";
CREATE UNIQUE INDEX "TransactionEntry_idempotencyKey_key" ON "TransactionEntry"("idempotencyKey");
CREATE TABLE "new_LoanProposal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    CONSTRAINT "LoanProposal_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_LoanProposal" ("amountPaise", "createdAt", "emergency", "id", "idempotencyKey", "memberId", "purpose", "status") SELECT "amountPaise", "createdAt", "emergency", "id", "idempotencyKey", "memberId", "purpose", "status" FROM "LoanProposal";
DROP TABLE "LoanProposal";
ALTER TABLE "new_LoanProposal" RENAME TO "LoanProposal";
CREATE UNIQUE INDEX "LoanProposal_idempotencyKey_key" ON "LoanProposal"("idempotencyKey");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "AuthUser_username_key" ON "AuthUser"("username");

-- CreateIndex
CREATE UNIQUE INDEX "AuthUser_memberId_key" ON "AuthUser"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_username_attemptedAt_idx" ON "LoginAttempt"("username", "attemptedAt");

-- Keep a local chain head so verification can detect deletion of the newest audit event.
ALTER TABLE "GroupSettings" ADD COLUMN "auditSequence" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "GroupSettings" ADD COLUMN "auditHash" TEXT NOT NULL DEFAULT 'GENESIS';
UPDATE "GroupSettings"
SET "auditSequence" = COALESCE((SELECT MAX("sequence") FROM "AuditEvent"), 0),
    "auditHash" = COALESCE((SELECT "eventHash" FROM "AuditEvent" ORDER BY "sequence" DESC LIMIT 1), 'GENESIS');
