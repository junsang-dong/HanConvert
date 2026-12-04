"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FIDELITY_LABEL, FORMAT_LABEL, STATUS_LABEL } from "@/lib/labels";
import type { ConversionReport } from "@/lib/convert/types";

export interface JobRow {
  id: string;
  batchId: string | null;
  status: string;
  targetFormat: string;
  errorCode: string | null;
  errorMessage: string | null;
  report: ConversionReport | null;
  deliverToDrive: boolean;
  createdAt: string;
  sourceName: string;
  sourceFormat: string | null;
  outputFileId: string | null;
  outputName: string | null;
}

const ACTIVE = new Set(["queued", "downloading", "converting", "validating", "uploading"]);
/** 다시 시도해도 결과가 같은 오류 */
const FATAL = new Set(["LEGACY_DOC", "UNSUPPORTED_FORMAT", "SAME_FORMAT", "ENCRYPTED", "DRM_PROTECTED", "UNSUPPORTED_ROUTE", "EMPTY_INPUT"]);

function sourceLabel(j: JobRow) {
  if (j.sourceFormat && FORMAT_LABEL[j.sourceFormat]) return FORMAT_LABEL[j.sourceFormat];
  return j.sourceName.split(".").pop()?.toUpperCase() ?? "?";
}

export function JobsTable({ batchId, title = "작업 목록" }: { batchId?: string; title?: string }) {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/jobs${batchId ? `?batchId=${batchId}` : ""}`, { cache: "no-store" });
    if (res.ok) setJobs((await res.json()).jobs);
    setLoaded(true);
  }, [batchId]);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await load();
      if (!stop) timer = setTimeout(tick, 3000);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [load]);

  async function retry(id: string) {
    await fetch(`/api/jobs/${id}/retry`, { method: "POST" });
    load();
  }

  const running = jobs.some((j) => ACTIVE.has(j.status));
  const done = jobs.filter((j) => j.status === "succeeded").length;

  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {jobs.length > 0 && (
          <span className="text-sm text-gray-500">
            {done}/{jobs.length} 완료{running ? " · 처리 중" : ""}
          </span>
        )}
        {batchId && done > 0 && (
          <a className="btn-ghost ml-auto" href={`/api/batches/${batchId}/zip`}>
            결과 ZIP 받기
          </a>
        )}
      </div>
      {!loaded ? (
        <p className="mt-4 text-sm text-gray-400">불러오는 중…</p>
      ) : jobs.length === 0 ? (
        <p className="mt-4 text-sm text-gray-400">아직 작업이 없습니다.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-gray-500">
              <tr>
                <th className="py-2 pr-3 font-semibold">원본</th>
                <th className="py-2 pr-3 font-semibold">변환</th>
                <th className="py-2 pr-3 font-semibold">상태</th>
                <th className="py-2 pr-3 font-semibold">충실도</th>
                <th className="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const st = STATUS_LABEL[j.status] ?? STATUS_LABEL.queued;
                return (
                  <tr key={j.id} className="border-t border-gray-100 align-top">
                    <td className="max-w-[280px] py-2 pr-3">
                      <Link href={`/jobs/${j.id}`} className="font-medium hover:text-brand">
                        {j.sourceName}
                      </Link>
                      {j.deliverToDrive && <span className="chip ml-2 bg-indigo-50 text-indigo-700">드라이브</span>}
                      {j.errorMessage && <p className="mt-1 text-xs text-red-600">{j.errorMessage}</p>}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-600">
                      {sourceLabel(j)} → {FORMAT_LABEL[j.targetFormat]}
                    </td>
                    <td className="py-2 pr-3">
                      <span className={`chip ${st.className}`}>{st.text}</span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-600">
                      {j.report ? FIDELITY_LABEL[j.report.fidelity] : "-"}
                      {j.report?.warnings?.length ? <span className="ml-1 text-amber-600">⚠ {j.report.warnings.length}</span> : null}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right">
                      {j.outputFileId && (
                        <a className="btn-ghost px-3 py-1" href={`/api/files/${j.outputFileId}/download`}>
                          받기
                        </a>
                      )}
                      {j.status === "failed" && !FATAL.has(j.errorCode ?? "") && (
                        <button className="btn-ghost ml-2 px-3 py-1" onClick={() => retry(j.id)}>
                          재시도
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
