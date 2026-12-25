import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CardMemory, EngineStatus } from '../core/types/engine';
import type { CatalogModel, FoundModel } from '../core/types/models';
import { chooseModel, downloadModel, formatBytes } from './models';
import { stopEngine } from './engines';
import { notify } from './notify';
import { today } from './today';

/**
 * The graphics card's memory, watched for the player (src-tauri/src/engines/):
 * when the language model doesn't fit and is split with the processor, or
 * runs on it, the player is told that replies are slower and offered a
 * lighter model that fits, one already on the computer first. When it is back
 * on the card, they are told that too.
 */

/** What the driver, the screen and the rest of the model need besides its file, MB. */
const BESIDES_THE_FILE_MB = 1800;

export const graphicsMemory = () => invoke<CardMemory | null>('graphics_memory').catch(() => null);

export interface Lighter {
  name: string;
  sizeMb: number;
  /** On this computer already. */
  path: string | null;
  /** To download, if not. */
  model: CatalogModel | null;
}

/**
 * The best language model that fits all on a card of `cardMb`, lighter than
 * the one of `currentMb`: the largest that fits, one already on the computer
 * over one to download of about the same size. Null if none. Pure.
 */
export function lighterModel(currentMb: number, cardMb: number, found: FoundModel[], catalog: CatalogModel[]): Lighter | null {
  const fits = (sizeMb: number) => sizeMb + BESIDES_THE_FILE_MB <= cardMb && sizeMb < currentMb * 0.9;
  const here: Lighter[] = found.filter((m) => m.engine === 'llm' && fits(m.sizeMb)).map((m) => ({ name: m.name, sizeMb: m.sizeMb, path: m.path, model: null }));
  const names = new Set(found.map((m) => m.name.toLowerCase()));
  const toGet: Lighter[] = catalog
    .filter((m) => m.engine === 'llm' && fits(m.bytes / 1_048_576) && !names.has(m.file.toLowerCase()))
    .map((m) => ({ name: m.name, sizeMb: m.bytes / 1_048_576, path: null, model: m }));
  // Already here wins unless one to download is much bigger (a better model).
  const best = [...here, ...toGet].sort((a, b) => b.sizeMb + (b.path ? 1500 : 0) - (a.sizeMb + (a.path ? 1500 : 0)));
  return best[0] ?? null;
}

/** What to tell the player about the language model's place. Pure. */
export function placementNotice(status: EngineStatus): { title: string; text: string } | null {
  if (status.state !== 'running') return null;
  if (status.placement === 'partial') {
    return {
      title: "The language model doesn't fit on your graphics card",
      text: `${status.gpuLayers} of its ${status.layers} layers are on the card, the rest on the processor: replies are slower.`,
    };
  }
  if (status.placement === 'cpu') {
    return { title: 'The language model runs on the processor', text: 'There is no room on the graphics card for it: replies are much slower.' };
  }
  return null;
}

async function switchTo(lighter: Lighter): Promise<void> {
  let path = lighter.path;
  if (!path && lighter.model) {
    notify({ id: 'vram', kind: 'message', title: `Downloading ${lighter.name}`, text: `${formatBytes(lighter.model.bytes)}. It is used once it is here.` });
    path = await downloadModel(lighter.model);
  }
  if (!path) return;
  chooseModel('llm', path);
  // Started again with it on the next message; if it doesn't fit either, that is news (another model).
  stopEngine('llm');
  notify({ id: 'vram', kind: 'done', title: `Now using ${lighter.name}`, text: 'It fits on your graphics card: full speed.' });
}

/** How long it has to stay on the card before "back on the card" is worth saying. */
const SETTLED_MS = 60_000;

/**
 * When to tell the player, so that they are told once, not with every chat:
 * a model that doesn't fit is news once a day (remembered across restarts,
 * in `storage`), and "back on the card" only once it has stayed there for a
 * minute, so a model going briefly on the card while it restarts says
 * nothing. Another model is news again. Pure but for `storage` and `now`.
 */
export class PlacementWatch {
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
  private readonly today: () => string;
  private readonly later: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;

  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>, today: () => string, later: (run: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout) {
    this.storage = storage;
    this.today = today;
    this.later = later;
  }

  private key(model: string) {
    return `kotoba:vram:${model}`;
  }

  /** What to say now about `model`, given its status: warn, or (after a while, via `onSettled`) back on the card. */
  seen(model: string, status: EngineStatus, onSettled: () => void): 'warn' | null {
    const told = this.storage.getItem(this.key(model));
    if (placementNotice(status)) {
      clearTimeout(this.settleTimer);
      if (told === this.today() || told === `back:${this.today()}`) return null;
      this.storage.setItem(this.key(model), this.today());
      return 'warn';
    }
    if (status.state === 'running' && status.placement === 'card' && told === this.today()) {
      clearTimeout(this.settleTimer);
      this.settleTimer = this.later(() => {
        // Said once: a later flip today stays quiet too.
        this.storage.setItem(this.key(model), `back:${this.today()}`);
        onSettled();
      }, SETTLED_MS);
    }
    if (status.state !== 'running') clearTimeout(this.settleTimer);
    return null;
  }
}

/** The model the status is about: the chosen file, else its size and layers. */
function modelOf(status: EngineStatus): string {
  return useBoundStore.getState().settings.engines.models.llm ?? `${status.layers ?? '?'}x${status.memoryMb ?? '?'}`;
}

/** A button's label: a model's name without its file ending, cut if long. */
export function shortName(name: string, max = 26): string {
  const plain = name.replace(/\.gguf$/i, '');
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

let watch: PlacementWatch | null = null;

async function onStatus(status: EngineStatus): Promise<void> {
  watch ??= new PlacementWatch(localStorage, today);
  const notice = placementNotice(status);
  const said = watch.seen(modelOf(status), status, () =>
    notify({ id: 'vram', kind: 'done', title: 'The language model is back on the graphics card', text: 'Replies are at full speed again.' }),
  );
  if (said !== 'warn' || !notice) return;
  const card = await graphicsMemory();
  const { foundModels, catalog } = useBoundStore.getState();
  const currentMb = Math.max(0, (status.memoryMb ?? 0) - 1200);
  const lighter = card ? lighterModel(currentMb, card.totalMb, foundModels, catalog?.models ?? []) : null;
  notify({
    id: 'vram',
    kind: 'message',
    title: notice.title,
    text: lighter ? `${notice.text} ${lighter.name} (${formatBytes(lighter.sizeMb * 1_048_576)}) would fit.` : notice.text,
    ...(lighter && { action: { label: lighter.path ? `Use ${shortName(lighter.name)}` : `Download ${shortName(lighter.name)}`, run: () => void switchTo(lighter) } }),
  });
}

/** Watches where the language model runs. Call once at startup. */
export function watchGraphicsMemory(): void {
  let before: EngineStatus | undefined;
  useBoundStore.subscribe((state) => {
    const now = state.engines.llm;
    if (!now || now === before) return;
    const changed = !before || before.placement !== now.placement || before.state !== now.state;
    before = now;
    if (changed) void onStatus(now);
  });
}
