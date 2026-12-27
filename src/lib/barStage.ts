import { useBoundStore } from '../store/useBoundStore';
import { companionPool, pooledPersonas } from './generation/companionPool';
import { notify } from './notify';
import type { CompanionPersona } from '../core/types/companion';
import { artSrc } from './artUrl';
import { builtInArt } from '../data/companionArt';
import { generateSplash, generateSprite } from './characterArt';
import { splashCutout } from './generation/splashCutouts';
import { canDraw } from './generation/assets';
import type { GenerationTask, Producer } from './generation/queue';
import { hurry, requestGeneration } from './generation/queue';
import { POSE_LEVELS, allSlots, barLine, barPose, canVoice, canWrite, poseTasks, scriptOf, setSeated, voiceLine, writeScript } from './barScript';

/**
 * Getting the bar ready for a pull: who sits across it is known the moment
 * the player sits down, and the duel only starts once everything of hers
 * is made (her picture, her splash art for if she is won, her drinking poses, her lines, every line voiced)
 * and loaded, so that it plays without a gap. Her things go before all
 * other background work; the staging screen shows what is left and about
 * how long it takes. What can't be made at all (no ComfyUI, no voice) is
 * left out rather than waited for.
 */

export const BAR_GROUP = 'Getting the bar ready';

let seat: CompanionPersona | null = null;
/** The player asked for the bar to be readied first: everyone who may sit there. */
let preparing = false;

/** Seconds each kind of thing takes here, learned as they are made; first guesses until then. */
const took: Record<Part, number> = { picture: 45, splash: 60, poses: 45, lines: 60, voice: 4 };
type Part = 'picture' | 'splash' | 'poses' | 'lines' | 'voice';

function timed(part: Part, run: () => Promise<void>): () => Promise<void> {
  return async () => {
    const start = performance.now();
    await run();
    const seconds = (performance.now() - start) / 1000;
    // Each one counts, the recent ones most.
    took[part] = took[part] * 0.6 + seconds * 0.4;
  };
}

/** Puts her at the bar: her things are made next, before anything else. */
export function seatAtBar(persona: CompanionPersona | null): void {
  seat = persona;
  setSeated(persona?.characterId ?? null);
  if (persona) hurry(BAR_GROUP);
  else requestGeneration();
}

export interface StageStep {
  part: Part;
  label: string;
  done: number;
  total: number;
}

const hasSplash = (id: string) => Boolean(builtInArt(id)?.splash || useBoundStore.getState().characterArt[id]?.splashImagePath);

/** What is ready of hers and what isn't, and about how many seconds are left. Pure, given the store. */
export function stageOf(persona: CompanionPersona | null): { steps: StageStep[]; ready: boolean; secondsLeft: number } {
  if (!persona) return { steps: [], ready: true, secondsLeft: 0 };
  const id = persona.characterId;
  // The shipped characters come with their art; their drinking poses aren't drawn.
  const shipped = Boolean(builtInArt(id)?.sprite);
  const hasSprite = shipped || Boolean(useBoundStore.getState().characterArt[id]?.spriteImagePath);
  const steps: StageStep[] = [];
  if (canDraw() || hasSprite) steps.push({ part: 'picture', label: 'Her picture', done: hasSprite ? 1 : 0, total: 1 });
  // Won, she takes the screen with it: it can't be drawn then.
  if (canDraw() && !shipped) steps.push({ part: 'splash', label: 'Splash art, for when you win', done: hasSplash(id) ? 1 : 0, total: 1 });
  if (canDraw() && !shipped) steps.push({ part: 'poses', label: 'Her poses as she drinks', done: POSE_LEVELS.filter((level) => barPose(id, level)).length, total: POSE_LEVELS.length });
  if (canWrite()) steps.push({ part: 'lines', label: 'What she says, in her own words', done: scriptOf(id) ? 1 : 0, total: 1 });
  if (canVoice()) {
    const slots = allSlots();
    steps.push({ part: 'voice', label: 'Her voice', done: slots.filter((slot) => barLine(id, slot).path).length, total: slots.length });
  }
  const secondsLeft = steps.reduce((sum, step) => sum + (step.total - step.done) * took[step.part], 0);
  return { steps, ready: steps.every((step) => step.done >= step.total), secondsLeft: Math.round(secondsLeft) };
}

/** A rough time, as a person would say it. Pure. */
export function aboutHowLong(seconds: number): string {
  if (seconds <= 0) return 'almost there';
  if (seconds < 60) return `about ${Math.max(5, Math.round(seconds / 5) * 5)} seconds`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? 'about a minute' : `about ${minutes} minutes`;
}

/** Her pictures in memory, so that switching to one shows it at once. */
export async function preloadSeat(persona: CompanionPersona | null): Promise<void> {
  if (!persona) return;
  const id = persona.characterId;
  const art = useBoundStore.getState().characterArt[id];
  const paths = [art?.spriteImagePath, art?.splashImagePath, splashCutout(id), ...POSE_LEVELS.map((level) => barPose(id, level))].filter((p): p is string => Boolean(p));
  await Promise.all(
    paths.map(async (path) => {
      const image = new Image();
      image.src = artSrc(path) ?? path;
      await image.decode().catch(() => {});
    }),
  );
}

/** In the order that keeps each engine busy once: pictures (ComfyUI), words (the language model), voice. */
export const barStage: Producer = {
  group: BAR_GROUP,
  available: () => seat !== null || preparing,
  missing: async () => {
    const people = seat ? [seat] : preparing ? pooledPersonas() : [];
    const tasks: GenerationTask[] = [];
    // Everyone who may sit there first, when there are not enough of them yet.
    if (preparing && !poolFull()) tasks.push(...(await companionPool.missing()).map((task) => ({ ...task, label: 'The bar: someone to sit there' })));
    for (const persona of people) tasks.push(...stepsFor(persona));
    return tasks;
  },
};

/** What is still to make for her, in the order that keeps each engine busy once. */
function stepsFor(persona: CompanionPersona): GenerationTask[] {
    const id = persona.characterId;
    const tasks: GenerationTask[] = [];
    if (canDraw() && !builtInArt(id)?.sprite && !useBoundStore.getState().characterArt[id]?.spriteImagePath) {
      tasks.push({ key: `barseat:${id}:sprite`, label: 'The bar: her picture', run: timed('picture', () => generateSprite(persona)) });
      // Her splash art and poses are drawn from it: next round.
      return tasks;
    }
    if (canDraw() && !hasSplash(id)) tasks.push({ key: `barseat:${id}:splash`, label: 'The bar: splash art', run: timed('splash', () => generateSplash(persona)) });
    tasks.push(...poseTasks(persona, false).map((task) => ({ ...task, key: `barseat:${task.key}`, label: 'The bar: her poses', run: timed('poses', task.run) })));
    if (canWrite() && !scriptOf(id)) tasks.push({ key: `barseat:${id}:script`, label: 'The bar: what she says', run: timed('lines', () => writeScript(persona)) });
    else if (canVoice()) {
      for (const slot of allSlots()) {
        if (!barLine(id, slot).path) tasks.push({ key: `barseat:${id}:${slot}`, label: 'The bar: her voice', run: timed('voice', () => voiceLine(persona, slot)) });
      }
    }
    return tasks;
}



// ---------------------------------------------------------------------------
// The bar as a whole: ready before anyone sits down
// ---------------------------------------------------------------------------

/** The steps, for everyone who may sit there. */
const EVERYONE: Record<Part, string> = { picture: 'Pictures', splash: 'Splash art', poses: 'Drinking poses', lines: 'What they say', voice: 'Voices' };

/** Whether someone of each rarity waits in the pool (only if one can be written). */
function poolFull(): boolean {
  if (!canWrite()) return true;
  const rarities = new Set(pooledPersonas().map((p) => p.rarity));
  return [3, 4, 5].every((r) => rarities.has(r as 3 | 4 | 5));
}

/**
 * Whether the bar is ready for a pull: everyone who may sit across it
 * (every companion in the pool) has everything made. Checked before the
 * player pays, so nobody is let in to wait.
 */
export function barReadiness(): { ready: boolean; steps: StageStep[]; secondsLeft: number } {
  const people = pooledPersonas();
  const merged = new Map<Part, StageStep>();
  let secondsLeft = 0;
  for (const persona of people) {
    const stage = stageOf(persona);
    secondsLeft += stage.secondsLeft;
    for (const step of stage.steps) {
      const before = merged.get(step.part);
      merged.set(step.part, before ? { ...before, done: before.done + step.done, total: before.total + step.total } : { ...step, label: EVERYONE[step.part] });
    }
  }
  const full = poolFull();
  const steps = [...(full ? [] : [{ part: 'lines' as Part, label: 'Someone of every rarity to sit there', done: 0, total: 1 }]), ...merged.values()];
  if (!full) secondsLeft += took.lines * 2;
  return { ready: full && steps.every((s) => s.done >= s.total), steps, secondsLeft: Math.round(secondsLeft) };
}

const PROGRESS_ID = 'bar-progress';
const READY_ID = 'bar-ready';
const sitDownListeners = new Set<() => void>();
let sitDownWanted = false;

/** The player wants to sit down: to the Random banner. */
export function sitDown(): void {
  sitDownWanted = true;
  useBoundStore.getState().setActiveTab('gacha');
  for (const listener of sitDownListeners) listener();
}

/** Called when the player asks to sit down; returns the unsubscribe. */
export function onSitDown(listener: () => void): () => void {
  sitDownListeners.add(listener);
  return () => sitDownListeners.delete(listener);
}

/** Whether the player asked to sit down, once. */
export function takeSitDown(): boolean {
  const wanted = sitDownWanted;
  sitDownWanted = false;
  return wanted;
}
export const wantsSitDown = () => sitDownWanted;

/** How the bar is getting on, in words. Pure. */
export function progressText(steps: StageStep[], secondsLeft: number): string {
  const left = steps.filter((s) => s.done < s.total).map((s) => (s.total > 1 ? `${s.label.toLowerCase()} ${s.done}/${s.total}` : s.label.toLowerCase()));
  const time = aboutHowLong(secondsLeft);
  return `${left.length ? `Still to make: ${left.join(', ')}. ` : ''}${time[0].toUpperCase()}${time.slice(1)} left.`;
}

let shown = '';
let progressDismissed = false;
let watching = false;

/** Gets the whole bar ready before anything else, showing how it goes, and says when it is. */
export function prepareBar(): void {
  preparing = true;
  shown = '';
  progressDismissed = false;
  hurry(BAR_GROUP);
  watch();
  check();
}

function check(): void {
  if (!preparing) return;
  const state = useBoundStore.getState();
  const { steps, ready, secondsLeft } = barReadiness();
  if (ready) {
    preparing = false;
    state.dismissNotification(PROGRESS_ID);
    notify({ id: READY_ID, kind: 'done', title: 'The bar is ready', text: 'Everyone who may sit across from you is ready: pictures, poses, words and voice.', action: { label: 'Sit down', run: sitDown } });
    return;
  }
  // The player closed it: no more of it until the bar is ready.
  if (shown && !state.notifications.some((n) => n.id === PROGRESS_ID)) progressDismissed = true;
  if (progressDismissed) return;
  const text = progressText(steps, secondsLeft);
  if (text === shown) return;
  shown = text;
  const done = steps.reduce((sum, s) => sum + s.done, 0);
  const total = steps.reduce((sum, s) => sum + s.total, 0);
  notify({ id: PROGRESS_ID, kind: 'message', title: 'Getting the bar ready', text, progress: total ? done / total : 0 });
}

function watch(): void {
  if (watching) return;
  watching = true;
  useBoundStore.subscribe((now, before) => {
    if (now.generatedAssets !== before.generatedAssets || now.characterArt !== before.characterArt || now.engines !== before.engines) check();
  });
}
