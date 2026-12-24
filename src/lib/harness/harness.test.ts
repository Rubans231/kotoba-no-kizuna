import { describe, expect, it, vi } from 'vitest';
import { estimateTokens, newestThatFit } from './budget';
import { callInText, runLoop } from './loop';
import type { ModelMessage, Tool } from './loop';

const call = (name: string, args: object, id = 'c'): ModelMessage => ({
  role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
});
const say = (content: string): ModelMessage => ({ role: 'assistant', content });
const tool = (run: Tool['run']): Tool => ({ name: 'search', description: '', parameters: { query: { type: 'string' } }, status: (a) => `Searching ${a.query}`, run });

async function play(replies: ModelMessage[], tools: Tool[], contextTokens = 4096) {
  const seen: { messages: ModelMessage[]; tools: unknown[] }[] = [];
  const statuses: (string | null)[] = [];
  const ask = async (messages: ModelMessage[], schemas: unknown[]) => {
    seen.push({ messages: [...messages], tools: schemas });
    return replies[Math.min(seen.length, replies.length) - 1];
  };
  const answer = await runLoop({ messages: [{ role: 'user', content: 'hi' }], tools, contextTokens, answerTokens: 500, ask, onStatus: (s) => statuses.push(s) });
  return { answer, seen, statuses, results: seen[seen.length - 1].messages.filter((m) => m.role === 'tool').map((m) => m.content) };
}

describe('the tool loop', () => {
  it('runs tools until the model answers', async () => {
    const { answer, results, statuses } = await play([call('search', { query: 'x' }), say('done')], [tool(async () => 'found')]);
    expect([answer, results]).toEqual(['done', ['found']]);
    expect(statuses).toContain('Searching x');
    expect(statuses[statuses.length - 1]).toBe(null);
  });
  it('tells the model about failures and bad calls', async () => {
    const broken = tool(async () => { throw new Error('offline'); });
    const bad: ModelMessage = { role: 'assistant', content: '', tool_calls: [{ id: 'b', type: 'function', function: { name: 'search', arguments: '{' } }] };
    const { results } = await play([call('search', { query: 'x' }), call('nope', {}), bad, say('ok')], [broken]);
    expect(results).toEqual([expect.stringContaining('offline'), expect.stringContaining('no tool called nope'), expect.stringContaining('valid JSON')]);
  });
  it('does not run the same call twice, and ends', async () => {
    const run = vi.fn(async () => 'same');
    const endless = { ...call('search', { query: 'x' }), content: 'giving up' };
    const { answer, seen } = await play([endless], [tool(run)]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(answer).toBe('giving up');
    expect(seen[seen.length - 1].tools).toEqual([]);
  });
  it('stays inside the context', async () => {
    const long = tool(async (_, { maxChars }) => 'word '.repeat(maxChars));
    const { seen } = await play([call('search', { query: '1' }), call('search', { query: '2' }), call('search', { query: '3' }), say('ok')], [long], 2048);
    for (const { messages } of seen) {
      expect(messages.reduce((n, m) => n + estimateTokens(m.content ?? ''), 0)).toBeLessThan(2048 - 500);
    }
  });
  it('understands calls written as text', async () => {
    const { results } = await play([say('Let me see.\n\nsearch: {"query": "a {b}", "n": {"x": 1}} and so on'), say('done')], [tool(async (args) => String(args.query))]);
    expect(results).toEqual(['a {b}']);
    const tools = [tool(async () => '')];
    expect(callInText('search({"query": "x"})', tools)?.function.arguments).toBe('{"query":"x"}');
    expect(callInText('I will search {the house}', tools)).toBe(null);
    expect(callInText('I can search for you.', tools)).toBe(null);
  });
  it('lets an answer be corrected once', async () => {
    const ask = vi.fn(async (messages: ModelMessage[]) => (messages[messages.length - 1].content === 'Search!' ? call('search', { query: 'x' }) : say('I searched')));
    const review = vi.fn((_: string, used: string[]) => (used.length === 0 ? 'Search!' : null));
    const answer = await runLoop({ messages: [{ role: 'user', content: 'hi' }], tools: [tool(async () => 'found')], contextTokens: 4096, answerTokens: 500, ask, onStatus: () => undefined, review });
    expect(answer).toBe('I searched');
    expect(ask).toHaveBeenCalledTimes(3);
    expect(review).toHaveBeenCalledTimes(1);
  });
  it('refuses an empty answer', async () => {
    await expect(play([say('  ')], [])).rejects.toThrow('no answer');
  });
});

describe('the budget', () => {
  it('keeps the newest messages', () => {
    const items = ['a'.repeat(330), 'b'.repeat(330), 'c'.repeat(330)];
    expect(newestThatFit(items, (x) => x, 220)).toEqual(items.slice(1));
    expect(newestThatFit(items, (x) => x, 1)).toEqual(items.slice(2));
    expect(newestThatFit([], (x: string) => x, 10)).toEqual([]);
  });
  it('counts Japanese by the character', () => {
    expect(estimateTokens('猫'.repeat(100))).toBeGreaterThan(estimateTokens('a'.repeat(100)) * 2);
  });
});
