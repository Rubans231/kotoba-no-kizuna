import { useEffect } from 'react';
import { artSrc } from '../../../lib/artUrl';

/** A big look at one image. Click anywhere or press Escape to close. */
export function ImagePreview({ path, caption, onClose }: { path: string; caption?: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-label="Image preview" onClick={onClose}>
      <figure className="image-preview" onClick={(e) => e.stopPropagation()}>
        <img src={artSrc(path) ?? ''} alt={caption ?? ''} draggable={false} onClick={onClose} />
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    </div>
  );
}
