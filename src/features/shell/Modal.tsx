import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import '../../panels.css';

interface ModalProps {
  label: string;
  onClose: () => void;
  small?: boolean;
  children: ReactNode;
}

/** A dialog over the page. Escape or a click outside closes it. */
export function Modal({ label, onClose, small = false, children }: ModalProps) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    body.current?.focus();
    return () => before?.focus();
  }, []);

  return (
    <div
      className="modal"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        // Keys pressed here must not reach the page behind, e.g. the rating keys.
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        ref={body}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`modal__body ${small ? 'modal__body--small' : ''}`}
      >
        {children}
      </div>
    </div>
  );
}
