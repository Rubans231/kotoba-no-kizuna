import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const { aboutHowLong, progressText } = await import('./barStage');

describe('getting the bar ready', () => {
  it('says how long, as a person would', () => {
    expect([aboutHowLong(0), aboutHowLong(12), aboutHowLong(75), aboutHowLong(600)]).toEqual(['almost there', 'about 10 seconds', 'about a minute', 'about 10 minutes']);
  });
  it('says what is left', () => {
    const steps = [
      { part: 'picture' as const, label: 'Pictures', done: 3, total: 3 },
      { part: 'voice' as const, label: 'Voices', done: 12, total: 37 },
    ];
    expect(progressText(steps, 100)).toBe('Still to make: voices 12/37. About 2 minutes left.');
  });
});
