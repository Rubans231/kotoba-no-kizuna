import type { CompanionPersona } from '../core/types/companion';

/** Where the cutscene of a character is kept in `generated_assets`. */
export const clipKey = (characterId: string): string => `video:${characterId}`;

/** What the player chose in Settings > Models > Video. */
export interface VideoSettings {
  /** Off until the player turns it on: a video takes minutes of the graphics card. */
  enabled: boolean;
  /** How long a cutscene is. */
  seconds: number;
  /** The cutscene is made to fit a spoken line (needs a workflow with audio_node_id; docs/video.md). */
  voice: boolean;
}

export const DEFAULT_VIDEO: VideoSettings = { enabled: false, seconds: 5, voice: false };
export const VIDEO_SECONDS = [3, 5, 8, 10] as const;

/** How long a cutscene is when it follows a spoken line of `spoken` seconds: the line and a breath, but not endless. */
export function clipSeconds(wanted: number, spoken: number | null): number {
  if (spoken === null) return wanted;
  return Math.min(10, Math.max(wanted, Math.ceil(spoken + 0.5)));
}

export const VIDEO_NEGATIVE = 'still image, frozen, static, blur, distorted face, extra limbs, text, watermark, subtitles, low quality, jpeg artifacts';

/**
 * What happens in her cutscene: a few moves that suit anyone, so that the still comes alive
 * without changing who she is. Her name and look come from the picture itself.
 */
export function clipPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality'>, pick = 0): string {
  const moves = [
    'she turns toward the viewer and smiles softly, her hair and clothes moving in a light breeze',
    'she looks up, takes a breath and gives a small confident smile, hair swaying gently',
    'she tilts her head, blinks and gives a warm greeting wave, soft natural movement',
  ];
  const mood = persona.personality.split(/[.;]/)[0]?.trim().slice(0, 80);
  return `anime style, smooth animation, ${moves[Math.abs(pick) % moves.length]}${mood ? `, ${mood.toLowerCase()}` : ''}, the camera stays still, the same character, consistent colors`;
}

/** The video settings from what was saved: newer options are missing from older saves. */
export function mergeVideo(saved: Partial<VideoSettings> | undefined): VideoSettings {
  const seconds = Number(saved?.seconds);
  return { enabled: saved?.enabled === true, voice: saved?.voice === true, seconds: (VIDEO_SECONDS as readonly number[]).includes(seconds) ? seconds : DEFAULT_VIDEO.seconds };
}
