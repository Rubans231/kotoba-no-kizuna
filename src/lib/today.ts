import { useBoundStore } from '../store/useBoundStore';
import { dayKey } from './study/day';

/** The current study day. It starts at the hour set in Settings. */
export function today(): string {
  return dayKey(new Date(), useBoundStore.getState().settings.dayStartHour);
}
