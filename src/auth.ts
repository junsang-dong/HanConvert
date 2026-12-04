import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { upsertUser } from "@/lib/users";

/**
 * 로그인은 기본 범위(openid email profile)만 요청한다.
 * 드라이브 권한은 /drive 화면에서 사용자가 연결할 때 별도로 받는다(증분 동의).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, profile }) {
      if (profile?.email) {
        const user = await upsertUser(profile.email, profile.name ?? null);
        token.uid = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      return session;
    },
  },
});
