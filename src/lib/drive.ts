import "server-only";
import { eq } from "drizzle-orm";
import { decrypt, randomToken } from "@/lib/crypto";
import { db, schema } from "@/lib/db";
import type { DriveConnection } from "@/lib/db/schema";

/**
 * Google Drive REST 연동 (googleapis 패키지 없이 fetch로 구현해 함수 크기를 줄인다).
 * 범위: https://www.googleapis.com/auth/drive — 사용자가 감시 폴더에 직접 넣은 파일을 보려면 필요.
 */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
export const OUTPUT_MARK = "hanconvert";
const CHANNEL_TTL_MS = 6 * 24 * 60 * 60 * 1000; // 6일 (changes 채널 최대 수명보다 짧게)

export const GOOGLE_NATIVE_EXPORT: Record<string, { mime: string; ext: string }> = {
  "application/vnd.google-apps.document": {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
  },
};

const SUPPORTED_EXT = /\.(hwp|hwpx|docx|md|pdf)$/i;

function clientCreds() {
  const id = process.env.AUTH_GOOGLE_ID;
  const secret = process.env.AUTH_GOOGLE_SECRET;
  if (!id || !secret) throw new Error("AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET이 필요합니다.");
  return { id, secret };
}

export function appBaseUrl() {
  return (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function oauthRedirectUri() {
  return `${appBaseUrl()}/api/drive/oauth/callback`;
}

export function buildConsentUrl(state: string) {
  const { id } = clientCreds();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", id);
  u.searchParams.set("redirect_uri", oauthRedirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", `openid email ${DRIVE_SCOPE}`);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

export async function exchangeCode(code: string) {
  const { id, secret } = clientCreds();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: oauthRedirectUri(), grant_type: "authorization_code" }),
  });
  if (!res.ok) throw new Error(`Google 토큰 교환 실패: ${await res.text()}`);
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string };
}

const tokenCache = new Map<string, { token: string; exp: number }>();

export async function accessToken(conn: DriveConnection) {
  const cached = tokenCache.get(conn.id);
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const { id, secret } = clientCreds();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      refresh_token: decrypt(conn.refreshTokenEnc),
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    if (body.includes("invalid_grant")) {
      await db().update(schema.driveConnections).set({ status: "revoked" }).where(eq(schema.driveConnections.id, conn.id));
    }
    throw new Error(`Google 액세스 토큰 갱신 실패: ${body}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache.set(conn.id, { token: json.access_token, exp: Date.now() + json.expires_in * 1000 });
  return json.access_token;
}

async function gfetch<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url.startsWith("http") ? url : `${API}${url}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`Drive API ${res.status}: ${await res.text()}`);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function getConnection(userId: string) {
  const [conn] = await db().select().from(schema.driveConnections).where(eq(schema.driveConnections.userId, userId));
  return conn ?? null;
}

export interface DriveFolder {
  id: string;
  name: string;
}

export async function listFolders(conn: DriveConnection, parentId = "root") {
  const token = await accessToken(conn);
  const q = `mimeType='application/vnd.google-apps.folder' and trashed=false and '${parentId.replace(/'/g, "")}' in parents`;
  const r = await gfetch<{ files: DriveFolder[] }>(
    token,
    `/files?q=${encodeURIComponent(q)}&fields=files(id,name)&orderBy=name&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`,
  );
  return r.files;
}

export async function getFolder(conn: DriveConnection, id: string) {
  const token = await accessToken(conn);
  return gfetch<DriveFolder>(token, `/files/${encodeURIComponent(id)}?fields=id,name&supportsAllDrives=true`);
}

// ── 변경 감시 ──────────────────────────────────────────────────

export async function startPageToken(conn: DriveConnection) {
  const token = await accessToken(conn);
  const r = await gfetch<{ startPageToken: string }>(token, "/changes/startPageToken?supportsAllDrives=true");
  return r.startPageToken;
}

/** changes.watch 채널을 만들고 DB에 저장한다. 프로덕션(공개 HTTPS)에서만 동작한다. */
export async function createWatchChannel(conn: DriveConnection) {
  if (!conn.pageToken) throw new Error("pageToken이 없습니다.");
  const token = await accessToken(conn);
  const channelId = crypto.randomUUID();
  const channelToken = randomToken();
  const expiration = Date.now() + CHANNEL_TTL_MS;
  const r = await gfetch<{ id: string; resourceId: string; expiration?: string }>(
    token,
    `/changes/watch?pageToken=${encodeURIComponent(conn.pageToken)}&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: channelId,
        type: "web_hook",
        address: `${appBaseUrl()}/api/drive/notify`,
        token: channelToken,
        expiration,
      }),
    },
  );
  await db()
    .update(schema.driveConnections)
    .set({
      channelId: r.id,
      channelResourceId: r.resourceId,
      channelToken,
      channelExpiresAt: new Date(r.expiration ? Number(r.expiration) : expiration),
    })
    .where(eq(schema.driveConnections.id, conn.id));
}

export async function stopWatchChannel(conn: DriveConnection) {
  if (!conn.channelId || !conn.channelResourceId) return;
  try {
    const token = await accessToken(conn);
    await gfetch(token, "/channels/stop", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: conn.channelId, resourceId: conn.channelResourceId }),
    });
  } catch (e) {
    console.warn("[drive] channel stop failed", (e as Error).message);
  }
}

/** 웹훅 수신이 가능한 환경인지(로컬·프리뷰는 폴링만 사용) */
export function canReceiveWebhooks() {
  return appBaseUrl().startsWith("https://") && process.env.DRIVE_WEBHOOKS !== "off";
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  md5Checksum?: string;
  size?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
  modifiedTime?: string;
}

interface ChangesPage {
  changes: { fileId: string; removed?: boolean; file?: DriveFile }[];
  nextPageToken?: string;
  newStartPageToken?: string;
}

/** 저장된 pageToken 이후의 변경을 모두 가져온다. 새 pageToken을 함께 반환한다. */
export async function listChangesSince(conn: DriveConnection) {
  const token = await accessToken(conn);
  let pageToken = conn.pageToken;
  const files: DriveFile[] = [];
  let newToken = pageToken;
  for (let guard = 0; pageToken && guard < 50; guard++) {
    const fields = "changes(fileId,removed,file(id,name,mimeType,parents,md5Checksum,size,trashed,appProperties,modifiedTime)),nextPageToken,newStartPageToken";
    const r = await gfetch<ChangesPage>(
      token,
      `/changes?pageToken=${encodeURIComponent(pageToken)}&fields=${encodeURIComponent(fields)}&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    );
    for (const c of r.changes) if (!c.removed && c.file) files.push(c.file);
    if (r.newStartPageToken) newToken = r.newStartPageToken;
    pageToken = r.nextPageToken ?? null;
  }
  return { files, newPageToken: newToken };
}

/** 자동 변환 대상 파일인지: 입력 폴더 안, 휴지통 아님, 지원 형식, 앱이 만든 결과물 아님(무한 루프 방지) */
export function isConvertible(file: DriveFile, inputFolderId: string) {
  if (file.trashed) return false;
  if (!file.parents?.includes(inputFolderId)) return false;
  if (file.appProperties?.[OUTPUT_MARK] === "output") return false;
  if (GOOGLE_NATIVE_EXPORT[file.mimeType]) return true;
  return SUPPORTED_EXT.test(file.name);
}

export async function downloadDriveFile(conn: DriveConnection, file: DriveFile) {
  const token = await accessToken(conn);
  const exp = GOOGLE_NATIVE_EXPORT[file.mimeType];
  const url = exp
    ? `${API}/files/${file.id}/export?mimeType=${encodeURIComponent(exp.mime)}`
    : `${API}/files/${file.id}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive 다운로드 실패 ${res.status}: ${await res.text()}`);
  const data = new Uint8Array(await res.arrayBuffer());
  const filename = exp ? `${file.name}.${exp.ext}` : file.name;
  return { data, filename };
}

/** 결과 파일을 결과 폴더에 resumable 업로드한다. */
export async function uploadResultToDrive(
  userId: string,
  out: { filename: string; mimeType: string; data: Uint8Array; sourceDriveFileId: string | null; jobId: string },
) {
  const conn = await getConnection(userId);
  if (!conn || conn.status === "revoked" || !conn.outputFolderId) {
    throw new Error("드라이브 결과 폴더가 연결되어 있지 않습니다.");
  }
  const token = await accessToken(conn);
  const mime = out.mimeType.split(";")[0];
  const init = await fetch(`${UPLOAD}?uploadType=resumable&supportsAllDrives=true`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-type": mime,
      "x-upload-content-length": String(out.data.byteLength),
    },
    body: JSON.stringify({
      name: out.filename,
      parents: [conn.outputFolderId],
      appProperties: { [OUTPUT_MARK]: "output", jobId: out.jobId, ...(out.sourceDriveFileId ? { sourceFileId: out.sourceDriveFileId } : {}) },
    }),
  });
  if (!init.ok) throw new Error(`Drive 업로드 시작 실패 ${init.status}: ${await init.text()}`);
  const location = init.headers.get("location");
  if (!location) throw new Error("Drive 업로드 세션 URL이 없습니다.");
  const put = await fetch(location, { method: "PUT", headers: { "content-type": mime }, body: Buffer.from(out.data) });
  if (!put.ok) throw new Error(`Drive 업로드 실패 ${put.status}: ${await put.text()}`);
  return (await put.json()) as { id: string };
}
