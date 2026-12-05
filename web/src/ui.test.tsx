// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobResponse } from './api';
import { defaultProgramConfig, useEditorStore } from './store';
import { Badge, Modal, toast, useToastStore } from './ui';

beforeEach(() => {
  useEditorStore.getState().reset();
  useToastStore.setState({ items: [] });
});
afterEach(cleanup);

describe('editor store dirty tracking', () => {
  it('marks dirty on patch and clears on save', () => {
    expect(useEditorStore.getState().dirty).toBe(false);
    useEditorStore.getState().patch({ name: '改过的名字' });
    expect(useEditorStore.getState().dirty).toBe(true);
    useEditorStore.getState().markSaved();
    expect(useEditorStore.getState().dirty).toBe(false);
  });

  it('exposes explicit markDirty', () => {
    useEditorStore.getState().markDirty();
    expect(useEditorStore.getState().dirty).toBe(true);
  });

  it('scopes job state to a recipe id and clears it on reset', () => {
    const job = { id: 'j1', status: 'done' } as unknown as JobResponse;
    useEditorStore.getState().setJob(job, 'r1');
    expect(useEditorStore.getState().job?.id).toBe('j1');
    expect(useEditorStore.getState().jobRecipeId).toBe('r1');
    useEditorStore.getState().reset();
    expect(useEditorStore.getState().job).toBeNull();
    expect(useEditorStore.getState().jobRecipeId).toBeUndefined();
  });

  it('resets std / validator / seed when loading another recipe', () => {
    const store = useEditorStore.getState();
    store.patch({ std: { ...defaultProgramConfig(true), source: 'print(1)' } });
    store.patch({ masterSeed: 'custom' });
    expect(useEditorStore.getState().dirty).toBe(true);

    useEditorStore.getState().loadRecipe('r2', {
      format: 'gen-recipe',
      version: 1,
      name: '另一份配方',
      program: { version: 1, statements: [] },
      cases: [{ name: '1', seed: '', vars: {} }],
    });

    const next = useEditorStore.getState();
    expect(next.dirty).toBe(false);
    expect(next.recipeId).toBe('r2');
    expect(next.name).toBe('另一份配方');
    expect(next.std.enabled).toBe(false);
    expect(next.std.source).toBe('');
    expect(next.masterSeed).toBe('master');
  });
});

describe('toast store', () => {
  it('pushes a message with a tone', () => {
    toast.success('已保存');
    const items = useToastStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ tone: 'success', message: '已保存' });
    useToastStore.getState().dismiss(items[0].id);
    expect(useToastStore.getState().items).toHaveLength(0);
  });
});

describe('shared UI', () => {
  it('renders a badge with the requested tone', () => {
    const { container } = render(<Badge tone="success">完成</Badge>);
    expect(container.querySelector('.badge-success')?.textContent).toBe('完成');
  });

  it('renders a modal and closes via button and Escape', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open title="重命名配方" onClose={onClose}>
        内容
      </Modal>,
    );
    expect(screen.getByText('重命名配方')).toBeTruthy();
    expect(screen.getByText('内容')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('关闭'));
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <Modal open={false} title="重命名配方" onClose={onClose}>
        内容
      </Modal>,
    );
    expect(screen.queryByText('内容')).toBeNull();
  });
});
