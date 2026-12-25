import { useEffect } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { useBoundStore } from '../../store/useBoundStore';
import { applyTheme } from '../theme';
import { actionById, bindingsFor } from './actions';
import { Matcher, isPlain, stepFromEvent, worksWhileTyping } from './combo';

/** Pauses after which the first step of a chord stands alone, or is forgotten. */
const CHORD_MS = 900;

/** The key settings are recording a key; the page must not act on it. */
let recording = 0;
export function holdKeys(): () => void {
  recording++;
  return () => void recording--;
}

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
};

/** Runs the keys of the player on the whole app. */
export function useKeybinds(): void {
  useEffect(() => {
    const matcher = new Matcher(() => {
      const { mode, normal, vim } = useBoundStore.getState().settings.ui.keybinds;
      return bindingsFor(mode, mode === 'vim' ? vim : normal);
    });
    let timer: number | undefined;
    const run = (id: string | null | undefined) => id && actionById(id)?.run();

    const onKeyDown = (event: KeyboardEvent) => {
      if (recording > 0 || event.defaultPrevented || event.isComposing) return;
      const step = stepFromEvent(event);
      if (!step) return;
      const { activeTab, session } = useBoundStore.getState();
      const typing = isTyping(event.target);
      // Plain keys belong to the text field, to the rating keys of a study session, and to walking in the world.
      if (isPlain(step) && step !== 'Escape' && (typing || (activeTab === 'study' && session) || activeTab === 'world')) return;
      if (typing && !worksWhileTyping(step) && !matcher.active) return;
      // Escape only leaves a text field; anywhere else it is for what is open.
      if (step === 'Escape' && !typing) {
        matcher.reset();
        return;
      }

      window.clearTimeout(timer);
      const fed = matcher.feed(step);
      if (fed.consumed) event.preventDefault();
      if (fed.run) run(fed.run);
      else if (fed.pending) timer = window.setTimeout(() => run(matcher.timeout()), CHORD_MS);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, []);
}

/** The theme, scale and motion of the settings, on the page. */
export function useAppearance(): void {
  const ui = useBoundStore((s) => s.settings.ui);
  useEffect(() => applyTheme(ui), [ui]);
  useEffect(() => {
    // Not in a browser, where the app is only previewed.
    void getCurrentWebview().setZoom(ui.scale).catch(() => undefined);
  }, [ui.scale]);
}

