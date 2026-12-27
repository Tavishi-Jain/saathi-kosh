import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashEvent(event: {
  sequence: number;
  occurredAt: string;
  actor: string;
  eventType: string;
  entityRef: string;
  payload: string;
  previousHash: string;
}): string {
  return createHash("sha256").update(stableStringify(event)).digest("hex");
}

export async function appendAudit(
  database: Pick<Prisma.TransactionClient, "auditEvent" | "groupSettings">,
  event: { actor: string; eventType: string; entityRef: string; payload: unknown },
) {
  const head = await database.groupSettings.findUniqueOrThrow({
    where: { id: "group" },
    select: { auditSequence: true, auditHash: true },
  });
  const occurredAt = new Date();
  const data = {
    sequence: head.auditSequence + 1,
    occurredAt,
    actor: event.actor,
    eventType: event.eventType,
    entityRef: event.entityRef,
    payload: stableStringify(event.payload),
    previousHash: head.auditHash,
  };
  const eventHash = hashEvent({ ...data, occurredAt: occurredAt.toISOString() });
  const created = await database.auditEvent.create({ data: { ...data, eventHash } });
  await database.groupSettings.update({
    where: { id: "group" },
    data: { auditSequence: data.sequence, auditHash: eventHash },
  });
  return created;
}

export async function verifyAuditChain(
  database: Pick<Prisma.TransactionClient, "auditEvent" | "groupSettings">,
) {
  const [events, head] = await Promise.all([
    database.auditEvent.findMany({ orderBy: { sequence: "asc" } }),
    database.groupSettings.findUniqueOrThrow({
      where: { id: "group" },
      select: { auditSequence: true, auditHash: true },
    }),
  ]);
  let expectedPrevious = "GENESIS";
  let expectedSequence = 1;
  for (const event of events) {
    if (event.sequence !== expectedSequence) {
      return { valid: false, checked: expectedSequence - 1, firstInvalidSequence: expectedSequence };
    }
    const computed = hashEvent({
      sequence: event.sequence,
      occurredAt: event.occurredAt.toISOString(),
      actor: event.actor,
      eventType: event.eventType,
      entityRef: event.entityRef,
      payload: event.payload,
      previousHash: event.previousHash,
    });
    if (event.previousHash !== expectedPrevious || event.eventHash !== computed) {
      return { valid: false, checked: event.sequence - 1, firstInvalidSequence: event.sequence };
    }
    expectedPrevious = event.eventHash;
    expectedSequence += 1;
  }
  const actualSequence = expectedSequence - 1;
  if (actualSequence !== head.auditSequence || expectedPrevious !== head.auditHash) {
    const firstInvalidSequence = actualSequence < head.auditSequence
      ? actualSequence + 1
      : Math.max(1, head.auditSequence);
    return { valid: false, checked: events.length, firstInvalidSequence };
  }
  return { valid: true, checked: events.length, firstInvalidSequence: null };
}
