import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { AudioLines, Mic } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Listening } from '../../../core/types/hearing';
import { cancelListening, finishListening, startListening } from '../../../lib/voice/hearing';
import { useCanHear } from '../../../lib/voice/voices';

const STATUS: Record<Listening['state'], string> = {
  listening: 'Listening',
  hearing: 'Hearing you',
  transcribing: 'Writing down what you said',
};

/** What the microphone does in this chat, if anything. */
function useListeningHere(conversationId: string): Listening | null {
  return useBoundStore((s) => (s.listening?.conversationId === conversationId ? s.listening : null));
}

/** The microphone buttons of the composer. */
export function VoiceButtons({ conversationId, name }: { conversationId: string; name: string }) {
  const canHear = useCanHear();
  const here = useListeningHere(conversationId);
  const level = useBoundStore((s) => s.micLevel);
  const holding = here?.mode === 'hold';
  const talking = here?.mode === 'conversation';

  // Leaving the chat, or Escape, stops listening.
  useEffect(() => {
    if (!here) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && cancelListening();
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [here]);
  useEffect(() => () => {
    if (useBoundStore.getState().listening?.conversationId === conversationId) cancelListening();
  }, [conversationId]);

  if (!canHear) return null;
  return (
    <>
      <button
        type="button"
        className="composer__button composer__mic"
        aria-pressed={holding}
        disabled={talking || here?.state === 'transcribing'}
        style={{ '--level': holding ? level : 0 } as CSSProperties}
        title={holding ? 'Done: write it down' : 'Speak a message, then press again'}
        aria-label={holding ? 'Done speaking' : 'Speak a message'}
        onClick={() => (holding ? finishListening() : void startListening(conversationId, 'hold'))}
      >
        <Mic size={18} />
      </button>
      <button
        type="button"
        className="composer__button composer__mic"
        aria-pressed={talking}
        disabled={holding}
        style={{ '--level': talking ? level : 0 } as CSSProperties}
        title={talking ? 'End the conversation' : `Talk with ${name}: what you say is sent when you pause, and answers are spoken`}
        aria-label={talking ? 'End the conversation' : `Talk with ${name}`}
        onClick={() => (talking ? finishListening() : void startListening(conversationId, 'conversation'))}
      >
        <AudioLines size={18} />
      </button>
    </>
  );
}

/** Above the composer while the microphone is on. */
export function ListeningStatus({ conversationId }: { conversationId: string }) {
  const here = useListeningHere(conversationId);
  if (!here) return null;
  const hint = here.mode === 'hold' ? 'press the microphone again when you are done' : 'pause to send';
  return (
    <p className="composer__listening" aria-live="polite">
      {STATUS[here.state]}...{here.state !== 'transcribing' && <span> {hint}, Escape to stop</span>}
    </p>
  );
}
