import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { encrypt, safeEqual } from "@/lib/crypto";
import { db, schema } from "@/lib/db";
import { appBaseUrl, exchangeCode } from "@/lib/drive";
import { requireUser } from "@/lib/users";

function back(query: string) {
  return NextResponse.redirect(`${appBaseUrl()}/drive?${query}`);
}

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const jar = await cookies();
    const expected = jar.get("drive_oauth_state")?.value;
    jar.delete({ name: "drive_oauth_state", path: "/api/drive/oauth" });
    const state = url.searchParams.get("state") ?? "";
    if (!expected || !safeEqual(expected, state)) return back("error=state");
    if (url.searchParams.get("error")) return back(`error=${encodeURIComponent(url.searchParams.get("error")!)}`);

    const tokens = await exchangeCode(url.searchParams.get("code") ?? "");
    if (!tokens.refresh_token) return back("error=no_refresh_token");

    let googleEmail: string | null = null;
    if (tokens.id_token) {
      const payload = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString());
      googleEmail = payload.email ?? null;
    }

    await db()
      .insert(schema.driveConnections)
      .values({ userId: user.id, googleEmail, refreshTokenEnc: encrypt(tokens.refresh_token), status: "active" })
      .onConflictDoUpdate({
        target: schema.driveConnections.userId,
        set: { googleEmail, refreshTokenEnc: encrypt(tokens.refresh_token), status: "active" },
      });
    return back("connected=1");
  } catch (e) {
    console.error("[drive] oauth callback", e);
    return back("error=callback");
  }
}
