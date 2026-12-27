import type { CompanionPersona, TeachingArchetype } from '../core/types/companion';

/**
 * Companions who are men. What says so is the first of a character's look
 * tags ("1boy", as image models know it), kept with them since they were
 * invented; everyone else is a woman. Pure.
 */

export type Gender = 'female' | 'male';
type Tagged = Pick<CompanionPersona, 'visualTags'>;

/** Of the companions made for the player, the share that are men, unless they choose otherwise (settings.maleShare). */
export const DEFAULT_MALE_SHARE = 0.2;

export const genderOf = (persona: Tagged | null | undefined): Gender => (/^\s*1boy\b/i.test(persona?.visualTags ?? '') ? 'male' : 'female');

/** Who is made next, so that about this share are men. */
export const nextGender = (maleShare: number, random: () => number = Math.random): Gender => (random() < maleShare ? 'male' : 'female');

/** Whether someone made ahead may still come: not a man when the player wants none, nor a woman when they want only men. */
export const isWanted = (persona: Tagged, maleShare: number) => (genderOf(persona) === 'male' ? maleShare > 0 : maleShare < 1);

const SUBJECT = /^(\d+\s*(girls?|boys?)|solo|male focus)$/i;

/** Look tags that begin with who it is, for image prompts and captions. */
export function lookTags(tags: string, gender: Gender): string {
  if (gender === 'female') return tags;
  const rest = tags.split(',').map((tag) => tag.trim()).filter((tag) => tag && !SUBJECT.test(tag));
  return ['1boy', 'male focus', ...rest].join(', ');
}

/** The tags for one person alone, and then their look: "1girl, solo, blue hair". */
export function soloTags(tags: string): string {
  return /^\s*1boy\b/i.test(tags) ? tags.replace(/^\s*1boy/i, '1boy, solo') : `1girl, solo, ${tags}`;
}

/**
 * For the end of a prompt about a companion: the prompts say "she", which
 * most are. Nothing for a woman.
 */
export function genderNote(persona: Tagged & { displayName: string }): string {
  if (genderOf(persona) === 'female') return '';
  const name = persona.displayName;
  return `\n\n${name} is a man: he, him, his. Where this says "she" or "her" of ${name}, it means him. He speaks as a man of his age and manner does in the language (in Japanese, 俺 or 僕, never あたし).`;
}

const WORDS: Record<string, string> = { she: 'he', hers: 'his', herself: 'himself' };
/** After "her" when it is whose, not whom: "her voice", not "talk with her", "bet her on one more". */
const WHOM = /^(?:\s*$|\s*[.,:;!?)…·]|\s+(?:on|in|to|at|and|or|is|as|for|with|from|when|while|you|your|one|a|an|the|again|yet)\b)/i;

/** A sentence of the interface about a companion, with the words for who they are. */
export function aboutThem(text: string, persona: Tagged | null | undefined): string {
  if (genderOf(persona) === 'female') return text;
  return text.replace(/\b(she|hers|herself|her)\b/gi, (word, _, at: number) => {
    const lower = word.toLowerCase();
    const said = lower === 'her' ? (WHOM.test(text.slice(at + word.length)) ? 'him' : 'his') : WORDS[lower];
    return word[0] === word[0].toUpperCase() ? said[0].toUpperCase() + said.slice(1) : said;
  });
}

/** What someone of this kind is called. */
export const KIND_NAMES: Record<TeachingArchetype, string | Record<Gender, string>> = {
  professor: 'The professor',
  big_sister: { female: 'The big sister', male: 'The big brother' },
  detective: 'The detective',
  idol: 'The idol',
  historian: 'The historian',
};
export function kindName(persona: Tagged & Pick<CompanionPersona, 'archetype'>): string {
  const name = KIND_NAMES[persona.archetype];
  return typeof name === 'string' ? name : name[genderOf(persona)];
}
