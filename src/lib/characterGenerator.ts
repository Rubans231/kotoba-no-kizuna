import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { lookTags, nextGender } from './gender';
import type { Gender } from './gender';
import { parseModelJson } from './modelJson';
import type { Rarity } from '../core/types/companion';
import type { ProceduralCharacterPersona } from '../core/types/proceduralCharacter';

function depthHint(rarity: Rarity): string {
  if (rarity >= 5) return 'They should feel like a rare, deeply specialized master of their field.';
  if (rarity === 4) return 'They should feel like a skilled, dedicated specialist.';
  return 'They should feel like an approachable, everyday companion with one clear personality hook.';
}

/** What a banner's event asks of the characters made for it. */
export interface CharacterTheme {
  name: string;
  tagline: string;
  outfit: string;
  scene: string;
}

function themeBlock(theme: CharacterTheme | undefined): string {
  if (!theme) return '';
  return `\n\nThey are made for a limited seasonal event, "${theme.name}" (${theme.tagline}). Their whole design follows its theme: ${theme.outfit}. Their background scene fits it too: ${theme.scene}. Their personality, specialty and daily routine can nod to the event, but they are still a teacher of a facet of Japanese.`;
}

const WHO: Record<Gender, string> = {
  female: 'The character is a young woman (an adult). Write of her as "she".',
  male: 'The character is a young man (an adult): a man with a style and charm of his own, not a girl with short hair. Write of him as "he" everywhere; his name, his clothes and his way of speaking are a man\'s. If the archetype "big_sister" fits him, it means a big brother.',
};

export function buildCharacterGenPrompt(rarity: Rarity, existingSpecialties: string[], gender: Gender, theme?: CharacterTheme): string {
  const avoid =
    existingSpecialties.length > 0
      ? ` Avoid specialties too close to ones that already exist: ${existingSpecialties.slice(0, 20).join(', ')}.`
      : '';

  return `You are inventing a brand-new AI companion character for Kotoba no Kizuna, a Japanese-learning companion app. Invent a wholly original character - never reuse or reference an existing anime, game, VTuber, or media character, and never base them on a real person. ${WHO[gender]}

They should teach some specific facet of the Japanese language (a grammar point, a vocabulary theme, a dialect, a register, a historical period of the language, a media genre's slang, etc). Be creative and specific rather than generic. ${depthHint(rarity)}${avoid}

Also write visual_design_prompt: a natural-language description of their appearance (hair, eyes, outfit, color palette, expression, pose) suitable as a prompt for an anime-style image generation model. Purely original design - no copyrighted characters, no real people, nothing that could be mistaken for an existing IP.

Also write visual_tags: the SAME physical design, but as comma-separated, lowercase, Danbooru-style tags (spaces instead of underscores, e.g. "${gender === 'male' ? 'black hair, short hair, green eyes, long coat, turtleneck' : 'blue hair, long hair, blue eyes, sailor uniform, pleated skirt'}"). This is used for LoRA training captions, not image generation, so it needs to be tag-style, not a sentence.

Decide background_style based on their personality: "splash" for a dynamic, expressive, action-posed background (fits energetic/dramatic personalities), or "regular" for a calm, ambient, everyday scene (fits quieter/homier personalities). Then write background_scene_prompt: a natural-language description of that scene, consistent with their design and one of their daily routine activities.

Write speech_style as a manner (how formal, how fast, what they joke about, how they explain), never as a catchphrase or a word they keep repeating.

Fill in a short one-sentence daily routine for each of morning/afternoon/evening/late_night describing what they are doing at that time, in character.

Respond with ONLY the JSON object in the required shape - no commentary, no markdown fences.${themeBlock(theme)}`;
}

interface RawCharacterConcept {
  display_name: string;
  archetype: string;
  specialty: string;
  personality: string;
  teaching_philosophy: string;
  speech_style: string;
  daily_routine_morning: string;
  daily_routine_afternoon: string;
  daily_routine_evening: string;
  daily_routine_late_night: string;
  visual_design_prompt: string;
  visual_tags: string;
  background_style: 'splash' | 'regular';
  background_scene_prompt: string;
}

/**
 * Calls the local model to invent a new character at the given rarity.
 * Rarity is decided by the caller (the roulette/shop roll) and is NOT part
 * of what the model chooses - it only sees it as a flavor hint.
 */
export async function generateProceduralCharacter(
  rarity: Rarity,
  source: ProceduralCharacterPersona['source'],
  existingSpecialties: string[],
  theme?: CharacterTheme,
): Promise<ProceduralCharacterPersona> {
  const gender = nextGender(useBoundStore.getState().settings.maleShare);
  const systemPrompt = buildCharacterGenPrompt(rarity, existingSpecialties, gender, theme);
  const raw = await invoke<string>('generate_character_concept', { systemPrompt });
  const parsed = parseModelJson<RawCharacterConcept>(raw);

  const characterId = `proc_${crypto.randomUUID()}`;

  return {
    characterId,
    displayName: parsed.display_name,
    archetype: parsed.archetype as ProceduralCharacterPersona['archetype'],
    specialty: parsed.specialty,
    rarity,
    personality: parsed.personality,
    teachingPhilosophy: parsed.teaching_philosophy,
    speechStyle: parsed.speech_style,
    dailyRoutine: {
      morning: parsed.daily_routine_morning,
      afternoon: parsed.daily_routine_afternoon,
      evening: parsed.daily_routine_evening,
      lateNight: parsed.daily_routine_late_night,
    },
    visualDesignPrompt: parsed.visual_design_prompt,
    // They say who it is, from now on (gender.ts).
    visualTags: lookTags(parsed.visual_tags, gender),
    backgroundStyle: parsed.background_style,
    backgroundScenePrompt: parsed.background_scene_prompt,
    source,
    generatedAt: new Date().toISOString(),
  };
}
