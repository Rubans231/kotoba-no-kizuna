import { describe, expect, it } from 'vitest';
import { MESSAGES } from './messages';

// The source of every file, read by Vite: no Node types needed.
const sources = import.meta.glob<string>(['/src/**/*.ts', '/src/**/*.tsx', '!/src/**/*.test.ts', '!/src/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

describe('translation keys', () => {
  it("every key written as t('...') or tr('...') exists in English", () => {
    const missing: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      for (const m of text.matchAll(/\b(?:t|tr)\(\s*'([a-z][\w.]*)'/g)) {
        if (!(m[1] in MESSAGES.en)) missing.push(`${file}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
    expect(Object.keys(sources).length).toBeGreaterThan(100);
  });
});
