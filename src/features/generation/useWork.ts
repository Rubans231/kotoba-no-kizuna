import { useEffect, useState } from 'react';
import { resolvePersona } from '../../lib/personaResolver';
import { hasBuiltInArt } from '../../data/companionArt';
import { useBoundStore } from '../../store/useBoundStore';
import type { Notification } from '../../store/slices/createNotificationSlice';
import { countMissing, pauseGeneration, resumeGeneration } from '../../lib/generation/queue';
import { EMOTIONS } from '../../lib/emotionSet';
import { TRAINING_SET_SIZE } from '../../lib/trainingSet';
import { fixFor, runFix } from '../../lib/recover';

/** While something is made in the background or waits to be: how far it is, with its pause button. */
function useGeneration(): Notification | null {
  const { running, group, current, done, total, error } = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const [left, setLeft] = useState(0);

  // While paused, how much waits.
  useEffect(() => {
    if (paused && !running) void countMissing().then(setLeft);
  }, [paused, running]);

  const waiting = paused && !running && left > 0;
  if (!running && !waiting && !error) return null;
  const toggle = {
    label: paused ? 'Continue' : 'Pause',
    run: () => (paused ? resumeGeneration() : pauseGeneration()),
    keep: true,
  };
  if (running) {
    return {
      // One card for a whole run of a group: dismissed, it stays away until the group is done.
      id: `generation:${group}`,
      kind: 'work',
      title: `${group}: ${Math.min(done + 1, total)} of ${total}`,
      text: [paused ? `Stopping after ${current}` : current, error && `Last try failed: ${error}`].filter(Boolean).join('. '),
      progress: total ? done / total : 0,
      action: toggle,
      lasting: true,
    };
  }
  if (waiting) return { id: 'generation:paused', kind: 'work', title: `Paused: ${left} left to make`, text: error ? `Last try failed: ${error}` : undefined, action: toggle, lasting: true };
  // A problem the app can fix (ComfyUI's missing packages): its button, then everything that failed again.
  const fix = fixFor(error);
  const repair = fix && {
    label: fix.action,
    run: () =>
      void runFix(fix).then(resumeGeneration, (err: unknown) =>
        useBoundStore.getState().patchGeneration({ error: `${fix.action} failed: ${err instanceof Error ? err.message : String(err)}` }),
      ),
  };
  return { id: `generation:error:${error}`, kind: 'error', title: 'Background generation stopped', text: `Last try failed: ${error}`, lasting: true, ...(repair && { action: repair }) };
}

/** What the Studio is drawing, while the player is elsewhere; its button goes to the Studio. */
function useStudio(): Notification | null {
  const tab = useBoundStore((s) => s.activeTab);
  const states = useBoundStore((s) => s.studioStates);
  const lora = useBoundStore((s) => s.settings.loraEnabled);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const characterId = useBoundStore((s) => s.studioCharacterId);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const companions = useBoundStore((s) => s.companions);
  if (tab === 'studio') return null;
  // Only companions the player has, as in the Studio: a state left by one let go is not being drawn.
  const owned = new Set(Object.values(companions).map((c) => c.characterId));
  const drawing = Object.values(states).filter(
    (s) => owned.has(s.characterId) && resolvePersona(s.characterId, proceduralCharacters) && !hasBuiltInArt(s.characterId) && !s.errorMessage && (s.stage === 'design' || s.stage === 'training_set'),
  );
  // The one being looked at in the Studio first.
  const current = drawing.find((s) => s.characterId === characterId) ?? drawing[0];
  if (!current) return null;
  const name = resolvePersona(current.characterId, proceduralCharacters)?.displayName ?? 'A character';
  const goal = lora ? TRAINING_SET_SIZE : EMOTIONS.length;
  const done = current.trainingSetPaths.length;
  const what = current.stage === 'design' ? 'Drawing her design' : lora ? `Training image ${Math.min(done + 1, goal)} of ${goal}` : `Emotion ${Math.min(done + 1, goal)} of ${goal}`;
  return {
    id: `studio:${current.characterId}:${current.stage}`,
    kind: 'work',
    title: `Studio: ${name}`,
    text: `${what}${drawing.length > 1 ? ` (+${drawing.length - 1} more)` : ''}`,
    // Her design is one picture: no steps to count.
    progress: current.stage === 'design' ? undefined : done / goal,
    action: { label: 'Open the Studio', run: () => setActiveTab('studio') },
    lasting: true,
  };
}

/**
 * The work going on in the background, as cards for the notifications:
 * background generation and what the Studio draws. None when Settings >
 * Appearance has them hidden.
 */
export function useWork(): Notification[] {
  const generation = useGeneration();
  const studio = useStudio();
  const shown = useBoundStore((s) => s.settings.ui.floatingCards) !== 'hidden';
  return shown ? [generation, studio].filter((n): n is Notification => n !== null) : [];
}
