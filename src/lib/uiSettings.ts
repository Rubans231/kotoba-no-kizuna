import { useBoundStore } from '../store/useBoundStore';
import type { UiSettings } from '../core/types/ui';
import { changeSettings } from './settings';

/** Changes the look, layout or keys, and saves them. */
export function changeUi(patch: Partial<UiSettings>): void {
  changeSettings({ ui: { ...useBoundStore.getState().settings.ui, ...patch } });
}
