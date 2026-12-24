import { useImperativeHandle, useRef } from 'react';
import type { PointerEvent, Ref } from 'react';

export interface MaskCanvasHandle {
  clear: () => void;
  /** The painted area as a PNG of the image's size: white on black. Null if nothing is painted. */
  toPng: () => Promise<Uint8Array | null>;
}

interface MaskCanvasProps {
  ref: Ref<MaskCanvasHandle>;
  src: string;
  /** Brush diameter in screen pixels. */
  brushSize: number;
  erasing: boolean;
  disabled: boolean;
  /** Called after each stroke with whether anything is painted. */
  onPainted: (painted: boolean) => void;
}

const BRUSH_COLOR = '#ff3b6b';

/**
 * An image to paint on. The canvas has the image's real size, so the mask
 * matches it whatever size it is shown at.
 */
export function MaskCanvas({ ref, src, brushSize, erasing, disabled, onPainted }: MaskCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);

  const isPainted = () => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0) return false;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
    return false;
  };

  useImperativeHandle(ref, () => ({
    clear: () => {
      const canvas = canvasRef.current;
      canvas?.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
      onPainted(false);
    },
    toPng: async () => {
      const canvas = canvasRef.current;
      if (!canvas || !isPainted()) return null;
      const { width, height } = canvas;

      // White strokes first, then black behind them.
      const mask = document.createElement('canvas');
      mask.width = width;
      mask.height = height;
      const ctx = mask.getContext('2d')!;
      ctx.drawImage(canvas, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) => mask.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error("Couldn't read the painted area");
      return new Uint8Array(await blob.arrayBuffer());
    },
  }));

  const paintTo = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const point = { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
    const from = lastPoint.current ?? point;
    lastPoint.current = point;

    const ctx = canvas.getContext('2d')!;
    ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
    ctx.strokeStyle = BRUSH_COLOR;
    ctx.lineWidth = brushSize * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  };

  const finishStroke = () => {
    if (!lastPoint.current) return;
    lastPoint.current = null;
    onPainted(isPainted());
  };

  return (
    <>
      <img
        src={src}
        alt=""
        draggable={false}
        onLoad={(event) => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          // Setting the size also clears the previous image's strokes.
          canvas.width = event.currentTarget.naturalWidth;
          canvas.height = event.currentTarget.naturalHeight;
          onPainted(false);
        }}
      />
      <canvas
        ref={canvasRef}
        style={disabled ? { pointerEvents: 'none' } : undefined}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          paintTo(event);
        }}
        onPointerMove={(event) => lastPoint.current && paintTo(event)}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
    </>
  );
}
