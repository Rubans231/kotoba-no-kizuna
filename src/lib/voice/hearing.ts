import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useBoundStore } from '../../store/useBoundStore';
import type { HearingEvent, ListenMode } from '../../core/types/hearing';
import { sendDraft } from '../chat';
import { notify } from '../notify';
import { stopSpeaking } from './player';

/** Where what is heard goes. Kept after listening ends: the last words may still be written down. */
let target: { conversationId: string; mode: ListenMode } | null = null;

/** Call once at startup. */
export async function followHearing(): Promise<void> {
  await listen<HearingEvent>('hearing', ({ payload }) => handle(payload));
}

export async function startListening(conversationId: string, mode: ListenMode): Promise<void> {
  const { setListening, settings } = useBoundStore.getState();
  // The microphone would hear it.
  stopSpeaking();
  target = { conversationId, mode };
  setListening({ conversationId, mode, state: 'listening' });
  try {
    await invoke('start_listening', { mode, language: settings.voice.inputLanguage });
  } catch (err) {
    setListening(null);
    notify({ id: 'hearing', kind: 'error', title: "Couldn't listen", text: err instanceof Error ? err.message : String(err) });
  }
}

/** Hold to talk: writes down what was said. Conversation: ends it. */
export function finishListening(): void {
  const { listening, setListening, setListeningState } = useBoundStore.getState();
  if (listening?.mode === 'hold') setListeningState('transcribing');
  else setListening(null);
  void invoke('finish_listening');
}

export function cancelListening(): void {
  target = null;
  useBoundStore.getState().setListening(null);
  void invoke('cancel_listening');
}

function handle(event: HearingEvent): void {
  const store = useBoundStore.getState();
  const holding = store.listening?.mode === 'hold';
  switch (event.kind) {
    case 'level':
      store.setMicLevel(event.level);
      break;
    case 'speaking':
      store.setListeningState('hearing');
      break;
    case 'transcribing':
      store.setListeningState('transcribing');
      break;
    case 'nothing':
      if (holding) {
        store.setListening(null);
        notify({ id: 'hearing', kind: 'message', title: "Didn't hear anything", text: 'Speak a little louder, or closer to the microphone.' });
      } else store.setListeningState('listening');
      break;
    case 'heard':
      if (holding) store.setListening(null);
      else store.setListeningState('listening');
      write(event.text);
      break;
    case 'error':
      if (holding) store.setListening(null);
      else store.setListeningState('listening');
      notify({ id: 'hearing', kind: 'error', title: "Couldn't understand that", text: event.message });
      break;
    case 'ended':
      // Hold to talk ends before the words are written down.
      if (store.listening?.state !== 'transcribing') store.setListening(null);
      if (event.problem) notify({ id: 'hearing', kind: 'error', title: 'Stopped listening', text: event.problem });
      break;
  }
}

/** Into the draft. In a conversation it is sent, or once the reply being written is done. */
function write(text: string): void {
  if (!text || !target) return;
  const { drafts, setDraft, activity } = useBoundStore.getState();
  const { conversationId, mode } = target;
  const before = (drafts[conversationId] ?? '').trim();
  setDraft(conversationId, before ? `${before} ${text}` : text);
  if (mode === 'conversation' && !activity[conversationId]?.busy) void sendDraft(conversationId, { lookUp: false });
}
