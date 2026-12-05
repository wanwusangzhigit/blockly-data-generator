import {
  CaseSpecSchema,
  ProgramSchema,
  type CaseFailureReason,
  type JobStatus,
} from '@gen/shared';
import { z } from 'zod';

export const DEFAULT_TIME_LIMIT_MS = 2000;
export const DEFAULT_MEMORY_LIMIT_MB = 256;

export const ProblemMetaSchema = z.object({
  name: z.string().min(1).optional(),
  timeLimitMs: z.number().int().positive().optional(),
  memoryLimitMB: z.number().int().positive().optional(),
  note: z.string().optional(),
});
export type ProblemMeta = z.infer<typeof ProblemMetaSchema>;

// 与 shared 的 schema 字段保持一致，但允许部分覆盖。
const PartialFileNamingSchema = z.object({
  prefix: z.string().optional(),
  startIndex: z.number().int().nonnegative().optional(),
  separateDirs: z.boolean().optional(),
});
const PartialFormatSchema = z.object({
  sep: z.string().optional(),
  lineEnd: z.string().optional(),
  trailingNewline: z.boolean().optional(),
  trailingSpace: z.boolean().optional(),
});
const PartialLimitsSchema = z.object({
  maxOutputBytes: z.number().int().positive().optional(),
  maxArrayLength: z.number().int().positive().optional(),
  maxLoopIterations: z.number().int().positive().optional(),
  maxAstDepth: z.number().int().positive().optional(),
  maxNodes: z.number().int().positive().optional(),
});

const ResourceLimits = {
  timeLimitMs: z.number().int().positive().max(600_000).optional(),
  memoryLimitMB: z.number().int().positive().max(8192).optional(),
};

/** std 与 validator 共用：源码（三种语言）或已上传的可执行文件。 */
export const StdSpecSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('source'),
    lang: z.enum(['cpp17', 'c', 'python3']),
    source: z.string().min(1),
    ...ResourceLimits,
  }),
  z.object({
    kind: z.literal('executable'),
    uploadId: z.string().min(1),
    ...ResourceLimits,
  }),
]);
export type StdSpec = z.infer<typeof StdSpecSchema>;

export const JobConfigSchema = z.object({
  recipe: ProgramSchema,
  cases: z.array(CaseSpecSchema).min(1),
  masterSeed: z.string().min(1),
  fileNaming: PartialFileNamingSchema.optional(),
  metadata: ProblemMetaSchema.optional(),
  format: PartialFormatSchema.optional(),
  limits: PartialLimitsSchema.optional(),
  std: StdSpecSchema.optional(),
  validator: StdSpecSchema.optional(),
});
export type JobConfig = z.infer<typeof JobConfigSchema>;

export const PreviewRequestSchema = z.object({
  vars: z.record(z.union([z.number(), z.string()])).optional(),
  seed: z.string().min(1).optional(),
  maxBytes: z.number().int().positive().max(1_000_000).optional(),
});
export type PreviewRequest = z.infer<typeof PreviewRequestSchema>;

export type CaseResult = {
  name: string;
  seed: string;
  vars: Record<string, number | string>;
  status: 'ok' | 'failed' | 'pending';
  inFile?: string;
  bytes?: number;
  outFile?: string;
  outBytes?: number;
  error?: string;
  reason?: CaseFailureReason;
};

export type JobRecord = {
  id: string;
  status: JobStatus;
  config: JobConfig;
  results: CaseResult[];
  createdAt: string;
  updatedAt: string;
  error?: string;
  compileLog?: string;
};

export type ProgressEvent = {
  jobId: string;
  status: JobStatus;
  total: number;
  completed: number;
  failed: number;
  message?: string;
};

const TERMINAL_STATUSES: readonly JobStatus[] = ['done', 'partial_success', 'failed'];

export function isTerminal(status: JobStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function progressOf(record: JobRecord): ProgressEvent {
  return {
    jobId: record.id,
    status: record.status,
    total: record.config.cases.length,
    completed: record.results.filter((result) => result.status === 'ok').length,
    failed: record.results.filter((result) => result.status === 'failed').length,
  };
}
