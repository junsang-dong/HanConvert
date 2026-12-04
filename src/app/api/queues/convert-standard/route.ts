import { handleCallback } from "@vercel/queue";
import { processJob } from "@/lib/jobs";

export const maxDuration = 300;

/** Vercel Queues 소비자 — 일반 변환(QUEUE_MODE=vercel 일 때 사용) */
export const POST = handleCallback<{ jobId: string }>(
  async (message) => {
    await processJob(message.jobId);
  },
  { visibilityTimeoutSeconds: 600 },
);
