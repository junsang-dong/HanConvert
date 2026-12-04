import { z } from "zod";
import { INPUT_FORMATS, OUTPUT_FORMATS } from "@/lib/convert/types";

export const outputFormat = z.enum(OUTPUT_FORMATS);
export const inputFormat = z.enum(INPUT_FORMATS);

export const convertOptions = z
  .object({
    gongmun: z
      .object({
        preset: z.enum(["official", "report", "plan", "notice", "minutes", "gaejosik", "press"]).optional(),
        numbering: z.enum(["standard", "report", "gaejosik"]).optional(),
        bodyFont: z.enum(["myeongjo", "gothic"]).optional(),
      })
      .nullish(),
    aiReview: z.boolean().optional(),
    aiSummary: z.boolean().optional(),
    aiFilename: z.boolean().optional(),
  })
  .default({});

export const createJobsBody = z.object({
  files: z
    .array(z.object({ pathname: z.string().min(1), filename: z.string().min(1).max(255), size: z.number().int().nonnegative() }))
    .min(1)
    .max(20),
  /** 비우면 사용자 자동 규칙(업로드 채널)을 따른다 */
  targetFormats: z.array(outputFormat).max(6).optional(),
  options: convertOptions,
});

export const rulesBody = z.object({
  rules: z.array(
    z.object({
      sourceFormat: inputFormat,
      targetFormats: z.array(outputFormat).max(6),
      options: convertOptions,
      channel: z.enum(["all", "upload", "drive"]).default("all"),
      enabled: z.boolean().default(true),
    }),
  ),
});

export const driveFoldersBody = z.object({
  inputFolderId: z.string().min(1),
  outputFolderId: z.string().min(1),
});

export const fillTemplateBody = z.object({
  values: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
  replacements: z.record(z.string(), z.string()).optional(),
});

export function extFormat(filename: string) {
  const ext = filename.split(".").pop()?.toLowerCase();
  const parsed = inputFormat.safeParse(ext === "markdown" ? "md" : ext);
  return parsed.success ? parsed.data : null;
}
