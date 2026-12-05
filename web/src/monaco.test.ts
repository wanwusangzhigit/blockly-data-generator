// @vitest-environment jsdom
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/languages/definitions/cpp/register';
import 'monaco-editor/languages/definitions/python/register';
import { describe, expect, it } from 'vitest';

describe('slim monaco language registration', () => {
  it('registers only cpp, c and python (plus builtin plaintext)', () => {
    const ids = monaco.languages.getLanguages().map((language) => language.id);
    expect(ids).toContain('cpp');
    expect(ids).toContain('c');
    expect(ids).toContain('python');
    expect(ids).not.toContain('java');
    expect(ids).not.toContain('typescript');
    expect(ids).not.toContain('javascript');
    expect(ids).not.toContain('json');
    expect(ids).not.toContain('abap');
    // 内置 plaintext + 三个按需 Monarch 语言，不引入任何语言服务。
    expect(ids.length).toBeLessThanOrEqual(5);
  });

  it('exposes the editor API used by @monaco-editor/react', () => {
    expect(typeof monaco.editor.create).toBe('function');
    expect(typeof monaco.languages.register).toBe('function');
    expect(monaco.KeyMod).toBeDefined();
    expect(monaco.Uri).toBeDefined();
  });
});
