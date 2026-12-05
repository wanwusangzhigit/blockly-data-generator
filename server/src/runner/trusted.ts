export const TRUSTED_MODE_WARNING =
  '本地可信模式：本工具直接执行你提供的程序（std 源码 / 可执行文件 / validator），不提供任何安全隔离。禁止暴露到公网，禁止运行来路不明的代码。';

export const SUPPORTED_LANGUAGES = ['cpp17', 'c', 'python3'] as const;

/** 子进程环境白名单：不继承密钥、代理、token 等敏感变量。 */
export function childEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    HOME: process.env.HOME ?? '/tmp',
  };
}
