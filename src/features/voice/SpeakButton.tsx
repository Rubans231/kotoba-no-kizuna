import { LoaderCircle, Square, Volume2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { toggleSpeech, useCanSpeak } from '../../lib/voice/voices';
import './voice.css';

interface SpeakButtonProps {
  /** Of what it speaks. */
  id: string;
  label: string;
  className?: string;
  onSpeak: () => void;
}

/** Speaks something, or stops. Not there without the voices installed. */
export function SpeakButton({ id, label, className, onSpeak }: SpeakButtonProps) {
  const state = useBoundStore((s) => (s.speaking?.id === id ? s.speaking.state : null));
  const canSpeak = useCanSpeak();
  if (!canSpeak) return null;
  const title = state ? 'Stop' : label;
  return (
    <button type="button" className={className} aria-label={title} title={title} aria-pressed={state !== null} onClick={() => toggleSpeech(id, onSpeak)}>
      {state === null && <Volume2 size={15} />}
      {state === 'preparing' && <LoaderCircle size={15} className="spin" />}
      {state === 'playing' && <Square size={15} />}
    </button>
  );
}
