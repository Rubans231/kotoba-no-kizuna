import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { followEvent } from '../backendEvents';
import { isHeadmasterChat } from '../headmasterChats';
import type { HearingEvent, ListenMode } from '../../core/types/hearing';
import { interruptNote, sendDraft } from '../chat';
import { notify } from '../notify';
import { micLevel } from './levels';
import { murmur } from './murmurs';
import { stopSpeaking } from './player';

/** Where what is heard goes. Kept after listening ends: the last words may still be written down. */
let target: { conversationId: string; mode: ListenMode } | null = null;

/** Call once at startup. */
export function followHearing(): Promise<void> {
  return followEvent<HearingEvent>('hearing', handle);
}

export async function startListening(conversationId: string, mode: ListenMode): Promise<void> {
  const { setListening, settings, subjects } = useBoundStore.getState();
  // What the player speaks besides English: the language of the lesson.
  const subjectId = isHeadmasterChat(conversationId) ? null : conversationId.split(':')[0];
  const lessonLanguage = subjects.find((s) => s.id === subjectId)?.language ?? '';
  // The microphone would hear it.
  stopSpeaking();
  target = { conversationId, mode };
  micLevel.set(0);
  setListening({ conversationId, mode, state: 'listening' });
  try {
    await invoke('start_listening', { mode, language: settings.voice.inputLanguage, lessonLanguage, headphones: settings.voice.headphones });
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
      micLevel.set(event.level);
      break;
    case 'speaking':
      store.setListeningState('hearing');
      // Speaking cuts in, as typing does: she stops writing what she'd say to the silence.
      if (store.listening) interruptNote(store.listening.conversationId);
      break;
    case 'pause':
      // "Mhm": she is listening. (Only with headphones: murmur decides.)
      if (store.listening?.mode === 'conversation') void murmur(store.listening.conversationId, 'during', event.spokenMs);
      break;
    case 'interrupted':
      // The backend has stopped her voice already; this drops the rest of what she was going to say.
      stopSpeaking();
      break;
    case 'transcribing':
      store.setListeningState('transcribing');
      // "I see...", while their words are written down and her answer is written.
      if (store.listening) void murmur(store.listening.conversationId, 'after', event.spokenMs);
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
  setDraft(conversationId, before ? `${before} ${text}` : text, true);
  if (mode === 'conversation' && !activity[conversationId]?.busy) void sendDraft(conversationId, { lookUp: false });
}
