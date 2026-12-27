import { genderNote } from '../gender';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import type { CompanionPersona } from '../../core/types/companion';
import { LANGUAGE_NAMES } from '../../core/types/subject';
import type { MurmurAmount } from '../../core/types/voice';
import { isQuestion } from '../autoTalk';
import { canVoice, canWrite } from '../barScript';
import { recordAsset } from '../generation/assets';
import type { GenerationTask, Producer } from '../generation/queue';
import { waitForQuiet } from '../generation/quiet';
import { askModel } from '../harness/model';
import { isHeadmasterChat } from '../headmasterChats';
import { parseModelJson } from '../modelJson';
import { resolvePersona } from '../personaResolver';
import { spokenLines } from './player';
import { voiceForPersona } from './voices';
import { inLanguage, mostlyInLanguage } from '../immersion';

/**
 * Her murmurs: the "mhm", "うん" or "I see" of someone listening, in a spoken
 * conversation (or after hold-to-talk).
 *
 * - While the player talks, at a pause between phrases (the `pause` hearing
 *   event): only with headphones, since without them the microphone would
 *   hear her over the player.
 * - Right after they finish, while their words are written down and her
 *   answer is written: fills the silence of the wait.
 *
 * Each companion writes her own, in her personality and in the subject's
 * language, once (`murmurs:<characterId>:<language>`); each is voiced ahead
 * (`murmurvoice:...`), so it plays at once. Which kind fits is chosen from
 * what is known without the player's words: how long they have talked, and
 * whether they are answering her question.
 */

export type MurmurKind = 'listening' | 'agreeing' | 'interested' | 'thinking';
export const MURMUR_KINDS: MurmurKind[] = ['listening', 'agreeing', 'interested', 'thinking'];
export type MurmurMoment = 'during' | 'after';

/** When each kind is said, for the writer. */
const WHEN: Record<MurmurKind, string> = {
  listening: 'while they are still talking, to show you follow (like "mhm", "uh-huh")',
  agreeing: 'they have talked a while and you go along with it (like "yeah, yeah", "right")',
  interested: 'they just finished telling you something (like "oh?", "huh, really")',
  thinking: 'they just answered your question and you think it over before replying (like "hmm", "let me see")',
};
const PER_KIND = 3;
/** Written and voiced again when this changes. */
const VERSION = 1;

/** Never two murmurs closer than this: a listener who hums at every breath sounds like a machine. */
const GAP_MS = 2500;
/** Less speech than this before a pause: too early for a "mhm". */
const DURING_AFTER_MS = 1500;
/** A "yes" or a "no" needs no "hmm". */
const AFTER_AT_LEAST_MS = 800;
/** Of the moments that allow one, how many get a murmur. */
const CHANCE: Record<Exclude<MurmurAmount, 'off'>, Record<MurmurMoment, number>> = {
  sparing: { during: 0.3, after: 0.5 },
  normal: { during: 0.55, after: 0.8 },
  lively: { during: 0.8, after: 1 },
};

export interface MurmurMomentInfo {
  moment: MurmurMoment;
  /** How much the player has said in this utterance. */
  spokenMs: number;
  /** Her last line, the last in the chat, asked the player something. */
  answeringHer: boolean;
  /** Since her last murmur. */
  sinceLastMs: number;
  /** 0 to 1. */
  random: number;
}

/** The kind of murmur for this moment, or null for none. Pure. */
export function murmurKind(now: MurmurMomentInfo, amount: MurmurAmount): MurmurKind | null {
  if (amount === 'off' || now.sinceLastMs < GAP_MS) return null;
  if (now.moment === 'during') {
    if (now.spokenMs < DURING_AFTER_MS || now.random >= CHANCE[amount].during) return null;
    return now.spokenMs >= 5000 ? 'agreeing' : 'listening';
  }
  if (now.spokenMs < AFTER_AT_LEAST_MS || now.random >= CHANCE[amount].after) return null;
  if (now.answeringHer) return 'thinking';
  return now.spokenMs >= 4000 ? 'interested' : 'agreeing';
}

/** Which of `count` lines, not the one said last time if there is another. Pure. */
export function pickLine(count: number, last: number | undefined, random: number): number {
  if (count <= 1) return 0;
  const others = [...Array(count).keys()].filter((i) => i !== last);
  return others[Math.min(others.length - 1, Math.floor(random * others.length))];
}

// ---------------------------------------------------------------------------
// Her murmurs, written and voiced ahead
// ---------------------------------------------------------------------------

type Lines = Record<MurmurKind, string[]>;

interface Voiced {
  v: number;
  text: string;
  path: string;
}

/** Murmurs are per language: the subject's, or English for the others. */
const languageOf = (subjectLanguage: string) => subjectLanguage || 'en';
const linesKey = (characterId: string, language: string) => `murmurs:${characterId}:${language}`;
const voiceKey = (characterId: string, language: string, kind: MurmurKind, i: number) => `murmurvoice:${characterId}:${language}:${kind}.${i}`;

function readJson<T>(value: string | undefined): T | null {
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

/** Her murmurs in a language, or null if not written yet. */
export function murmursOf(characterId: string, language: string): Lines | null {
  const saved = readJson<{ v: number; lines: Lines }>(useBoundStore.getState().generatedAssets[linesKey(characterId, language)]);
  return saved?.v === VERSION ? saved.lines : null;
}

/** The voiced files of one kind: only those voiced for the text as it is now. */
function voicedOf(characterId: string, language: string, kind: MurmurKind): string[] {
  const { generatedAssets } = useBoundStore.getState();
  const lines = murmursOf(characterId, language)?.[kind] ?? [];
  return lines.flatMap((text, i) => {
    const voiced = readJson<Voiced>(generatedAssets[voiceKey(characterId, language, kind, i)]);
    return voiced?.v === VERSION && voiced.text === text ? [voiced.path] : [];
  });
}

/** The instructions for writing her murmurs. Pure. */
export function murmurPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'speechStyle'>, language: string): string {
  const name = LANGUAGE_NAMES[language] ?? language;
  const script = language === 'ja' ? ' (aizuchi like うん, へえ, なるほど, in kana or kanji, never in Latin letters)' : language === 'en' ? '' : `, written in its own script`;
  return `${persona.displayName} is listening to the player talk, face to face. Write the small sounds and words she makes as a listener, the way she would say them: in her personality and manner, not the generic ones.
Her personality: ${persona.personality}
How she speaks: ${persona.speechStyle}
Language: ${name}${script}.

Each one: 1 to 3 words, said softly in passing. Never a question they must answer, never a sentence. ${PER_KIND} different ones for each moment:
${MURMUR_KINDS.map((kind) => `- ${kind}: ${WHEN[kind]}`).join('\n')}

Reply with only JSON: {${MURMUR_KINDS.map((kind) => `"${kind}": [${Array(PER_KIND).fill('""').join(', ')}]`).join(', ')}}`;
}

/**
 * Her murmurs, cleaned: short, different, at most PER_KIND a kind, in the
 * language (`language`: for one with a script of its own, those not in it
 * are dropped); null if a kind has none. Pure.
 */
export function cleanMurmurs(draft: unknown, language = 'en'): Lines | null {
  if (!draft || typeof draft !== 'object') return null;
  const lines = {} as Lines;
  for (const kind of MURMUR_KINDS) {
    const given = (draft as Record<string, unknown>)[kind];
    const said = (Array.isArray(given) ? given : [])
      .filter((line): line is string => typeof line === 'string')
      .map((line) => line.replace(/\s+/g, ' ').trim().replace(/^["“「]|["”」]$/g, '').trim())
      .filter((line) => line && line.length <= 24 && line.split(' ').length <= 4 && inLanguage(line, language));
    lines[kind] = [...new Set(said)].slice(0, PER_KIND);
    if (lines[kind].length === 0) return null;
  }
  return lines;
}

/** Whether her murmurs in a language are mostly not in it (a model that slipped into English). Pure. */
export function murmursOutdated(lines: Lines, language: string): boolean {
  return !mostlyInLanguage(Object.values(lines).flat(), language);
}

async function writeMurmurs(persona: CompanionPersona, language: string): Promise<void> {
  await waitForQuiet();
  const reply = await askModel([{ role: 'system', content: murmurPrompt(persona, language) + genderNote(persona) }, { role: 'user', content: 'Write them now, as JSON only.' }], [], 600);
  const lines = cleanMurmurs(parseModelJson(reply.content ?? ''), language);
  if (!lines) throw new Error('The model wrote too few of her murmurs');
  await recordAsset(linesKey(persona.characterId, language), JSON.stringify({ v: VERSION, lines }));
}

async function voiceMurmur(persona: CompanionPersona, language: string, kind: MurmurKind, i: number): Promise<void> {
  const text = murmursOf(persona.characterId, language)?.[kind]?.[i];
  if (!text) return;
  await waitForQuiet();
  const lines = spokenLines(text, voiceForPersona(persona), language === 'en' ? '' : language, 'Softly, in passing, while listening.');
  const [path] = await invoke<[string, number]>('render_speech_file', { lines });
  await recordAsset(voiceKey(persona.characterId, language, kind, i), JSON.stringify({ v: VERSION, text, path } satisfies Voiced));
}

/** The companions the player talks with, and in which languages: from their chats. */
function talkedWith(): { persona: CompanionPersona; language: string }[] {
  const { conversations, companions, subjects, proceduralCharacters } = useBoundStore.getState();
  const found = new Map<string, { persona: CompanionPersona; language: string }>();
  for (const [id, messages] of Object.entries(conversations)) {
    if (isHeadmasterChat(id) || messages.length === 0) continue;
    const [subjectId, instanceId] = id.split(':');
    const persona = resolvePersona(companions[instanceId]?.characterId ?? '', proceduralCharacters);
    const subject = subjects.find((s) => s.id === subjectId);
    if (!persona || !subject) continue;
    const language = languageOf(subject.language);
    found.set(`${persona.characterId}:${language}`, { persona, language });
  }
  return [...found.values()];
}

export const murmurVoices: Producer = {
  group: 'Murmurs while listening',
  available: () => (useBoundStore.getState().settings.voice.murmurs ?? 'normal') !== 'off' && (canWrite() || canVoice()),
  missing: () => {
    if ((useBoundStore.getState().settings.voice.murmurs ?? 'normal') === 'off') return [];
    const { generatedAssets } = useBoundStore.getState();
    const tasks: GenerationTask[] = [];
    for (const { persona, language } of talkedWith()) {
      const lines = murmursOf(persona.characterId, language);
      // Written in English where the language was asked for: written again, and not voiced meanwhile (those voiced are said).
      const outdated = lines !== null && murmursOutdated(lines, language);
      if (!lines || outdated) {
        // Her voice waits for her own words.
        if (canWrite()) tasks.push({ key: linesKey(persona.characterId, language), label: `${persona.displayName}'s murmurs (${language})`, run: () => writeMurmurs(persona, language) });
        continue;
      }
      if (!canVoice()) continue;
      for (const kind of MURMUR_KINDS) {
        lines[kind].forEach((text, i) => {
          const key = voiceKey(persona.characterId, language, kind, i);
          const voiced = readJson<Voiced>(generatedAssets[key]);
          if (voiced?.v === VERSION && voiced.text === text) return;
          tasks.push({ key, label: `${persona.displayName}: "${text}"`, run: () => voiceMurmur(persona, language, kind, i) });
        });
      }
    }
    return tasks;
  },
};

// ---------------------------------------------------------------------------
// Saying one
// ---------------------------------------------------------------------------

/** What `speaking` holds while she murmurs in a chat: her lips move with it (ChatPanel). */
export const murmurId = (conversation: string) => `murmur:${conversation}`;

let lastAt = 0;
/** The line said last, per character and kind, so that the next is another. */
const lastLine = new Map<string, number>();

/**
 * A murmur, if this moment calls for one. `during`: the player paused between
 * phrases; `after`: they finished, and their words are being written down.
 * Returns when it has been said, or at once.
 */
export async function murmur(conversation: string, moment: MurmurMoment, spokenMs: number): Promise<void> {
  const store = useBoundStore.getState();
  const { murmurs: amount = 'normal', headphones, volume, speed } = store.settings.voice;
  // The headmaster doesn't hum along. And without headphones, the microphone would hear her over the player.
  if (isHeadmasterChat(conversation) || (moment === 'during' && !headphones) || store.speaking) return;
  const [subjectId, instanceId] = conversation.split(':');
  const characterId = store.companions[instanceId]?.characterId;
  const subject = store.subjects.find((s) => s.id === subjectId);
  if (!characterId || !subject) return;

  const last = store.conversations[conversation]?.at(-1);
  const kind = murmurKind(
    { moment, spokenMs, answeringHer: last?.sender === 'companion' && isQuestion(last.text), sinceLastMs: Date.now() - lastAt, random: Math.random() },
    amount,
  );
  if (!kind) return;
  const files = voicedOf(characterId, languageOf(subject.language), kind);
  if (files.length === 0) return;
  const turnKey = `${characterId}:${kind}`;
  const index = pickLine(files.length, lastLine.get(turnKey), Math.random());
  lastLine.set(turnKey, index);
  lastAt = Date.now();

  const id = murmurId(conversation);
  store.setSpeaking({ id, state: 'playing' });
  try {
    await invoke('play_murmur', { path: files[index], volume, speed: speed ?? 1 });
  } catch {
    // A murmur that can't be played is simply not said.
  } finally {
    // Her reply may have started speaking meanwhile: that one isn't ours to end.
    if (useBoundStore.getState().speaking?.id === id) useBoundStore.getState().setSpeaking(null);
  }
}
