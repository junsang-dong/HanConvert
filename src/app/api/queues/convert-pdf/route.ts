import { handleCallback } from "@vercel/queue";
import { processJob } from "@/lib/jobs";

export const maxDuration = 300;

/** Vercel Queues 소비자 — PDF 변환(Chromium, 메모리 2GB 함수로 분리) */
export const POST = handleCallback<{ jobId: string }>(
  async (message) => {
    await processJob(message.jobId);
  },
  { visibilityTimeoutSeconds: 600 },
);
