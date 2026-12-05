export type StdLang = 'cpp17' | 'c' | 'python3';

export interface LanguageAdapter {
  extension: string;
  compile?: (source: string, output: string) => string[];
  run: (target: string) => string[];
}

export const LANGUAGES: Record<StdLang, LanguageAdapter> = {
  cpp17: {
    extension: '.cpp',
    compile: (source, output) => ['g++', '-O2', '-std=c++17', '-o', output, source],
    run: (binary) => [binary],
  },
  c: {
    extension: '.c',
    compile: (source, output) => ['gcc', '-O2', '-o', output, source],
    run: (binary) => [binary],
  },
  python3: {
    extension: '.py',
    run: (source) => ['python3', source],
  },
};
