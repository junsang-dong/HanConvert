import { NextResponse } from "next/server";
import { verifyCron } from "@/lib/api";
import { syncAll } from "@/lib/drive-sync";

export const maxDuration = 300;

/** 웹훅 누락 대비 폴링 백업(15분 주기) */
export async function GET(req: Request) {
  if (!verifyCron(req)) return new Response("unauthorized", { status: 401 });
  return NextResponse.json(await syncAll());
}
