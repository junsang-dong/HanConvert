import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { randomToken } from "@/lib/crypto";
import { buildConsentUrl } from "@/lib/drive";
import { requireUser } from "@/lib/users";

/** 드라이브 연결: Google 동의 화면으로 보낸다(증분 동의, offline access). */
export const GET = handle(async () => {
  await requireUser();
  const state = randomToken();
  (await cookies()).set("drive_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/drive/oauth",
  });
  return NextResponse.redirect(buildConsentUrl(state));
});
