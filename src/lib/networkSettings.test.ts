import { describe, expect, it } from 'vitest';
import { mergeNetwork } from './db';

describe('network settings from an older version', () => {
  it('search with Exa by default, without MCP', () => {
    expect(mergeNetwork(undefined)).toMatchObject({ searchProvider: 'exa', exaApiKey: '', mcpEnabled: false, mcpServers: [] });
  });
  it('keep using a SearXNG server entered before there was a choice', () => {
    expect(mergeNetwork({ enabled: true, searxngUrl: 'http://localhost:8888' }).searchProvider).toBe('searxng');
    expect(mergeNetwork({ enabled: true, searxngUrl: '' }).searchProvider).toBe('exa');
    expect(mergeNetwork({ searxngUrl: 'http://localhost:8888', searchProvider: 'duckduckgo' }).searchProvider).toBe('duckduckgo');
  });
});
