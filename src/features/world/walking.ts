import { useBoundStore } from '../../store/useBoundStore';
import { changeSettings } from '../../lib/settings';

/** Walking, or jogging: for both lands, and kept. */
export function toggleWalk(): void {
  const { world } = useBoundStore.getState().settings;
  changeSettings({ world: { ...world, walking: !world.walking } });
}
