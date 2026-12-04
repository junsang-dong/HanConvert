import { BatchUploader } from "@/components/batch-uploader";
import { aiEnabled } from "@/lib/ai";
import { pageUser } from "@/lib/page-auth";
import { usingBlob } from "@/lib/storage";

export default async function ConvertPage() {
  const user = await pageUser();
  return (
    <div>
      <h1 className="text-2xl font-bold">일괄 변환</h1>
      <p className="mt-1 text-sm text-gray-500">여러 파일을 올리면 형식별 규칙에 따라 변환하고, 끝나면 ZIP으로 한 번에 받을 수 있습니다.</p>
      <div className="mt-6">
        <BatchUploader
          userId={user.id}
          blobEnabled={usingBlob()}
          aiEnabled={aiEnabled()}
          maxMb={Number(process.env.MAX_UPLOAD_MB ?? 50)}
        />
      </div>
    </div>
  );
}
