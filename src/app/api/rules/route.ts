import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { db, schema } from "@/lib/db";
import { getRules } from "@/lib/rules";
import { requireUser } from "@/lib/users";
import { rulesBody } from "@/lib/validators";

export const GET = handle(async () => {
  const user = await requireUser();
  const [upload, drive] = await Promise.all([getRules(user.id, "upload"), getRules(user.id, "drive")]);
  return NextResponse.json({ upload, drive });
});

/** 전체 규칙을 교체한다(채널 all 기준). */
export const PUT = handle(async (req: Request) => {
  const user = await requireUser();
  const body = rulesBody.parse(await req.json());
  await db().delete(schema.conversionRules).where(eq(schema.conversionRules.userId, user.id));
  if (body.rules.length) {
    await db()
      .insert(schema.conversionRules)
      .values(body.rules.map((r) => ({ ...r, userId: user.id })));
  }
  return NextResponse.json({ ok: true });
});
