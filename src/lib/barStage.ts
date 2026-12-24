import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import { artSrc } from './artUrl';
import { builtInArt } from '../data/companionArt';
import { generateSprite } from './characterArt';
import { canDraw } from './generation/assets';
import type { GenerationTask, Producer } from './generation/queue';
import { hurry, requestGeneration } from './generation/queue';
import { POSE_LEVELS, allSlots, barLine, barPose, canVoice, canWrite, poseTasks, scriptOf, setSeated, voiceLine, writeScript } from './barScript';

/**
 * Getting the bar ready for a pull: who sits across it is known the moment
 * the player sits down, and the duel only starts once everything of hers
 * is made (her picture, her drinking poses, her lines, every line voiced)
 * and loaded, so that it plays without a gap. Her things go before all
 * other background work; the staging screen shows what is left and about
 * how long it takes. What can't be made at all (no ComfyUI, no voice) is
 * left out rather than waited for.
 */

export const BAR_GROUP = 'Getting the bar ready';

let seat: CompanionPersona | null = null;

/** Seconds each kind of thing takes here, learned as they are made; first guesses until then. */
const took: Record<Part, number> = { picture: 45, poses: 45, lines: 60, voice: 4 };
type Part = 'picture' | 'poses' | 'lines' | 'voice';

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

/** What is ready of hers and what isn't, and about how many seconds are left. Pure, given the store. */
export function stageOf(persona: CompanionPersona | null): { steps: StageStep[]; ready: boolean; secondsLeft: number } {
  if (!persona) return { steps: [], ready: true, secondsLeft: 0 };
  const id = persona.characterId;
  // The shipped characters come with their art; their drinking poses aren't drawn.
  const shipped = Boolean(builtInArt(id)?.sprite);
  const hasSprite = shipped || Boolean(useBoundStore.getState().characterArt[id]?.spriteImagePath);
  const steps: StageStep[] = [];
  if (canDraw() || hasSprite) steps.push({ part: 'picture', label: 'Her picture', done: hasSprite ? 1 : 0, total: 1 });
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
  const paths = [useBoundStore.getState().characterArt[id]?.spriteImagePath, ...POSE_LEVELS.map((level) => barPose(id, level))].filter((p): p is string => Boolean(p));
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
  available: () => seat !== null,
  missing: () => {
    const persona = seat;
    if (!persona) return [];
    const id = persona.characterId;
    const tasks: GenerationTask[] = [];
    if (canDraw() && !builtInArt(id)?.sprite && !useBoundStore.getState().characterArt[id]?.spriteImagePath) {
      tasks.push({ key: `barseat:${id}:sprite`, label: `${persona.displayName}'s picture, for the bar`, run: timed('picture', () => generateSprite(persona)) });
      // Her poses are drawn from it: next round.
      return tasks;
    }
    tasks.push(...poseTasks(persona, false).map((task) => ({ ...task, key: `barseat:${task.key}`, run: timed('poses', task.run) })));
    if (canWrite() && !scriptOf(id)) tasks.push({ key: `barseat:${id}:script`, label: `${persona.displayName}'s lines at the bar`, run: timed('lines', () => writeScript(persona)) });
    else if (canVoice()) {
      for (const slot of allSlots()) {
        if (!barLine(id, slot).path) tasks.push({ key: `barseat:${id}:${slot}`, label: `${persona.displayName}'s voice at the bar`, run: timed('voice', () => voiceLine(persona, slot)) });
      }
    }
    return tasks;
  },
};
