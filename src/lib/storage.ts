import "server-only";
import { del, get, put } from "@vercel/blob";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 파일 저장소. BLOB_READ_WRITE_TOKEN이 있으면 Vercel Blob(private),
 * 없으면 로컬 개발용 .data/ 폴더를 쓴다.
 */
const LOCAL_ROOT = path.join(process.cwd(), ".data", "blobs");

export function usingBlob() {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

function localPath(p: string) {
  const resolved = path.resolve(LOCAL_ROOT, p);
  if (!resolved.startsWith(LOCAL_ROOT)) throw new Error("잘못된 경로");
  return resolved;
}

export async function saveFile(pathname: string, data: Uint8Array, contentType: string): Promise<string> {
  if (usingBlob()) {
    const r = await put(pathname, Buffer.from(data), {
      access: "private",
      contentType,
      addRandomSuffix: true,
    });
    return r.pathname;
  }
  const p = localPath(pathname);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, data);
  return pathname;
}

export async function readFileBytes(pathname: string): Promise<Uint8Array> {
  if (usingBlob()) {
    const r = await get(pathname, { access: "private", useCache: false });
    if (!r) throw new Error(`파일을 찾을 수 없습니다: ${pathname}`);
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  }
  return new Uint8Array(await readFile(localPath(pathname)));
}

export async function readFileStream(pathname: string): Promise<ReadableStream<Uint8Array>> {
  if (usingBlob()) {
    const r = await get(pathname, { access: "private" });
    if (!r?.stream) throw new Error(`파일을 찾을 수 없습니다: ${pathname}`);
    return r.stream;
  }
  const bytes = await readFile(localPath(pathname));
  return new Response(bytes).body!;
}

export async function deleteFile(pathname: string) {
  if (usingBlob()) {
    await del(pathname);
    return;
  }
  await rm(localPath(pathname), { force: true });
}

export const RETENTION_DAYS = Number(process.env.FILE_RETENTION_DAYS ?? 7);
export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB ?? 50) * 1024 * 1024;

export function expiryDate() {
  return new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
