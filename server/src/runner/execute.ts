import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, writeFileSync } from 'node:fs';
import { childEnv } from './trusted';

export interface RunOptions {
  cwd: string;
  timeoutMs: number;
  stdinPath?: string;
  memoryLimitMB?: number;
  maxOutputBytes?: number;
}

export interface RunResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: Buffer;
  stderr: string;
  timedOut: boolean;
  spawnError?: string;
}

/**
 * 通用进程执行：Node 侧超时发 SIGKILL；内存限制通过 /bin/sh 的 ulimit -v，
 * 目标命令用位置参数 exec "$@" 传递，不拼进 shell 字符串，避免注入。
 */
export function runProcess(argv: string[], options: RunOptions): Promise<RunResult> {
  return new Promise((resolve) => {
    const [command, ...args] = argv;
    const maxBytes = options.maxOutputBytes ?? 8 * 1024 * 1024;
    let child: ChildProcess;

    if (options.memoryLimitMB && options.memoryLimitMB > 0) {
      const kb = Math.round(options.memoryLimitMB * 1024);
      child = spawn(
        '/bin/sh',
        ['-c', `ulimit -v ${kb} 2>/dev/null; exec "$@"`, 'sh', command, ...args],
        { cwd: options.cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] },
      );
    } else {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: childEnv(),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    }

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let timedOut = false;
    let spawnError: string | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (outBytes + chunk.length > maxBytes) return;
      outChunks.push(chunk);
      outBytes += chunk.length;
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (errBytes + chunk.length > maxBytes) return;
      errChunks.push(chunk);
      errBytes += chunk.length;
    });
    child.on('error', (error) => {
      spawnError = error.message;
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        code,
        signal: signal as NodeJS.Signals | null,
        stdout: Buffer.concat(outChunks),
        stderr: Buffer.concat(errChunks).toString('utf8'),
        timedOut,
        spawnError,
      });
    });

    if (options.stdinPath) {
      const input = createReadStream(options.stdinPath);
      const stdin = child.stdin;
      if (stdin) {
        // 目标进程可能不读 stdin 就退出；消费 EPIPE，避免 unhandled error。
        input.on('error', () => stdin.destroy());
        stdin.on('error', () => input.destroy());
        input.pipe(stdin);
      } else {
        input.destroy();
      }
    } else {
      child.stdin?.end();
    }
  });
}

export type FailureKind = 'RE' | 'TLE' | 'MLE';

export function classifyFailure(result: RunResult): FailureKind {
  if (result.timedOut) return 'TLE';
  if (result.signal === 'SIGKILL') return 'MLE';
  if (result.spawnError) return 'RE';
  const text = result.stderr.toLowerCase();
  if (
    /memoryerror|bad_alloc|cannot allocate memory|out of memory|memory limit|killed|allocation failed/.test(
      text,
    )
  ) {
    return 'MLE';
  }
  return 'RE';
}

function spawnErrorMessage(error: string): string {
  if (/ENOEXEC/i.test(error)) {
    return `${error}（可执行文件架构/格式不匹配，需提供 Linux ELF 二进制）`;
  }
  return error;
}

export interface CaseRunOptions {
  argv: string[];
  cwd: string;
  inputPath: string;
  outputPath: string;
  timeLimitMs: number;
  memoryLimitMB: number;
}

export interface CaseRunResult {
  ok: boolean;
  reason?: FailureKind;
  message?: string;
  bytes?: number;
}

/** 以 .in 为 stdin 运行 std，成功才写出 .out。 */
export async function runCase(options: CaseRunOptions): Promise<CaseRunResult> {
  const result = await runProcess(options.argv, {
    cwd: options.cwd,
    timeoutMs: options.timeLimitMs,
    stdinPath: options.inputPath,
    memoryLimitMB: options.memoryLimitMB,
  });
  if (result.spawnError) {
    return { ok: false, reason: 'RE', message: spawnErrorMessage(result.spawnError) };
  }
  if (result.timedOut || result.code !== 0 || result.signal !== null) {
    const log = (result.stderr || result.stdout.toString('utf8')).slice(0, 2000);
    const message = /Exec format error|ENOEXEC/i.test(log)
      ? `${log}（可执行文件架构/格式不匹配，需提供 Linux ELF 二进制）`
      : log || `exit code ${result.code}`;
    return { ok: false, reason: classifyFailure(result), message };
  }
  writeFileSync(options.outputPath, result.stdout);
  return { ok: true, bytes: result.stdout.length };
}

/** validator 从 stdin 读 .in，退出码 0 视为合法。 */
export async function runValidator(
  options: Omit<CaseRunOptions, 'outputPath'>,
): Promise<{ ok: boolean; message?: string }> {
  const result = await runProcess(options.argv, {
    cwd: options.cwd,
    timeoutMs: options.timeLimitMs,
    stdinPath: options.inputPath,
    memoryLimitMB: options.memoryLimitMB,
  });
  if (result.spawnError) {
    return { ok: false, message: spawnErrorMessage(result.spawnError) };
  }
  if (result.timedOut || result.code !== 0 || result.signal !== null) {
    return {
      ok: false,
      message:
        result.stderr.slice(0, 2000) ||
        result.stdout.toString('utf8').slice(0, 2000) ||
        `validator exited with ${result.code}`,
    };
  }
  return { ok: true };
}
