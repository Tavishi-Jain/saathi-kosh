import { prisma } from "../src/lib/db";
import { appendAudit } from "../src/lib/audit";
import { hashPassword } from "../src/lib/password";

const defaultSettings = {
  openingBalancePaise: 4_500_000,
  approvalLimitPaise: 500_000,
  quorumCount: 7,
  approvalPercent: 60,
  emergencyVoting: false,
  emergencyQuorumCount: 4,
  expectedContributionPaise: 50_000,
};

const demoMembers = [
  { name: "Sunita", role: "Treasurer", authorized: true },
  { name: "Rekha", role: "Co-signer", authorized: true },
  ...["Meena", "Kavita", "Pooja", "Asha", "Nirmala", "Sarla", "Geeta", "Lata", "Rani", "Shanti"]
    .map((name) => ({ name, role: "सदस्य", authorized: false })),
];

async function resetDemoData() {
  await prisma.$transaction([
    prisma.authSession.deleteMany(),
    prisma.loginAttempt.deleteMany(),
    prisma.authUser.deleteMany(),
    prisma.vote.deleteMany(),
    prisma.loanApproval.deleteMany(),
    prisma.callInvitation.deleteMany(),
    prisma.transactionEntry.deleteMany(),
    prisma.loanProposal.deleteMany(),
    prisma.auditEvent.deleteMany(),
    prisma.bankRecord.deleteMany(),
    prisma.member.deleteMany(),
    prisma.groupSettings.deleteMany(),
  ]);
}

async function main() {
  const demoPassword = process.env.DEMO_LOGIN_PASSWORD;
  if (!demoPassword || demoPassword.length < 12 || demoPassword.length > 256) {
    throw new Error("Set DEMO_LOGIN_PASSWORD to a 12–256 character fictional demo password before seeding.");
  }
  if (process.env.RESET_DEMO_DATA === "1") {
    await resetDemoData();
    console.warn("Destructive demo reset requested: demo records and sessions were removed.");
  }

  await prisma.groupSettings.upsert({
    where: { id: "group" },
    update: {},
    create: { id: "group", ...defaultSettings },
  });

  const membersByName = new Map<string, { id: string; name: string; role: string }>();
  for (const data of demoMembers) {
    const member = await prisma.member.upsert({
      where: { name: data.name },
      update: {},
      create: {
        ...data,
        nextInstallmentPaise: data.name === "Rekha" ? 50_000 : null,
        nextInstallmentAt: data.name === "Rekha" ? new Date(Date.now() + 5 * 86_400_000) : null,
      },
      select: { id: true, name: true, role: true },
    });
    membersByName.set(member.name, member);
  }

  const seedLoan = await prisma.loanProposal.upsert({
    where: { idempotencyKey: "seed-loan-rekha-10000" },
    update: {},
    create: {
      idempotencyKey: "seed-loan-rekha-10000",
      memberId: membersByName.get("Rekha")!.id,
      amountPaise: 1_000_000,
      purpose: "कार्यशील पूँजी ऋण",
      status: "DISBURSED",
    },
  });

  const now = new Date();
  const day = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000);
  const ledgerRows = [
    { name: "Rekha", type: "LOAN_DISBURSEMENT" as const, amountPaise: 1_000_000, daysAgo: 20, description: "कार्यशील पूँजी ऋण दिया", bankReference: null, loanProposalId: seedLoan.id },
    { name: "Sunita", type: "DEPOSIT" as const, amountPaise: 50_000, daysAgo: 2, description: "साप्ताहिक बचत जमा", bankReference: "BANK-1001", loanProposalId: null },
    { name: "Rekha", type: "LOAN_REPAYMENT" as const, amountPaise: 100_000, daysAgo: 1, description: "ऋण की साप्ताहिक किस्त", bankReference: "BANK-1002", loanProposalId: seedLoan.id },
    { name: "Meena", type: "DEPOSIT" as const, amountPaise: 30_000, daysAgo: 0, description: "साप्ताहिक बचत जमा", bankReference: null, loanProposalId: null },
  ];
  for (const [index, row] of ledgerRows.entries()) {
    const idempotencyKey = `seed-ledger-${index + 1}`;
    const existing = await prisma.transactionEntry.findUnique({ where: { idempotencyKey } });
    const transaction = await prisma.transactionEntry.upsert({
      where: { idempotencyKey },
      update: row.loanProposalId ? { loanProposalId: row.loanProposalId } : {},
      create: {
        idempotencyKey,
        memberId: membersByName.get(row.name)!.id,
        type: row.type,
        amountPaise: row.amountPaise,
        occurredAt: day(row.daysAgo),
        description: row.description,
        source: "manual",
        actor: "Treasurer",
        bankReference: row.bankReference,
        loanProposalId: row.loanProposalId,
      },
    });
    if (!existing) {
      await prisma.$transaction((tx) => appendAudit(tx, {
        actor: "Treasurer",
        eventType: "DEMO_TRANSACTION_SEEDED",
        entityRef: transaction.id,
        payload: { member: row.name, type: row.type, amountPaise: row.amountPaise },
      }));
    }
  }

  const bankRows = [
    { externalId: "BANK-1001", occurredAt: day(2), direction: "IN" as const, amountPaise: 50_000, description: "Sakhi SHG deposit", reference: "BANK-1001" },
    { externalId: "BANK-1002", occurredAt: day(1), direction: "IN" as const, amountPaise: 100_000, description: "Loan instalment", reference: "BANK-1002" },
    { externalId: "BANK-1003", occurredAt: day(0), direction: "IN" as const, amountPaise: 50_000, description: "Unrecorded bank credit", reference: "BANK-1003" },
    { externalId: "BANK-1004", occurredAt: day(8), direction: "IN" as const, amountPaise: 50_000, description: "Similar amount, different date", reference: "BANK-1004" },
    { externalId: "BANK-1001-COPY", occurredAt: day(2), direction: "IN" as const, amountPaise: 50_000, description: "Possible duplicate credit", reference: "BANK-1001" },
  ];
  for (const bankRow of bankRows) {
    await prisma.bankRecord.upsert({
      where: { externalId: bankRow.externalId },
      update: {},
      create: bankRow,
    });
  }

  const proposal = await prisma.loanProposal.upsert({
    where: { idempotencyKey: "seed-loan-15000" },
    update: {},
    create: {
      idempotencyKey: "seed-loan-15000",
      memberId: membersByName.get("Meena")!.id,
      amountPaise: 1_500_000,
      purpose: "छोटी दुकान के लिए सामान",
      status: "PENDING",
    },
  });
  const alreadyAuditedProposal = await prisma.auditEvent.findFirst({
    where: { entityRef: proposal.id, eventType: "LOAN_PROPOSAL_CREATED" },
    select: { id: true },
  });
  if (!alreadyAuditedProposal) {
    await prisma.$transaction((tx) => appendAudit(tx, {
      actor: "Treasurer",
      eventType: "LOAN_PROPOSAL_CREATED",
      entityRef: proposal.id,
      payload: { member: "Meena", amountPaise: proposal.amountPaise, status: proposal.status },
    }));
  }

  for (const member of membersByName.values()) {
    const role = member.role === "Treasurer" ? "TREASURER" : member.role === "Co-signer" ? "CO_SIGNER" : "MEMBER";
    const username = member.name.toLocaleLowerCase("en-US");
    const existingAccount = await prisma.authUser.findUnique({ where: { username }, select: { id: true } });
    if (existingAccount) {
      await prisma.authUser.update({ where: { id: existingAccount.id }, data: { role } });
    } else {
      await prisma.authUser.create({
        data: {
          username,
          passwordHash: await hashPassword(demoPassword),
          role,
          memberId: member.id,
        },
      });
    }
  }
  const existingAdmin = await prisma.authUser.findUnique({ where: { username: "admin" }, select: { id: true } });
  if (existingAdmin) await prisma.authUser.update({ where: { id: existingAdmin.id }, data: { role: "ADMIN" } });
  else await prisma.authUser.create({ data: { username: "admin", passwordHash: await hashPassword(demoPassword), role: "ADMIN" } });
  console.log(`Seeded fictional demo data and ${membersByName.size + 1} login accounts without deleting existing records.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
