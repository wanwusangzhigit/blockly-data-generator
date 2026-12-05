import { createReadStream, createWriteStream, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_FILE_NAMING } from '@gen/shared';
import { ensureDir, ensureJobDir, zipPath } from '../artifacts';
import { caseFileName } from '../engine/fileNaming';
import { generateToStream } from '../engine/render';
import { caseSeed } from '../engine/rng';
import { buildProblemYaml, buildSeedsManifest } from '../metadata';
import { createZip, type ZipEntry } from '../packer/zip';
import type { PreparedProgram } from '../runner/compile';
import { runCase, runValidator } from '../runner/execute';
import type { CaseResult, JobRecord } from './model';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function caseSeeds(record: JobRecord): string[] {
  return record.config.cases.map((spec) => caseSeed(record.config.masterSeed, spec.name));
}

/** 逐 case 流式生成 .in；失败只标记该点，不中断其余数据点。 */
export async function executeCases(
  record: JobRecord,
  indices: number[],
  onProgress?: (results: CaseResult[]) => void,
): Promise<CaseResult[]> {
  const dir = ensureJobDir(record.id);
  const naming = { ...DEFAULT_FILE_NAMING, ...record.config.fileNaming };
  const seeds = caseSeeds(record);
  const results: CaseResult[] = [...record.results];

  for (const index of indices) {
    const spec = record.config.cases[index];
    const fileName = caseFileName(naming, index, 'in');
    const filePath = join(dir, fileName);
    try {
      ensureDir(dirname(filePath));
      const stats = await generateToStream(
        record.config.recipe,
        {
          seed: seeds[index],
          vars: spec.vars,
          format: record.config.format,
          limits: record.config.limits,
        },
        createWriteStream(filePath),
      );
      results[index] = {
        name: spec.name,
        seed: seeds[index],
        vars: spec.vars,
        status: 'ok',
        inFile: fileName,
        bytes: stats.bytes,
      };
    } catch (error) {
      rmSync(filePath, { force: true });
      results[index] = {
        name: spec.name,
        seed: seeds[index],
        vars: spec.vars,
        status: 'failed',
        error: errorMessage(error),
      };
    }
    onProgress?.(results);
  }
  return results;
}

/** 以 .in 为 stdin 运行 std；失败标记 RE/TLE/MLE，不产出残缺 .out。 */
export async function executeOutCases(
  record: JobRecord,
  program: PreparedProgram,
  indices: number[],
  results: CaseResult[],
  onProgress?: (results: CaseResult[]) => void,
): Promise<CaseResult[]> {
  const dir = ensureJobDir(record.id);
  const naming = { ...DEFAULT_FILE_NAMING, ...record.config.fileNaming };
  const next = [...results];

  for (const index of indices) {
    const current = next[index];
    if (!current.inFile) {
      onProgress?.(next);
      continue;
    }
    const outFile = caseFileName(naming, index, 'out');
    const outPath = join(dir, outFile);
    rmSync(outPath, { force: true });
    const outcome = await runCase({
      argv: program.argv,
      cwd: program.cwd,
      inputPath: join(dir, current.inFile),
      outputPath: outPath,
      timeLimitMs: program.timeLimitMs,
      memoryLimitMB: program.memoryLimitMB,
    });
    next[index] = outcome.ok
      ? {
          ...current,
          status: 'ok',
          outFile,
          outBytes: outcome.bytes,
          error: undefined,
          reason: undefined,
        }
      : {
          ...current,
          status: 'failed',
          outFile: undefined,
          outBytes: undefined,
          reason: outcome.reason,
          error: outcome.message,
        };
    onProgress?.(next);
  }
  return next;
}

/** 只对成功的 .in 运行 validator；非零退出标记 VALIDATOR_FAIL。 */
export async function validateCases(
  record: JobRecord,
  program: PreparedProgram,
  indices: number[],
  results: CaseResult[],
  onProgress?: (results: CaseResult[]) => void,
): Promise<CaseResult[]> {
  const dir = ensureJobDir(record.id);
  const next = [...results];

  for (const index of indices) {
    const current = next[index];
    if (!current.inFile || current.status === 'failed') {
      onProgress?.(next);
      continue;
    }
    const outcome = await runValidator({
      argv: program.argv,
      cwd: program.cwd,
      inputPath: join(dir, current.inFile),
      timeLimitMs: program.timeLimitMs,
      memoryLimitMB: program.memoryLimitMB,
    });
    if (!outcome.ok) {
      next[index] = {
        ...current,
        status: 'failed',
        reason: 'VALIDATOR_FAIL',
        error: outcome.message,
      };
    }
    onProgress?.(next);
  }
  return next;
}

export async function packageJob(record: JobRecord, results: CaseResult[]): Promise<void> {
  const dir = ensureJobDir(record.id);
  const entries: ZipEntry[] = [];
  for (const result of results) {
    if (result.inFile) {
      entries.push({ name: result.inFile, content: createReadStream(join(dir, result.inFile)) });
    }
    if (result.outFile) {
      entries.push({ name: result.outFile, content: createReadStream(join(dir, result.outFile)) });
    }
  }
  entries.push({
    name: 'seeds.json',
    content: JSON.stringify(
      buildSeedsManifest(record.config, results, caseSeeds(record)),
      null,
      2,
    ),
  });
  entries.push({
    name: 'problem.yaml',
    content: buildProblemYaml(
      record.config.metadata,
      record.config.cases.length,
      record.config.fileNaming,
    ),
  });
  await createZip(entries, createWriteStream(zipPath(record.id)));
}
