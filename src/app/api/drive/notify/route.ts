import { eq } from "drizzle-orm";
import { after } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { db, schema } from "@/lib/db";
import { syncConnection } from "@/lib/drive-sync";

export const maxDuration = 300;

/**
 * Google Drive 푸시 알림 수신. 본문에는 변경 내용이 없으므로
 * 채널 토큰을 확인한 뒤 즉시 200을 돌려주고, 실제 changes.list는 응답 이후에 실행한다.
 */
export async function POST(req: Request) {
  const channelId = req.headers.get("x-goog-channel-id");
  const token = req.headers.get("x-goog-channel-token") ?? "";
  const state = req.headers.get("x-goog-resource-state");
  if (!channelId) return new Response(null, { status: 400 });

  const [conn] = await db().select().from(schema.driveConnections).where(eq(schema.driveConnections.channelId, channelId));
  if (!conn || !conn.channelToken || !safeEqual(conn.channelToken, token)) {
    // 알 수 없는 채널: Google이 재시도하지 않도록 200으로 무시
    return new Response(null, { status: 200 });
  }
  if (state === "sync") return new Response(null, { status: 200 });

  after(async () => {
    try {
      await syncConnection(conn);
    } catch (e) {
      console.error("[drive] notify sync failed", conn.id, (e as Error).message);
    }
  });
  return new Response(null, { status: 200 });
}
