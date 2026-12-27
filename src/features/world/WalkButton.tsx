import { Footprints } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { toggleWalk } from './walking';

/** Whether you walk or jog, and the other at a click. */
export function WalkButton() {
  const walking = useBoundStore((s) => s.settings.world.walking ?? false);
  return (
    <button className={`btn btn--small ${walking ? 'btn--active' : ''}`} aria-pressed={walking} onClick={toggleWalk} title="Walk, or jog (C). Shift sprints either way.">
      <Footprints size={13} /> {walking ? 'Walking' : 'Jogging'}
    </button>
  );
}
