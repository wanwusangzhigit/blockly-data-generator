// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function response(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response;
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return response({
          trustedMode: true,
          warning: '可信模式：不提供任何安全隔离，禁止公网',
          languages: ['cpp17', 'c', 'python3'],
        });
      }
      if (url === '/api/recipes') {
        return response({
          recipes: [{ id: 'r1', name: '示例配方', createdAt: 'now', updatedAt: 'now' }],
        });
      }
      return response({});
    }),
  );
});

afterEach(() => cleanup());

describe('App', () => {
  it('always shows the trusted-mode warning', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/不提供任何安全隔离/)).toBeTruthy();
    });
  });

  it('lists saved recipes', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('示例配方')).toBeTruthy();
    });
  });

  it('filters the recipe list by name', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('示例配方')).toBeTruthy();
    });
    const search = screen.getByPlaceholderText('搜索配方名称…');
    fireEvent.change(search, { target: { value: '不存在' } });
    expect(screen.getByText('没有匹配的配方')).toBeTruthy();
    fireEvent.change(search, { target: { value: '示例' } });
    expect(screen.getByText('示例配方')).toBeTruthy();
  });
});
