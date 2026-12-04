import { signIn } from "@/auth";

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md">
      <div className="card text-center">
        <h1 className="text-2xl font-bold">로그인</h1>
        <p className="mt-2 text-sm text-gray-600">
          Google 계정으로 로그인하면 여러 파일 일괄 변환, 작업 기록, 구글 드라이브 자동 변환을 쓸 수 있습니다.
        </p>
        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/convert" });
          }}
        >
          <button className="btn-primary w-full" type="submit">
            Google로 계속하기
          </button>
        </form>
        <p className="mt-4 text-xs text-gray-400">로그인에는 이름·이메일만 요청합니다. 드라이브 권한은 드라이브 연결 시에 따로 요청합니다.</p>
      </div>
    </div>
  );
}
