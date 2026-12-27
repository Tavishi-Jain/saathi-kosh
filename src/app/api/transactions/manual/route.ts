import { NextResponse } from "next/server";
import { transactionSchema } from "@/lib/domain";
import { createManualTransaction } from "@/lib/ledger";
import { errorResponse, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const entry = transactionSchema.parse(await readJson(request));
    const transaction = await createManualTransaction(entry, user);
    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
