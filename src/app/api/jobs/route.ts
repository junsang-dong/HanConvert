import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import type { OutputFormat } from "@/lib/convert/types";
import { db, schema } from "@/lib/db";
import { createJobs, enqueueJobs, type NewJob } from "@/lib/jobs";
import { getRules } from "@/lib/rules";
import { expiryDate } from "@/lib/storage";
import { requireUser } from "@/lib/users";
import { createJobsBody, extFormat } from "@/lib/validators";

// 인라인 모드(QUEUE_MODE≠vercel)에서는 응답 후 after()로 같은 함수가 변환을 마저 처리한다.
export const maxDuration = 300;

/** 배치 작업 생성 — 업로드된 파일마다, 출력 형식마다 작업 1건 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const body = createJobsBody.parse(await req.json());
  const rules = body.targetFormats?.length ? null : await getRules(user.id, "upload");

  for (const f of body.files) {
    if (!f.pathname.startsWith(`sources/${user.id}/`)) return apiError("FORBIDDEN", "다른 사용자의 파일입니다.", 403);
  }

  const [batch] = await db().insert(schema.batches).values({ userId: user.id, source: "upload" }).returning();
  const sourceRows = await db()
    .insert(schema.files)
    .values(
      body.files.map((f) => ({
        userId: user.id,
        blobPath: f.pathname,
        filename: f.filename,
        format: extFormat(f.filename),
        sizeBytes: f.size,
        role: "source",
        expiresAt: expiryDate(),
      })),
    )
    .returning();

  const newJobs: NewJob[] = [];
  for (const src of sourceRows) {
    const fmt = src.format as keyof NonNullable<typeof rules> | null;
    const targets: OutputFormat[] = body.targetFormats?.length
      ? body.targetFormats
      : fmt && rules
        ? rules[fmt].targetFormats
        : ["hwpx"];
    const options = body.targetFormats?.length || !fmt || !rules ? body.options : { ...rules[fmt].options, ...body.options };
    for (const target of targets) {
      if (target === src.format) continue;
      newJobs.push({ userId: user.id, batchId: batch.id, sourceFileId: src.id, targetFormat: target, options });
    }
  }

  const jobs = await createJobs(newJobs);
  // 형식 감지 실패(.doc 등)도 작업으로 만들어 사용자에게 오류 사유를 보여준다.
  await enqueueJobs(jobs);
  return NextResponse.json({ batchId: batch.id, jobs: jobs.map((j) => ({ id: j.id, targetFormat: j.targetFormat, status: j.status })) });
});

const sourceFiles = alias(schema.files, "source_files");
const outputFiles = alias(schema.files, "output_files");

export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const batchId = url.searchParams.get("batchId");
  const rows = await db()
    .select({
      id: schema.conversionJobs.id,
      batchId: schema.conversionJobs.batchId,
      status: schema.conversionJobs.status,
      targetFormat: schema.conversionJobs.targetFormat,
      errorCode: schema.conversionJobs.errorCode,
      errorMessage: schema.conversionJobs.errorMessage,
      report: schema.conversionJobs.report,
      deliverToDrive: schema.conversionJobs.deliverToDrive,
      createdAt: schema.conversionJobs.createdAt,
      finishedAt: schema.conversionJobs.finishedAt,
      sourceName: sourceFiles.filename,
      sourceFormat: sourceFiles.format,
      outputFileId: schema.conversionJobs.outputFileId,
      outputName: outputFiles.filename,
    })
    .from(schema.conversionJobs)
    .innerJoin(sourceFiles, eq(sourceFiles.id, schema.conversionJobs.sourceFileId))
    .leftJoin(outputFiles, eq(outputFiles.id, schema.conversionJobs.outputFileId))
    .where(
      batchId
        ? and(eq(schema.conversionJobs.userId, user.id), eq(schema.conversionJobs.batchId, batchId))
        : eq(schema.conversionJobs.userId, user.id),
    )
    .orderBy(desc(schema.conversionJobs.createdAt))
    .limit(100);
  return NextResponse.json({ jobs: rows });
});
