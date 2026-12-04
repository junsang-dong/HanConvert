export default function SetupPage() {
  return (
    <div className="card mx-auto max-w-2xl">
      <h1 className="text-xl font-bold">설정이 필요합니다</h1>
      <p className="mt-2 text-sm text-gray-600">
        일괄 변환·작업 기록·드라이브 연동은 Neon 데이터베이스가 있어야 동작합니다. 첫 화면의 즉시 변환(4MB 이하 단일 파일)은 설정 없이 쓸 수 있습니다.
      </p>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-gray-700">
        <li>
          <code>.env.example</code>을 <code>.env.local</code>로 복사하고 <code>DATABASE_URL</code>에 Neon 연결 문자열을 넣습니다.
        </li>
        <li>
          <code>npm run db:push</code>로 테이블을 만듭니다.
        </li>
        <li>
          로컬에서 로그인 없이 시험하려면 <code>DEV_USER_EMAIL</code>을 넣습니다.
        </li>
        <li>개발 서버를 다시 시작합니다.</li>
      </ol>
    </div>
  );
}
