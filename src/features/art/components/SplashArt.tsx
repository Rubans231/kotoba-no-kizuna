import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { SPLASH_SIZE } from '../../../lib/characterArt';

interface SplashArtProps {
  characterId: string;
  /** Rendered width in px; height follows the splash aspect ratio. */
  width: number;
}

/**
 * A character's gacha splash art: the image once it exists, a "painting"
 * placeholder while it's queued/generating, and a plain placeholder when
 * art generation isn't available. Click for a full-size view.
 */
export function SplashArt({ characterId, width }: SplashArtProps) {
  const art = useBoundStore((s) => s.characterArt[characterId]);
  const painting = useBoundStore((s) => s.artInFlight.includes(`${characterId}:splash`));
  const [open, setOpen] = useState(false);

  const src = artSrc(art?.splashImagePath);
  const height = Math.round((width * SPLASH_SIZE.height) / SPLASH_SIZE.width);

  if (!src) {
    return (
      <div
        title={painting ? 'Painting splash art...' : 'No splash art yet (is ComfyUI running?)'}
        style={{
          width,
          height,
          borderRadius: 8,
          background: 'repeating-linear-gradient(135deg, #1c1c1c, #1c1c1c 8px, #202020 8px, #202020 16px)',
          color: '#666',
          fontSize: 11,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          margin: '0 auto 8px',
        }}
      >
        {painting ? 'painting...' : 'no art'}
      </div>
    );
  }

  return (
    <>
      <img
        src={src}
        alt=""
        draggable={false}
        onClick={() => setOpen(true)}
        style={{ width, height, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', display: 'block', margin: '0 auto 8px' }}
      />
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: 'zoom-out',
          }}
        >
          <img src={src} alt="" style={{ maxHeight: '90vh', maxWidth: '92vw', borderRadius: 10 }} />
          {art?.splashSource !== 'lora' && (
            <div style={{ color: '#888', fontSize: 11 }}>
              Preview - redrawn from her trained LoRA once it's ready
            </div>
          )}
        </div>
      )}
    </>
  );
}
