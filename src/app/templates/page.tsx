import { TemplatesManager } from "@/components/templates-manager";
import { pageUser } from "@/lib/page-auth";

export default async function TemplatesPage() {
  await pageUser();
  return (
    <div>
      <h1 className="text-2xl font-bold">HWPX 양식</h1>
      <p className="mt-1 text-sm text-gray-500">공문·신청서 양식을 등록해 두고 값만 넣어 한글 문서를 만듭니다.</p>
      <div className="mt-6">
        <TemplatesManager />
      </div>
    </div>
  );
}
