import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const called: string[] = [];
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async (command: string, args?: { engine?: string }) => void called.push([command, args?.engine].filter(Boolean).join(' '))) }));
const { drawing, enterWorld, inWorld } = await import('./drawingGate');
const { useBoundStore } = await import('../store/useBoundStore');

const comfy = (state: string, busy = false) => useBoundStore.setState({ engines: { comfy: { engine: 'comfy', state, busy, problem: null } } as never });
let leave = () => {};

describe('ComfyUI and the 3D world', () => {
  beforeEach(() => {
    called.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    leave();
    vi.useRealTimers();
  });

  it('is stopped when you go in, and draws nothing until you leave', async () => {
    comfy('running');
    leave = enterWorld();
    expect(called).toEqual(['stop_engine comfy']);
    const draw = vi.fn(async () => 'picture');
    const made = drawing(draw);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(draw).not.toHaveBeenCalled();
    leave();
    expect(inWorld()).toBe(false);
    await expect(made).resolves.toBe('picture');
  });

  it('is let finish what it draws, and stopped right after', async () => {
    comfy('running', true);
    leave = enterWorld();
    expect(called).toEqual([]);
    await vi.advanceTimersByTimeAsync(4000);
    comfy('running', false);
    expect(called).toEqual(['stop_engine comfy']);
  });

  it('is cut off if that takes too long, and the picture is drawn again afterwards: no error', async () => {
    comfy('running', true);
    let fail = (_: Error) => {};
    const draw = vi.fn(() => new Promise<string>((_, reject) => (fail = reject)));
    const made = drawing(draw);
    await vi.advanceTimersByTimeAsync(10);
    leave = enterWorld();
    await vi.advanceTimersByTimeAsync(13_000);
    expect(called).toEqual(['stop_engine comfy']);
    draw.mockImplementation(async () => 'again');
    fail(new Error('connection closed'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(draw).toHaveBeenCalledTimes(1);
    leave();
    await expect(made).resolves.toBe('again');
  });

  it('says an error that has nothing to do with it', async () => {
    comfy('running');
    await expect(drawing(async () => Promise.reject(new Error('no such model')))).rejects.toThrow('no such model');
  });

  it('that the app did not start is left running, and gives its memory back', () => {
    comfy('external');
    leave = enterWorld();
    expect(called).toEqual(['free_comfyui_memory']);
  });
});
