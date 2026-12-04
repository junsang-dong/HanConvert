import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { getConnection, listFolders } from "@/lib/drive";
import { requireUser } from "@/lib/users";

/** 폴더 선택 UI용 하위 폴더 목록 */
export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  const conn = await getConnection(user.id);
  if (!conn) return apiError("NOT_CONNECTED", "드라이브가 연결되어 있지 않습니다.", 400);
  const parent = new URL(req.url).searchParams.get("parent") || "root";
  return NextResponse.json({ folders: await listFolders(conn, parent) });
});
