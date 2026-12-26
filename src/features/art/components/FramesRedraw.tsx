import { useState } from 'react';
import type { CSSProperties } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { EXPRESSION_FRAMES, faceBoxOf, frameLabel, drawnFramesOf, redrawAllFrames, redrawFrame } from '../../../lib/generation/expressionFrames';
import type { DrawnFrame, Mouth } from '../../../lib/generation/expressionFrames';
import { RedrawPanel } from './RedrawPanel';

const MOUTH_NAME: Record<Mouth, string> = { closed: '', half: ', speaking', open: ', talking' };

/** A frame zoomed on the face, where frames differ; the whole picture until its size is known. */
function FaceThumb({ src, face }: { src: string; face: { x: number; y: number; width: number; height: number } | null }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  let style: CSSProperties | undefined;
  if (face && size) {
    // A 3:4 box around the face, a little wider than it.
    const cw = face.width * 1.4;
    const ch = (cw * 4) / 3;
    const cx = face.x + face.width / 2 - cw / 2;
    const cy = face.y + face.height * 0.55 - ch / 2;
    style = { width: `${(size.w / cw) * 100}%`, height: 'auto', left: `${(-cx / cw) * 100}%`, top: `${(-cy / ch) * 100}%` };
  }
  return (
    <img
      className={style ? 'redraw__face' : undefined}
      style={style}
      src={src}
      alt=""
      draggable={false}
      onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
    />
  );
}

/**
 * Someone's expression and lip-sync frames, each with Redraw: a face or mouth
 * that came out wrong is forgotten, and drawn again by the background generation.
 * `queueName` is the name the generation's progress bar gives them.
 */
export function FramesRedraw({ characterId, name, queueName, className, toggleClassName }: { characterId: string; name: string; queueName: string; className?: string; toggleClassName?: string }) {
  // Frames come and go as they are drawn.
  useBoundStore((s) => s.generatedAssets);
  const generation = useBoundStore((s) => s.generation);
  const frames = drawnFramesOf(characterId);
  const busy = (f: DrawnFrame) => generation.running && generation.group === EXPRESSION_FRAMES && generation.current === frameLabel(queueName, f.expression, f.mouth);
  const items = frames.map((f) => {
    const src = artSrc(f.path);
    return {
      key: f.key,
      name: `${f.expression}${MOUTH_NAME[f.mouth]}`,
      picture: src ? <FaceThumb src={src} face={faceBoxOf(characterId, f.expression)} /> : null,
      busy: busy(f),
    };
  });
  return (
    <RedrawPanel
      className={className}
      toggleClassName={toggleClassName}
      label="Redraw faces"
      title={`${name}'s faces`}
      hint="The sprite with other faces, and with the mouth open for talking. One looks wrong? Redraw it: it is drawn again in the background. Redrawing a face redraws the mouths drawn over it too."
      items={items}
      onRedraw={(key) => {
        const frame = frames.find((f) => f.key === key);
        if (frame) void redrawFrame(characterId, frame.expression, frame.mouth);
      }}
      onRedrawAll={() => void redrawAllFrames(characterId)}
    />
  );
}
