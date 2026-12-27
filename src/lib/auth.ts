import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";

export const SESSION_COOKIE = "saathi_session";
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAILURE_LIMIT = 5;

export type AuthenticatedUser = {
  id: string;
  username: string;
  role: "MEMBER" | "TREASURER" | "CO_SIGNER" | "ADMIN";
  memberId: string | null;
  memberName: string | null;
};

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function usernameKey(username: string) {
  return username.trim().toLocaleLowerCase("en-US");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.authSession.create({
    data: { tokenHash: hashSessionToken(token), userId, expiresAt },
  });
  return { token, expiresAt };
}

function tokenFromRequest(request: Request) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const value = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  return value && /^[A-Za-z0-9_-]{40,60}$/.test(value) ? value : null;
}

export async function getAuthenticatedUser(request: Request): Promise<AuthenticatedUser | null> {
  const token = tokenFromRequest(request);
  if (!token) return null;
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: { include: { member: { select: { id: true, name: true } } } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  return {
    id: session.user.id,
    username: session.user.username,
    role: session.user.role,
    memberId: session.user.member?.id ?? null,
    memberName: session.user.member?.name ?? null,
  };
}

export async function requireUser(
  request: Request,
  roles?: readonly AuthenticatedUser["role"][],
) {
  assertSameOrigin(request);
  const user = await getAuthenticatedUser(request);
  if (!user) throw new HttpError(401, "Please sign in to continue.");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "You do not have permission to perform this action.");
  return user;
}

export function requireMember(user: AuthenticatedUser) {
  if (!user.memberId || !user.memberName) throw new HttpError(403, "This action requires a group member account.");
  return { id: user.memberId, name: user.memberName };
}

export function assertSameOrigin(request: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) return;
  const origin = request.headers.get("origin");
  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    throw new HttpError(403, "A valid same-origin request is required.");
  }
  if (!origin || origin !== requestOrigin) throw new HttpError(403, "A valid same-origin request is required.");
}

export async function reserveLoginAttempt(username: string) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const normalized = usernameKey(username);
  return prisma.$transaction(async (tx) => {
    await tx.loginAttempt.deleteMany({ where: { attemptedAt: { lt: since } } });
    const attempt = await tx.loginAttempt.create({ data: { username: normalized } });
    const failures = await tx.loginAttempt.count({
      where: { username: normalized, attemptedAt: { gte: since } },
    });
    if (failures > LOGIN_FAILURE_LIMIT) {
      await tx.loginAttempt.delete({ where: { id: attempt.id } });
      return { allowed: false, throttleOnFailure: true };
    }
    return { allowed: true, throttleOnFailure: failures >= LOGIN_FAILURE_LIMIT };
  });
}

export async function clearLoginFailures(username: string) {
  await prisma.loginAttempt.deleteMany({ where: { username: usernameKey(username) } });
}

export async function revokeSession(request: Request) {
  const token = tokenFromRequest(request);
  if (!token) return;
  await prisma.authSession.updateMany({
    where: { tokenHash: hashSessionToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
