import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  return NextResponse.json({
    user: user
      ? { id: user.id, username: user.username, role: user.role, memberName: user.memberName }
      : null,
  }, {
    headers: { "Cache-Control": "no-store" },
  });
}
