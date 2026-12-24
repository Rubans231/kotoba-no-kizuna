import { useEffect, useState } from 'react';
import { Scene3D } from '../features/scene3d/Scene3D';
import type { SceneFactory } from '../features/scene3d/Scene3D';
import { use3d } from '../features/scene3d/use3d';

/** One scene full screen, its params set from the console: `sceneLab.set({...})`. For scripted screenshots. */
export function SceneLab<P>({ load, initial }: { load: () => Promise<SceneFactory<P>>; initial: P }) {
  const q = use3d();
  const [params, setParams] = useState(initial);
  useEffect(() => {
    (window as unknown as { sceneLab: unknown }).sceneLab = { set: (patch: Partial<P>) => setParams((p) => ({ ...p, ...patch })) };
  });
  if (!q) return <p>3D is off.</p>;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#000' }}>
      <Scene3D quality={q} load={load} params={params} />
    </div>
  );
}
