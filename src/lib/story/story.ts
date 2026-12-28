import { EXPRESSIONS, isExpression } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';
import { FIRST_STEPS, NO_TICS, READ_ALOUD, inLanguage, mostlyInLanguage, languageName as languageNameOf, readingFor, saidRules } from '../immersion';
import { speakers } from './casting';
import { withoutTics } from './variety';

/**
 * A story the companions act out, to learn from: written by the language
 * model, drawn, photographed and voiced in the background (producer.ts), and
 * played full screen (src/features/story/). A "moment" is the same thing,
 * short, with one companion in her own room: what happens by itself in chat.
 */

export const NARRATOR = 'narrator';

/** The sounds a place can have behind it (src-tauri/src/ambience.rs makes them). */
export const SOUNDS = ['cafe', 'crowd', 'classroom', 'train', 'street', 'park', 'rain', 'beach', 'night', 'quiet'] as const;
export type PlaceSound = (typeof SOUNDS)[number];

/** A sound for a place the model didn't give one, from what it looks like. Pure. */
export function guessSound(look: string): PlaceSound {
  const l = look.toLowerCase();
  const rules: [RegExp, PlaceSound][] = [
    [/\b(caf[eé]|coffee|tea ?house|restaurant|diner|bakery|bar|izakaya|kitchen)\b/, 'cafe'],
    [/\b(train|subway|metro|station|platform|tram|carriage|shinkansen)\b/, 'train'],
    [/\b(rain|storm|drizzl)/, 'rain'],
    [/\b(beach|sea|ocean|shore|coast|harbou?r|pier|waves?)\b/, 'beach'],
    [/\b(night|moon|stars?|campfire|midnight)\b/, 'night'],
    [/\b(park|garden|forest|woods?|meadow|field|shrine|mountain|river|countryside)\b/, 'park'],
    [/\b(street|city|market|crossing|downtown|shopping|alley|town)\b/, 'street'],
    [/\b(classroom|school|lecture|hall|campus)\b/, 'classroom'],
    [/\b(festival|crowd|stadium|concert|museum|mall|airport)\b/, 'crowd'],
  ];
  return rules.find(([pattern]) => pattern.test(l))?.[1] ?? 'quiet';
}

export interface Place {
  id: string;
  /** What it looks like, for the picture. */
  look: string;
  /** What is heard there, softly, behind the voices. */
  sound?: PlaceSound;
  /** Undefined until made; empty if it couldn't be. */
  image?: string;
}

export interface Prop {
  id: string;
  /** In English: what it is, also to find a photo of it. */
  name: string;
  /** In a language story: its name in the language, and how that is read (Japanese, Chinese). */
  word?: string;
  reading?: string;
  /** A real thing, best shown as a photo (an amoeba), if the web is allowed. */
  real: boolean;
  look: string;
  image?: string;
  /** For a photo: who took it, its licence. */
  credit?: string;
}

export type Beat =
  | {
      kind: 'line';
      /** A character ID of the cast, or NARRATOR. */
      who: string;
      /** As said: in a language story, in the language. */
      say: string;
      /** In a language story, how the line is read: kana for Japanese, pinyin for Chinese. */
      reading?: string;
      /** In a language story, what the line means, in English. */
      meaning?: string;
      mood: Expression;
      /** A prop that appears with this line. */
      show?: string;
      /** Her voice, made ahead; none without a voice. Empty: it couldn't be made, the line is shown as text. */
      audio?: string;
    }
  | {
      kind: 'quiz';
      /** In a language story, in the language, with its reading and meaning as a line has. */
      question: string;
      questionReading?: string;
      questionMeaning?: string;
      /** In the language when the question asks how to say something, in English when it asks what something means. */
      choices: string[];
      answer: number;
      why: string;
      whyReading?: string;
      whyMeaning?: string;
    };

export interface Scene {
  place: string;
  beats: Beat[];
}

/** Where what a story teaches came from. */
export interface StorySource {
  title: string;
  url?: string;
  /** The player's own material, or a trusted site found for it. */
  from: 'material' | 'web';
}

/** What a story is: a lesson about the subject, or for a language, its culture or the host's own life. */
export type StoryMode = 'lesson' | 'culture' | 'personal';

export interface Story {
  id: string;
  kind: 'story' | 'moment';
  subjectId: string | null;
  /** Whose story it is: she leads, the other is her guest. */
  host?: string;
  mode?: StoryMode;
  /**
   * The language its lines are in (a language subject's code), or '' for
   * English. Stories from before this was kept have none, and were all
   * written in English: see wrongLanguage.
   */
  language?: string;
  /** A story written again in the right language replaces this one (its ID) once it is ready. */
  replaces?: string;
  sources?: StorySource[];
  /** In a language story, in the language, with its reading and meaning. */
  title: string;
  titleReading?: string;
  titleMeaning?: string;
  /** What it teaches, in one sentence; in a language story in the language, with its reading and meaning. */
  lesson: string;
  lessonReading?: string;
  lessonMeaning?: string;
  /** What it was asked to be about (a topic, or a theme of storyThemes.ts), so that the next is about something else. */
  theme?: string;
  cast: string[];
  places: Place[];
  props: Prop[];
  scenes: Scene[];
  /** Cards to keep at the end. In a language story, the front is in the language, with its reading. */
  takeaways: { front: string; back: string; reading?: string }[];
  /** writing: being made. ready: everything drawn and voiced. */
  status: 'drawing' | 'ready';
  createdAt: string;
  seen: boolean;
}

/** The shape the model writes; loosely, since small models wander. */
interface Draft {
  title?: unknown;
  title_reading?: unknown;
  title_meaning?: unknown;
  lesson?: unknown;
  lesson_reading?: unknown;
  lesson_meaning?: unknown;
  places?: unknown;
  props?: unknown;
  scenes?: unknown;
  takeaways?: unknown;
  quizzes?: unknown;
  quiz?: unknown;
}

/** Why what the model wrote can't be played: hardly anything in it, none of the cast says a word, not in the language, nothing to ask, or told before. */
export type StoryProblem = 'empty' | 'nobody' | 'language' | 'question' | 'told';

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);

/**
 * Which choice is right, however the model wrote it: its index, its
 * number counted from 1, a letter, or the choice itself. -1 if it can't
 * be told. Pure.
 */
export function answerIndex(raw: unknown, choices: string[]): number {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 0 && raw < choices.length) return raw;
    // Counted from 1: the last one.
    return raw === choices.length ? raw - 1 : -1;
  }
  if (typeof raw !== 'string') return -1;
  const said = raw.trim();
  if (/^\d+$/.test(said)) return answerIndex(Number(said), choices);
  const letter = /^\(?([a-d])[).]?$/i.exec(said);
  if (letter) {
    const i = letter[1].toLowerCase().charCodeAt(0) - 97;
    return i < choices.length ? i : -1;
  }
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const exact = choices.findIndex((c) => plain(c) === plain(said));
  if (exact >= 0) return exact;
  const partial = choices.map((c, i) => [i, plain(c)] as const).filter(([, c]) => c && (plain(said).includes(c) || c.includes(plain(said))));
  return partial.length === 1 ? partial[0][0] : -1;
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** The choices of a question, as a list or by letter ({"A": "..."}), without the letters before them. Pure. */
export function choicesOf(raw: unknown): string[] {
  const values = Array.isArray(raw) ? raw : Object.values(record(raw) ?? {});
  return values
    .map((c) => text(record(c)?.text ?? record(c)?.choice ?? c, 80).replace(/^\(?[A-Da-d1-4][).:]\s+/, ''))
    .filter(Boolean)
    .slice(0, 4);
}

/** A question wherever its words were put: among the lines, or in an object of its own ({"quiz": {"question": ...}}). */
function asBeat(raw: unknown): Record<string, unknown> {
  const beat = record(raw) ?? {};
  const own = record(beat.quiz) ?? record(beat.question);
  return own ? { ...beat, ...own, quiz: own.question ?? own.quiz ?? own.text } : beat;
}

/** The questions beside a scene's lines, or beside the scenes: small models put them there. */
const besides = (holder: Record<string, unknown>) => [...list(holder.quizzes), ...(Array.isArray(holder.quiz) ? holder.quiz : record(holder.quiz) ? [holder] : [])].map(asBeat).map(({ beats: _, ...quiz }) => quiz);

/** "What does ... mean?" in each language, with how it is read where the story shows that. */
const WHAT_DOES_IT_MEAN: Record<string, { ask: (word: string) => string; why: (word: string, meaning: string) => string; reading?: { ask: (read: string) => string; why: (read: string, meaning: string) => string } }> = {
  ja: {
    ask: (w) => `「${w}」はどういう意味ですか？`,
    why: (w, m) => `「${w}」は “${m}” という意味です。`,
    reading: { ask: (r) => `「${r}」はどういういみですか？`, why: (r, m) => `「${r}」は “${m}” といういみです。` },
  },
  zh: {
    ask: (w) => `“${w}”是什么意思？`,
    why: (w, m) => `“${w}”的意思是“${m}”。`,
    reading: { ask: (r) => `“${r}” shì shénme yìsi?`, why: (r, m) => `“${r}” de yìsi shì “${m}”.` },
  },
  ko: { ask: (w) => `“${w}”, 무슨 뜻이에요?`, why: (w, m) => `“${w}”: “${m}”라는 뜻이에요.` },
  es: { ask: (w) => `¿Qué significa «${w}»?`, why: (w, m) => `«${w}» significa “${m}”.` },
  fr: { ask: (w) => `Que veut dire « ${w} » ?`, why: (w, m) => `« ${w} » veut dire “${m}”.` },
  de: { ask: (w) => `Was bedeutet „${w}“?`, why: (w, m) => `„${w}“ bedeutet “${m}”.` },
  it: { ask: (w) => `Che cosa significa «${w}»?`, why: (w, m) => `«${w}» significa “${m}”.` },
  pt: { ask: (w) => `O que significa «${w}»?`, why: (w, m) => `«${w}» significa “${m}”.` },
};

/**
 * A question made from the story itself, for one that came without one that
 * works: what a word it teaches means (in a language, else a line of it),
 * among the meanings of the others. Null with nothing to choose between. Pure.
 */
export function questionFrom(takeaways: Story['takeaways'], beats: Beat[], language: string): Extract<Beat, { kind: 'quiz' }> | null {
  const said = language ? beats.flatMap((b) => (b.kind === 'line' && b.meaning && b.say.length <= 40 ? [{ front: b.say, back: b.meaning, reading: b.reading }] : [])) : [];
  const pairs = [...takeaways, ...said].filter((p, i, all) => p.back.length <= 80 && all.findIndex((q) => q.back === p.back || q.front === p.front) === i).slice(0, 3);
  if (pairs.length < 2) return null;
  const [asked, ...others] = pairs;
  const answer = [...asked.front].reduce((sum, c) => sum + (c.codePointAt(0) ?? 0), 0) % pairs.length;
  const choices = others.map((p) => p.back);
  choices.splice(answer, 0, asked.back);
  const words = WHAT_DOES_IT_MEAN[language];
  if (!words) {
    // A card's front may be a question already.
    const question = /\?$/.test(asked.front) ? asked.front : language ? `What does “${asked.front}” mean?` : `Which of these is about “${asked.front}”?`;
    return { kind: 'quiz', question, choices, answer, why: `${asked.front}: ${asked.back}` };
  }
  const read = asked.reading;
  return {
    kind: 'quiz',
    question: words.ask(asked.front),
    ...(words.reading && read && { questionReading: words.reading.ask(read), whyReading: words.reading.why(read, asked.back) }),
    questionMeaning: `What does “${asked.front}” mean?`,
    choices,
    answer,
    why: words.why(asked.front, asked.back),
    whyMeaning: `“${asked.front}” means “${asked.back}”.`,
  };
}

export const LIMITS = { places: 3, props: 4, beats: 28, quizzes: 2, takeaways: 5, say: 240 } as const;

export { READ_ALOUD, inLanguage } from '../immersion';

/**
 * Whether a story is in the wrong language for its subject: a language
 * subject's stories are in that language, others in English. Stories from
 * before the language was kept are in English. Pure.
 */
export function wrongLanguage(story: Pick<Story, 'kind' | 'language' | 'scenes'>, subjectLanguage: string | undefined): boolean {
  if (story.kind !== 'story' || subjectLanguage === undefined) return false;
  return (story.language ?? '') !== subjectLanguage || !toldInItsLanguage(story);
}

/** Whether none of the cast says anything in it: then no one is seen, and nothing is heard. */
export const nobodyIn = (scenes: Scene[]) => !scenes.some((s) => s.beats.some((b) => b.kind === 'line' && b.who !== NARRATOR));

/** Whether its lines are in the language it says: one with a few words of it in English sentences once passed for it. */
export const toldInItsLanguage = (story: Pick<Story, 'language' | 'scenes'>) =>
  mostlyInLanguage(story.scenes.flatMap((s) => s.beats).flatMap((b) => (b.kind === 'line' ? [b.say] : [])), story.language ?? '');

/**
 * Her moment waiting to be seen, in the language of the chat it comes up in
 * (its subject's; '' for one that isn't a language). Moments from before the
 * language was kept were written in English. Pure.
 */
export function waitingMoment(known: Story[], characterId: string, language: string, ready = true): Story | undefined {
  return known.find((s) => s.kind === 'moment' && !s.seen && s.cast[0] === characterId && (s.language ?? '') === language && !nobodyIn(s.scenes) && toldInItsLanguage(s) && (!ready || s.status === 'ready'));
}

/**
 * Her unseen moments that are in English (from before moments were written in
 * the language, or that passed for it), once one in the language is ready to take their place. Pure.
 */
export function outdatedMoments(known: Story[], characterId: string, language: string): Story[] {
  if (!language || !waitingMoment(known, characterId, language)) return [];
  return known.filter((s) => s.kind === 'moment' && !s.seen && s.cast[0] === characterId && (s.language === undefined || (s.language === language && !toldInItsLanguage(s))));
}

/**
 * A story from what the model wrote, made safe to play: names of the cast
 * mapped to their IDs, anyone else the narrator, unknown moods neutral,
 * props and places that are named but not described dropped, quizzes with
 * an answer among their choices, and everything kept short. A story without
 * a question that works gets one made from it. What is wrong, if nothing
 * playable is left.
 */
export function readStory(draft: Draft, cast: { id: string; name: string }[], meta: Pick<Story, 'id' | 'kind' | 'subjectId' | 'createdAt'> & { language?: string }): Story | StoryProblem {
  const language = meta.language ?? '';
  // How a line is read, for the languages that have one; not the line again, and for Japanese, only kana.
  const readingOf = (value: unknown, said: string): string => readingFor(value, said, language, LIMITS.say * 2);
  const meaningOf = (value: unknown, said: string): string => {
    const meaning = language ? text(value, 300) : '';
    return meaning === said ? '' : meaning;
  };
  const written = list(draft.scenes).map((raw) => record(raw) ?? {});
  const nameOf = (beat: Record<string, unknown> | null) => text(beat?.who ?? beat?.speaker ?? beat?.character ?? beat?.name, 60);
  const known = speakers(written.flatMap((scene) => list(scene.beats).map((raw) => nameOf(record(raw)))), cast);
  // A moment has no one in it but her.
  const who = (beat: Record<string, unknown>): string => (meta.kind === 'moment' ? cast[0]?.id : known.get(nameOf(beat))) ?? NARRATOR;
  const places: Place[] = list(draft.places)
    .map((p) => p as Record<string, unknown>)
    .map((p) => {
      const look = text(p?.look, 300);
      const sound = text(p?.sound, 20).toLowerCase();
      return { id: slug(text(p?.id, 40) || text(p?.look, 40)), look, sound: (SOUNDS as readonly string[]).includes(sound) ? (sound as PlaceSound) : guessSound(look) };
    })
    .filter((p) => p.id && p.look)
    .slice(0, LIMITS.places);
  const props: Prop[] = list(draft.props)
    .map((p) => p as Record<string, unknown>)
    .map((p): Prop => {
      const word = language ? text(p?.word, 60) : '';
      return {
        id: slug(text(p?.id, 40) || text(p?.name, 40)),
        name: text(p?.name, 60) || text(p?.id, 60),
        real: p?.real === true,
        look: text(p?.look, 300) || text(p?.name, 60),
        ...(word && word !== text(p?.name, 60) && inLanguage(word, language) && { word, ...(readingOf(p?.reading, word) && { reading: readingOf(p?.reading, word) }) }),
      };
    })
    .filter((p) => p.id && p.name)
    .slice(0, LIMITS.props);
  let beatsLeft = LIMITS.beats;
  let quizzesLeft = LIMITS.quizzes;
  const scenes: Scene[] = [];
  for (const [index, scene] of written.entries()) {
    const place = slug(text(scene.place, 40));
    const beats: Beat[] = [];
    const last = index === written.length - 1;
    for (const beat of [...list(scene.beats).map(asBeat), ...besides(scene), ...(last ? besides(draft as Record<string, unknown>) : [])]) {
      if (beatsLeft <= 0) break;
      const question = text(beat?.quiz ?? beat?.question, 200);
      const choices = choicesOf(beat.choices ?? beat.options ?? beat.answers);
      const answer = answerIndex(beat?.answer ?? beat?.correct ?? beat?.answer_index ?? beat?.right, choices);
      if (question && choices.length >= 2) {
        if (quizzesLeft > 0 && answer >= 0) {
          const why = text(beat?.why, 240);
          const [questionReading, questionMeaning] = [readingOf(beat?.quiz_reading ?? beat?.question_reading, question), meaningOf(beat?.quiz_meaning ?? beat?.question_meaning, question)];
          const [whyReading, whyMeaning] = [readingOf(beat?.why_reading, why), meaningOf(beat?.why_meaning, why)];
          beats.push({
            kind: 'quiz',
            question,
            ...(questionReading && { questionReading }),
            ...(questionMeaning && { questionMeaning }),
            choices,
            answer,
            why,
            ...(whyReading && { whyReading }),
            ...(whyMeaning && { whyMeaning }),
          });
          quizzesLeft--;
          beatsLeft--;
        }
        continue;
      }
      const say = text(beat?.say ?? beat?.line ?? beat?.text, LIMITS.say);
      if (!say) continue;
      const show = slug(text(beat?.show, 40));
      const reading = readingOf(beat?.reading, say);
      const meaning = meaningOf(beat?.meaning ?? beat?.english ?? beat?.translation, say);
      beats.push({
        kind: 'line',
        who: who(beat),
        say,
        ...(reading && { reading }),
        ...(meaning && { meaning }),
        mood: isExpression(beat?.mood) ? beat.mood : 'neutral',
        ...(props.some((p) => p.id === show) ? { show } : {}),
      });
      beatsLeft--;
    }
    if (beats.length) scenes.push({ place: places.some((p) => p.id === place) ? place : (places[0]?.id ?? ''), beats });
  }
  const tics = new Map<string, Set<string>>();
  for (const scene of scenes) scene.beats = withoutTics(scene.beats, tics);
  const lines = scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line');
  if (lines.length < 2 || (meta.kind === 'story' && places.length === 0)) return 'empty';
  // Only narration: no one on the stage, and no voice.
  if (nobodyIn(scenes)) return 'nobody';
  // Mostly in English: small models slip back into it.
  if (!mostlyInLanguage(lines.map((b) => b.say), language)) return 'language';
  const takeaways = list(draft.takeaways)
    .map((t) => t as Record<string, unknown>)
    .map((t) => {
      const front = text(t?.front, 160);
      const reading = readingOf(t?.reading, front);
      return { front, back: text(t?.back, 300), ...(reading && { reading }) };
    })
    .filter((t) => t.front && t.back)
    .slice(0, LIMITS.takeaways);
  // A story asks the reader at least once.
  if (meta.kind === 'story' && !scenes.some((s) => s.beats.some((b) => b.kind === 'quiz'))) {
    const question = questionFrom(takeaways, lines, language);
    if (!question) return 'question';
    scenes[scenes.length - 1].beats.push(question);
  }
  const used = new Set(scenes.flatMap((s) => s.beats).flatMap((b) => (b.kind === 'line' && b.show ? [b.show] : [])));
  const title = text(draft.title, 80) || 'A story';
  const titleReading = readingOf(draft.title_reading, title);
  const titleMeaning = meaningOf(draft.title_meaning, title);
  const lesson = text(draft.lesson, 200);
  const lessonReading = readingOf(draft.lesson_reading, lesson);
  const lessonMeaning = meaningOf(draft.lesson_meaning, lesson);
  return {
    ...meta,
    language,
    title,
    ...(titleReading && { titleReading }),
    ...(titleMeaning && { titleMeaning }),
    lesson,
    ...(lessonReading && { lessonReading }),
    ...(lessonMeaning && { lessonMeaning }),
    cast: cast.map((c) => c.id),
    places,
    // Only props that appear are made.
    props: props.filter((p) => used.has(p.id)),
    scenes,
    takeaways,
    status: 'drawing',
    seen: false,
  };
}

/** The story, or null if it can't be played. */
export function normalizeStory(...args: Parameters<typeof readStory>): Story | null {
  const read = readStory(...args);
  return typeof read === 'string' ? null : read;
}

/** What to tell the model about what it wrote, to put it right. */
export const PROBLEMS: Record<StoryProblem, (language: string) => string> = {
  empty: () => 'That had no scenes with lines in "beats", or no "places". Write the whole JSON object again, exactly in the shape asked for.',
  language: (language) => `Most of the lines ("say") were in English. Write it all again with every "say" in ${language}; English goes only in "meaning".`,
  nobody: () => 'None of the cast said anything: every line was the narrator\'s. Write it all again with the cast talking to each other, "who" exactly one of the cast ids given.',
  told: () => 'It was told before. Write another one: about something else, with another title, another trouble and other words to learn.',
  question: () => 'It had no question that works: one with "quiz", "choices" and "answer" among the "beats" of a scene, and no takeaways. Write it all again with them.',
};

/** Something of a draft that should be in the language: where it is, and the names of its words, reading and meaning there. */
export interface Slip {
  holder: Record<string, unknown>;
  keys: [say: string, reading: string, meaning: string];
  say: string;
}

/** What of a draft slipped into English: its title and lesson, lines, questions and why their answers are right. */
export function englishLines(draft: unknown, language: string): Slip[] {
  const slips: Slip[] = [];
  const look = (holder: Record<string, unknown> | null, ...keys: Slip['keys']) => {
    const say = text(holder?.[keys[0]], LIMITS.say);
    if (holder && say && !inLanguage(say, language)) slips.push({ holder, keys, say });
  };
  const story = record(draft);
  look(story, 'title', 'title_reading', 'title_meaning');
  look(story, 'lesson', 'lesson_reading', 'lesson_meaning');
  for (const scene of list(story?.scenes)) {
    for (const raw of list(record(scene)?.beats)) {
      const beat = record(raw);
      if (!beat) continue;
      look(beat, beat.say !== undefined ? 'say' : beat.line !== undefined ? 'line' : 'text', 'reading', 'meaning');
      const quiz = record(beat.quiz) ?? record(beat.question) ?? beat;
      look(quiz, quiz.quiz !== undefined ? 'quiz' : 'question', 'quiz_reading', 'quiz_meaning');
      look(quiz, 'why', 'why_reading', 'why_meaning');
    }
  }
  return slips;
}

/** The instructions to put those lines in the language: small, so that small models can. */
export function translationPrompt(lines: string[], language: string, level: string): string {
  const reading = READ_ALOUD[language];
  return `Put these lines of a story into ${languageNameOf(language)}, for a learner at level "${level || 'beginner'}": natural, short and simple, each as its speaker would say it.
${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}

Reply with only JSON, no markdown, every line in order:
{"lines": [{"n": 1, "say": "in ${languageNameOf(language)}",${reading ? ` "reading": "${reading}",` : ''} "meaning": "in English"}]}`;
}

export type Slot = 'left' | 'center' | 'right';

/** Who stands where in a scene, in the order they first speak: one in the middle, two either side, three across. */
export function stageOf(beats: Beat[]): Record<string, Slot> {
  const people: string[] = [];
  for (const beat of beats) if (beat.kind === 'line' && beat.who !== NARRATOR && !people.includes(beat.who)) people.push(beat.who);
  const slots: Slot[][] = [[], ['center'], ['left', 'right'], ['left', 'center', 'right']];
  const chosen = slots[Math.min(3, people.length)];
  return Object.fromEntries(people.slice(0, 3).map((who, i) => [who, chosen[i]]));
}

/** What is left to make before a story can be played, in the order it is made. */
/** How far along a story still being made is, 0..1. Narration has no voice to make. Pure. */
export function madeShare(story: Story): number {
  const lines = story.scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line' && b.who !== NARRATOR);
  const steps = story.places.length + story.props.length + lines.length;
  const done = [...story.places, ...story.props].filter((p) => p.image !== undefined).length + lines.filter((b) => b.kind === 'line' && b.audio !== undefined).length;
  return steps ? done / steps : 0;
}

export function nextToMake(story: Story, canVoice: boolean): { kind: 'place'; place: Place } | { kind: 'prop'; prop: Prop } | { kind: 'voice'; scene: number; beat: number } | null {
  // An empty image was tried and can't be had (no ComfyUI, no photo): shown without it.
  for (const place of story.places) if (place.image === undefined) return { kind: 'place', place };
  for (const prop of story.props) if (prop.image === undefined) return { kind: 'prop', prop };
  if (canVoice)
    for (const [s, scene] of story.scenes.entries())
      for (const [b, beat] of scene.beats.entries()) if (beat.kind === 'line' && beat.audio === undefined && beat.who !== NARRATOR) return { kind: 'voice', scene: s, beat: b };
  return null;
}

/** The lines of the cast without a voice, as [scene, beat]. Pure. */
export const silentLines = (story: Pick<Story, 'scenes'>): [number, number][] =>
  story.scenes.flatMap((scene, s) => scene.beats.flatMap((beat, b): [number, number][] => (beat.kind === 'line' && beat.who !== NARRATOR && !beat.audio ? [[s, b]] : [])));

export interface StoryBrief {
  subject: { name: string; level: string; language: string };
  topic: string;
  /** The host first: it is her story. */
  cast: { id: string; name: string; personality: string; speechStyle: string }[];
  mode: StoryMode;
  /** What to teach from: the player's material, or a trusted page. Null: general knowledge. */
  grounding: { text: string; from: 'material' | 'web' } | null;
  /** For a personal story: what the host has been up to lately. */
  hostLife?: string;
  languageName?: string;
  /** What was told before, in a line each: not again. */
  told?: string[];
  /** A story that was written in the wrong language, to write again in the right one: the same story, its places and props kept. */
  retell?: Story;
}

const MODE_RULES: Record<StoryMode, (b: StoryBrief) => string> = {
  lesson: (b) => `This story teaches: ${b.topic}. Every scene teaches something true and concrete about it.`,
  culture: (b) =>
    `This story is about the culture of ${b.languageName ?? 'the language'}: ${b.topic}. One particular day, place and people, with a small thing that goes wrong or surprises; not a lecture on customs, and not about bowing or greetings unless that is what it is about. Through it, the reader picks up useful words and short phrases, as people use them in conversation.`,
  personal: (b) =>
    `This story is ${b.cast[0].name}'s own: ${b.topic}. She tells it and acts it out, as it happened to her${b.hostLife ? ` (lately in her life: ${b.hostLife})` : ''}. Through it, the reader picks up useful words and phrases.`,
};

/**
 * How a language subject's story is written: every line in the language, at
 * the learner's level, with its reading (Japanese, Chinese) and its meaning
 * in English, as the rest of the app teaches. Other subjects are told in English.
 */
function languageRules(brief: StoryBrief): string {
  const code = brief.subject.language;
  if (!code) return '- Only English.';
  const language = brief.languageName ?? code;
  const level = brief.subject.level || 'beginner';
  const reading = READ_ALOUD[code];
  return [
    `- THE LANGUAGE: the story is told in ${language}, for a learner at level "${level}". Every line ("say"), the narrator's too, is in ${language}, in its own script, never in English${code === 'ja' ? ' or romaji' : ''}. Words and grammar simple enough for that level: short sentences, everyday words${FIRST_STEPS.test(level) ? ', very short and simple' : ''}. Each of the cast speaks it in her own way.`,
    reading ? `- "reading": ${reading}.` : '',
    `- "meaning": what the line means, in natural English. English goes only there.`,
    `- A prop's "name" is in English (to find its picture); its "word" is its name in ${language}${reading ? ', with its "reading"' : ''}.`,
    `- Quizzes are about the ${language} of the story (what a line or a word means, how to say something). The question ("quiz") and "why" are in ${language} too, as simple as the lines, each with its${reading ? ' reading ("quiz_reading", "why_reading") and' : ''} meaning in English ("quiz_meaning", "why_meaning"). The choices are short: in ${language} when the question asks how to say something, in English when it asks what something means.`,
    `- Takeaways: "front" is a ${language} word or phrase from the story${reading ? ', "reading" how it is read' : ''}, "back" its meaning in English.`,
    `- "title" is in ${language}${reading ? ', "title_reading" how it is read' : ''}, "title_meaning" in English. "lesson" (what the reader learns, one simple sentence) is in ${language} too,${reading ? ' "lesson_reading" how it is read,' : ''} "lesson_meaning" in English.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** The story to write again, as it was: the same scenes, places and props, told in the right language. */
function retelling(story: Story, language: string): string {
  const script = story.scenes
    .map((scene, i) => `Scene ${i + 1} (place "${scene.place}"):\n${scene.beats.map((b) => (b.kind === 'line' ? `  ${b.who}: ${b.say}${b.show ? ` [shows "${b.show}"]` : ''}` : `  Quiz: ${b.question}`)).join('\n')}`)
    .join('\n');
  const props = story.props.length ? ` and prop ids (${story.props.map((p) => `"${p.id}"`).join(', ')})` : '';
  const mistake = nobodyIn(story.scenes) ? 'all of it was narrated by mistake. Now the cast act it out: almost every line is said by one of them' : 'it was written in the wrong language by mistake';
  return `\nWRITE THIS STORY AGAIN in ${language}: ${mistake}. The same story, people and scenes, retold as the rules below say (its quizzes and takeaways about the ${language} in it). Keep the same place ids (${story.places.map((p) => `"${p.id}"`).join(', ')})${props}, with the same looks.\nTitle: ${story.title}\nLesson: ${story.lessonMeaning ?? story.lesson}\n${script}\n`;
}

/** The instructions for the model, for a story. */
export function storyPrompt(brief: StoryBrief): string {
  const { subject, cast, grounding } = brief;
  const [host, ...guests] = cast;
  const code = subject.language;
  const language = brief.languageName ?? code;
  const reading = code ? READ_ALOUD[code] : undefined;
  const line = code
    ? `{"who": "cast id or narrator", "say": "in ${language}",${reading ? ' "reading": "...",' : ''} "meaning": "in English", "mood": "happy", "show": "prop id, optional"}`
    : '{"who": "cast id or narrator", "say": "...", "mood": "happy", "show": "prop id, optional"}';
  const quiz = code
    ? `{"quiz": "in ${language}",${reading ? ' "quiz_reading": "...",' : ''} "quiz_meaning": "in English", "choices": ["...", "...", "..."], "answer": <index of the right choice>, "why": "in ${language}",${reading ? ' "why_reading": "...",' : ''} "why_meaning": "in English"}`
    : '{"quiz": "...", "choices": ["...", "...", "..."], "answer": <index of the right choice>, "why": "..."}';
  return `You write short visual-novel scenes that teach. The reader is learning ${subject.name} (level: ${subject.level || 'beginner'}).
${MODE_RULES[brief.mode](brief)}
${
  grounding
    ? `\nSOURCE (${grounding.from === 'material' ? "the reader's own study material: teach from it first" : 'a trusted reference'}). Base the facts, words and examples on it; add nothing that contradicts it:\n"""\n${grounding.text}\n"""\n`
    : ''
}${brief.told?.length ? `\nTOLD BEFORE (something else this time: another subject, place, trouble, title and words to learn):\n${brief.told.map((t) => `- ${t}`).join('\n')}\n` : ''}${brief.retell ? retelling(brief.retell, language || 'English') : ''}
It is ${host.name}'s story: she hosts it${guests.length ? `, and ${guests.map((g) => g.name).join(' and ')} ${guests.length > 1 ? 'are' : 'is'} her guest` : ''}. Like two hosts of a show: she leads, ${guests.length ? 'her guest reacts, asks, jokes and gets things wrong, they banter and' : 'she'} sometimes turn${guests.length ? '' : 's'} to the reader ("you").
The cast:
${cast.map((c) => `- id "${c.id}", ${c.name}: ${c.personality} Speaks: ${c.speechStyle}`).join('\n')}

Rules:
- 2 scenes, 5 to 8 lines each. Lines are short (one or two sentences), in character, fun.
- ${NO_TICS}
- The cast tell it by talking to each other. "who" is exactly one of the ids ${cast.map((c) => `"${c.id}"`).join(', ')}, never a name; "narrator" for at most one line in a scene.
- Show, don't lecture: they discover, argue, make mistakes and correct each other.
- Set scenes somewhere with life when it fits: a café, a train, a street market, a park, a festival, a classroom, a beach at dusk. Each place has a "sound", one of: ${SOUNDS.join(', ')}.
- "mood" is one of: ${EXPRESSIONS.join(', ')}.
- A "prop" is an object the story shows (a diagram, an animal, a dish, a tool). Set "real": true for real things best shown as a photograph (a living cell, a planet, a landmark, a dish).
- The last beat of each scene is a quiz for the reader, in "beats" like the lines. "answer" is the place of the right choice, counted from 0.
- "takeaways": 3 to 5 flashcards of what was learned.
${languageRules(brief)}

Reply with only JSON, no markdown:
{"title": "...",${code ? `${reading ? ' "title_reading": "...",' : ''} "title_meaning": "in English",` : ''} "lesson": "what the reader learns, one sentence",${code ? `${reading ? ' "lesson_reading": "...",' : ''} "lesson_meaning": "in English",` : ''}
 "places": [{"id": "short_id", "look": "what it looks like, for a painter, no people", "sound": "cafe"}],
 "props": [{"id": "short_id", "name": "...",${code ? ` "word": "in ${language}",${reading ? ' "reading": "...",' : ''}` : ''} "real": false, "look": "what it looks like"}],
 "scenes": [{"place": "short_id", "beats": [${line}, ${quiz}]}],
 "takeaways": [{"front": "...",${reading ? ' "reading": "...",' : ''} "back": "..."}]}`;
}

/**
 * The instructions for a moment: a short scene of hers, unscripted-feeling,
 * in her room. In a language subject (`language`, its code) she says it in
 * the language at the learner's level, each line with its reading and
 * meaning, as a story's lines are.
 */
export function momentPrompt(
  persona: { id: string; name: string; personality: string; speechStyle: string },
  mood: string,
  recent: string,
  subject: { language: string; level: string } = { language: '', level: '' },
): string {
  const code = subject.language;
  const reading = code ? READ_ALOUD[code] : undefined;
  const line = code
    ? `{"who": "${persona.id}", "say": "in ${languageNameOf(code)}",${reading ? ' "reading": "...",' : ''} "meaning": "in English", "mood": "happy"}`
    : `{"who": "${persona.id}", "say": "...", "mood": "happy"}`;
  return `Write a tiny scene (4 to 7 lines) where ${persona.name} suddenly ${mood}, talking to the reader ("you") in her room, as if it just happened in the middle of a chat. She is: ${persona.personality} She speaks: ${persona.speechStyle}
${recent ? `Lately you two talked about: ${recent}` : ''}
${NO_TICS}
Keep it warm and in character, a little playful; short lines; vary her mood (one of: ${EXPRESSIONS.join(', ')}).
${code ? `${saidRules(code, subject.level)}\n"title" in English.\n` : ''}Reply with only JSON, no markdown:
{"title": "...", "scenes": [{"place": "room", "beats": [${line}]}]}`;
}

/** The kinds of moment, each a different way she catches the reader off guard. */
export const MOMENT_MOODS = [
  'teases the reader about how hard they have been studying',
  'gets flustered after accidentally saying something sweet',
  'challenges the reader to a tiny quiz game and gloats',
  'worries the reader is tired and fusses over them',
  'shares an excited discovery she just made',
  'pretends to sulk because the reader ignored her',
];
