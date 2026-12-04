import { JobsTable } from "@/components/jobs-table";
import { pageUser } from "@/lib/page-auth";

export default async function JobsPage() {
  await pageUser();
  return (
    <div>
      <h1 className="text-2xl font-bold">작업 목록</h1>
      <p className="mt-1 text-sm text-gray-500">최근 100건. 결과 파일은 7일 뒤 자동 삭제됩니다.</p>
      <div className="mt-6">
        <JobsTable />
      </div>
    </div>
  );
}
