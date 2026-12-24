import { useBoundStore } from '../../store/useBoundStore';
import { useNow } from '../../lib/useNow';

export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Milliseconds left in the current block or break. */
export function usePomodoroLeft(): number {
  const endsAt = useBoundStore((s) => s.pomodoroEndsAt);
  const left = useBoundStore((s) => s.pomodoroLeftMs);
  const now = useNow(500);
  return endsAt === null ? left : endsAt - now;
}
