import { NextResponse } from "next/server";
import { voteSchema } from "@/lib/domain";
import { castVote } from "@/lib/loan";
import { errorResponse, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const member = requireMember(user);
    const { id } = await params;
    const vote = voteSchema.parse(await readJson(request));
    const result = await castVote(id, member.id, member.name, vote.choice);
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
