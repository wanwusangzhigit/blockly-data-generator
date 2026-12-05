import { DEFAULT_FILE_NAMING, type FileNaming } from '@gen/shared';
import { stringify } from 'yaml';
import type { CaseResult, JobConfig, ProblemMeta } from './jobs/model';

export function buildProblemYaml(
  metadata: ProblemMeta | undefined,
  caseCount: number,
  naming: Partial<FileNaming> | undefined,
): string {
  const config = { ...DEFAULT_FILE_NAMING, ...naming };
  return stringify({
    name: metadata?.name ?? 'untitled',
    time_limit_ms: metadata?.timeLimitMs ?? 1000,
    memory_limit_mb: metadata?.memoryLimitMB ?? 256,
    data_count: caseCount,
    file_naming: {
      prefix: config.prefix,
      start_index: config.startIndex,
      separate_dirs: config.separateDirs,
    },
    ...(metadata?.note ? { note: metadata.note } : {}),
  });
}

export interface SeedsManifest {
  masterSeed: string;
  cases: Array<{
    name: string;
    seed: string;
    vars: Record<string, number | string>;
    inFile: string | null;
    status: CaseResult['status'];
  }>;
}

export function buildSeedsManifest(
  config: JobConfig,
  results: CaseResult[],
  seeds: string[],
): SeedsManifest {
  return {
    masterSeed: config.masterSeed,
    cases: config.cases.map((spec, index) => ({
      name: spec.name,
      seed: seeds[index],
      vars: spec.vars,
      inFile: results[index]?.inFile ?? null,
      status: results[index]?.status ?? 'pending',
    })),
  };
}
