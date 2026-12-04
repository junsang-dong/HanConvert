import "server-only";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db, schema } from "@/lib/db";

export async function upsertUser(email: string, name: string | null) {
  const [row] = await db()
    .insert(schema.users)
    .values({ email, name })
    .onConflictDoUpdate({ target: schema.users.email, set: { name } })
    .returning();
  return row;
}

export class AuthError extends Error {
  status = 401;
}

/**
 * 현재 사용자. 로컬 개발에서는 DEV_USER_EMAIL을 설정하면 Google 로그인 없이 그 사용자로 동작한다.
 */
export async function currentUser() {
  if (process.env.NODE_ENV !== "production" && process.env.DEV_USER_EMAIL) {
    return upsertUser(process.env.DEV_USER_EMAIL, "개발 사용자");
  }
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  const [row] = await db().select().from(schema.users).where(eq(schema.users.email, email));
  return row ?? upsertUser(email, session.user?.name ?? null);
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new AuthError("로그인이 필요합니다.");
  return user;
}
