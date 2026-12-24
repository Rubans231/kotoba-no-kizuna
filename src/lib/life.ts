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

/**
 * Companions live while the player is away: each has a diary, a few lines a
 * day of what she did (written in the background, one day at a time, each
 * following on from the last), and a storyline of her own that moves along
 * with it. In chat she knows what time it is, how long it has been since
 * you talked, and what she has been up to meanwhile.
 */

export interface DiaryEntry {
  day: string;
  /** What she did, a few sentences, in the first person. */
  text: string;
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
    if (since.length) lines.push(`What you did since then: ${since.map((d) => `${d.day}: ${d.text}`).join(' ')}`);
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

async function writeDay(persona: CompanionPersona, day: string): Promise<void> {
  await waitForQuiet();
  const before = diaryOf(persona.characterId).slice(-2);
  const prompt = `You are ${persona.displayName}. Personality: ${persona.personality} Your usual day: morning ${persona.dailyRoutine.morning}; afternoon ${persona.dailyRoutine.afternoon}; evening ${persona.dailyRoutine.evening}; late night ${persona.dailyRoutine.lateNight}. You care about: ${persona.specialty}.
${before.length ? `Your diary lately: ${before.map((d) => `${d.day}: ${d.text}`).join(' ')}\nYour story as it stands: ${before.at(-1)!.arc}` : 'Start a small storyline of your own: a goal, a project, a worry, a friend, something you look forward to.'}
Write your diary for ${day}: 2 or 3 sentences, first person, past tense, small concrete things that happened, following on from before (a storyline moves a little each day, with ups and downs; now and then something new happens). Not about the player.
Reply with only JSON: {"entry": "...", "arc": "your own ongoing story now, 1 or 2 sentences"}`;
  const reply = await askModel([{ role: 'system', content: prompt }, { role: 'user', content: 'Write it.' }], [], 400);
  const written = parseModelJson<{ entry?: string; arc?: string }>(reply.content ?? '');
  const text = (written.entry ?? '').trim().slice(0, 500);
  if (!text) throw new Error('The diary came back empty');
  const entry: DiaryEntry = { day, text, arc: (written.arc ?? before.at(-1)?.arc ?? '').trim().slice(0, 300) };
  await recordAsset(diaryKey(persona.characterId, day), JSON.stringify(entry));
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
      const written = diaryOf(id).map((d) => d.day);
      return daysToWrite(written, new Date()).map((day) => ({ key: diaryKey(id, day), label: `${persona.displayName}'s day`, run: () => writeDay(persona, day) }));
    });
  },
};
