import './renderCounter';
import './tauriStub';
import { Profiler, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '../index.css';
import App from '../App';
import { useBoundStore } from '../store/useBoundStore';

// The app's own store, and which of its fields change how often (window.__storeChanges).
const changes: Record<string, number> = {};
const lab = window as unknown as { __store: typeof useBoundStore; __storeChanges: typeof changes };
lab.__store = useBoundStore;
lab.__storeChanges = changes;
useBoundStore.subscribe((state, before) => {
  for (const key of Object.keys(state) as (keyof typeof state)[]) if (state[key] !== before[key]) changes[key] = (changes[key] ?? 0) + 1;
});

/**
 * Development only (/app-lab.html): the whole app on the stubbed backend, with
 * a count of React commits and their time per component, for finding what
 * re-renders too often. window.__renders holds the counts.
 */
const renders: Record<string, { count: number; ms: number }> = {};
(window as unknown as { __renders: typeof renders }).__renders = renders;
const onRender = (id: string, _phase: string, actual: number) => {
  const entry = (renders[id] ??= { count: 0, ms: 0 });
  entry.count++;
  entry.ms += actual;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Profiler id="app" onRender={onRender}>
      <App />
    </Profiler>
  </StrictMode>,
);
