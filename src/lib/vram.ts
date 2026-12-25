import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CardMemory, EngineStatus } from '../core/types/engine';
import type { CatalogModel, FoundModel } from '../core/types/models';
import { chooseModel, downloadModel, formatBytes } from './models';
import { stopEngine } from './engines';
import { notify } from './notify';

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
  // Another model: if it doesn't fit either, that is news again.
  warned = false;
  // Started again with it on the next message.
  stopEngine('llm');
  notify({ id: 'vram', kind: 'done', title: `Now using ${lighter.name}`, text: 'It fits on your graphics card: full speed.' });
}

let warned = false;

async function onStatus(status: EngineStatus): Promise<void> {
  const notice = placementNotice(status);
  if (!notice) {
    if (warned && status.state === 'running' && status.placement === 'card') {
      warned = false;
      notify({ id: 'vram', kind: 'done', title: 'The language model is back on the graphics card', text: 'Replies are at full speed again.' });
    }
    return;
  }
  if (warned) return;
  warned = true;
  const card = await graphicsMemory();
  const { foundModels, catalog } = useBoundStore.getState();
  const currentMb = Math.max(0, (status.memoryMb ?? 0) - 1200);
  const lighter = card ? lighterModel(currentMb, card.totalMb, foundModels, catalog?.models ?? []) : null;
  notify({
    id: 'vram',
    kind: 'message',
    title: notice.title,
    text: lighter ? `${notice.text} ${lighter.name} (${formatBytes(lighter.sizeMb * 1_048_576)}) would fit.` : notice.text,
    ...(lighter && { action: { label: lighter.path ? `Use ${lighter.name}` : `Download ${lighter.name}`, run: () => void switchTo(lighter) } }),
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
