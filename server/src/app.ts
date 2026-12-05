import fastifyStatic from '@fastify/static';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { startCleanup } from './cleanup';
import { registerJobRoutes } from './api/jobs';
import { registerRecipeRoutes } from './api/recipes';
import { registerUploadRoutes } from './api/uploads';
import { JobManager } from './jobs/manager';
import { SUPPORTED_LANGUAGES, TRUSTED_MODE_WARNING } from './runner/trusted';
import { openDatabase } from './store/db';
import { Repo } from './store/repo';

export interface AppOptions {
  dbPath?: string;
  dataDir?: string;
  logger?: boolean;
  /** 静态页面根目录，默认 `dist/web`；可注入临时目录以便测试缓存头。 */
  webRoot?: string;
}

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  if (options.dataDir) process.env.GEN_DATA_DIR = options.dataDir;
  const stopCleanup = startCleanup();

  const app = Fastify({ logger: options.logger ?? false });
  await app.register(multipart, { limits: { fileSize: 64 * 1024 * 1024 } });

  const db = openDatabase(options.dbPath ?? ':memory:');
  const repo = new Repo(db);
  const manager = new JobManager(repo);

  app.get('/api/config', async () => ({
    trustedMode: true,
    warning: TRUSTED_MODE_WARNING,
    languages: SUPPORTED_LANGUAGES,
  }));

  registerRecipeRoutes(app, repo);
  registerJobRoutes(app, manager);
  registerUploadRoutes(app, repo);

  // API 全是动态数据（配方、任务状态、zip 下载），禁止浏览器/代理缓存。
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });

  // 生产构建产物存在时由后端单端口托管前端，SPA 回退到 index.html。
  // wildcard: true 让重新构建产生的新 hash 资源立即可用（false 会在启动时冻结文件路由）。
  const webRoot = options.webRoot ?? join(process.cwd(), 'dist', 'web');
  if (existsSync(webRoot)) {
    await app.register(fastifyStatic, {
      root: webRoot,
      wildcard: true,
      // HTML 每次都必须重新验证（拿到最新 index.html 指向的新 hash）；
      // assets/ 下全是带内容 hash 的构建产物，可永久缓存且不会因重新构建而失效。
      // sendFile（SPA 回退）也复用这个回调。
      setHeaders(reply, filePath) {
        if (
          !filePath.toLowerCase().endsWith('.html') &&
          filePath.includes(`${sep}assets${sep}`)
        ) {
          reply.header('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          reply.header('Cache-Control', 'no-cache, must-revalidate');
        }
      },
    });
    app.setNotFoundHandler((request, reply) => {
      // API 与静态资源缺失时返回 404，避免回退成 HTML 造成 MIME 错误。
      if (request.url.startsWith('/api/') || /\.[a-z0-9]+(\?|$)/i.test(request.url)) {
        return reply.code(404).send({ error: 'not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    stopCleanup();
    db.close();
  });
  return app;
}
