import { genderNote } from '../gender';
import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import type { CompanionPersona } from '../../core/types/companion';
import { askModel } from '../harness/model';
import { parseModelJson } from '../modelJson';
import { resolvePersona } from '../personaResolver';
import { BASE_NEGATIVE } from '../renderImage';
import { SCENE_SIZE } from '../characterArt';
import { spokenLines } from '../voice/player';
import { voiceOf } from '../voice/voices';
import { notify } from '../notify';
import { asset, canDraw, recordAsset, waitToDraw } from '../generation/assets';
import { deleteGeneratedAssets } from '../db';
import { CULTURE_THEMES, PERSONAL_THEMES } from '../../data/storyThemes';
import { hashText } from '../world/random';
import { about, alike, leastTold } from './variety';
import type { GenerationTask, Producer } from '../generation/queue';
import { hurry } from '../generation/queue';
import { waitForQuiet } from '../generation/quiet';
import { MOMENT_MOODS, PROBLEMS, englishLines, inLanguage, momentPrompt, nextToMake, nobodyIn, outdatedMoments, silentLines, readStory, storyPrompt, translationPrompt, waitingMoment, wrongLanguage } from './story';
import type { Beat, Story, StoryBrief, StoryMode, StoryProblem, StorySource } from './story';
import { isTrusted, languageMode, pickCast } from './casting';
import { moodsIn } from './poses';
import { storyFrames } from '../generation/expressionFrames';
import { diaryOf } from '../life';
import { contextTokens } from '../harness/model';
import { charsFor, estimateTokens } from '../harness/budget';
import { excerpt, rankPassages, splitPassages } from '../text/passages';
import { LANGUAGE_NAMES } from '../../core/types/subject';
import type { Subject } from '../../core/types/subject';

/**
 * Makes stories and moments in the background, a step at a time, so that one
 * is always ready: the script (language model), each place and prop (ComfyUI,
 * or a photo from Wikimedia Commons for real things if the web is allowed),
 * how each of the cast stands in its moods (kept for the next stories: poses.ts),
 * and each line in its speaker's voice. Kept in generated_assets as
 * `story:<id>` and `moment:<characterId>:<id>`, updated after every step.
 */

/** Unwatched stories kept ready, and moments per companion. */
const STORIES_WANTED = 2;
export const STORIES_GROUP = 'Stories and moments';
/** Stories asked for with the button, beyond those kept ready. */
let asked = 0;
/** Who was asked to tell them, in order; null: whoever's turn it is. */
const askedHosts: (string | null)[] = [];
export const storiesAsked = () => asked;

export const storyKey = (story: Pick<Story, 'id' | 'kind' | 'cast'>) => (story.kind === 'story' ? `story:${story.id}` : `moment:${story.cast[0]}:${story.id}`);

export function allStories(): Story[] {
  return Object.entries(useBoundStore.getState().generatedAssets)
    .filter(([key]) => key.startsWith('story:') || key.startsWith('moment:'))
    .map(([, value]) => {
      try {
        return JSON.parse(value) as Story;
      } catch {
        return null;
      }
    })
    .filter((s): s is Story => Boolean(s));
}

export const saveStory = (story: Story) => recordAsset(storyKey(story), JSON.stringify(story));

const canWrite = () => {
  const llm = useBoundStore.getState().engines.llm;
  return Boolean(llm && (!llm.problem || llm.state === 'external'));
};
const canVoice = () => {
  const voice = useBoundStore.getState().engines.voice;
  return Boolean(voice && (!voice.problem || voice.state === 'external'));
};
/** At startup it isn't known yet: a story waits to hear, instead of being finished without voices. */
const voiceKnown = () => Boolean(useBoundStore.getState().engines.voice);
const webAllowed = () => {
  const { network } = useBoundStore.getState().settings;
  return network.enabled && network.web;
};

/** Companions who can appear: owned, with a picture. The one chatted with first. */
export function castable(): CompanionPersona[] {
  const { companions, activeCompanionId, proceduralCharacters, characterArt } = useBoundStore.getState();
  return Object.values(companions)
    .sort((a, b) => Number(b.instanceId === activeCompanionId) - Number(a.instanceId === activeCompanionId))
    .map((c) => resolvePersona(c.characterId, proceduralCharacters))
    .filter((p): p is CompanionPersona => Boolean(p && (builtInArt(p.characterId)?.sprite || characterArt[p.characterId]?.spriteImagePath)))
    .filter((p, i, all) => all.findIndex((q) => q.characterId === p.characterId) === i);
}

function currentSubject() {
  const { subjects, activeSubjectId } = useBoundStore.getState();
  return subjects.find((s) => s.id === activeSubjectId) ?? subjects[0] ?? null;
}

/** What the next story is about: for a language, a theme of its culture or of her life; else the subject's topics. The one told about least. */
function nextTheme(subject: Subject, mode: StoryMode, told: Story[]): string {
  const themes = mode === 'culture' ? CULTURE_THEMES : mode === 'personal' ? PERSONAL_THEMES : subject.topics.length ? subject.topics : [subject.description || subject.name];
  // Lessons follow the topics in order; themes begin somewhere else for each subject.
  return leastTold(themes, told.map((s) => s.theme), mode === 'lesson' ? 0 : hashText(subject.id) % themes.length);
}

/** `before`: what was wrong with what it wrote before. */
async function write(prompt: string, before?: string): Promise<unknown> {
  let lastError: unknown = null;
  const talk = [
    { role: 'system' as const, content: prompt },
    { role: 'user' as const, content: before ? `Write it now, as JSON only. You wrote it once already. ${before}` : 'Write it now, as JSON only.' },
  ];
  // Japanese with its readings and meanings is long: all the room the context has, or the end is cut off.
  const room = (await contextTokens()) - talk.reduce((sum, m) => sum + estimateTokens(m.content), 0) - 200;
  const tokens = Math.min(8192, Math.max(2048, room));
  // Small models sometimes break the JSON: twice more, then give up until next time.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const reply = await askModel(talk, [], tokens);
      return parseModelJson(reply.content ?? '');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('The model wrote something that is not a story.');
}

async function writeStory(): Promise<void> {
  try {
    await writeOneStory();
    asked = Math.max(0, asked - 1);
  } catch (err) {
    // The player is waiting for this one: they hear why it didn't work.
    if (asked > 0) {
      asked = 0;
      askedHosts.length = 0;
      notify({ kind: 'error', title: "Couldn't write the story", text: err instanceof Error ? err.message : String(err) });
    }
    throw err;
  }
}

/**
 * What a story teaches from: the player's own material for the subject
 * first (the passages that fit the topic, or the next part of it in
 * order), else a page from a trusted site, if the web is allowed. Null:
 * the model's general knowledge.
 */
async function groundingFor(subject: Subject, topic: string, mode: StoryMode, chars: number): Promise<{ text: string; sources: StorySource[]; from: 'material' | 'web' } | null> {
  const materials = useBoundStore.getState().materials.filter((m) => m.subjectId === subject.id && m.text.trim());
  if (materials.length) {
    const passages = materials.flatMap((m) => splitPassages(m.text).map((text) => ({ source: m, text })));
    let found = rankPassages(passages, topic, 8);
    if (found.length === 0) {
      // Nothing matches the topic: the next part of the material, story by story.
      const told = allStories().filter((s) => s.subjectId === subject.id).length;
      const start = (told * 3) % passages.length;
      found = passages.slice(start, start + 4);
    }
    const picked: typeof found = [];
    let left = chars;
    for (const passage of found) {
      if (passage.text.length > left) break;
      left -= passage.text.length;
      picked.push(passage);
    }
    if (picked.length) {
      const sources = [...new Map(picked.map(({ source }) => [source.id, { title: source.title, ...(source.url && { url: source.url }), from: 'material' as const }])).values()];
      return { text: picked.map((p) => p.text).join('\n\n'), sources, from: 'material' };
    }
  }
  // Her own life needs no reference.
  if (mode === 'personal' || !webAllowed()) return null;
  const language = LANGUAGE_NAMES[subject.language];
  const query = mode === 'culture' ? `${language ?? subject.name} culture ${topic}` : `${topic} ${subject.name}`;
  const results = await invoke<{ title: string; url: string }[]>('web_search', { query, count: 8 }).catch(() => []);
  for (const result of results.filter((r) => isTrusted(r.url)).slice(0, 2)) {
    const page = await invoke<{ title: string; url: string; text: string }>('read_web_page', { url: result.url }).catch(() => null);
    const text = page && excerpt(page.text, topic, chars).trim();
    if (page && text && text.length > 200) return { text, sources: [{ title: page.title || result.title, url: page.url, from: 'web' }], from: 'web' };
  }
  return null;
}

/** The cast of a story to write again: the same people, those of them who can still appear. */
function castOf(story: Story): CompanionPersona[] {
  const now = castable();
  return story.cast.map((id) => now.find((p) => p.characterId === id)).filter((p): p is CompanionPersona => Boolean(p));
}

const WRONG: Record<StoryProblem, (language: string) => string> = {
  empty: () => 'a story with no scenes to play',
  nobody: () => 'a story that none of the companions says a word in',
  language: (language) => `a story in English instead of ${language}`,
  question: () => 'a story with nothing to ask about',
  told: () => 'a story told before',
};

/**
 * What the model writes, put right: lines that slipped into English are
 * translated on their own, which small models do well; anything else that is
 * wrong with it is said, and it is written again.
 */
async function writeUntilItWorks(prompt: string, subject: { language: string; level: string }, told: Story[], read: (draft: unknown) => Story | StoryProblem): Promise<Story> {
  const language = LANGUAGE_NAMES[subject.language] ?? subject.language;
  let wrong: StoryProblem | null = null;
  let good: Story | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const draft = await write(prompt, wrong ? PROBLEMS[wrong](language) : undefined);
    // Also a title or a line here and there in a story that is otherwise right.
    if (subject.language) await translateEnglish(draft, subject);
    const result = read(draft);
    if (typeof result === 'string') wrong = result;
    else if (!alike(result, told)) return result;
    else {
      good = result;
      wrong = 'told';
    }
  }
  // Rather one much like another than none.
  if (good) return good;
  throw new Error(`The model wrote ${WRONG[wrong!](language)}, three times. A larger model does better (Settings > Models).`);
}

/** What of a draft is in English, put into the language where it is. Nothing happens if that can't be done. */
async function translateEnglish(draft: unknown, { language, level }: { language: string; level: string }): Promise<void> {
  const lines = englishLines(draft, language);
  if (lines.length === 0) return;
  try {
    const reply = (await write(translationPrompt(lines.map((l) => l.say), language, level))) as { lines?: unknown };
    if (!Array.isArray(reply.lines)) return;
    for (const [i, raw] of reply.lines.entries()) {
      const { n, say, reading, meaning } = (raw ?? {}) as Record<string, unknown>;
      const line = lines[Number.isInteger(n) ? Number(n) - 1 : i];
      if (!line || typeof say !== 'string' || !inLanguage(say, language)) continue;
      const [said, read, means] = line.keys;
      Object.assign(line.holder, { [said]: say, [read]: reading, [means]: meaning || line.say });
    }
  } catch {
    // What it is then is for readStory to say.
  }
}

/**
 * Writes a story, or writes again one that was written in the wrong
 * language (`retell`): the same people, scenes, places and props, the
 * pictures already made kept; it replaces the old one once it is ready.
 */
async function writeOneStory(retell?: Story): Promise<void> {
  await waitForQuiet();
  const subjects = useBoundStore.getState().subjects;
  const subject = retell ? subjects.find((s) => s.id === retell.subjectId) : currentSubject();
  const wanted = retell ? null : (askedHosts.shift() ?? null);
  const kept = retell ? castOf(retell) : [];
  const cast = kept.length ? kept : pickCast(castable(), allStories().filter((s) => s.kind === 'story'), wanted);
  if (!subject || cast.length === 0) return;
  const [host] = cast;
  const mode: StoryMode = retell?.mode ?? (subject.language ? languageMode(host) : 'lesson');
  const told = allStories().filter((s) => s.kind === 'story' && s.subjectId === subject.id && s.id !== retell?.id);
  const topic = retell ? (retell.lesson || retell.title).replace(/[.!?]+$/, '') : nextTheme(subject, mode, told);
  // What the context has room for, beside the instructions and the story written back.
  const chars = Math.min(3500, charsFor((await contextTokens()) * 0.2));
  // A story written again already has its facts in its script.
  const grounding = retell ? null : await groundingFor(subject, topic, mode, chars);
  const people = cast.map((p) => ({ id: p.characterId, name: p.displayName, personality: p.personality, speechStyle: p.speechStyle }));
  const brief: StoryBrief = {
    subject,
    topic,
    cast: people,
    mode,
    grounding: grounding && { text: grounding.text, from: grounding.from },
    hostLife: retell ? undefined : diaryOf(host.characterId).at(-1)?.arc,
    languageName: LANGUAGE_NAMES[subject.language],
    retell,
    told: retell ? undefined : told.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 15).map(about),
  };
  const story = await writeUntilItWorks(storyPrompt(brief) + cast.map(genderNote).join(''), subject, retell ? [] : told, (draft) =>
    readStory(draft as never, people, { id: crypto.randomUUID().slice(0, 8), kind: 'story', subjectId: subject.id, createdAt: new Date().toISOString(), language: subject.language }),
  );
  story.host = host.characterId;
  story.mode = mode;
  story.theme = retell ? retell.theme : topic;
  if (grounding) story.sources = grounding.sources;
  if (retell) {
    story.replaces = retell.id;
    // In its old place on the list, watched if it was.
    story.createdAt = retell.createdAt;
    story.seen = retell.seen;
    if (retell.sources) story.sources = retell.sources;
    // Places and props don't change with the language: what was painted is kept.
    for (const place of story.places) {
      const old = retell.places.find((p) => p.id === place.id);
      if (old?.image !== undefined) place.image = old.image;
    }
    for (const prop of story.props) {
      const old = retell.props.find((p) => p.id === prop.id);
      if (old?.image !== undefined) Object.assign(prop, { image: old.image, ...(old.credit && { credit: old.credit }) });
    }
  }
  await saveStory(story);
}

async function writeMoment(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const mood = MOMENT_MOODS[Math.floor(Math.random() * MOMENT_MOODS.length)];
  const who = { id: persona.characterId, name: persona.displayName, personality: persona.personality, speechStyle: persona.speechStyle };
  const subject = currentSubject();
  const recent = subject?.name ?? '';
  // In the language of the subject she is talked with in, at the learner's level.
  const language = subject?.language ?? '';
  // Her own room: the picture behind her in chat.
  const room = builtInArt(persona.characterId)?.scene ?? useBoundStore.getState().characterArt[persona.characterId]?.chatBackgroundImagePath ?? '';
  const moment = await writeUntilItWorks(momentPrompt(who, mood, recent, { language, level: subject?.level ?? '' }) + genderNote(persona), { language, level: subject?.level ?? '' }, [], (draft) =>
    readStory({ ...(draft as Record<string, unknown>), places: [{ id: 'room', look: 'her room' }] }, [who], {
      id: crypto.randomUUID().slice(0, 8),
      kind: 'moment',
      subjectId: null,
      createdAt: new Date().toISOString(),
      language,
    }),
  );
  // Nothing to draw: her room is her chat scene, or a glow if that isn't drawn yet.
  moment.places = [{ id: 'room', look: 'her room', image: room }];
  await saveStory(moment);
}

async function drawPlace(story: Story, placeId: string): Promise<void> {
  await waitToDraw();
  const place = story.places.find((p) => p.id === placeId)!;
  place.image = await drawing(() => invoke<string>('generate_character_image', {
    kind: 't2i_base',
    positivePrompt: `${place.look}, scenery, background art, no humans, anime style, detailed, soft lighting`,
    negativePrompt: `${BASE_NEGATIVE}, people, person, character, girl, boy`,
    referenceImagePaths: [],
    inputImagePath: null,
    maskPng: null,
    loraName: null,
    loraWeight: null,
    width: SCENE_SIZE.width,
    height: SCENE_SIZE.height,
    cutout: false,
    referenceStrength: null,
    background: true,
  }));
  await saveStory(story);
}

async function makeProp(story: Story, propId: string): Promise<void> {
  const prop = story.props.find((p) => p.id === propId)!;
  // A real thing: a real photo, when the player lets the app on the web.
  if (prop.real && webAllowed()) {
    const photo = await invoke<{ path: string; credit: string } | null>('find_photo', { query: prop.name }).catch(() => null);
    if (photo) {
      prop.image = photo.path;
      prop.credit = photo.credit;
      return saveStory(story);
    }
  }
  if (!canDraw()) {
    // Neither: shown as its name, so the story isn't held up.
    prop.image = '';
    return saveStory(story);
  }
  await waitToDraw();
  prop.image = await drawing(() => invoke<string>('generate_character_image', {
    kind: 't2i_base',
    positivePrompt: `${prop.look}, a single object, centered, simple plain white background, no humans, clean illustration`,
    negativePrompt: `${BASE_NEGATIVE}, people, person, multiple objects, busy background`,
    referenceImagePaths: [],
    inputImagePath: null,
    maskPng: null,
    loraName: null,
    loraWeight: null,
    width: 768,
    height: 768,
    cutout: true,
    referenceStrength: null,
    background: true,
  }));
  await saveStory(story);
}

/** A line in its speaker's voice, as a file. */
async function sayLine(story: Story, beat: Beat): Promise<string> {
  await waitForQuiet();
  if (beat.kind !== 'line') return '';
  const { settings, proceduralCharacters, subjects } = useBoundStore.getState();
  const voice = voiceOf(beat.who, settings.voice.voices, proceduralCharacters);
  // The language the story is in: an old one in English is spoken in English.
  const language = story.language ?? subjects.find((s) => s.id === story.subjectId)?.language ?? '';
  const delivery = beat.mood === 'neutral' ? '' : `Sounding ${beat.mood}.`;
  const [path] = await invoke<[string, number]>('render_speech_file', { lines: spokenLines(beat.say, voice, language, delivery) });
  return path;
}

async function voiceLine(story: Story, sceneIndex: number, beatIndex: number): Promise<void> {
  const beat = story.scenes[sceneIndex].beats[beatIndex];
  if (beat.kind !== 'line') return;
  beat.audio = await sayLine(story, beat);
  await saveStory(story);
}

/** Lines that couldn't be voiced the last time they were tried, since the app started: tried again when it starts the next time. */
const mute = new Set<string>();

/** The voices a finished story hasn't got: it was made without the voice engine, or a line failed. */
function missingVoices(story: Story): GenerationTask[] {
  const key = storyKey(story);
  return silentLines(story)
    .map(([scene, beat]) => ({ scene, beat, key: `${key}:voice:${scene}:${beat}` }))
    .filter((line) => !mute.has(line.key))
    .map(({ scene, beat, key: line }) => ({
      key: line,
      label: `"${story.title}": the voice of a line`,
      run: async () => {
        mute.add(line);
        const audio = await sayLine(story, story.scenes[scene].beats[beat]);
        // Onto the story as it is by now: watched meanwhile, perhaps, or gone.
        const now = asset(key);
        if (!now) return;
        const current = JSON.parse(now) as Story;
        const said = current.scenes[scene]?.beats[beat];
        if (said?.kind !== 'line') return;
        said.audio = audio;
        await saveStory(current);
      },
    }));
}

/** Poses that couldn't be drawn since the app started: the stories go on with her chat sprite. */
const undrawn = new Set<string>();

/** What the cast of a story still need to be seen in it, and then for their lips to move. */
function castFrames(story: Story): { poses: GenerationTask[]; lips: GenerationTask[] } {
  const each = [...moodsIn(story)].map(([id, moods]) => storyFrames(id, moods));
  return { poses: each.flatMap((f) => f.poses).filter((t) => !undrawn.has(t.key)), lips: each.flatMap((f) => f.lips) };
}

/**
 * Why a story being made is standing still, by its key: waiting for an
 * engine, or an error. Shown on its card. Cleared when it moves again.
 */
const holds = new Map<string, string>();
export const storyHold = (story: Story) => holds.get(storyKey(story)) ?? null;

/** An engine that isn't there: waiting is better than making the story without it. */
const engineDown = (message: string) => /couldn't (reach|start|connect)|isn't (running|set up)|not running|connection refused|error sending request/i.test(message);

/**
 * One step of a story, made so that one bad step can't hold the story up
 * for good: tried twice, then the story goes on without it (a place without
 * a painting, a prop by its name, a line as text). Unless an engine is down:
 * then the story waits for it, and its card says so.
 */
function step(story: Story, key: string, label: string, make: () => Promise<void>, without: () => void): GenerationTask {
  const story_ = storyKey(story);
  return {
    key,
    label,
    run: async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          await make();
          holds.delete(story_);
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (engineDown(message)) {
            holds.set(story_, `Waiting: ${message}`);
            throw err;
          }
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            continue;
          }
          console.warn(`[stories] ${label}: ${message}; going on without it`);
          without();
          holds.delete(story_);
          await saveStory(story);
          return;
        }
      }
    },
  };
}

/** The next thing to make for a story, if it can be made now. */
function stepFor(story: Story): GenerationTask | null {
  const next = nextToMake(story, canVoice());
  const key = `${storyKey(story)}:`;
  if (!next || next.kind === 'voice') {
    // The places are painted: the cast, each in the moods they have in it. A moment is at once, with what there is.
    const pose = story.kind === 'story' ? castFrames(story).poses[0] : undefined;
    if (pose) return step(story, pose.key, `"${story.title}": ${pose.label}`, pose.run, () => void undrawn.add(pose.key));
  }
  if (!next && !voiceKnown() && silentLines(story).length) return null;
  if (!next) {
    return {
      key: `${key}ready`,
      label: `"${story.title}" is ready`,
      run: async () => {
        story.status = 'ready';
        holds.delete(storyKey(story));
        await saveStory(story);
        if (story.replaces) return dropReplaced(story);
        if (story.kind === 'story') notify({ kind: 'done', title: 'A new story is ready', text: story.title, action: { label: 'Watch', run: () => openStory(story) } });
      },
    };
  }
  if (next.kind === 'place') {
    const place = next.place;
    if (!canDraw()) {
      // No ComfyUI at all: the place is a glow. Set up but not working: the story waits for it.
      if (useBoundStore.getState().engines.comfy) {
        holds.set(storyKey(story), "Waiting for ComfyUI to paint the places: it isn't working right now (see Settings > Models).");
        return null;
      }
      return { key: `${key}place:${place.id}`, label: `"${story.title}": ${place.id}`, run: async () => ((place.image = ''), saveStory(story)) };
    }
    return step(story, `${key}place:${place.id}`, `"${story.title}": painting ${place.id.replace(/_/g, ' ')}`, () => drawPlace(story, place.id), () => (place.image = ''));
  }
  if (next.kind === 'prop') {
    const prop = next.prop;
    return step(story, `${key}prop:${prop.id}`, `"${story.title}": ${prop.name}`, () => makeProp(story, prop.id), () => (prop.image = ''));
  }
  const beat = story.scenes[next.scene].beats[next.beat];
  return step(story, `${key}voice:${next.scene}:${next.beat}`, `"${story.title}": voicing a line`, () => voiceLine(story, next.scene, next.beat), () => {
    if (beat.kind === 'line') beat.audio = '';
  });
}

/** Tries again what stopped the stories being made: after an engine came back, say. */
export function retryStories(): void {
  holds.clear();
  hurry(STORIES_GROUP, 'story:');
}

/** Why a story can't be written now, with what to do about it; null if it can. */
export function storyBlocker(): { reason: string; fix?: { label: string; run: () => void } } | null {
  const state = useBoundStore.getState();
  const go = (tab: Parameters<typeof state.setActiveTab>[0], section?: string) => () => {
    if (section) state.setSettingsSection(section);
    state.setActiveTab(tab);
  };
  if (!canWrite()) return { reason: "The language model isn't set up or running, and it writes the stories.", fix: { label: 'Models', run: go('settings', 'Models') } };
  if (!currentSubject()) return { reason: "Stories are about what you're learning: add a subject first.", fix: { label: 'Subjects', run: go('subjects') } };
  if (castable().length === 0) return { reason: 'None of your companions has a picture yet to act in it. They get one once her design is approved.', fix: { label: 'Studio', run: go('studio') } };
  return null;
}

/** The player wants another story now, from someone in particular or whoever's turn it is: it is written next, before other background work. */
export function askForStory(host: string | null = null): void {
  if (asked >= 3) return;
  asked++;
  askedHosts.push(host);
  hurry(STORIES_GROUP, 'story:');
}

/** The language a story's subject is learned in: '' for a subject that isn't a language, undefined if the subject is gone. */
function subjectLanguage(story: Story): string | undefined {
  return useBoundStore.getState().subjects.find((s) => s.id === story.subjectId)?.language;
}

/** A story written again is ready: it takes the old one's place. */
async function dropReplaced(story: Story): Promise<void> {
  const old = `story:${story.replaces}`;
  useBoundStore.getState().dropGeneratedAssets(old);
  await deleteGeneratedAssets(old);
}

/** Drops stories or moments, with everything made for them. */
async function dropStories(gone: Story[]): Promise<void> {
  for (const story of gone) {
    useBoundStore.getState().dropGeneratedAssets(storyKey(story));
    await deleteGeneratedAssets(storyKey(story));
  }
}

/** Stories in the wrong language for their subject, or with nobody in them, not being written again already, the newest first. */
function staleStories(known: Story[]): Story[] {
  const replaced = new Set(known.flatMap((s) => (s.replaces ? [s.replaces] : [])));
  return known
    .filter((s) => s.status === 'ready' && !replaced.has(s.id) && (wrongLanguage(s, subjectLanguage(s)) || (s.kind === 'story' && subjectLanguage(s) !== undefined && nobodyIn(s.scenes))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function openStory(story: Story): void {
  useBoundStore.getState().setPlayingStory(storyKey(story));
}

export const stories: Producer = {
  group: STORIES_GROUP,
  // Painting and voicing what is written doesn't need the language model; only writing does.
  available: () => true,
  missing: () => {
    const tasks: GenerationTask[] = [];
    const known = allStories();
    // Finish what was started first.
    for (const story of known.filter((s) => s.status === 'drawing')) {
      const step = stepFor(story);
      if (step) tasks.push(step);
    }
    const ready = known.filter((s) => s.status === 'ready');
    // What finished stories lack: their voices, if there were none then...
    if (canVoice()) tasks.push(...ready.flatMap(missingVoices));
    // ...and the cast as they stand in stories, then their lips. There are many: not while a story is being made or waited for, and last.
    const later: GenerationTask[] = [];
    if (asked === 0 && ready.length === known.length) {
      const acted = ready.filter((s) => s.kind === 'story').sort((a, b) => Number(a.seen) - Number(b.seen) || b.createdAt.localeCompare(a.createdAt)).map(castFrames);
      const all = [...acted.flatMap((f) => f.poses), ...acted.flatMap((f) => f.lips)];
      later.push(...all.filter((t, i) => all.findIndex((o) => o.key === t.key) === i));
    }
    const unwatched = known.filter((s) => s.kind === 'story' && !s.seen).length;
    if (!canWrite()) return [...tasks, ...later];
    if (unwatched < STORIES_WANTED + asked && currentSubject() && castable().length) tasks.push({ key: `story:new:${unwatched}`, label: 'Writing a story', run: writeStory });
    // Stories in the wrong language (before a language subject's were written in it), or narrated with nobody in them: written again, one at a time.
    const retelling = known.some((s) => s.replaces && s.status !== 'ready');
    // One that was ready but whose old story is still there (the app closed in between): the old one goes now.
    for (const done of known.filter((s) => s.replaces && s.status === 'ready' && known.some((o) => o.id === s.replaces)))
      tasks.push({ key: `story:replace:${done.id}`, label: `"${done.title}" replaces the old one`, run: () => dropReplaced(done) });
    const stale = retelling ? undefined : staleStories(known)[0];
    if (stale) tasks.push({ key: `story:retell:${stale.id}`, label: nobodyIn(stale.scenes) ? `Writing "${stale.title}" again, with the cast in it` : `Writing "${stale.title}" again in ${LANGUAGE_NAMES[subjectLanguage(stale) ?? ''] ?? 'its language'}`, run: () => writeOneStory(stale) });
    // Her moments, in the language of the subject: those from before, in English, go once one in it is ready.
    const language = currentSubject()?.language ?? '';
    for (const persona of castable().slice(0, 3)) {
      if (!waitingMoment(known, persona.characterId, language, false)) tasks.push({ key: `moment:new:${persona.characterId}`, label: `A moment with ${persona.displayName}`, run: () => writeMoment(persona) });
      const outdated = outdatedMoments(known, persona.characterId, language);
      if (outdated.length) tasks.push({ key: `moment:outdated:${persona.characterId}`, label: `${persona.displayName}'s moment in English makes way`, run: () => dropStories(outdated) });
    }
    // A moment that was only narrated, before that was refused: she isn't in it.
    const empty = known.filter((s) => s.kind === 'moment' && !s.seen && nobodyIn(s.scenes));
    if (empty.length) tasks.push({ key: 'moment:nobody', label: 'Moments with no one in them make way', run: () => dropStories(empty) });
    return [...tasks, ...later];
  },
};
