import { ZipArchive } from 'archiver';
import { PassThrough, type Readable, type Writable } from 'node:stream';

export interface ZipEntry {
  name: string;
  content: string | Buffer | Readable;
}

/** 流式打包：逐个 append，不整体缓冲。output 由 archiver 结束后关闭。 */
export async function createZip(entries: Iterable<ZipEntry>, output: Writable): Promise<void> {
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const done = new Promise<void>((resolve, reject) => {
    output.once('close', resolve);
    output.once('finish', resolve);
    output.once('error', reject);
    archive.once('error', reject);
  });
  archive.pipe(output);
  for (const entry of entries) {
    archive.append(entry.content, { name: entry.name });
  }
  await archive.finalize();
  await done;
}

/** 测试与小包用：收集成 Buffer。 */
export async function createZipBuffer(entries: Iterable<ZipEntry>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new PassThrough();
  sink.on('data', (chunk: Buffer) => chunks.push(chunk));
  const drained = new Promise<void>((resolve) => sink.once('end', resolve));
  await createZip(entries, sink);
  await drained;
  return Buffer.concat(chunks);
}
