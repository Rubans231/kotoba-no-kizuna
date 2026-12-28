import { useBoundStore } from '../../store/useBoundStore';
import { changeSettings } from '../settings';
import { failsForAll, offerFix } from '../recover';
import { inOrder, moveGroup } from './order';

/**
 * Makes what the app is missing, one thing at a time, in the background: shop
 * pictures, expression frames, companions for the Random banner.
 *
 * Nothing is remembered about a run. Each producer says what is missing now,
 * from what exists; so after a pause or a restart the run continues with what
 * wasn't made, and something made elsewhere is never made twice.
 *
 * The player can see all of it (queued) and change what goes first: a group's
 * place is kept (setting generationOrder), an item asked for is just next.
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
/** Failed in this run, and why. Tried again when the player starts the generation again, or at the next start. */
const failed = new Map<string, string>();
let running = false;
let askedAgain = false;
/** A group the player is waiting for: it goes first, and others stop for it after the item in hand. */
let urgent: string | null = null;
/** Items the player put before everything else, by key. */
let asked: string[] = [];
/** The key of the item in hand. */
let making: string | null = null;
/** The player changed the order: looked at again after the item in hand. */
let reordered = false;

/** Adds a kind of thing to make. Call once, at startup. */
export function addProducer(producer: Producer): void {
  producers.push(producer);
}

const paused = () => useBoundStore.getState().settings.generationPaused;
const patch = (progress: Parameters<ReturnType<typeof useBoundStore.getState>['patchGeneration']>[0]) =>
  useBoundStore.getState().patchGeneration(progress);
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Everything a producer hasn't made, also what failed. */
async function unmade(producer: Producer): Promise<GenerationTask[]> {
  if (!producer.available()) return [];
  try {
    return await producer.missing();
  } catch (err) {
    // One producer failing must not stop the others.
    patch({ error: `${producer.group}: ${errorText(err)}` });
    return [];
  }
}

const missing = async (producer: Producer) => (await unmade(producer)).filter((task) => !failed.has(task.key));

/** The producers as the player has them, and first of all what they wait for. */
function ordered(): Producer[] {
  const order = inOrder(producers.map((p) => p.group), useBoundStore.getState().settings.generationOrder);
  const place = (p: Producer) => (p.group === urgent ? -1 : order.indexOf(p.group));
  return [...producers].sort((a, b) => place(a) - place(b));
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

/** Makes these, one after the other, until they are done, the player pauses it, or something else goes before the rest. */
async function make(producer: Producer, tasks: GenerationTask[]): Promise<'done' | 'paused' | 'changed'> {
  // An error stays until it is tried again: the next group doing well doesn't make it good.
  patch({ running: true, group: producer.group, done: 0, total: tasks.length });
  for (const [done, task] of tasks.entries()) {
    if (paused()) return 'paused';
    // The player asked for something else: it goes next, and this group after it.
    if (done > 0 && (asked.length > 0 || reordered)) return 'changed';
    if (urgent && urgent !== producer.group && !asked.includes(task.key)) return 'changed';
    making = task.key;
    patch({ current: task.label, done });
    try {
      await task.run();
    } catch (err) {
      const message = errorText(err);
      failed.set(task.key, message);
      patch({ error: `${task.label}: ${message}` });
      useBoundStore.getState().addLog('error', `${producer.group}: ${task.label} failed: ${message}`);
      // A problem the app can fix (ComfyUI's missing packages): its button, then all of it again.
      offerFix(message, 'Background generation stopped', retryFailed);
      // The rest of this group would fail the same way.
      if (failsForAll(message)) {
        for (const rest of tasks.slice(done + 1)) failed.set(rest.key, message);
        break;
      }
    } finally {
      making = null;
    }
  }
  patch({ done: tasks.length });
  return 'done';
}

/** What the player put first, in the order they did. */
async function makeAsked(): Promise<void> {
  while (asked.length > 0 && !paused()) {
    const [key] = asked;
    for (const producer of producers) {
      const task = (await missing(producer)).find((t) => t.key === key);
      if (!task) continue;
      if ((await make(producer, [task])) === 'paused') return;
      break;
    }
    asked = asked.filter((k) => k !== key);
  }
}

async function run(): Promise<void> {
  running = true;
  if (failed.size === 0) patch({ error: null });
  try {
    do {
      askedAgain = false;
      reordered = false;
      await makeAsked();
      for (const producer of ordered()) {
        if (asked.length > 0 || reordered) {
          askedAgain = true;
          break;
        }
        const tasks = await missing(producer);
        if (tasks.length === 0) {
          if (producer.group === urgent) urgent = null;
          continue;
        }
        const ended = await make(producer, tasks);
        if (ended === 'paused') return;
        if (ended === 'changed') {
          askedAgain = true;
          break;
        }
        // What was made may be a step of something: the next one isn't left until someone asks again.
        if ((await missing(producer)).some((task) => !tasks.some((made) => made.key === task.key))) askedAgain = true;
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
    for (const key of [...failed.keys()]) if (key.startsWith(retryPrefix)) failed.delete(key);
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

// --- The queue as the player sees it, and changes it. ---

export interface QueuedItem {
  key: string;
  label: string;
  /** Being made now, put before the others, waiting, or why it failed. */
  state: 'making' | 'next' | 'waiting' | { failed: string };
}

export interface QueuedGroup {
  group: string;
  items: QueuedItem[];
}

/** All there is to make, in the order it will be: first what the player put first, then group by group. */
export async function queued(): Promise<QueuedGroup[]> {
  const groups: QueuedGroup[] = [];
  for (const producer of ordered()) {
    const items = (await unmade(producer)).map(({ key, label }): QueuedItem => {
      const why = failed.get(key);
      return { key, label, state: key === making ? 'making' : why !== undefined ? { failed: why } : asked.includes(key) ? 'next' : 'waiting' };
    });
    const place = (item: QueuedItem) => (item.state === 'making' ? -1 : asked.includes(item.key) ? asked.indexOf(item.key) : typeof item.state === 'object' ? Infinity : asked.length);
    if (items.length > 0) groups.push({ group: producer.group, items: items.sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b))) });
  }
  return groups;
}

/** This item next, after the one in hand; tried again if it had failed. */
export function makeNext(key: string): void {
  failed.delete(key);
  if (failed.size === 0) patch({ error: null });
  asked = [key, ...asked.filter((k) => k !== key)];
  requestGeneration();
}

/** A group earlier or later; kept. `shown`: the groups the player sees, in order. */
export function changeOrder(shown: string[], group: string, to: -1 | 1 | 'top'): void {
  const order = inOrder(producers.map((p) => p.group), useBoundStore.getState().settings.generationOrder);
  changeSettings({ generationOrder: moveGroup(order, shown, group, to) });
  reordered = true;
  requestGeneration();
}

/** The app's own order again. */
export function resetOrder(): void {
  changeSettings({ generationOrder: [] });
  reordered = true;
  requestGeneration();
}
