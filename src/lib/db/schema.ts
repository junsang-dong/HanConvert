import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ConversionReport, ConvertOptions } from "@/lib/convert/types";

const bytea = customType<{ data: Buffer; driverData: string | Buffer }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(String(v).replace(/^\\x/, ""), "hex")),
  toDriver: (v) => `\\x${v.toString("hex")}`,
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const driveConnections = pgTable("drive_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  googleEmail: text("google_email"),
  refreshTokenEnc: bytea("refresh_token_enc").notNull(),
  inputFolderId: text("input_folder_id"),
  inputFolderName: text("input_folder_name"),
  outputFolderId: text("output_folder_id"),
  outputFolderName: text("output_folder_name"),
  pageToken: text("page_token"),
  channelId: text("channel_id"),
  channelResourceId: text("channel_resource_id"),
  channelToken: text("channel_token"),
  channelExpiresAt: timestamp("channel_expires_at", { withTimezone: true }),
  status: text("status").notNull().default("active"), // active | paused | revoked
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const conversionRules = pgTable(
  "conversion_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceFormat: text("source_format").notNull(),
    targetFormats: text("target_formats").array().notNull(),
    options: jsonb("options").$type<ConvertOptions>().default({}).notNull(),
    channel: text("channel").notNull().default("all"), // upload | drive | all
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [uniqueIndex("rules_user_source_channel").on(t.userId, t.sourceFormat, t.channel)],
);

export const templates = pgTable("templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  blobPath: text("blob_path").notNull(),
  placeholders: jsonb("placeholders").$type<{ text: string; count: number }[]>(),
  formFields: jsonb("form_fields").$type<{ label: string; value: string }[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const batches = pgTable("batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // upload | drive
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blobPath: text("blob_path").notNull(),
    filename: text("filename").notNull(),
    format: text("format"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    driveFileId: text("drive_file_id"),
    driveMd5: text("drive_md5"),
    role: text("role").notNull(), // source | output
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("files_drive_unique")
      .on(t.userId, t.driveFileId, t.driveMd5)
      .where(sql`${t.driveFileId} is not null`),
    index("files_expires").on(t.expiresAt),
  ],
);

export type JobStatus =
  | "queued"
  | "downloading"
  | "converting"
  | "validating"
  | "uploading"
  | "succeeded"
  | "failed";

export const conversionJobs = pgTable(
  "conversion_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id").references(() => batches.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceFileId: uuid("source_file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    targetFormat: text("target_format").notNull(),
    options: jsonb("options").$type<ConvertOptions>().default({}).notNull(),
    status: text("status").$type<JobStatus>().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    outputFileId: uuid("output_file_id").references(() => files.id, { onDelete: "set null" }),
    report: jsonb("report").$type<ConversionReport>(),
    deliverToDrive: boolean("deliver_to_drive").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("jobs_user_created").on(t.userId, t.createdAt), index("jobs_status").on(t.status)],
);

export const aiUsage = pgTable("ai_usage", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => conversionJobs.id, { onDelete: "set null" }),
  feature: text("feature").notNull(), // review | summary | filename
  model: text("model"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type DriveConnection = typeof driveConnections.$inferSelect;
export type ConversionJob = typeof conversionJobs.$inferSelect;
export type FileRow = typeof files.$inferSelect;
export type Rule = typeof conversionRules.$inferSelect;
