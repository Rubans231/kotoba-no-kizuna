import { useBoundStore } from '../../store/useBoundStore';

/** Background work waits this long after the player's last message. */
const QUIET_MS = 30_000;
const POLL_MS = 5_000;

/** Whether the player is in a conversation: a reply is written or spoken, the microphone is on, or they just wrote. */
function talking(): boolean {
  const { activity, conversations, speaking, listening } = useBoundStore.getState();
  const last = Math.max(0, ...Object.values(conversations).map((messages) => Date.parse(messages.at(-1)?.createdAt ?? '') || 0));
  return Object.values(activity).some((a) => a.busy) || speaking !== null || listening !== null || Date.now() - last < QUIET_MS;
}

/**
 * Until the player isn't in a conversation, so that background work never
 * holds up a reply or takes the memory a voice needs. `onWait` runs once, if
 * it has to wait at all: to give memory back, for one.
 */
export async function waitForQuiet(onWait?: () => unknown): Promise<void> {
  if (!talking()) return;
  await onWait?.();
  while (talking()) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
