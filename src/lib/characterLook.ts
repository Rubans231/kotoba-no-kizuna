import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import { genderNote } from './gender';
import { parseModelJson } from './modelJson';
import type { Look } from './studioState';

const FORMAT = `Write visual_design_prompt: one or two plain sentences describing her hair, eyes, outfit and colour palette, suitable for an anime-style image model. Appearance only: no pose, background or story.
Write visual_tags: the same design as comma-separated, lowercase, Danbooru-style tags with spaces instead of underscores, e.g. "blue hair, long hair, blue eyes, sailor uniform".
Purely original design: no existing characters, no real people.
Respond with ONLY the JSON object.`;

async function writeLook(instructions: string, creative: boolean): Promise<Look> {
  const raw = await invoke<string>('generate_character_look', {
    systemPrompt: `${instructions}\n\n${FORMAT}`,
    creative,
  });
  const parsed = parseModelJson<{ visual_design_prompt: string; visual_tags: string }>(raw);
  return { prompt: parsed.visual_design_prompt, tags: parsed.visual_tags };
}

/** A completely different look for the same person. Needs the model server. */
export function inventLook(persona: CompanionPersona, current: Look): Promise<Look> {
  return writeLook(
    `You design characters for a Japanese-learning app. Invent a new look for ${persona.displayName}, who teaches ${persona.specialty}. Personality: ${persona.personality}
It must be clearly different from her current look, in hair, outfit and colours: ${current.prompt}${genderNote(persona)}`,
    true,
  );
}

/**
 * Her look with the player's change worked in, so that everything drawn later
 * has it too. Without the model server the change is put in front instead,
 * which is less reliable when it contradicts the rest.
 */
export async function reviseLook(current: Look, change: string): Promise<Look> {
  try {
    return await writeLook(
      `You edit a character's visual design. Apply the requested change and keep everything else exactly as it is.
Current description: ${current.prompt}
Current tags: ${current.tags}
Requested change: ${change}`,
      false,
    );
  } catch (err) {
    useBoundStore
      .getState()
      .addLog('info', `Studio: added the change to her description as typed (${err instanceof Error ? err.message : String(err)})`);
    return { prompt: `${change}, ${current.prompt}`, tags: `${change}, ${current.tags}` };
  }
}
