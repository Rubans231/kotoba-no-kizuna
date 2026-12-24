import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import type { SfxName } from './slides';

/**
 * A sound effect, played by the backend (the webview is silent on Linux
 * without extra packages). Nothing happens if the player turned them off, or
 * if the sound can't be played: they are decoration.
 */
export function playSfx(name: SfxName): void {
  const { settings } = useBoundStore.getState();
  if (!settings.ui.summonSound) return;
  invoke('play_sfx', { name, volume: Math.min(1, settings.voice.volume) }).catch(() => {});
}
