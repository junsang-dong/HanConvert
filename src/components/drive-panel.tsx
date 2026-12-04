"use client";

import { useCallback, useEffect, useState } from "react";

interface Folder {
  id: string;
  name: string;
}
interface Status {
  connected: boolean;
  webhooks: boolean;
  status?: string;
  googleEmail?: string | null;
  inputFolder?: Folder | null;
  outputFolder?: Folder | null;
  channelExpiresAt?: string | null;
  lastSyncedAt?: string | null;
}

function FolderPicker({ label, value, onChange }: { label: string; value: Folder | null; onChange: (f: Folder) => void }) {
  const [path, setPath] = useState<Folder[]>([{ id: "root", name: "내 드라이브" }]);
  const [loaded, setLoaded] = useState<{ parent: string; folders: Folder[] } | null>(null);
  const [open, setOpen] = useState(false);
  const current = path[path.length - 1];
  const folders = loaded?.parent === current.id ? loaded.folders : null;

  useEffect(() => {
    if (!open) return;
    const parent = current.id;
    fetch(`/api/drive/folders?parent=${parent}`)
      .then((r) => r.json())
      .then((j) => setLoaded({ parent, folders: j.folders ?? [] }));
  }, [open, current.id]);

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-2">
        <div className="input flex-1 truncate">{value ? value.name : <span className="text-gray-400">선택 안 됨</span>}</div>
        <button type="button" className="btn-ghost" onClick={() => setOpen(!open)}>
          {open ? "닫기" : "찾아보기"}
        </button>
      </div>
      {open && (
        <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
          <div className="mb-2 flex flex-wrap gap-1 text-xs text-gray-500">
            {path.map((p, i) => (
              <button key={p.id} className="hover:text-brand" onClick={() => setPath(path.slice(0, i + 1))}>
                {p.name} /
              </button>
            ))}
          </div>
          {current.id !== "root" && (
            <button
              className="btn-primary mb-2 w-full"
              onClick={() => {
                onChange(current);
                setOpen(false);
              }}
            >
              「{current.name}」 폴더 선택
            </button>
          )}
          {!folders ? (
            <p className="text-gray-400">불러오는 중…</p>
          ) : folders.length === 0 ? (
            <p className="text-gray-400">하위 폴더가 없습니다.</p>
          ) : (
            <ul className="max-h-60 overflow-y-auto">
              {folders.map((f) => (
                <li key={f.id}>
                  <button className="w-full rounded-lg px-2 py-1 text-left hover:bg-white" onClick={() => setPath([...path, f])}>
                    📁 {f.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function DrivePanel({ notice }: { notice?: string }) {
  const [s, setS] = useState<Status | null>(null);
  const [input, setInput] = useState<Folder | null>(null);
  const [output, setOutput] = useState<Folder | null>(null);
  const [msg, setMsg] = useState<string | null>(notice ?? null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      fetch("/api/drive", { cache: "no-store" })
        .then((r) => r.json() as Promise<Status>)
        .then((j) => {
          setS(j);
          setInput(j.inputFolder ?? null);
          setOutput(j.outputFolder ?? null);
        }),
    [],
  );

  useEffect(() => {
    fetch("/api/drive", { cache: "no-store" })
      .then((r) => r.json() as Promise<Status>)
      .then((j) => {
        setS(j);
        setInput(j.inputFolder ?? null);
        setOutput(j.outputFolder ?? null);
      });
  }, []);

  async function call(method: string, body?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/drive", {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "요청 실패");
      return j;
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
      load();
    }
  }

  if (!s) return <div className="card text-sm text-gray-400">불러오는 중…</div>;

  if (!s.connected) {
    return (
      <div className="card">
        <h2 className="text-lg font-bold">구글 드라이브 연결</h2>
        <p className="mt-2 text-sm text-gray-600">
          입력 폴더에 새 파일이 들어오면 자동 규칙에 따라 변환해 결과 폴더에 올립니다. 폴더에 사용자가 직접 넣은 파일을 감지하려면 드라이브 전체 읽기·쓰기 권한이 필요합니다.
        </p>
        {msg && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{msg}</p>}
        <a className="btn-primary mt-5" href="/api/drive/oauth/start">
          Google 드라이브 연결하기
        </a>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="card">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">연결됨</h2>
          <span className="text-sm text-gray-500">{s.googleEmail}</span>
          <span className={`chip ${s.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
            {s.status === "active" ? "동작 중" : "다시 연결 필요"}
          </span>
          <button className="btn-danger ml-auto" disabled={busy} onClick={() => confirm("드라이브 연결을 해제할까요?") && call("DELETE")}>
            연결 해제
          </button>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <FolderPicker label="입력 폴더 (여기에 파일을 넣으면 변환)" value={input} onChange={setInput} />
          <FolderPicker label="결과 폴더 (변환본이 올라갈 곳)" value={output} onChange={setOutput} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            className="btn-primary"
            disabled={busy || !input || !output}
            onClick={async () => {
              const r = await call("PUT", { inputFolderId: input!.id, outputFolderId: output!.id });
              if (r) setMsg(r.webhook ? "저장했습니다. 이제부터 입력 폴더의 새 파일을 실시간으로 감지합니다." : "저장했습니다. 이 환경은 웹훅을 받을 수 없어 15분마다(또는 '지금 확인') 폴더를 확인합니다.");
            }}
          >
            폴더 저장하고 감시 시작
          </button>
          <button
            className="btn-ghost"
            disabled={busy || !s.inputFolder}
            onClick={async () => {
              const r = await call("POST");
              if (r) setMsg(`새 변환 작업 ${r.created}건을 만들었습니다.`);
            }}
          >
            지금 확인
          </button>
        </div>
        {msg && <p className="mt-3 rounded-lg bg-brand-soft p-3 text-sm text-gray-800">{msg}</p>}
        <dl className="mt-5 grid grid-cols-[140px_1fr] gap-y-1 text-sm text-gray-600">
          <dt>감시 방식</dt>
          <dd>{s.webhooks ? "실시간 알림(웹훅) + 15분 폴링 백업" : "폴링(15분) · 로컬/프리뷰 환경"}</dd>
          <dt>채널 만료</dt>
          <dd>{s.channelExpiresAt ? new Date(s.channelExpiresAt).toLocaleString("ko-KR") : "-"}</dd>
          <dt>마지막 확인</dt>
          <dd>{s.lastSyncedAt ? new Date(s.lastSyncedAt).toLocaleString("ko-KR") : "-"}</dd>
        </dl>
        <p className="mt-4 text-xs text-gray-400">
          변환 결과물에는 표시(appProperties)를 남겨, 결과 폴더와 입력 폴더가 겹쳐도 다시 변환되지 않습니다. Google 문서(Docs)는 Word로 내려받아 변환합니다.
        </p>
      </div>
    </div>
  );
}
