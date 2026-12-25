import { useEffect, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { AudioLines, Headphones, Mic } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Listening } from '../../../core/types/hearing';
import { cancelListening, finishListening, startListening } from '../../../lib/voice/hearing';
import { micLevel } from '../../../lib/voice/levels';
import { changeVoiceSettings, useCanHear } from '../../../lib/voice/voices';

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
  // Only these buttons re-render with the level, about 11 times a second while listening.
  const level = useSyncExternalStore(micLevel.subscribe, micLevel.get);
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
export function ListeningStatus({ conversationId, name }: { conversationId: string; name: string }) {
  const here = useListeningHere(conversationId);
  const headphones = useBoundStore((s) => s.settings.voice.headphones);
  if (!here) return null;
  const talking = here.mode === 'conversation';
  const hint = !talking
    ? 'press the microphone again when you are done'
    : headphones
      ? `pause to send, talk over ${name} to interrupt`
      : `pause to send; ${name} can't hear you while talking`;
  return (
    <div className="composer__listening row row--between" aria-live="polite">
      <span>
        {STATUS[here.state]}...{here.state !== 'transcribing' && <span> {hint}, Escape to stop</span>}
      </span>
      {talking && (
        <button
          type="button"
          className="btn btn--small"
          aria-pressed={headphones}
          title={`With headphones, ${name} keeps listening while talking, so you can interrupt`}
          onClick={() => {
            changeVoiceSettings({ headphones: !headphones });
            // Listening starts again with the new setting.
            void startListening(conversationId, 'conversation');
          }}
        >
          <Headphones size={13} /> {headphones ? 'Headphones' : 'Speakers'}
        </button>
      )}
    </div>
  );
}
