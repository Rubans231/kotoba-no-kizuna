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

/** Whether what needs ComfyUI (or what this fix brings) would fail the same way again: no use trying the rest. */
export const failsForAll = (error: string) => /couldn't (reach comfyui|start)|comfyui isn't/i.test(error) || fixFor(error) !== null;

const running = new Map<string, Promise<void>>();
/** What failed for want of each fix, by its id: tried again once it has run, whoever ran it. */
const waiting = new Map<string, Set<() => void>>();
/** Run by themselves already, this session: if the problem comes back, the player is asked. */
const ranAlone = new Set<string>();

/** Runs a fix once at a time, however many places ask for it; then whatever waited for it. */
export function runFix(fix: Fix): Promise<void> {
  let run = running.get(fix.id);
  if (!run) {
    run = fix
      .run()
      .then(() => {
        const retries = waiting.get(fix.id);
        waiting.delete(fix.id);
        useBoundStore.getState().dismissNotification(`fix:${fix.id}`);
        retries?.forEach((retry) => retry());
      })
      .finally(() => running.delete(fix.id));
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
 * For an error of background work: a notification with the fix's button. Once
 * the fix has run, there or anywhere else (the Studio's button), `retry` is
 * called. With autoFix on it runs at once, but only once a session. Returns
 * whether there was a fix.
 */
export function offerFix(error: string, title: string, retry: () => void): boolean {
  const fix = fixFor(error);
  if (!fix) return false;
  waiting.set(fix.id, (waiting.get(fix.id) ?? new Set()).add(retry));
  const id = `fix:${fix.id}`;
  const action = { label: fix.action, run: () => go() };
  const go = () =>
    void runFix(fix).catch((err: unknown) => notify({ id, kind: 'error', title: `${fix.action} failed`, text: err instanceof Error ? err.message : String(err), action, lasting: true }));
  if (autoFixOn() && !ranAlone.has(fix.id)) {
    ranAlone.add(fix.id);
    go();
  } else if (!running.has(fix.id)) notify({ id, kind: 'error', title, text: error, action, lasting: true });
  return true;
}
