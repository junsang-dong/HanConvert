import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { decrypt } from "@/lib/crypto";
import { db, schema } from "@/lib/db";
import {
  canReceiveWebhooks,
  createWatchChannel,
  getConnection,
  getFolder,
  startPageToken,
  stopWatchChannel,
} from "@/lib/drive";
import { syncConnection } from "@/lib/drive-sync";
import { requireUser } from "@/lib/users";
import { driveFoldersBody } from "@/lib/validators";

export const maxDuration = 300;

export const GET = handle(async () => {
  const user = await requireUser();
  const conn = await getConnection(user.id);
  if (!conn) return NextResponse.json({ connected: false, webhooks: canReceiveWebhooks() });
  return NextResponse.json({
    connected: true,
    webhooks: canReceiveWebhooks(),
    status: conn.status,
    googleEmail: conn.googleEmail,
    inputFolder: conn.inputFolderId ? { id: conn.inputFolderId, name: conn.inputFolderName } : null,
    outputFolder: conn.outputFolderId ? { id: conn.outputFolderId, name: conn.outputFolderName } : null,
    channelExpiresAt: conn.channelExpiresAt,
    lastSyncedAt: conn.lastSyncedAt,
  });
});

/** 입력·결과 폴더 지정 → 시작 토큰 저장 → (가능하면) 감시 채널 생성 */
export const PUT = handle(async (req: Request) => {
  const user = await requireUser();
  const body = driveFoldersBody.parse(await req.json());
  if (body.inputFolderId === body.outputFolderId) {
    return apiError("SAME_FOLDER", "입력 폴더와 결과 폴더는 달라야 합니다.", 400);
  }
  const conn = await getConnection(user.id);
  if (!conn) return apiError("NOT_CONNECTED", "먼저 구글 드라이브를 연결하세요.", 400);

  const [input, output] = await Promise.all([getFolder(conn, body.inputFolderId), getFolder(conn, body.outputFolderId)]);
  await stopWatchChannel(conn);
  const pageToken = await startPageToken(conn);
  const [updated] = await db()
    .update(schema.driveConnections)
    .set({
      inputFolderId: input.id,
      inputFolderName: input.name,
      outputFolderId: output.id,
      outputFolderName: output.name,
      pageToken,
      status: "active",
      channelId: null,
      channelResourceId: null,
      channelToken: null,
      channelExpiresAt: null,
    })
    .where(eq(schema.driveConnections.id, conn.id))
    .returning();

  let webhook = false;
  if (canReceiveWebhooks()) {
    await createWatchChannel(updated);
    webhook = true;
  }
  return NextResponse.json({ ok: true, webhook });
});

/** 지금 동기화(폴링) — 웹훅이 없는 로컬·프리뷰 환경에서 수동 확인용 */
export const POST = handle(async () => {
  const user = await requireUser();
  const conn = await getConnection(user.id);
  if (!conn) return apiError("NOT_CONNECTED", "드라이브가 연결되어 있지 않습니다.", 400);
  const r = await syncConnection(conn);
  return NextResponse.json(r);
});

/** 연결 해제: 채널 중지, Google 토큰 폐기, 연결 삭제 */
export const DELETE = handle(async () => {
  const user = await requireUser();
  const conn = await getConnection(user.id);
  if (!conn) return NextResponse.json({ ok: true });
  await stopWatchChannel(conn);
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(conn.refreshTokenEnc))}`, { method: "POST" });
  } catch {
    /* 폐기 실패는 무시 */
  }
  await db().delete(schema.driveConnections).where(eq(schema.driveConnections.id, conn.id));
  return NextResponse.json({ ok: true });
});
