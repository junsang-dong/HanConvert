import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { ConvertOptions, InputFormat, OutputFormat } from "@/lib/convert/types";
import { db, schema } from "@/lib/db";

export type Channel = "upload" | "drive";

/** 기술명세서 3.1 기본 자동 규칙 */
export const DEFAULT_RULES: Record<InputFormat, { targets: OutputFormat[]; options: ConvertOptions }> = {
  docx: { targets: ["hwpx"], options: {} },
  md: { targets: ["hwpx"], options: {} },
  hwp: { targets: ["hwpx", "pdf"], options: {} },
  hwpx: { targets: ["docx"], options: {} },
  pdf: { targets: ["md"], options: {} },
};

export interface EffectiveRule {
  sourceFormat: InputFormat;
  targetFormats: OutputFormat[];
  options: ConvertOptions;
  enabled: boolean;
  custom: boolean;
}

/** 사용자 규칙이 있으면 그것을, 없으면 기본 규칙을 반환한다(채널 지정 규칙 > all). */
export async function getRules(userId: string, channel: Channel): Promise<Record<InputFormat, EffectiveRule>> {
  const rows = await db()
    .select()
    .from(schema.conversionRules)
    .where(and(eq(schema.conversionRules.userId, userId), inArray(schema.conversionRules.channel, [channel, "all"])));

  const result = {} as Record<InputFormat, EffectiveRule>;
  for (const [fmt, def] of Object.entries(DEFAULT_RULES) as [InputFormat, (typeof DEFAULT_RULES)[InputFormat]][]) {
    const specific = rows.find((r) => r.sourceFormat === fmt && r.channel === channel);
    const general = rows.find((r) => r.sourceFormat === fmt && r.channel === "all");
    const row = specific ?? general;
    result[fmt] = row
      ? {
          sourceFormat: fmt,
          targetFormats: row.targetFormats as OutputFormat[],
          options: row.options ?? {},
          enabled: row.enabled,
          custom: true,
        }
      : { sourceFormat: fmt, targetFormats: def.targets, options: def.options, enabled: true, custom: false };
  }
  return result;
}
