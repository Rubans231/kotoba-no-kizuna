import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeNetworkSettings } from '../../../lib/subjectActions';
import { listServerTools, toolTokens } from '../../../lib/harness/mcpTools';
import type { McpListedTool } from '../../../lib/harness/mcpTools';
import type { McpServerSettings } from '../../../core/types/settings';
import './mcpSettings.css';

const newServer = (): McpServerSettings => ({
  id: crypto.randomUUID(),
  name: 'New server',
  enabled: true,
  transport: 'http',
  url: '',
  headers: '',
  command: '',
  env: '',
  disabledTools: [],
});

/** Settings > Network > MCP: servers whose tools the model may use. */
export function McpOptions() {
  const network = useBoundStore((s) => s.settings.network);
  const context = useBoundStore((s) => s.settings.engines.context);
  const servers = network.mcpServers;
  const save = (next: McpServerSettings[]) => changeNetworkSettings({ mcpServers: next });
  const update = (id: string, patch: Partial<McpServerSettings>) => save(servers.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const remove = (id: string) => {
    void invoke('mcp_disconnect', { id }).catch(() => {});
    save(servers.filter((s) => s.id !== id));
  };

  return (
    <section className="card">
      <h3>Extra tools (MCP)</h3>
      <div className="mcp-warning" role="note">
        <strong>Meant for larger models.</strong> Small models such as Gemma E4B get noticeably worse with extra tools: they pick the wrong
        one, make up arguments, or go round in circles, and every tool&apos;s description is sent with every look-up, taking room from the
        conversation. Web search above already works well without MCP. If you try it: one server, and switch off the tools you don&apos;t need.
        A command server runs on this computer with your permissions, so only add ones you trust.
      </div>
      <label className="setting">
        <span>
          Tools from MCP servers
          <small>{network.enabled ? 'The headmaster, and companions when you press the globe, may use the tools of the servers below.' : 'Needs the internet to be allowed above.'}</small>
        </span>
        <input type="checkbox" disabled={!network.enabled} checked={network.mcpEnabled} onChange={(e) => changeNetworkSettings({ mcpEnabled: e.target.checked })} />
      </label>
      {network.mcpEnabled && (
        <>
          {servers.map((server) => (
            <ServerEditor key={server.id} server={server} context={context} onChange={(patch) => update(server.id, patch)} onRemove={() => remove(server.id)} />
          ))}
          <div className="row">
            <button className="btn" disabled={!network.enabled} onClick={() => save([...servers, newServer()])}>
              Add a server
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ServerEditor({ server, context, onChange, onRemove }: { server: McpServerSettings; context: number | null; onChange: (patch: Partial<McpServerSettings>) => void; onRemove: () => void }) {
  // Text is saved when the field is left, not on every key.
  const [draft, setDraft] = useState(server);
  const [tools, setTools] = useState<McpListedTool[] | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const field = (key: 'name' | 'url' | 'command') => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [key]: e.target.value }),
    onBlur: () => draft[key] !== server[key] && onChange({ [key]: draft[key] }),
  });
  const lines = (key: 'headers' | 'env') => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setDraft({ ...draft, [key]: e.target.value }),
    onBlur: () => draft[key] !== server[key] && onChange({ [key]: draft[key] }),
  });

  const check = async () => {
    setState({ busy: true, error: null });
    try {
      setTools(await listServerTools(server, true));
      setState({ busy: false, error: null });
    } catch (err) {
      setTools(null);
      setState({ busy: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  const on = tools?.filter((t) => !server.disabledTools.includes(t.name)) ?? [];
  const cost = tools ? toolTokens([{ server, tools: on }]) : 0;
  const budget = context ?? 4096;

  return (
    <div className="mcp-server">
      <div className="row row--between">
        <input className="field mcp-server__name" aria-label="Server name" {...field('name')} />
        <label className="row">
          <input type="checkbox" checked={server.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} /> On
        </label>
      </div>
      <label className="setting">
        <span>
          Kind
          <small>{server.transport === 'http' ? 'A web address (Streamable HTTP). The older SSE-only servers are not supported.' : 'A command started on this computer (stdio), like npx some-mcp-server.'}</small>
        </span>
        <select className="field" value={server.transport} onChange={(e) => onChange({ transport: e.target.value as McpServerSettings['transport'] })}>
          <option value="http">Web address</option>
          <option value="stdio">Command</option>
        </select>
      </label>
      {server.transport === 'http' ? (
        <>
          <label className="setting">
            <span>Address</span>
            <input className="field" type="url" placeholder="https://example.com/mcp" {...field('url')} />
          </label>
          <label className="setting">
            <span>
              Headers
              <small>One per line, like Authorization: Bearer your-key</small>
            </span>
            <textarea className="field" rows={2} spellCheck={false} {...lines('headers')} />
          </label>
        </>
      ) : (
        <>
          <label className="setting">
            <span>
              Command
              <small>Quote words with spaces.</small>
            </span>
            <input className="field" placeholder="npx -y some-mcp-server" spellCheck={false} {...field('command')} />
          </label>
          <label className="setting">
            <span>
              Environment
              <small>One per line, like API_KEY=your-key</small>
            </span>
            <textarea className="field" rows={2} spellCheck={false} {...lines('env')} />
          </label>
        </>
      )}
      <div className="row">
        <button className="btn btn--small" disabled={state.busy} onClick={() => void check()}>
          {state.busy ? 'Connecting…' : tools ? 'Check again' : 'Connect and list its tools'}
        </button>
        <button className="btn btn--small btn--danger" onClick={onRemove}>
          Remove
        </button>
      </div>
      {state.error && <p className="mcp-server__error">{state.error}</p>}
      {tools && (
        <div className="mcp-server__tools">
          <p className={cost > budget * 0.15 ? 'mcp-server__cost mcp-server__cost--high' : 'mcp-server__cost'}>
            {on.length} of {tools.length} tools on: about {cost} tokens of the model&apos;s {budget} on every look-up.
            {cost > budget * 0.15 && ' That is a lot for a small model: switch off what you don’t need.'}
          </p>
          {tools.map((tool) => (
            <label key={tool.name} className="mcp-tool">
              <input
                type="checkbox"
                checked={!server.disabledTools.includes(tool.name)}
                onChange={(e) => onChange({ disabledTools: e.target.checked ? server.disabledTools.filter((n) => n !== tool.name) : [...server.disabledTools, tool.name] })}
              />
              <span>
                <b>{tool.name}</b>
                <small>{tool.description}</small>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
