import { describe, expect, it, vi } from 'vitest';

const listen = vi.fn(async (_event: string) => () => {});
vi.mock('@tauri-apps/api/event', () => ({ listen }));
const { followEvent } = await import('./backendEvents');

describe('followEvent', () => {
  it('listens once, however often startup asks', async () => {
    const handle = vi.fn();
    await followEvent('hearing', handle);
    await followEvent('hearing', handle);
    await followEvent('engine-status', handle);
    expect(listen.mock.calls.map(([event]) => event)).toEqual(['hearing', 'engine-status']);
  });
});
