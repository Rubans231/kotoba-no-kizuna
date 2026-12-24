import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface FloatingProps {
  /** What it belongs to, in window coordinates. */
  anchor: DOMRect;
  className: string;
  label: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  children: ReactNode;
}

const GAP = 6;
const EDGE = 8;

/** A small panel next to something, kept inside the window: above it if there is room, else below. */
export function Floating({ anchor, className, label, onMouseEnter, onMouseLeave, children }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  // Also when the content grows, e.g. once an explanation arrives.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const place = () => {
      const { width, height } = element.getBoundingClientRect();
      const left = Math.min(Math.max(EDGE, anchor.left + anchor.width / 2 - width / 2), window.innerWidth - width - EDGE);
      const above = anchor.top - height - GAP;
      const below = Math.min(anchor.bottom + GAP, window.innerHeight - height - EDGE);
      setPosition({ left, top: above >= EDGE ? above : Math.max(EDGE, below) });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={className}
      style={{ position: 'fixed', zIndex: 70, left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? 'visible' : 'hidden' }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </div>,
    document.body,
  );
}
