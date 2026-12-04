import { DrivePanel } from "@/components/drive-panel";
import { JobsTable } from "@/components/jobs-table";
import { pageUser } from "@/lib/page-auth";

const ERRORS: Record<string, string> = {
  state: "보안 확인(state)에 실패했습니다. 다시 시도해 주세요.",
  no_refresh_token: "Google에서 오프라인 접근 토큰을 받지 못했습니다. 다시 연결해 주세요.",
  access_denied: "드라이브 권한 요청이 거부되었습니다.",
  callback: "연결 처리 중 오류가 발생했습니다.",
};

export default async function DrivePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser();
  const sp = await searchParams;
  const notice = sp.error ? (ERRORS[sp.error] ?? `연결 오류: ${sp.error}`) : sp.connected ? "드라이브가 연결되었습니다. 입력·결과 폴더를 고르세요." : undefined;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold">드라이브 자동 변환</h1>
        <p className="mt-1 text-sm text-gray-500">변환 형식은 「자동 규칙」 화면에서 정한 규칙을 따릅니다.</p>
      </div>
      <DrivePanel notice={notice} />
      <JobsTable title="최근 작업" />
    </div>
  );
}
