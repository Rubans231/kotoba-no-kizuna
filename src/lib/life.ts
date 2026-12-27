import { genderNote } from './gender';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { ChatMessage } from '../core/types/chat';
import { getCurrentActivity } from './companionStatus';
import { askModel } from './harness/model';
import { parseModelJson } from './modelJson';
import { resolvePersona } from './personaResolver';
import { recordAsset } from './generation/assets';
import { waitForQuiet } from './generation/quiet';
import type { Producer } from './generation/queue';
import { READ_ALOUD, languageName, levelWords, toSaid } from './immersion';

/**
 * Companions live while the player is away: each has a diary, a few lines a
 * day of what she did (written in the background, one day at a time, each
 * following on from the last), and a storyline of her own that moves along
 * with it. In chat she knows what time it is, how long it has been since
 * you talked, and what she has been up to meanwhile.
 *
 * In a language subject (the active one) she writes her diary in the
 * language, at the learner's level, with its reading and meaning; her
 * storyline stays in English, for the prompts.
 */

export interface DiaryEntry {
  day: string;
  /** What she did, a few sentences, in the first person: in the language learned when she wrote it. */
  text: string;
  /** That language ('' or none: English). */
  language?: string;
  /** How it is read (Japanese, Chinese), and what it means in English. */
  reading?: string;
  meaning?: string;
  /** Her own ongoing story as it stands after this day. */
  arc: string;
}

const diaryKey = (characterId: string, day: string) => `diary:${characterId}:${day}`;
export const dayOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function diaryOf(characterId: string): DiaryEntry[] {
  return Object.entries(useBoundStore.getState().generatedAssets)
    .filter(([key]) => key.startsWith(`diary:${characterId}:`))
    .flatMap(([, value]) => {
      try {
        return [JSON.parse(value) as DiaryEntry];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** A gap in words a person would use. Pure. */
export function humanGap(ms: number): string {
  const minutes = ms / 60_000;
  if (minutes < 10) return 'a few minutes';
  if (minutes < 50) return `about ${Math.round(minutes / 10) * 10} minutes`;
  const hours = minutes / 60;
  if (hours < 1.5) return 'about an hour';
  if (hours < 20) return `about ${Math.round(hours)} hours`;
  const days = hours / 24;
  if (days < 1.5) return 'a day';
  if (days < 7) return `${Math.round(days)} days`;
  if (days < 14) return 'over a week';
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  return 'months';
}

/** When the player last said something to her, in any chat, before the message just sent. */
export function lastTalkedAt(conversations: Record<string, ChatMessage[]>, instanceId: string, before: string): Date | null {
  let last: string | null = null;
  for (const [id, messages] of Object.entries(conversations)) {
    if (id.split(':')[1] !== instanceId) continue;
    for (const m of messages) if (m.createdAt < before && (!last || m.createdAt > last)) last = m.createdAt;
  }
  return last ? new Date(last) : null;
}

/**
 * What she knows of time and of her own life, for the prompt. Pure, given the
 * diary: the time, the gap since they talked, what she did since (up to three
 * days), and her story as it stands.
 */
export function lifeBlock(persona: CompanionPersona, now: Date, last: Date | null, diary: DiaryEntry[]): string {
  const clock = now.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
  const lines = [`TIME AND YOUR OWN LIFE: it is ${clock} now. Right now you are: ${getCurrentActivity(persona.dailyRoutine, now)}`];
  const gap = last ? now.getTime() - last.getTime() : null;
  if (gap !== null && gap > 3 * 3_600_000) {
    lines.push(`You last talked with the player ${humanGap(gap)} ago.`);
    const since = diary.filter((d) => d.day >= dayOf(last!)).slice(-3);
    if (since.length) lines.push(`What you did since then: ${since.map((d) => `${d.day}: ${inEnglish(d)}`).join(' ')}`);
    lines.push(
      gap > 2 * 86_400_000
        ? 'It has been a while: greet them like a real person would, in your own way (you missed them, you are curious where they were, or a little sulky), and mention something from your days if it comes naturally. Once, not every turn.'
        : 'Greet them as someone picking up where you left off, and if it fits, mention something you did meanwhile. Once, not every turn.',
    );
  } else if (gap === null) lines.push('This is the first time you talk with the player.');
  const arc = diary.at(-1)?.arc;
  if (arc) lines.push(`Your own story lately (you have a life; bring it up now and then when it fits, like a friend would): ${arc}`);
  return `\n\n${lines.join('\n')}`;
}

/** A day of her diary in English, for the prompts: its meaning, or the entry if it was written in English. */
const inEnglish = (d: DiaryEntry) => d.meaning || d.text;

/** The language she writes her diary in now: the active subject's ('' for one that isn't a language). */
function diaryLanguage(): { language: string; level: string } {
  const { subjects, activeSubjectId } = useBoundStore.getState();
  const subject = subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];
  return { language: subject?.language ?? '', level: subject?.level ?? '' };
}

/** The instructions for a day of her diary: in the language learned, at the level, with reading and meaning; the storyline in English. Pure. */
export function diaryPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'dailyRoutine' | 'specialty'>, day: string, before: DiaryEntry[], subject: { language: string; level: string } = { language: '', level: '' }): string {
  const code = subject.language;
  const language = languageName(code);
  const reading = READ_ALOUD[code];
  const entry = code ? `"entry": "in ${language}",${reading ? ' "entry_reading": "...",' : ''} "entry_meaning": "in English",` : '"entry": "...",';
  return `You are ${persona.displayName}. Personality: ${persona.personality} Your usual day: morning ${persona.dailyRoutine.morning}; afternoon ${persona.dailyRoutine.afternoon}; evening ${persona.dailyRoutine.evening}; late night ${persona.dailyRoutine.lateNight}. You care about: ${persona.specialty}.
${before.length ? `Your diary lately: ${before.map((d) => `${d.day}: ${inEnglish(d)}`).join(' ')}\nYour story as it stands: ${before.at(-1)!.arc}` : 'Start a small storyline of your own: a goal, a project, a worry, a friend, something you look forward to.'}
Write your diary for ${day}: 2 or 3 sentences, first person, past tense, small concrete things that happened, following on from before (a storyline moves a little each day, with ups and downs; now and then something new happens). Not about the player.
${code ? `The player reads it to learn ${language}: "entry" is in ${language}, in its own script${code === 'ja' ? ' (never romaji)' : ''}, never in English, ${levelWords(subject.level)}.${reading ? ` "entry_reading": ${reading}.` : ''} "entry_meaning": what it means, in natural English. "arc" is in English.\n` : ''}Reply with only JSON: {${entry} "arc": "your own ongoing story now, 1 or 2 sentences"}`;
}

async function writeDay(persona: CompanionPersona, day: string): Promise<void> {
  await waitForQuiet();
  const before = diaryOf(persona.characterId).filter((d) => d.day < day).slice(-2);
  const subject = diaryLanguage();
  const reply = await askModel([{ role: 'system', content: diaryPrompt(persona, day, before, subject) + genderNote(persona) }, { role: 'user', content: 'Write it.' }], [], subject.language ? 900 : 400);
  const written = parseModelJson<{ entry?: string; entry_reading?: string; entry_meaning?: string; arc?: string }>(reply.content ?? '');
  const said = toSaid({ say: written.entry, reading: written.entry_reading, meaning: written.entry_meaning }, subject.language, 500);
  if (!said) throw new Error(subject.language ? `The diary came back empty, or not in ${languageName(subject.language)}` : 'The diary came back empty');
  const entry: DiaryEntry = {
    day,
    text: said.say,
    ...(subject.language && { language: subject.language, ...(said.reading && { reading: said.reading }), ...(said.meaning && { meaning: said.meaning }) }),
    arc: (written.arc ?? before.at(-1)?.arc ?? '').trim().slice(0, 300),
  };
  await recordAsset(diaryKey(persona.characterId, day), JSON.stringify(entry));
}

/** Whether today's entry is to be written again: in another language than the one learned now. Pure. */
export function diaryOutdated(entry: Pick<DiaryEntry, 'language'> | undefined, language: string): boolean {
  return Boolean(entry) && (entry!.language ?? '') !== language;
}

/** The days to write: today, and the ones missed since the last entry, three at most. Pure. */
export function daysToWrite(written: string[], today: Date): string[] {
  const days: string[] = [];
  for (let back = 2; back >= 0; back--) {
    const day = dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back));
    // Not before her diary began, except its first day: today.
    if (!written.includes(day) && (written.length > 0 ? day > written[written.length - 1] : back === 0)) days.push(day);
  }
  return days;
}

export const diaries: Producer = {
  group: 'Their days',
  available: () => {
    const llm = useBoundStore.getState().engines.llm;
    return Boolean(llm && (!llm.problem || llm.state === 'external'));
  },
  missing: () => {
    const { companions, proceduralCharacters } = useBoundStore.getState();
    const ids = [...new Set(Object.values(companions).map((c) => c.characterId))];
    return ids.flatMap((id) => {
      const persona = resolvePersona(id, proceduralCharacters);
      if (!persona) return [];
      const diary = diaryOf(id);
      const days = daysToWrite(diary.map((d) => d.day), new Date());
      // Today's, written in another language than the one learned now: written again (the old one stays until then).
      const today = dayOf(new Date());
      if (!days.includes(today) && diaryOutdated(diary.find((d) => d.day === today), diaryLanguage().language)) days.push(today);
      return days.map((day) => ({ key: diaryKey(id, day), label: `${persona.displayName}'s day`, run: () => writeDay(persona, day) }));
    });
  },
};
