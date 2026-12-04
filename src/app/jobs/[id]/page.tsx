import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db, schema } from "@/lib/db";
import { FIDELITY_LABEL, FORMAT_LABEL, STATUS_LABEL } from "@/lib/labels";
import { pageUser } from "@/lib/page-auth";

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser();
  const { id } = await params;
  const [job] = await db()
    .select()
    .from(schema.conversionJobs)
    .where(and(eq(schema.conversionJobs.id, id), eq(schema.conversionJobs.userId, user.id)));
  if (!job) notFound();
  const [source] = await db().select().from(schema.files).where(eq(schema.files.id, job.sourceFileId));
  const [output] = job.outputFileId ? await db().select().from(schema.files).where(eq(schema.files.id, job.outputFileId)) : [];
  const r = job.report;
  const st = STATUS_LABEL[job.status] ?? STATUS_LABEL.queued;
  const previewable = output && ["html", "pdf"].includes(output.format ?? "");

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/jobs" className="text-sm text-gray-500 hover:text-brand">
          ← 작업 목록
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{source?.filename}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <span className={`chip ${st.className}`}>{st.text}</span>
          <span>
            {FORMAT_LABEL[source?.format ?? ""] ?? "?"} → {FORMAT_LABEL[job.targetFormat]}
          </span>
          {r && <span className="chip bg-gray-100 text-gray-700">{FIDELITY_LABEL[r.fidelity]}</span>}
        </div>
      </div>

      {job.errorMessage && (
        <div className="card border-red-200 bg-red-50 text-sm text-red-700">
          <b>{job.errorCode}</b> · {job.errorMessage}
        </div>
      )}

      {output && (
        <div className="card flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <div className="font-semibold">{output.filename}</div>
            <div className="text-xs text-gray-500">{((output.sizeBytes ?? 0) / 1024).toFixed(0)}KB · {output.expiresAt?.toLocaleDateString("ko-KR")}까지 보관</div>
          </div>
          <a className="btn-primary" href={`/api/files/${output.id}/download`}>
            내려받기
          </a>
          {previewable && (
            <a className="btn-ghost" target="_blank" href={`/api/files/${output.id}/download?inline=1`}>
              새 창에서 보기
            </a>
          )}
        </div>
      )}

      {r && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card">
            <h2 className="font-bold">변환 리포트</h2>
            <dl className="mt-3 grid grid-cols-[120px_1fr] gap-y-1 text-sm">
              <dt className="text-gray-500">경로</dt>
              <dd>{r.route}</dd>
              <dt className="text-gray-500">처리 시간</dt>
              <dd>{(r.durationMs / 1000).toFixed(1)}초</dd>
              <dt className="text-gray-500">원본 구조</dt>
              <dd>
                블록 {r.source.blocks} · 표 {r.source.tables} · 병합 셀 {r.source.mergedCells} · 이미지 {r.source.images}
              </dd>
              <dt className="text-gray-500">결과 구조</dt>
              <dd>{r.target ? `블록 ${r.target.blocks} · 표 ${r.target.tables} · 병합 셀 ${r.target.mergedCells}` : "재파싱 대상 아님"}</dd>
              {r.validation && (
                <>
                  <dt className="text-gray-500">HWPX 검증</dt>
                  <dd>{r.validation.ok ? "통과" : `문제 ${r.validation.issues.length}건`}</dd>
                </>
              )}
            </dl>
            {r.warnings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-700">
                {r.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="card">
            <h2 className="font-bold">AI 점검</h2>
            {!r.ai ? (
              <p className="mt-3 text-sm text-gray-400">AI 기능을 켜지 않았거나 사용할 수 없습니다.</p>
            ) : (
              <div className="mt-3 space-y-3 text-sm">
                {r.ai.score !== undefined && (
                  <div>
                    품질 점수 <b className="text-lg">{r.ai.score}</b>/100
                  </div>
                )}
                {r.ai.issues?.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-gray-700">
                    {r.ai.issues.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                ) : null}
                {r.ai.summary && <p className="whitespace-pre-line rounded-lg bg-gray-50 p-3 text-gray-700">{r.ai.summary}</p>}
                {r.ai.suggestedName && <p className="text-xs text-gray-500">파일명 제안: {r.ai.suggestedName}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {previewable && output.format === "html" && (
        <div className="card p-0">
          <iframe title="미리보기" sandbox="" className="h-[70vh] w-full rounded-2xl" src={`/api/files/${output.id}/download?inline=1`} />
        </div>
      )}
    </div>
  );
}
