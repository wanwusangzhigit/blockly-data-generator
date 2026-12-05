import Editor from '@monaco-editor/react';
import '../monaco';

const LANGUAGES: Record<string, string> = {
  cpp17: 'cpp',
  c: 'cpp',
  python3: 'python',
};

export function CodeEditor({
  value,
  language,
  onChange,
}: {
  value: string;
  language: string;
  onChange: (value: string) => void;
}) {
  return (
    <Editor
      height="160px"
      language={LANGUAGES[language] ?? 'plaintext'}
      value={value}
      onChange={(next) => onChange(next ?? '')}
      theme="vs-dark"
      options={{
        minimap: { enabled: false },
        fontSize: 12,
        lineNumbers: 'on',
        scrollBeyondLastLine: false,
        automaticLayout: true,
      }}
    />
  );
}
