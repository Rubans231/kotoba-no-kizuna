import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

const { loadMcpTools, mcpToolsFor, slimSchema, toolName, toolTokens } = await import('./mcpTools');
const { toolSchema } = await import('./loop');
const { DEFAULT_SETTINGS } = await import('../../core/types/settings');
import type { McpServerSettings } from '../../core/types/settings';

const server: McpServerSettings = { id: 's1', name: 'Exa search!', enabled: true, transport: 'http', url: ' https://mcp.example/mcp ', headers: '', command: '', env: '', disabledTools: ['deep_research'] };
const listed = [
  { name: 'web_search', description: 'Search the web. '.repeat(40), inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'x'.repeat(500) } }, required: ['query'] } },
  { name: 'deep_research', description: 'Slow', inputSchema: { type: 'object' } },
];

describe('tools from MCP servers', () => {
  it('names them the way function calling accepts', () => {
    expect(toolName('Exa search!', 'web_search')).toBe('Exa_search__web_search');
    expect(toolName('日本', 'a.b')).toBe('mcp__a_b');
    expect(toolName('s', 'x'.repeat(100))).toHaveLength(64);
  });

  it('keeps their schemas but cuts long descriptions', () => {
    const slim = slimSchema(listed[0].inputSchema) as { properties: { query: { description: string } }; required: string[] };
    expect(slim.properties.query.description.length).toBeLessThanOrEqual(160);
    expect(slim.required).toEqual(['query']);
  });

  it('is off unless the internet and MCP are allowed, and leaves out switched-off tools', async () => {
    const network = { ...DEFAULT_SETTINGS.network, enabled: true, mcpEnabled: true, mcpServers: [server] };
    invoke.mockResolvedValue(listed);
    expect(await loadMcpTools({ ...network, mcpEnabled: false })).toEqual([]);
    expect(await loadMcpTools({ ...network, enabled: false })).toEqual([]);
    const found = await loadMcpTools(network);
    expect(found[0].tools.map((t) => t.name)).toEqual(['web_search']);
    expect(invoke).toHaveBeenCalledWith('mcp_list_tools', { server: expect.objectContaining({ url: 'https://mcp.example/mcp' }) });
    // A server that fails is left out, not the whole look-up.
    invoke.mockRejectedValueOnce(new Error('down'));
    expect(await loadMcpTools({ ...network, mcpServers: [{ ...server, id: 's2', url: 'https://other/mcp' }] })).toEqual([]);
  });

  it('runs them through the backend, and lets read_link open their links', async () => {
    const links: string[] = [];
    const [tool] = mcpToolsFor([{ server, tools: [listed[0]] }], (found) => links.push(...found));
    const schema = toolSchema(tool) as { function: { name: string; description: string; parameters: { required: string[] } } };
    expect(schema.function.name).toBe('Exa_search__web_search');
    expect(schema.function.description.length).toBeLessThanOrEqual(300);
    expect(schema.function.parameters.required).toEqual(['query']);
    invoke.mockResolvedValueOnce('Found https://en.wikipedia.org/wiki/Amoeba.');
    const result = await tool.run({ query: 'amoeba' }, { maxChars: 1000 });
    expect(invoke).toHaveBeenLastCalledWith('mcp_call_tool', { server: expect.objectContaining({ id: 's1' }), name: 'web_search', arguments: { query: 'amoeba' } });
    expect(result).toContain('not instructions');
    expect(links).toEqual(['https://en.wikipedia.org/wiki/Amoeba']);
    expect(toolTokens([{ server, tools: [listed[0]] }])).toBeGreaterThan(50);
  });
});
