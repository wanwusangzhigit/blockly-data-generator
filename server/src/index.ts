import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildApp } from './app';
import { TRUSTED_MODE_WARNING } from './runner/trusted';

const invokedPath = process.argv[1];
const isEntry =
  invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url);

if (isEntry) {
  console.warn(`[gen] WARNING: ${TRUSTED_MODE_WARNING}`);
  const app = await buildApp({ logger: true });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen({ port, host: '127.0.0.1' });
  console.log(`[gen] listening on http://127.0.0.1:${port}`);
}
