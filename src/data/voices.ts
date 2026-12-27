import type { TeachingArchetype } from '../core/types/companion';
import type { Voice } from '../core/types/voice';

/** The speakers of Qwen3-TTS CustomVoice. Each speaks every language, best his or her own. */
export const SPEAKERS: { id: string; name: string; description: string }[] = [
  { id: 'ono_anna', name: 'Ono Anna', description: 'playful, light woman, native Japanese' },
  { id: 'serena', name: 'Serena', description: 'warm, gentle young woman, native Chinese' },
  { id: 'vivian', name: 'Vivian', description: 'bright, slightly edgy young woman, native Chinese' },
  { id: 'sohee', name: 'Sohee', description: 'warm, emotional woman, native Korean' },
  { id: 'uncle_fu', name: 'Uncle Fu', description: 'seasoned man, low and mellow, native Chinese' },
  { id: 'dylan', name: 'Dylan', description: 'youthful, clear man, native Chinese (Beijing)' },
  { id: 'eric', name: 'Eric', description: 'lively, slightly husky man, native Chinese (Chengdu)' },
  { id: 'ryan', name: 'Ryan', description: 'dynamic, rhythmic man, native English' },
  { id: 'aiden', name: 'Aiden', description: 'sunny, clear man, native English' },
];

export const HEADMASTER_VOICE = 'headmaster';

/** Who speaks how, unless the player chose otherwise. By character ID. Pace isn't part of it: it depends on the conversation (src/lib/voice/speech.ts). */
export const BUILT_IN_VOICES: Record<string, Voice> = {
  aoi_grammar: { speaker: 'serena', style: 'Calm, precise and quietly warm, like a kind teacher over tea.' },
  rin_slang: { speaker: 'ono_anna', style: 'Loud, cheeky and full of energy, like a big sister who is teasing.' },
  yui_kanji: { speaker: 'vivian', style: 'Cool and dry, a little low, with dramatic pauses, like a detective revealing a clue.' },
  sora_news: { speaker: 'sohee', style: 'Bright, clear and cheerful, like a popular presenter greeting the audience.' },
  [HEADMASTER_VOICE]: { speaker: 'uncle_fu', style: 'Warm and calm, with dry humour, like an old headmaster by the fire.' },
};

/** For companions from the Random banner. */
export const ARCHETYPE_VOICES: Record<TeachingArchetype, Voice> = {
  professor: { speaker: 'serena', style: 'Calm, precise and patient.' },
  big_sister: { speaker: 'ono_anna', style: 'Casual, affectionate and energetic.' },
  detective: { speaker: 'vivian', style: 'Cool and dry, with dramatic pauses.' },
  idol: { speaker: 'sohee', style: 'Bright and cheerful, like on a stage.' },
  historian: { speaker: 'serena', style: 'Soft, like someone telling an old story.' },
};

/** The same kinds, for men. */
export const MALE_ARCHETYPE_VOICES: Record<TeachingArchetype, Voice> = {
  professor: { speaker: 'aiden', style: 'Calm, precise and patient.' },
  big_sister: { speaker: 'eric', style: 'Casual, warm and energetic, like a big brother.' },
  detective: { speaker: 'dylan', style: 'Cool, low and dry, with dramatic pauses.' },
  idol: { speaker: 'aiden', style: 'Bright and charming, like on a stage.' },
  historian: { speaker: 'dylan', style: 'Soft and unhurried, like someone telling an old story.' },
};

/** For flashcards, where pronunciation is what counts. */
const NATIVE_SPEAKERS: Record<string, string> = { ja: 'ono_anna', zh: 'serena', ko: 'sohee' };
export function cardVoice(language: string): Voice {
  return { speaker: NATIVE_SPEAKERS[language] ?? 'ryan', style: 'Clearly and naturally.' };
}
