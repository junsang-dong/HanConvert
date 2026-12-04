import Link from "next/link";
import { connection } from "next/server";
import { signOut } from "@/auth";
import { hasDatabase } from "@/lib/db";
import { currentUser } from "@/lib/users";

export async function UserMenu() {
  await connection();
  if (!hasDatabase()) {
    return <span className="chip bg-amber-50 text-amber-700">DB 미설정 · 즉시 변환만 가능</span>;
  }
  const user = await currentUser().catch(() => null);
  if (!user) {
    return (
      <Link href="/login" className="btn-primary">
        로그인
      </Link>
    );
  }
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/" });
      }}
      className="flex items-center gap-3"
    >
      <span className="hidden text-sm text-gray-600 sm:inline">{user.name ?? user.email}</span>
      <button className="btn-ghost" type="submit">
        로그아웃
      </button>
    </form>
  );
}
