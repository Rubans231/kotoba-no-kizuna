import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { QualityProfile } from '../../lib/scene3d/quality';
import { markBroken } from './use3d';
import type { Stage, StageOptions } from './engine/stage';

/** A scene, made on a stage; gets new params as they change. */
export interface SceneHandle<P> {
  update(params: P): void;
  dispose?(): void;
}
export type SceneFactory<P> = (stage: Stage, params: P) => SceneHandle<P> | Promise<SceneHandle<P>>;

interface Props<P> {
  quality: QualityProfile;
  /** A dynamic import of the scene, so three.js is only fetched when a scene plays. */
  load: () => Promise<SceneFactory<P>>;
  params: P;
  options?: StageOptions;
  className?: string;
  style?: CSSProperties;
  /** The scene can't be shown: show the 2D version instead. */
  onFail?: () => void;
}

/** A canvas with a three.js scene in it, freed entirely when it unmounts. */
export function Scene3D<P>({ quality, load, params, options, className, style, onFail }: Props<P>) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<SceneHandle<P> | null>(null);
  const latest = useRef(params);
  latest.current = params;
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let stage: Stage | null = null;
    let cancelled = false;
    const node = host.current;
    if (!node) return;
    const lost = (e: Event) => {
      e.preventDefault();
      markBroken();
      fail.current?.();
    };
    void (async () => {
      try {
        const [{ createStage }, factory] = await Promise.all([import('./engine/stage'), load()]);
        if (cancelled) return;
        stage = createStage(node, quality, options);
        stage.renderer.domElement.addEventListener('webglcontextlost', lost);
        const made = await factory(stage, latest.current);
        if (cancelled) {
          made.dispose?.();
          return;
        }
        handle.current = made;
        made.update(latest.current);
      } catch (err) {
        console.error('3D scene failed, using the 2D one', err);
        markBroken();
        if (!cancelled) fail.current?.();
      }
    })();
    return () => {
      cancelled = true;
      stage?.renderer.domElement.removeEventListener('webglcontextlost', lost);
      handle.current?.dispose?.();
      handle.current = null;
      stage?.dispose();
    };
    // The scene is made once; later changes arrive as params.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handle.current?.update(params);
  }, [params]);

  return <div ref={host} className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }} aria-hidden />;
}
