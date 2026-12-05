import { describe, expect, it } from 'vitest';
import { createZipBuffer } from './zip';

describe('createZipBuffer', () => {
  it('produces a valid zip archive with all entries', async () => {
    const buffer = await createZipBuffer([
      { name: '1.in', content: '1 2 3\n' },
      { name: '1.out', content: '3\n' },
      { name: 'seeds.json', content: '{}' },
    ]);
    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK');
    expect(buffer.includes(Buffer.from('1.in'))).toBe(true);
    expect(buffer.includes(Buffer.from('1.out'))).toBe(true);
    expect(buffer.includes(Buffer.from('seeds.json'))).toBe(true);
    expect(buffer.length).toBeGreaterThan(100);
  });
});
