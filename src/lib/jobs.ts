import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { after } from "next/server";
import { reviewConversion, sanitizeFilename } from "@/lib/ai";
import { convertDocument, outputFilename } from "@/lib/convert/pipeline";
import { ConvertError, type ConvertOptions, type OutputFormat } from "@/lib/convert/types";
import { db, schema } from "@/lib/db";
import { uploadResultToDrive } from "@/lib/drive";
import { expiryDate, readFileBytes, saveFile } from "@/lib/storage";

export const QUEUE_TOPICS = { standard: "convert-standard", pdf: "convert-pdf" } as const;
const MAX_ATTEMPTS = 3;

/** QUEUE_MODE=vercel 이면 Vercel Queues, 아니면 응답 후 같은 함수에서 바로 처리(after) */
export function queueMode(): "vercel" | "inline" {
  return process.env.QUEUE_MODE === "vercel" ? "vercel" : "inline";
}

export interface NewJob {
  userId: string;
  batchId: string | null;
  sourceFileId: string;
  targetFormat: OutputFormat;
  options: ConvertOptions;
  deliverToDrive?: boolean;
}

export async function createJobs(jobs: NewJob[]) {
  if (!jobs.length) return [];
  return db()
    .insert(schema.conversionJobs)
    .values(jobs.map((j) => ({ ...j, deliverToDrive: j.deliverToDrive ?? false })))
    .returning();
}

export async function enqueueJobs(jobs: { id: string; targetFormat: string }[]) {
  if (!jobs.length) return;
  if (queueMode() === "vercel") {
    const { send } = await import("@vercel/queue");
    await Promise.all(
      jobs.map((j) =>
        send(j.targetFormat === "pdf" ? QUEUE_TOPICS.pdf : QUEUE_TOPICS.standard, { jobId: j.id }, { idempotencyKey: `${j.id}` }),
      ),
    );
    return;
  }
  after(async () => {
    // 인라인 모드: 동시성 3으로 순차 처리
    const queue = [...jobs];
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        await processJob(j.id).catch((e) => console.error("[job] inline failed", j.id, e));
      }
    });
    await Promise.all(workers);
  });
}

async function setStatus(jobId: string, status: schema.ConversionJob["status"], extra: Partial<schema.ConversionJob> = {}) {
  await db()
    .update(schema.conversionJobs)
    .set({ status, ...extra })
    .where(eq(schema.conversionJobs.id, jobId));
}

/**
 * 변환 작업 1건 처리. 큐는 at-least-once이므로 status를 조건부로 선점해 중복 처리를 막는다.
 * 재시도 가능한 오류면 예외를 다시 던져 큐가 재전달하게 한다.
 */
export async function processJob(jobId: string) {
  const [job] = await db()
    .update(schema.conversionJobs)
    .set({ status: "downloading", startedAt: new Date(), attempts: sql`${schema.conversionJobs.attempts} + 1` })
    .where(and(eq(schema.conversionJobs.id, jobId), eq(schema.conversionJobs.status, "queued")))
    .returning();
  if (!job) return { skipped: true };

  const [source] = await db().select().from(schema.files).where(eq(schema.files.id, job.sourceFileId));
  if (!source) {
    await setStatus(jobId, "failed", { errorCode: "SOURCE_MISSING", errorMessage: "원본 파일이 없습니다.", finishedAt: new Date() });
    return { failed: true };
  }

  try {
    const data = await readFileBytes(source.blobPath);
    await setStatus(jobId, "converting");
    const target = job.targetFormat as OutputFormat;
    const result = await convertDocument({ data, filename: source.filename, target, options: job.options });

    await setStatus(jobId, "validating");
    let filename = outputFilename(source.filename, target);
    const opts = job.options ?? {};
    if ((opts.aiReview || opts.aiSummary || opts.aiFilename) && result.markdown) {
      const review = await reviewConversion({
        userId: job.userId,
        jobId,
        filename: source.filename,
        report: result.report,
        markdown: result.markdown,
        wantReview: !!opts.aiReview,
      });
      if (review) {
        result.report.ai = {
          score: opts.aiReview ? review.score : undefined,
          issues: opts.aiReview ? review.issues : undefined,
          summary: review.summary,
          suggestedName: review.suggestedName,
        };
        if (opts.aiFilename && review.suggestedName) {
          const safe = sanitizeFilename(review.suggestedName);
          if (safe) filename = `${safe}.${target}`;
        }
      }
    }

    const blobPath = await saveFile(`outputs/${job.userId}/${jobId}/${filename}`, result.data, result.mimeType);
    const [output] = await db()
      .insert(schema.files)
      .values({
        userId: job.userId,
        blobPath,
        filename,
        format: target,
        sizeBytes: result.data.byteLength,
        role: "output",
        expiresAt: expiryDate(),
      })
      .returning();

    if (job.deliverToDrive) {
      await setStatus(jobId, "uploading");
      await uploadResultToDrive(job.userId, {
        filename,
        mimeType: result.mimeType,
        data: result.data,
        sourceDriveFileId: source.driveFileId,
        jobId,
      });
    }

    await setStatus(jobId, "succeeded", {
      outputFileId: output.id,
      report: result.report,
      errorCode: null,
      errorMessage: null,
      finishedAt: new Date(),
    });
    return { succeeded: true };
  } catch (e) {
    const err = e instanceof ConvertError ? e : new ConvertError("INTERNAL", (e as Error).message, true);
    const canRetry = err.retryable && job.attempts < MAX_ATTEMPTS && queueMode() === "vercel";
    await setStatus(jobId, canRetry ? "queued" : "failed", {
      errorCode: err.code,
      errorMessage: err.message.slice(0, 1000),
      finishedAt: canRetry ? null : new Date(),
    });
    if (canRetry) throw err; // 큐가 재전달
    return { failed: true };
  }
}

/** 실패 작업을 다시 큐에 넣는다. */
export async function retryJobs(userId: string, jobIds: string[]) {
  const rows = await db()
    .update(schema.conversionJobs)
    .set({ status: "queued", errorCode: null, errorMessage: null, attempts: 0 })
    .where(
      and(
        eq(schema.conversionJobs.userId, userId),
        inArray(schema.conversionJobs.id, jobIds),
        eq(schema.conversionJobs.status, "failed"),
      ),
    )
    .returning();
  await enqueueJobs(rows);
  return rows;
}
