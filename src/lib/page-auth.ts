import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { hasDatabase } from "@/lib/db";
import { currentUser } from "@/lib/users";

/** 로그인이 필요한 페이지용. DB가 없으면 안내 페이지로 보낸다. */
export async function pageUser() {
  await connection(); // 요청 시점에 렌더링(빌드 시 정적 생성 방지)
  if (!hasDatabase()) redirect("/setup");
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
