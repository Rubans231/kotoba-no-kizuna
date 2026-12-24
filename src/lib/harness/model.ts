import { invoke } from '@tauri-apps/api/core';
import { DEFAULT_CONTEXT } from './budget';
import type { ModelMessage } from './loop';

/** The context of the loaded model, in tokens. Asked each time: the player may restart the server with another. */
export async function contextTokens(): Promise<number> {
  const tokens = await invoke<number | null>('model_context_size').catch(() => null);
  return tokens && tokens > 0 ? tokens : DEFAULT_CONTEXT;
}

export function askModel(messages: ModelMessage[], tools: unknown[], maxTokens: number): Promise<ModelMessage> {
  return invoke<ModelMessage>('chat_with_tools', { messages, tools, maxTokens });
}
