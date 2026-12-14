import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { builtInArt } from '../../../data/companionArt';
import { artSrc } from '../../../lib/artUrl';
import { openStudio } from '../../../lib/studioActions';
import { needsReview } from '../../../core/types/studio';
import { SPLASH_SIZE } from '../../../lib/characterArt';

interface SplashArtProps {
  characterId: string;
  /** Rendered width in px; height follows the splash aspect ratio. */
  width: number;
}

/**
 * A character's gacha splash art. Until it exists, her design with a button to
 * review it in the Studio, or a placeholder while that is being drawn. Click
 * for a full-size view.
 */
export function SplashArt({ characterId, width }: SplashArtProps) {
  const art = useBoundStore((s) => s.characterArt[characterId]);
  const painting = useBoundStore((s) => s.artInFlight.includes(`${characterId}:splash`));
  const [open, setOpen] = useState(false);

  const studio = useBoundStore((s) => s.studioStates[characterId]);
  const drawing = painting || (studio !== undefined && studio.stage !== 'ready' && !studio.errorMessage);

  const src = builtInArt(characterId)?.splash ?? artSrc(art?.splashImagePath ?? studio?.baseImagePath);
  const height = Math.round((width * SPLASH_SIZE.height) / SPLASH_SIZE.width);

  if (!src) {
    return (
      <div
        title={drawing ? 'Drawing her design...' : 'No art yet (is ComfyUI running?)'}
        style={{
          width,
          height,
          borderRadius: 8,
          background: 'repeating-linear-gradient(135deg, #1c1c1c, #1c1c1c 8px, #202020 8px, #202020 16px)',
          color: 'var(--muted)',
          fontSize: 11,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          margin: '0 auto 8px',
        }}
      >
        {drawing ? 'drawing...' : 'no art'}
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
      {needsReview(studio) && (
        <button
          onClick={() => openStudio(characterId)}
          style={{
            display: 'block',
            margin: '0 auto 8px',
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid var(--gold)',
            background: 'transparent',
            color: 'var(--gold)',
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Review her design
        </button>
      )}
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
        </div>
      )}
    </>
  );
}
