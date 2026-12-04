/**
 * 드라이브 자동 변환 통합 테스트 — Google API는 fetch 모킹, DB는 로컬 Postgres.
 * 실행: TEST_DATABASE_URL=postgres://... npm test
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const DB_URL = process.env.TEST_DATABASE_URL;
const pending: Promise<unknown>[] = [];

vi.mock("next/server", () => ({
  after: (fn: () => Promise<unknown>) => {
    pending.push(fn());
  },
}));

const fx = (name: string) => readFileSync(path.join(__dirname, "../fixtures", name));

describe.runIf(!!DB_URL)("드라이브 동기화(syncConnection)", () => {
  const uploads: { metadata: Record<string, unknown>; bytes: number }[] = [];
  let userId = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL;
    process.env.TOKEN_ENC_KEY = Buffer.alloc(32, 7).toString("base64");
    process.env.AUTH_GOOGLE_ID = "test-client";
    process.env.AUTH_GOOGLE_SECRET = "test-secret";
    delete process.env.BLOB_READ_WRITE_TOKEN;

    const changes = {
      changes: [
        { fileId: "f-docx", file: { id: "f-docx", name: "신청서.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", parents: ["IN"], md5Checksum: "m1", size: "22205" } },
        { fileId: "f-gdoc", file: { id: "f-gdoc", name: "회의록", mimeType: "application/vnd.google-apps.document", parents: ["IN"], modifiedTime: "2026-12-04T00:00:00Z" } },
        { fileId: "f-out", file: { id: "f-out", name: "결과.hwpx", mimeType: "application/hwp+zip", parents: ["IN"], md5Checksum: "m2", appProperties: { hanconvert: "output" } } },
        { fileId: "f-other", file: { id: "f-other", name: "다른폴더.docx", mimeType: "x", parents: ["ELSEWHERE"], md5Checksum: "m3" } },
        { fileId: "f-doc", file: { id: "f-doc", name: "구형.doc", mimeType: "application/msword", parents: ["IN"], md5Checksum: "m4" } },
        { fileId: "f-trash", file: { id: "f-trash", name: "지운.docx", mimeType: "x", parents: ["IN"], trashed: true } },
      ],
      newStartPageToken: "2",
    };

    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "at", expires_in: 3600 });
      if (url.includes("/drive/v3/changes?")) return Response.json(changes);
      if (url.includes("/files/f-docx?alt=media")) return new Response(fx("신청서.docx"));
      if (url.includes("/files/f-gdoc/export")) return new Response(fx("신청서.docx"));
      if (url.includes("/files/f-doc?alt=media")) return new Response(fx("신청서-legacy.doc"));
      if (url.includes("uploadType=resumable")) {
        uploads.push({ metadata: JSON.parse(String(init?.body)), bytes: 0 });
        return new Response(null, { status: 200, headers: { location: "https://upload.test/session" } });
      }
      if (url === "https://upload.test/session") {
        uploads[uploads.length - 1].bytes = (init?.body as Buffer).byteLength;
        return Response.json({ id: `drive-${uploads.length}` });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const { db, schema } = await import("@/lib/db");
    const { encrypt } = await import("@/lib/crypto");
    const [u] = await db()
      .insert(schema.users)
      .values({ email: `drive-test-${Date.now()}@example.com` })
      .returning();
    userId = u.id;
    await db().insert(schema.driveConnections).values({
      userId,
      refreshTokenEnc: encrypt("refresh"),
      inputFolderId: "IN",
      outputFolderId: "OUT",
      pageToken: "1",
    });
  });

  afterAll(async () => {
    if (!userId) return;
    const { db, schema } = await import("@/lib/db");
    const { eq } = await import("drizzle-orm");
    await db().delete(schema.users).where(eq(schema.users.id, userId));
  });

  it("입력 폴더의 새 파일만 변환하고, 결과를 결과 폴더에 표시와 함께 올린다", async () => {
    const { getConnection } = await import("@/lib/drive");
    const { syncConnection } = await import("@/lib/drive-sync");
    const conn = (await getConnection(userId))!;

    const r = await syncConnection(conn);
    expect(r.created).toBe(2); // docx + Google Docs(→docx) — 결과물·다른 폴더·휴지통·.doc 제외
    await Promise.all(pending);

    const { db, schema } = await import("@/lib/db");
    const { eq } = await import("drizzle-orm");
    const jobs = await db().select().from(schema.conversionJobs).where(eq(schema.conversionJobs.userId, userId));
    expect(jobs.map((j) => j.status)).toEqual(["succeeded", "succeeded"]);
    expect(jobs.every((j) => j.targetFormat === "hwpx" && j.deliverToDrive)).toBe(true);

    expect(uploads).toHaveLength(2);
    for (const u of uploads) {
      expect(u.metadata.parents).toEqual(["OUT"]);
      expect((u.metadata.appProperties as Record<string, string>).hanconvert).toBe("output");
      expect(u.bytes).toBeGreaterThan(1000);
    }

    const after = (await getConnection(userId))!;
    expect(after.pageToken).toBe("2");
  });

  it("같은 내용의 파일은 다시 변환하지 않는다(중복 방지)", async () => {
    const { getConnection } = await import("@/lib/drive");
    const { syncConnection } = await import("@/lib/drive-sync");
    const conn = (await getConnection(userId))!;
    const r = await syncConnection(conn);
    expect(r.created).toBe(0);
  });
});
