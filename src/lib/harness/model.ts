import { invoke } from '@tauri-apps/api/core';
import { DEFAULT_CONTEXT } from './budget';
import type { ModelMessage } from './loop';

/**
 * What the server said a request may take, when it refused one as too long.
 * llama-server with several parallel slots splits its context between them
 * ("-c 16384" with 4 slots gives each 4096), and what it reports as its
 * context isn't always what one request gets: the refusal is the truth.
 */
let learned: number | null = null;

/** The limit in a refusal such as "request (12435 tokens) exceeds the available context size (4096 tokens)". Pure. */
export function contextFromError(error: unknown): number | null {
  const match = /available context size \((\d+) tokens?\)/i.exec(error instanceof Error ? error.message : String(error));
  return match ? Number(match[1]) : null;
}

/** The context of the loaded model, in tokens. Asked each time: the player may restart the server with another. */
export async function contextTokens(): Promise<number> {
  const tokens = await invoke<number | null>('model_context_size').catch(() => null);
  const reported = tokens && tokens > 0 ? tokens : DEFAULT_CONTEXT;
  return learned ? Math.min(learned, reported) : reported;
}

/**
 * Runs a request that sizes itself to the context (history, references);
 * if the server refuses it as too long, learns the real limit and runs it
 * once more, which then fits.
 */
export async function fittingContext<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (err) {
    const limit = contextFromError(err);
    if (!limit || (learned !== null && learned <= limit)) throw err;
    learned = limit;
    return request();
  }
}

export function askModel(messages: ModelMessage[], tools: unknown[], maxTokens: number): Promise<ModelMessage> {
  return invoke<ModelMessage>('chat_with_tools', { messages, tools, maxTokens });
}
