import { DEFAULT_FILE_NAMING, type FileNaming } from '@gen/shared';

export function caseFileName(
  naming: Partial<FileNaming> | undefined,
  caseIndex: number,
  ext: 'in' | 'out',
): string {
  const config = { ...DEFAULT_FILE_NAMING, ...naming };
  const base = `${config.prefix}${config.startIndex + caseIndex}.${ext}`;
  return config.separateDirs ? `${ext}/${base}` : base;
}

export function inName(naming: Partial<FileNaming> | undefined, caseIndex: number): string {
  return caseFileName(naming, caseIndex, 'in');
}

export function outName(naming: Partial<FileNaming> | undefined, caseIndex: number): string {
  return caseFileName(naming, caseIndex, 'out');
}
