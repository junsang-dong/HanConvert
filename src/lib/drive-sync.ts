import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { detectFormat } from "@/lib/convert/detect";
import type { InputFormat } from "@/lib/convert/types";
import { db, schema } from "@/lib/db";
import type { DriveConnection } from "@/lib/db/schema";
import {
  canReceiveWebhooks,
  createWatchChannel,
  downloadDriveFile,
  isConvertible,
  listChangesSince,
  stopWatchChannel,
} from "@/lib/drive";
import { createJobs, enqueueJobs } from "@/lib/jobs";
import { getRules } from "@/lib/rules";
import { expiryDate, MAX_UPLOAD_BYTES, saveFile } from "@/lib/storage";

/**
 * 드라이브 변경을 반영한다. 웹훅·Cron 폴링 양쪽에서 호출되며,
 * (user, drive_file_id, md5) 유일 제약으로 같은 내용의 파일은 한 번만 변환한다.
 */
export async function syncConnection(conn: DriveConnection) {
  if (conn.status !== "active" || !conn.inputFolderId || !conn.pageToken) return { created: 0 };

  const { files, newPageToken } = await listChangesSince(conn);
  const candidates = files.filter((f) => isConvertible(f, conn.inputFolderId!));
  let created = 0;

  if (candidates.length) {
    const rules = await getRules(conn.userId, "drive");
    const [batch] = await db().insert(schema.batches).values({ userId: conn.userId, source: "drive" }).returning();
    const newJobs: Parameters<typeof createJobs>[0] = [];

    for (const file of candidates) {
      if (file.size && Number(file.size) > MAX_UPLOAD_BYTES) continue;
      const version = file.md5Checksum ?? file.modifiedTime ?? "v0";
      const [existing] = await db()
        .select({ id: schema.files.id })
        .from(schema.files)
        .where(
          and(
            eq(schema.files.userId, conn.userId),
            eq(schema.files.driveFileId, file.id),
            eq(schema.files.driveMd5, version),
          ),
        );
      if (existing) continue;

      try {
        const { data, filename } = await downloadDriveFile(conn, file);
        const format = await detectFormat(data, filename);
        if (format === "unknown" || format === "doc") continue;
        const rule = rules[format as InputFormat];
        if (!rule?.enabled || !rule.targetFormats.length) continue;

        const blobPath = await saveFile(`sources/${conn.userId}/drive/${file.id}/${filename}`, data, "application/octet-stream");
        const [row] = await db()
          .insert(schema.files)
          .values({
            userId: conn.userId,
            blobPath,
            filename,
            format,
            sizeBytes: data.byteLength,
            driveFileId: file.id,
            driveMd5: version,
            role: "source",
            expiresAt: expiryDate(),
          })
          .onConflictDoNothing()
          .returning();
        if (!row) continue; // 동시에 들어온 다른 알림이 먼저 처리함

        for (const target of rule.targetFormats) {
          if (target === format) continue;
          newJobs.push({
            userId: conn.userId,
            batchId: batch.id,
            sourceFileId: row.id,
            targetFormat: target,
            options: rule.options,
            deliverToDrive: !!conn.outputFolderId,
          });
        }
      } catch (e) {
        console.error("[drive] file sync failed", file.id, (e as Error).message);
      }
    }

    const jobs = await createJobs(newJobs);
    created = jobs.length;
    await enqueueJobs(jobs);
  }

  await db()
    .update(schema.driveConnections)
    .set({ pageToken: newPageToken, lastSyncedAt: new Date() })
    .where(eq(schema.driveConnections.id, conn.id));

  return { created };
}

/** 만료 24시간 이내인 감시 채널을 새로 만든다. */
export async function renewChannels() {
  if (!canReceiveWebhooks()) return { renewed: 0 };
  const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const conns = await db()
    .select()
    .from(schema.driveConnections)
    .where(and(eq(schema.driveConnections.status, "active"), isNotNull(schema.driveConnections.inputFolderId)));
  let renewed = 0;
  for (const conn of conns) {
    if (conn.channelExpiresAt && conn.channelExpiresAt > soon) continue;
    try {
      await stopWatchChannel(conn);
      await createWatchChannel(conn);
      renewed++;
    } catch (e) {
      console.error("[drive] renew failed", conn.id, (e as Error).message);
    }
  }
  return { renewed };
}

export async function syncAll() {
  const conns = await db()
    .select()
    .from(schema.driveConnections)
    .where(and(eq(schema.driveConnections.status, "active"), isNotNull(schema.driveConnections.inputFolderId)));
  let created = 0;
  for (const conn of conns) {
    try {
      created += (await syncConnection(conn)).created;
    } catch (e) {
      console.error("[drive] sync failed", conn.id, (e as Error).message);
    }
  }
  return { connections: conns.length, created };
}

