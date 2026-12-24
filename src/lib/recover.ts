import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { changeSettings } from './settings';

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

/** The fix for an error, if there is one. */
export function fixFor(error: string | null | undefined): Fix | null {
  if (!error) return null;
  if (/SAM2 model not installed|download-sam2\.sh/i.test(error)) return SAM2;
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
export const setAutoFix = (autoFix: boolean) => changeSettings({ autoFix });
