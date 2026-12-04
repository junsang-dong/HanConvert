import { RulesEditor } from "@/components/rules-editor";
import { pageUser } from "@/lib/page-auth";

export default async function RulesPage() {
  await pageUser();
  return (
    <div>
      <h1 className="text-2xl font-bold">자동 변환 규칙</h1>
      <p className="mt-1 text-sm text-gray-500">
        입력 형식마다 어떤 형식으로 바꿀지 정합니다. 업로드에서 「자동 규칙 따르기」를 고르거나 드라이브 입력 폴더에 파일이 들어오면 이 규칙이 적용됩니다.
      </p>
      <div className="mt-6">
        <RulesEditor />
      </div>
    </div>
  );
}
