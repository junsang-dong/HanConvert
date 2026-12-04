import { NextResponse } from "next/server";
import { verifyCron } from "@/lib/api";
import { renewChannels } from "@/lib/drive-sync";

export const maxDuration = 120;

export async function GET(req: Request) {
  if (!verifyCron(req)) return new Response("unauthorized", { status: 401 });
  return NextResponse.json(await renewChannels());
}
