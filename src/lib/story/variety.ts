import type { Beat, Story } from './story';
import { NARRATOR } from './story';

/** Keeping stories apart from one another, and the lines in them: models repeat themselves. Pure. */

/** The one of these told about least, the earliest first: round and round, without the same twice. */
export function leastTold(themes: string[], told: (string | undefined)[], offset = 0): string {
  const turned = themes.map((_, i) => themes[(i + offset) % themes.length]);
  const times = (theme: string) => told.filter((t) => t === theme).length;
  return turned.reduce((best, theme) => (times(theme) < times(best) ? theme : best));
}

/** Words that say nothing of what a story is about. */
const COMMON = new Set('a an the of in on at to and or for with from by is are was it its this that how what when why who your you we she he her his they their our my story day learn learns learning reader japan japanese china chinese korea korean spain spanish france french germany german italy italian culture cultural language words word phrases phrase using use about'.split(' '));

const wordsOf = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !COMMON.has(w)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

type Told = Pick<Story, 'title' | 'titleMeaning' | 'lesson' | 'lessonMeaning' | 'takeaways'>;

/** What a story is about, in English, in a line. */
export const about = (story: Told) => [story.titleMeaning || story.title, story.lessonMeaning || story.lesson].filter(Boolean).join(': ');

/** The story told before that this one is too much like: its title, or most of what it teaches, is the same. */
export function alike<T extends Told>(story: Told, told: T[]): T | undefined {
  const title = wordsOf(story.titleMeaning || story.title);
  const fronts = new Set(story.takeaways.map((t) => t.front.trim()));
  return told.find((other) => {
    const theirs = wordsOf(other.titleMeaning || other.title);
    const same = shared(title, theirs);
    if (same >= 2 && same / Math.min(title.size, theirs.size) >= 0.5) return true;
    const cards = other.takeaways.filter((t) => fronts.has(t.front.trim())).length;
    return cards >= 2 && cards / Math.min(fronts.size, other.takeaways.length) >= 0.5;
  });
}

/** How a line opens before it gets going: "Hontō ni... ", "もう、". */
const OPENER = /^([\p{L}\p{M}\p{N}' -]{1,16}?)\s*(?:…+|\.{2,}|[、，,！!〜~—–]+)\s*/u;
/** What has to be left of a line for its opener to go. */
const LEFT = 3;

/**
 * Lines without the words their speaker keeps starting with: the first time
 * it is their manner, after that it grates. From the line, and from its
 * reading and meaning as they have their own.
 */
export function withoutTics(beats: Beat[], used = new Map<string, Set<string>>()): Beat[] {
  const cut = (who: string, field: string, text: string | undefined): string | undefined => {
    const opener = text && OPENER.exec(text);
    if (!text || !opener) return text;
    const key = `${who}:${field}`;
    const seen = used.get(key) ?? new Set<string>();
    used.set(key, seen);
    const word = opener[1].trim().toLowerCase();
    const rest = text.slice(opener[0].length);
    if (!seen.has(word) || [...rest].length < LEFT) {
      seen.add(word);
      return text;
    }
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  };
  return beats.map((beat) => {
    if (beat.kind !== 'line' || beat.who === NARRATOR) return beat;
    const say = cut(beat.who, 'say', beat.say)!;
    // The reading and the meaning keep theirs while the line does.
    if (say === beat.say) {
      cut(beat.who, 'reading', beat.reading);
      cut(beat.who, 'meaning', beat.meaning);
      return beat;
    }
    const reading = cut(beat.who, 'reading', beat.reading);
    const meaning = cut(beat.who, 'meaning', beat.meaning);
    return { ...beat, say, ...(reading && { reading }), ...(meaning && { meaning }) };
  });
}
