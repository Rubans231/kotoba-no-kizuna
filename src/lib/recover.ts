import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { changeSettings } from './settings';
import { reconfigureEngines } from './engines';
import { notify } from './notify';

/**
 * Problems the app knows how to fix by itself, found by their error message:
 * the player gets a button instead of a command to run, and can let the app
 * do it without asking next time (setting `autoFix`). A download is only ever
 * started by that button or that setting.
 */
export interface Fix {
  id: string;
  /** What the button says. */
  action: string;
  /** What it will do, in a sentence. */
  explain: string;
  run: () => Promise<void>;
}

const SAM2: Fix = {
  id: 'sam2',
  action: 'Download SAM2 and try again',
  explain: 'SAM2 cuts characters out of their background. It is about 470 MB, downloaded once from Hugging Face and checked against its known checksum.',
  run: () => invoke('download_sam2'),
};

/** ComfyUI's code was updated, its venv's packages weren't (src-tauri/src/engines/repair.rs). */
const COMFYUI_PACKAGES: Fix = {
  id: 'comfyui-packages',
  action: 'Repair ComfyUI',
  explain:
    "Installs the Python packages that ComfyUI's requirements.txt (and its custom nodes') lists and its venv doesn't have, the ones named above, into that venv only. Packages already there are kept.",
  run: () => invoke('repair_comfyui'),
};

/** The fix for an error, if there is one. */
export function fixFor(error: string | null | undefined): Fix | null {
  if (!error) return null;
  if (/SAM2 model not installed|download-sam2\.sh/i.test(error)) return SAM2;
  if (/ComfyUI was updated but its Python packages weren't/i.test(error)) return COMFYUI_PACKAGES;
  return null;
}

const running = new Map<string, Promise<void>>();

/** Runs a fix once at a time, however many places ask for it. */
export function runFix(fix: Fix): Promise<void> {
  let run = running.get(fix.id);
  if (!run) {
    run = fix.run().finally(() => running.delete(fix.id));
    running.set(fix.id, run);
  }
  return run;
}

export const autoFixOn = () => useBoundStore.getState().settings.autoFix;
export const setAutoFix = (autoFix: boolean) => {
  changeSettings({ autoFix });
  // The backend fixes some by itself, as an engine starts.
  void reconfigureEngines().catch(() => {});
};

/**
 * For an error shown only in the log (background work): a notification with
 * the fix's button, which then calls `retry`; with autoFix on, the fix runs
 * at once. Returns whether there was a fix.
 */
export function offerFix(error: string, title: string, retry: () => void): boolean {
  const fix = fixFor(error);
  if (!fix) return false;
  const id = `fix:${fix.id}`;
  const go = () =>
    runFix(fix).then(retry, (err: unknown) => notify({ id, kind: 'error', title: `${fix.action} failed`, text: err instanceof Error ? err.message : String(err) }));
  if (autoFixOn()) void go();
  else notify({ id, kind: 'error', title, text: error,action: { label: fix.action, run: () => void go() }, lasting: true });
  return true;
}
