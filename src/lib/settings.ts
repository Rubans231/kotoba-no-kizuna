import { useBoundStore } from '../store/useBoundStore';
import type { AppSettings } from '../core/types/settings';
import { saveSettings } from './db';

/** Changes settings and saves them. What else has to happen is up to the caller. */
export function changeSettings(patch: Partial<AppSettings>): void {
  useBoundStore.getState().patchSettings(patch);
  void saveSettings(patch);
}
