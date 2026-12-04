import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ConvertError } from "@/lib/convert/types";
import { AuthError } from "@/lib/users";

export function apiError(code: string, message: string, status: number, retryable = false) {
  return NextResponse.json({ error: { code, message, retryable } }, { status });
}

/** 라우트 핸들러 공통 오류 처리 — 명세 10장의 오류 응답 형식 */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof AuthError) return apiError("UNAUTHORIZED", e.message, 401);
      if (e instanceof ConvertError) return apiError(e.code, e.message, 422, e.retryable);
      if (e instanceof ZodError) return apiError("BAD_REQUEST", e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "), 400);
      console.error("[api]", e);
      return apiError("INTERNAL", (e as Error).message ?? "서버 오류", 500, true);
    }
  };
}

/** 한글 파일명을 안전하게 내려보내는 Content-Disposition */
export function contentDisposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function verifyCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
