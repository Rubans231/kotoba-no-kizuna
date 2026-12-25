import { useEffect, useRef } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { IDLE } from '../../store/slices/createChatSlice';
import { nextNudge, silenceMs, welcomeBack } from '../../lib/autoTalk';
import { sendNote } from '../../lib/chat';

/** Greeted once a run per chat, however often it is opened. */
const greeted = new Set<string>();

/**
 * The chat goes on without the player answering every line (the Auto switch):
 * once she has finished speaking and the player hasn't started typing or
 * talking, she waits a while, then reacts to the silence (src/lib/autoTalk.ts).
 * Also in a spoken conversation. Typing or speaking while she writes that
 * reaction cuts in: she stops and listens (interruptNote in src/lib/chat.ts).
 * And coming back after hours, she speaks first.
 */
export function useAutoTalk(conversation: string, open: boolean): void {
  const auto = useBoundStore((s) => s.settings.autoTalk);
  const messages = useBoundStore((s) => s.conversations[conversation]);
  const busy = useBoundStore((s) => (s.activity[conversation] ?? IDLE).busy);
  const speaking = useBoundStore((s) => Boolean(s.speaking));
  const typing = useBoundStore((s) => Boolean(s.drafts[conversation]?.trim()));
  // In a spoken conversation the microphone is always on: only the player speaking, or being written down, is not silence.
  const listening = useBoundStore((s) => Boolean(s.listening) && !(s.listening?.mode === 'conversation' && s.listening.state === 'listening'));
  const story = useBoundStore((s) => Boolean(s.playingStory));
  const last = messages?.at(-1);
  const sending = useRef(false);

  // Coming back after a while: she greets first.
  useEffect(() => {
    if (!open || greeted.has(conversation) || !last) return;
    greeted.add(conversation);
    const note = welcomeBack(last.createdAt, new Date());
    if (note) void sendNote(conversation, note);
    // Once, when the chat is first opened with its messages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conversation, Boolean(last)]);

  useEffect(() => {
    if (!auto || !open || busy || speaking || typing || listening || story || !messages || sending.current) return;
    const nudge = nextNudge(messages);
    if (!nudge || !last) return;
    const timer = window.setTimeout(() => {
      sending.current = true;
      void sendNote(conversation, nudge.text).finally(() => (sending.current = false));
    }, silenceMs(last.text, nudge));
    return () => window.clearTimeout(timer);
  }, [auto, open, busy, speaking, typing, listening, story, messages, last, conversation]);
}
