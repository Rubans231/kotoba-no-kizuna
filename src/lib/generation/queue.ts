import { useBoundStore } from '../../store/useBoundStore';
import { changeSettings } from '../settings';
import { failsForAll, offerFix } from '../recover';

/**
 * Makes what the app is missing, one thing at a time, in the background: shop
 * pictures, expression frames, companions for the Random banner.
 *
 * Nothing is remembered about a run. Each producer says what is missing now,
 * from what exists; so after a pause or a restart the run continues with what
 * wasn't made, and something made elsewhere is never made twice.
 */

export interface GenerationTask {
  /** The same task has the same key in every run. */
  key: string;
  /** For the progress bar. */
  label: string;
  run: () => Promise<void>;
}

export interface Producer {
  /** For the progress bar, such as "Shop pictures". */
  group: string;
  /** Whether it can make anything now, e.g. ComfyUI is set up. */
  available: () => boolean;
  /** What is still missing, in the order it should be made. */
  missing: () => Promise<GenerationTask[]> | GenerationTask[];
}

const producers: Producer[] = [];
/** Failed in this run. Tried again when the player starts the generation again, or at the next start. */
const failed = new Set<string>();
let running = false;
let askedAgain = false;
/** A group the player is waiting for: it goes first, and others stop for it after the item in hand. */
let urgent: string | null = null;

/** Adds a kind of thing to make. Call once, at startup. */
export function addProducer(producer: Producer): void {
  producers.push(producer);
}

const paused = () => useBoundStore.getState().settings.generationPaused;
const patch = (progress: Parameters<ReturnType<typeof useBoundStore.getState>['patchGeneration']>[0]) =>
  useBoundStore.getState().patchGeneration(progress);
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function missing(producer: Producer): Promise<GenerationTask[]> {
  if (!producer.available()) return [];
  try {
    return (await producer.missing()).filter((task) => !failed.has(task.key));
  } catch (err) {
    // One producer failing must not stop the others.
    patch({ error: `${producer.group}: ${errorText(err)}` });
    return [];
  }
}

/** How much is left in all, for the progress bar while paused. */
export async function countMissing(): Promise<number> {
  let count = 0;
  for (const producer of producers) count += (await missing(producer)).length;
  return count;
}

/** Makes what is missing, unless the player paused it. Call whenever something new may be missing. */
export function requestGeneration(): void {
  if (paused()) return;
  if (running) {
    askedAgain = true;
    return;
  }
  void run();
}

async function run(): Promise<void> {
  running = true;
  if (failed.size === 0) patch({ error: null });
  try {
    do {
      askedAgain = false;
      const order = urgent ? [...producers].sort((a, b) => Number(b.group === urgent) - Number(a.group === urgent)) : producers;
      round: for (const producer of order) {
        const tasks = await missing(producer);
        if (tasks.length === 0) {
          if (producer.group === urgent) urgent = null;
          continue;
        }
        // An error stays until it is tried again: the next group doing well doesn't make it good.
        patch({ running: true, group: producer.group, done: 0, total: tasks.length });
        for (const [done, task] of tasks.entries()) {
          if (paused()) return;
          // The player asked for something else: it goes next, and this group after it.
          if (urgent && urgent !== producer.group) {
            askedAgain = true;
            break round;
          }
          patch({ current: task.label, done });
          try {
            await task.run();
          } catch (err) {
            const message = errorText(err);
            failed.add(task.key);
            patch({ error: `${task.label}: ${message}` });
            useBoundStore.getState().addLog('error', `${producer.group}: ${task.label} failed: ${message}`);
            // A problem the app can fix (ComfyUI's missing packages): its button, then all of it again.
            offerFix(message, 'Background generation stopped', retryFailed);
            // The rest of this group would fail the same way.
            if (failsForAll(message)) {
              for (const rest of tasks.slice(done + 1)) failed.add(rest.key);
              break;
            }
          }
        }
        patch({ done: tasks.length });
      }
    } while (askedAgain && !paused());
  } finally {
    running = false;
    patch({ running: false, current: '' });
  }
}

/**
 * The player is waiting for this group (a story they asked for): it goes
 * next, after the item being made now. What failed before in it, by key
 * prefix, is tried again.
 */
export function hurry(group: string, retryPrefix?: string): void {
  urgent = group;
  if (retryPrefix) {
    for (const key of [...failed]) if (key.startsWith(retryPrefix)) failed.delete(key);
    patch({ error: null });
  }
  requestGeneration();
}

/** What the queue is doing, and whether a group is waiting to go next. */
export const urgentGroup = () => urgent;

/** Stops after the item being made now. What is left is made after resumeGeneration. */
export function pauseGeneration(): void {
  changeSettings({ generationPaused: true });
}

/** Everything that failed, once more (unless the player paused it: then when they go on). */
function retryFailed(): void {
  failed.clear();
  patch({ error: null });
  requestGeneration();
}

export function resumeGeneration(): void {
  changeSettings({ generationPaused: false });
  retryFailed();
}
