import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  clearLoginFailures,
  createSession,
  reserveLoginAttempt,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  usernameKey,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";
import { verifyPassword } from "@/lib/password";

export const runtime = "nodejs";

const credentialsSchema = z.object({
  username: z.string().trim().min(3).max(48).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const credentials = credentialsSchema.parse(await readJson(request, 8_000));
    const username = usernameKey(credentials.username);
    const attempt = await reserveLoginAttempt(username);
    if (!attempt.allowed) {
      return NextResponse.json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, { status: 429 });
    }

    const account = await prisma.authUser.findUnique({ where: { username } });
    const valid = account ? await verifyPassword(credentials.password, account.passwordHash) : false;
    if (!account || !valid) {
      return NextResponse.json(
        { error: attempt.throttleOnFailure ? "Too many sign-in attempts. Try again in 15 minutes." : "Username or password is incorrect." },
        { status: attempt.throttleOnFailure ? 429 : 401 },
      );
    }

    await clearLoginFailures(username);
    const session = await createSession(account.id);
    const response = NextResponse.json({
      user: {
        id: account.id,
        username: account.username,
        role: account.role,
        memberName: account.memberId
          ? (await prisma.member.findUnique({ where: { id: account.memberId }, select: { name: true } }))?.name ?? null
          : null,
      },
    });
    response.cookies.set(SESSION_COOKIE, session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
      expires: session.expiresAt,
    });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
