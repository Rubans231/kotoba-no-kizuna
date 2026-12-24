import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import './clip.css';

interface ClipPlayerProps {
  src: string;
  /** Shown until it plays, and instead of it with reduced motion. */
  poster?: string | null;
  label: string;
  className?: string;
  /** Plays again and again, without sound (a background). Else once, and with a button for sound. */
  loop?: boolean;
}

/** A cutscene. Starts muted (the webview does not let sound start by itself); the button turns the sound on. */
export function ClipPlayer({ src, poster, label, className = '', loop = true }: ClipPlayerProps) {
  const reduce = useBoundStore((s) => s.settings.ui.reduceMotion);
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [muted]);

  // Without the codecs, or with reduced motion: the still.
  if (reduce || broken || !src) return poster ? <img className={className} src={poster} alt={label} draggable={false} /> : null;
  return (
    <div className="clip">
      <video
        ref={video}
        className={className}
        src={src}
        poster={poster ?? undefined}
        aria-label={label}
        autoPlay
        muted
        loop={loop}
        playsInline
        onError={() => setBroken(true)}
      />
      <button className="btn btn--icon clip__sound" aria-label={muted ? 'Sound on' : 'Sound off'} aria-pressed={!muted} onClick={() => setMuted((m) => !m)}>
        {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
      </button>
    </div>
  );
}
