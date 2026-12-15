import { useEffect, useMemo, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Expression } from '../../../core/types/expression';
import { artSrc } from '../../../lib/artUrl';
import { frameKey } from '../../../lib/generation/expressionFrames';

/** Louder than this, the mouth is open. Speech is about 0.05 to 0.2. */
const MOUTH_LEVEL = 0.03;
/** How fast the mouth moves when a reply lands without a voice. */
const FLAP_MS = 140;

interface CharacterSpriteProps {
  characterId: string;
  /** Her one picture, shown until there are frames. */
  fallback: string | null;
  expression: Expression;
  /** Her voice is playing: the mouth follows it. */
  speaking: boolean;
  /** A reply just landed: the mouth moves for a moment, as if she says it. */
  justReplied: boolean;
  className: string;
  alt: string;
}

/** Opens and closes every FLAP_MS while on. */
function useFlap(on: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!on) {
      setOpen(false);
      return;
    }
    const timer = window.setInterval(() => setOpen((was) => !was), FLAP_MS);
    return () => window.clearInterval(timer);
  }, [on]);
  return open;
}

/** A character with the face of the moment, whose lips follow her voice (src/lib/generation/expressionFrames.ts). */
export function CharacterSprite({ characterId, fallback, expression, speaking, justReplied, className, alt }: CharacterSpriteProps) {
  const assets = useBoundStore((s) => s.generatedAssets);
  const loud = useBoundStore((s) => speaking && s.voiceLevel > MOUTH_LEVEL);
  const flap = useFlap(justReplied && !speaking);

  const frame = (face: Expression, mouth: 'closed' | 'open') => assets[frameKey(characterId, face, mouth)];
  const closed = frame(expression, 'closed') ?? frame('neutral', 'closed');
  // Never another face's open mouth: the face would jump.
  const open = frame(expression, 'closed') ? frame(expression, 'open') : frame('neutral', 'open');
  const path = ((speaking ? loud : flap) && open) || closed;

  // Every frame of hers in the cache, so that switching is instant.
  const all = useMemo(
    () => Object.entries(assets).filter(([key]) => key.startsWith(`frames:${characterId}:`) && /:(open|closed)$/.test(key)).map(([, value]) => value),
    [assets, characterId],
  );
  useEffect(() => {
    for (const each of all) new Image().src = artSrc(each) ?? '';
  }, [all]);

  const src = path ? artSrc(path) : fallback;
  return src ? <img className={className} src={src} alt={alt} draggable={false} /> : null;
}
