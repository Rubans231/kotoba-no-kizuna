import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';

export interface Modalities {
  vision: boolean;
  audio: boolean;
}

/**
 * What the loaded model can take in besides text. Null while it isn't known,
 * e.g. the model is not running: then everything is allowed, and the server
 * says if it can't (the model needs a projector, `mmproj`: docs/configuration.md).
 */
export function useModalities(): Modalities | null {
  const state = useBoundStore((s) => s.engines.llm?.state);
  const [found, setFound] = useState<Modalities | null>(null);
  useEffect(() => {
    if (state === 'stopped' || state === 'starting') return;
    let current = true;
    invoke<Modalities | null>('model_modalities')
      .then((m) => current && setFound(m))
      .catch(() => current && setFound(null));
    return () => {
      current = false;
    };
  }, [state]);
  return found;
}
