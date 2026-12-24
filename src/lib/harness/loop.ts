import { charsFor, estimateTokens } from './budget';

/** Messages and tools as OpenAI-compatible servers take them. */
export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export interface ModelMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolContext {
  /** How long the result may be, in characters. */
  maxChars: number;
}

export interface Tool {
  name: string;
  description: string;
  /** JSON schema properties; all are required. */
  parameters: Record<string, { type: string; description?: string; items?: unknown; enum?: string[] }>;
  /** A whole JSON schema instead of `parameters` (tools from MCP servers come with one). */
  schema?: unknown;
  /** Shown to the player while it runs. */
  status: (args: Record<string, unknown>) => string;
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<string>;
}

export interface LoopOptions {
  messages: ModelMessage[];
  tools: Tool[];
  contextTokens: number;
  answerTokens: number;
  ask: (messages: ModelMessage[], tools: unknown[], maxTokens: number) => Promise<ModelMessage>;
  onStatus: (status: string | null) => void;
  /**
   * Looks at an answer before the player sees it, with the tools that were
   * used. What it returns is told to the model, which then tries again, once.
   */
  review?: (answer: string, used: string[]) => string | null;
}

/** Enough to search, read two pages and look something up. */
const MAX_ROUNDS = 6;

export function toolSchema(tool: Tool): unknown {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.schema ?? { type: 'object', properties: tool.parameters, required: Object.keys(tool.parameters) },
    },
  };
}

/**
 * Small models sometimes write a call into their answer: `search: {...}` or
 * `search({...})`. It is meant, so it counts.
 */
export function callInText(content: string, tools: Tool[]): ToolCall | null {
  for (const { name } of tools) {
    const start = content.search(new RegExp(`\\b${name}\\b["'\x60]?\\s*[:(]?\\s*\\{`));
    if (start < 0) continue;
    const json = content.slice(content.indexOf('{', start));
    for (let end = json.indexOf('}'); end >= 0; end = json.indexOf('}', end + 1)) {
      try {
        const args = JSON.stringify(JSON.parse(json.slice(0, end + 1)));
        return { id: `text_${start}`, type: 'function', function: { name, arguments: args } };
      } catch {
        // Not the last bracket yet.
      }
    }
  }
  return null;
}

const sizeOf = (message: ModelMessage) => estimateTokens((message.content ?? '') + JSON.stringify(message.tool_calls ?? ''));

/**
 * Lets the model use tools until it answers. Tool results share what is left
 * of the context; older ones are dropped when a new one needs the space. A
 * failing tool is reported to the model, which can try something else.
 */
export async function runLoop({ messages, tools, contextTokens, answerTokens, ask, onStatus, review }: LoopOptions): Promise<string> {
  const conversation = [...messages];
  const schemas = tools.map(toolSchema);
  const fixed = estimateTokens(JSON.stringify(schemas)) + answerTokens;
  const done = new Map<string, number>();
  const usedTools: string[] = [];
  let reviewed = false;
  const used = () => fixed + conversation.reduce((sum, message) => sum + sizeOf(message), 0);

  try {
    for (let round = 0; ; round++) {
      const mayUseTools = round < MAX_ROUNDS && tools.length > 0;
      onStatus(null);
      const reply = await ask(conversation, mayUseTools ? schemas : [], answerTokens);
      const written = mayUseTools && !reply.tool_calls?.length ? callInText(reply.content ?? '', tools) : null;
      const calls = mayUseTools ? (written ? [written] : (reply.tool_calls ?? [])) : [];
      if (calls.length === 0) {
        const answer = (reply.content ?? '').trim();
        if (!answer) throw new Error('The model gave no answer. Try again, or rephrase.');
        const correction = mayUseTools && !reviewed ? review?.(answer, usedTools) : null;
        if (correction) {
          reviewed = true;
          conversation.push({ role: 'assistant', content: answer }, { role: 'user', content: correction });
          continue;
        }
        return answer;
      }
      conversation.push({ role: 'assistant', content: written ? '' : (reply.content ?? ''), tool_calls: calls });
      for (const call of calls) {
        const content = await runCall(call);
        conversation.push({ role: 'tool', tool_call_id: call.id, content });
      }
    }
  } finally {
    onStatus(null);
  }

  async function runCall(call: ToolCall): Promise<string> {
    const tool = tools.find((t) => t.name === call.function.name);
    if (!tool) return `There is no tool called ${call.function.name}.`;
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
    } catch {
      return 'The arguments were not valid JSON.';
    }
    const key = `${tool.name} ${JSON.stringify(args)}`;
    const times = done.get(key) ?? 0;
    done.set(key, times + 1);
    if (times > 0) return 'You already did exactly this. Use the earlier result, or answer now.';

    makeRoom();
    const maxChars = Math.max(400, charsFor((contextTokens - used()) * 0.8));
    onStatus(tool.status(args));
    usedTools.push(tool.name);
    try {
      const result = await tool.run(args, { maxChars });
      return result.length > maxChars ? `${result.slice(0, maxChars)}...` : result;
    } catch (err) {
      return `That didn't work: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  /** Forgets old tool results until a quarter of the context is free. */
  function makeRoom(): void {
    const FORGOTTEN = '(left out to save space)';
    while (contextTokens - used() < contextTokens / 4) {
      const oldest = conversation.find((m) => m.role === 'tool' && m.content !== FORGOTTEN);
      if (!oldest) return;
      conversation[conversation.indexOf(oldest)] = { ...oldest, content: FORGOTTEN };
    }
  }
}
