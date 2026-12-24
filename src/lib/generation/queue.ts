import { useBoundStore } from '../../store/useBoundStore';
import { changeSettings } from '../settings';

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
  try {
    do {
      askedAgain = false;
      for (const producer of producers) {
        const tasks = await missing(producer);
        if (tasks.length === 0) continue;
        patch({ running: true, group: producer.group, done: 0, total: tasks.length, error: null });
        for (const [done, task] of tasks.entries()) {
          if (paused()) return;
          patch({ current: task.label, done });
          try {
            await task.run();
          } catch (err) {
            failed.add(task.key);
            patch({ error: `${task.label}: ${errorText(err)}` });
            // The rest of this group would fail the same way.
            if (/couldn't (reach|start) comfyui|comfyui isn't/i.test(errorText(err))) {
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

/** Stops after the item being made now. What is left is made after resumeGeneration. */
export function pauseGeneration(): void {
  changeSettings({ generationPaused: true });
}

export function resumeGeneration(): void {
  failed.clear();
  changeSettings({ generationPaused: false });
  patch({ error: null });
  requestGeneration();
}
