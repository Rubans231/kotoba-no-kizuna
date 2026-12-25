import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import type { SpokenLine, Voice } from '../../core/types/voice';
import { followEvent } from '../backendEvents';
import { notify } from '../notify';
import { voiceLevel } from './levels';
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
  // Her manner stays the same; the line's feeling is a few words after it. Long, changing directions make the model change the voice itself.
  const feeling = useBoundStore.getState().settings.voice.feelings === false ? '' : briefFeeling(delivery);
  return splitForSpeech(text).map(
    (part): SpokenLine => ({ text: part, speaker: voice.speaker, language: spoken, delivery: directions(voice.style, feeling, language), seed: SEED }),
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
    // The first part ready (and the second on its way), then the whole text plays in one go:
    // the backend makes each next part while one plays, with no pause between them.
    const first = prepare(lines[0]);
    if (lines[1]) prepare(lines[1]).catch(() => {});
    await first;
    if (turn !== mine) return;
    setSpeaking({ id, state: 'playing' });
    const { volume, speed } = useBoundStore.getState().settings.voice;
    await invoke('speak_lines', { lines, volume, speed: speed ?? 1 });
    if (turn !== mine) return;
    setSpeaking(null);
  } catch (err) {
    if (turn !== mine) return;
    setSpeaking(null);
    notify({ id: 'voice', kind: 'error', title: "Couldn't speak", text: err instanceof Error ? err.message : String(err) });
  }
}

/** Keeps voiceLevel (./levels) up to date. Call once at startup. */
export function followVoiceLevel(): Promise<void> {
  return followEvent<number>('voice-level', (level) => voiceLevel.set(level));
}

export function stopSpeaking(): void {
  turn++;
  if (!useBoundStore.getState().speaking) return;
  useBoundStore.getState().setSpeaking(null);
  void invoke('stop_speech');
}

/** A feeling in a few words: its first sentence, whole comma-parts of it up to six words. Pure. */
export function briefFeeling(delivery: string): string {
  const first = delivery.split(/[.;:!?]/)[0].trim().replace(/^sounding\s+/i, '');
  const parts: string[] = [];
  let words = 0;
  for (const part of first.split(',').map((p) => p.trim()).filter(Boolean)) {
    const count = part.split(/\s+/).length;
    if (parts.length && words + count > 6) break;
    parts.push(count > 6 ? part.split(/\s+/).slice(0, 6).join(' ') : part);
    words += count;
  }
  return parts.length ? `Feeling: ${parts.join(', ')}.` : '';
}
