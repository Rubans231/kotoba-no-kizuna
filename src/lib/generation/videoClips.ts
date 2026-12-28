import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import { resolvePersona } from '../personaResolver';
import { today } from '../today';
import { buddyLines, buddySpeaks } from '../../data/buddyLines';
import { voiceOf } from '../voice/voices';
import { spokenLines } from '../voice/player';
import { clipKey, clipPrompt, clipSeconds, VIDEO_NEGATIVE } from '../video';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import { featuredIds } from './chibiFrames';
import type { GenerationTask, Producer } from './queue';

/** The name of the group in the progress bar. */
export const VIDEO_CLIPS = 'Cutscenes';

const WIDTH = 832;
const HEIGHT = 480;

/** Her splash art as a file to animate: shipped art is stored once. */
async function still(characterId: string): Promise<string | null> {
  const { characterArt } = useBoundStore.getState();
  const source = builtInArt(characterId)?.splash ?? characterArt[characterId]?.splashImagePath;
  if (!source) return null;
  if (!source.startsWith('/characters/')) return source;
  return invoke<string>('store_sprite', { bytes: Array.from(new Uint8Array(await (await fetch(source)).arrayBuffer())) });
}

async function make(characterId: string): Promise<void> {
  await waitToDraw();
  const { proceduralCharacters, settings } = useBoundStore.getState();
  const persona = resolvePersona(characterId, proceduralCharacters);
  const image = await still(characterId);
  if (!persona || !image) throw new Error('She has no splash art to animate yet');
  // The cutscene follows a line she says in her own voice.
  let audioPath: string | null = null;
  let spoken: number | null = null;
  if (settings.video.voice) {
    const { subjects, activeSubjectId } = useBoundStore.getState();
    const language = subjects.find((s) => s.id === activeSubjectId)?.language ?? '';
    // In the subject's language (English for one that isn't a language, or without lines in it).
    const line = buddyLines(characterId, language).morning;
    const voiceLanguage = buddySpeaks(language) ? language : '';
    const lines = spokenLines(line.say, voiceOf(characterId, settings.voice.voices, proceduralCharacters), voiceLanguage);
    [audioPath, spoken] = await invoke<[string, number]>('render_speech_file', { lines });
  }
  const path = await drawing(() => invoke<string>('generate_character_video', {
    imagePaths: [image],
    audioPath,
    prompt: clipPrompt(persona),
    negativePrompt: VIDEO_NEGATIVE,
    seconds: clipSeconds(settings.video.seconds, spoken),
    width: WIDTH,
    height: HEIGHT,
    background: true,
  }));
  await recordAsset(clipKey(characterId), path);
}

/**
 * A short cutscene for the featured characters, one at a time, only when the player has turned
 * video on (it holds the graphics card for minutes) and she has splash art to start from.
 */
export const videoClips: Producer = {
  group: VIDEO_CLIPS,
  available: () => canDraw() && useBoundStore.getState().settings.video.enabled,
  missing: () =>
    featuredIds(today())
      .filter((id) => !asset(clipKey(id)) && (builtInArt(id)?.splash || useBoundStore.getState().characterArt[id]?.splashImagePath))
      .map((id): GenerationTask => ({
        key: clipKey(id),
        label: `${resolvePersona(id, useBoundStore.getState().proceduralCharacters)?.displayName ?? id}: cutscene`,
        run: () => make(id),
      })),
};
