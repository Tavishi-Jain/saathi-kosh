-- CreateTable
CREATE TABLE "Member" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'सदस्य',
    "authorized" BOOLEAN NOT NULL DEFAULT false,
    "nextInstallmentPaise" INTEGER,
    "nextInstallmentAt" DATETIME
);

-- CreateTable
CREATE TABLE "TransactionEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "idempotencyKey" TEXT NOT NULL,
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
    CONSTRAINT "TransactionEntry_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TransactionEntry_correctionOfId_fkey" FOREIGN KEY ("correctionOfId") REFERENCES "TransactionEntry" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BankRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "externalId" TEXT NOT NULL,
    "occurredAt" DATETIME NOT NULL,
    "direction" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SIMULATED BANK DATA'
);

-- CreateTable
CREATE TABLE "LoanProposal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    CONSTRAINT "LoanProposal_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Vote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "proposalId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    CONSTRAINT "Vote_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "LoanProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Vote_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LoanApproval" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "proposalId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoanApproval_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "LoanProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "LoanApproval_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CallInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupKey" TEXT NOT NULL,
    "roomName" TEXT NOT NULL,
    "callerId" TEXT NOT NULL,
    "calleeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RINGING',
    "callerConnectedAt" DATETIME,
    "calleeConnectedAt" DATETIME,
    "callerAudioReadyAt" DATETIME,
    "calleeAudioReadyAt" DATETIME,
    "acceptedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    CONSTRAINT "CallInvitation_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CallInvitation_calleeId_fkey" FOREIGN KEY ("calleeId") REFERENCES "Member" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GroupSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'group',
    "openingBalancePaise" INTEGER NOT NULL DEFAULT 4500000,
    "approvalLimitPaise" INTEGER NOT NULL DEFAULT 500000,
    "quorumCount" INTEGER NOT NULL DEFAULT 7,
    "approvalPercent" INTEGER NOT NULL DEFAULT 60,
    "emergencyVoting" BOOLEAN NOT NULL DEFAULT false,
    "emergencyQuorumCount" INTEGER NOT NULL DEFAULT 4,
    "expectedContributionPaise" INTEGER NOT NULL DEFAULT 50000,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sequence" INTEGER NOT NULL,
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "entityRef" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "previousHash" TEXT NOT NULL,
    "eventHash" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Member_name_key" ON "Member"("name");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionEntry_idempotencyKey_key" ON "TransactionEntry"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "BankRecord_externalId_key" ON "BankRecord"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanProposal_idempotencyKey_key" ON "LoanProposal"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Vote_proposalId_memberId_key" ON "Vote"("proposalId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanApproval_proposalId_memberId_key" ON "LoanApproval"("proposalId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "CallInvitation_roomName_key" ON "CallInvitation"("roomName");

-- CreateIndex
CREATE INDEX "CallInvitation_groupKey_status_idx" ON "CallInvitation"("groupKey", "status");

-- CreateIndex
CREATE INDEX "CallInvitation_callerId_status_idx" ON "CallInvitation"("callerId", "status");

-- CreateIndex
CREATE INDEX "CallInvitation_calleeId_status_idx" ON "CallInvitation"("calleeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_sequence_key" ON "AuditEvent"("sequence");
