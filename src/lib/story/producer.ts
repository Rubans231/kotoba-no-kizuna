import { invoke } from '@tauri-apps/api/core';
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
import { canDraw, recordAsset, waitToDraw } from '../generation/assets';
import type { GenerationTask, Producer } from '../generation/queue';
import { hurry } from '../generation/queue';
import { waitForQuiet } from '../generation/quiet';
import { MOMENT_MOODS, momentPrompt, nextToMake, normalizeStory, storyPrompt } from './story';
import type { Story } from './story';

/**
 * Makes stories and moments in the background, a step at a time, so that one
 * is always ready: the script (language model), each place and prop (ComfyUI,
 * or a photo from Wikimedia Commons for real things if the web is allowed),
 * and each line in its speaker's voice. Kept in generated_assets as
 * `story:<id>` and `moment:<characterId>:<id>`, updated after every step.
 */

/** Unwatched stories kept ready, and moments per companion. */
const STORIES_WANTED = 2;
export const STORIES_GROUP = 'Stories and moments';
/** Stories asked for with the button, beyond those kept ready. */
let asked = 0;
export const storiesAsked = () => asked;
const MOMENTS_WANTED = 1;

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
const webAllowed = () => {
  const { network } = useBoundStore.getState().settings;
  return network.enabled && network.web;
};

/** Companions who can appear: owned, with a picture. The one chatted with first. */
function castable(): CompanionPersona[] {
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

/** The next topic of a subject that no story has been about yet, round and round. */
function nextTopic(subject: { id: string; name: string; description: string; topics: string[] }): string {
  const told = allStories().filter((s) => s.subjectId === subject.id).length;
  const topics = subject.topics.length ? subject.topics : [subject.description || subject.name];
  return topics[told % topics.length];
}

async function write(prompt: string): Promise<unknown> {
  let lastError: unknown = null;
  // Small models sometimes break the JSON: twice more, then give up until next time.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const reply = await askModel(
        [
          { role: 'system', content: prompt },
          { role: 'user', content: 'Write it now, as JSON only.' },
        ],
        [],
        4096,
      );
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
      notify({ kind: 'error', title: "Couldn't write the story", text: err instanceof Error ? err.message : String(err) });
    }
    throw err;
  }
}

async function writeOneStory(): Promise<void> {
  await waitForQuiet();
  const subject = currentSubject();
  const cast = castable().slice(0, 2);
  if (!subject || cast.length === 0) return;
  const topic = nextTopic(subject);
  const people = cast.map((p) => ({ id: p.characterId, name: p.displayName, personality: p.personality, speechStyle: p.speechStyle }));
  const draft = await write(storyPrompt(subject, topic, people));
  const story = normalizeStory(draft as never, people, { id: crypto.randomUUID().slice(0, 8), kind: 'story', subjectId: subject.id, createdAt: new Date().toISOString() });
  if (!story) throw new Error('The model wrote a story with nothing to play');
  await saveStory(story);
}

async function writeMoment(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const mood = MOMENT_MOODS[Math.floor(Math.random() * MOMENT_MOODS.length)];
  const who = { id: persona.characterId, name: persona.displayName, personality: persona.personality, speechStyle: persona.speechStyle };
  const recent = currentSubject()?.name ?? '';
  const draft = (await write(momentPrompt(who, mood, recent))) as Record<string, unknown>;
  // Her own room: the picture behind her in chat.
  const room = builtInArt(persona.characterId)?.scene ?? useBoundStore.getState().characterArt[persona.characterId]?.chatBackgroundImagePath ?? '';
  const moment = normalizeStory({ ...draft, places: [{ id: 'room', look: 'her room' }] }, [who], {
    id: crypto.randomUUID().slice(0, 8),
    kind: 'moment',
    subjectId: null,
    createdAt: new Date().toISOString(),
  });
  if (!moment) throw new Error('The model wrote a moment with nothing in it');
  // Nothing to draw: her room is her chat scene, or a glow if that isn't drawn yet.
  moment.places = [{ id: 'room', look: 'her room', image: room }];
  await saveStory(moment);
}

async function drawPlace(story: Story, placeId: string): Promise<void> {
  await waitToDraw();
  const place = story.places.find((p) => p.id === placeId)!;
  place.image = await invoke<string>('generate_character_image', {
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
  });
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
  prop.image = await invoke<string>('generate_character_image', {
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
  });
  await saveStory(story);
}

async function voiceLine(story: Story, sceneIndex: number, beatIndex: number): Promise<void> {
  await waitForQuiet();
  const beat = story.scenes[sceneIndex].beats[beatIndex];
  if (beat.kind !== 'line') return;
  const { settings, proceduralCharacters, subjects } = useBoundStore.getState();
  const voice = voiceOf(beat.who, settings.voice.voices, proceduralCharacters);
  const language = subjects.find((s) => s.id === story.subjectId)?.language ?? '';
  const delivery = beat.mood === 'neutral' ? '' : `Sounding ${beat.mood}.`;
  const [path] = await invoke<[string, number]>('render_speech_file', { lines: spokenLines(beat.say, voice, language, delivery) });
  beat.audio = path;
  await saveStory(story);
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
  if (!next) {
    return {
      key: `${key}ready`,
      label: `"${story.title}" is ready`,
      run: async () => {
        story.status = 'ready';
        holds.delete(storyKey(story));
        await saveStory(story);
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

/** The player wants another story now: it is written next, before other background work. */
export function askForStory(): void {
  asked = Math.min(asked + 1, 3);
  hurry(STORIES_GROUP, 'story:');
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
    const unwatched = known.filter((s) => s.kind === 'story' && !s.seen).length;
    if (!canWrite()) return tasks;
    if (unwatched < STORIES_WANTED + asked && currentSubject() && castable().length) tasks.push({ key: `story:new:${unwatched}`, label: 'Writing a story', run: writeStory });
    for (const persona of castable().slice(0, 3)) {
      const waiting = known.filter((s) => s.kind === 'moment' && s.cast[0] === persona.characterId && !s.seen).length;
      if (waiting < MOMENTS_WANTED) tasks.push({ key: `moment:new:${persona.characterId}`, label: `A moment with ${persona.displayName}`, run: () => writeMoment(persona) });
    }
    return tasks;
  },
};
