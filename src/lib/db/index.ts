import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type DB = ReturnType<typeof drizzleNeon<typeof schema>>;
let _db: DB | null = null;

export function hasDatabase() {
  return !!process.env.DATABASE_URL;
}

/** 로컬 Postgres(localhost)면 node-postgres, 그 밖(Neon)은 HTTP 드라이버를 쓴다. */
function isLocal(url: string) {
  return /@(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(url) || process.env.DB_DRIVER === "pg";
}

export function db(): DB {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL이 설정되지 않았습니다. Neon 연결 문자열을 .env.local에 넣어 주세요.");
    _db = isLocal(url)
      ? (drizzlePg(new Pool({ connectionString: url, max: 5 }), { schema }) as unknown as DB)
      : drizzleNeon(neon(url), { schema });
  }
  return _db;
}

export { schema };
