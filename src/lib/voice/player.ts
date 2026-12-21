import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import type { SpokenLine, Voice } from '../../core/types/voice';
import { followEvent } from '../backendEvents';
import { notify } from '../notify';
import { directions, splitForSpeech, spokenLanguage } from './speech';

/** Fixed, so that a character sounds the same every time. */
const SEED = 20;

/** Goes up whenever something else is to be spoken, or nothing. */
let turn = 0;

const prepare = (line: SpokenLine) => invoke<void>('prepare_speech', { line });

export interface Speech {
  /** Of what is spoken, for the button that stops it. */
  id: string;
  text: string;
  voice: Voice;
  /** The subject's, e.g. "ja"; empty if it isn't a language. */
  language: string;
  /** How this text in particular is said. */
  delivery?: string;
}

/** The lines a text is spoken in: one language for all of it, one voice, the parts of splitForSpeech. */
export function spokenLines(text: string, voice: Voice, language: string, delivery = ''): SpokenLine[] {
  // One language for the whole text: switching it between parts makes the voice sound like another person.
  const spoken = spokenLanguage(text, language);
  return splitForSpeech(text).map(
    (part): SpokenLine => ({ text: part, speaker: voice.speaker, language: spoken, delivery: directions(voice.style, delivery, language), seed: SEED }),
  );
}

/** Speaks a text, instead of what is being spoken now. */
export async function speak({ id, text, voice, language, delivery = '' }: Speech): Promise<void> {
  stopSpeaking();
  const mine = turn;
  const { setSpeaking } = useBoundStore.getState();
  const lines = spokenLines(text, voice, language, delivery);
  if (lines.length === 0) return;
  setSpeaking({ id, state: 'preparing' });
  try {
    // Lines are made ahead of the one playing, so that a slow one doesn't leave a gap.
    const ready: (Promise<void> | undefined)[] = [];
    const start = (i: number) => {
      if (i >= lines.length || ready[i]) return;
      ready[i] = prepare(lines[i]);
      // Reported when it is its turn.
      ready[i].catch(() => {});
    };
    start(0);
    start(1);
    for (const [i, line] of lines.entries()) {
      await ready[i];
      if (turn !== mine) return;
      start(i + 1);
      start(i + 2);
      setSpeaking({ id, state: 'playing' });
      await invoke('play_speech', { line, volume: useBoundStore.getState().settings.voice.volume });
      if (turn !== mine) return;
    }
    setSpeaking(null);
  } catch (err) {
    if (turn !== mine) return;
    setSpeaking(null);
    notify({ id: 'voice', kind: 'error', title: "Couldn't speak", text: err instanceof Error ? err.message : String(err) });
  }
}

/** Keeps the store's voiceLevel up to date. Call once at startup. */
export function followVoiceLevel(): Promise<void> {
  return followEvent<number>('voice-level', (level) => useBoundStore.getState().setVoiceLevel(level));
}

export function stopSpeaking(): void {
  turn++;
  if (!useBoundStore.getState().speaking) return;
  useBoundStore.getState().setSpeaking(null);
  void invoke('stop_speech');
}
