import type { CompanionPersona } from '../../core/types/companion';
import type { StoryMode } from './story';

/**
 * Who tells the next story, what kind it is, and where its facts may come
 * from. Pure, so that it can be tested; producer.ts does the work.
 */

/** Sites trusted for facts, when the player's own material has nothing. */
const TRUSTED_SITES = [
  'wikipedia.org',
  'britannica.com',
  'khanacademy.org',
  'openstax.org',
  'plato.stanford.edu',
  'nature.com',
  'sciencedirect.com',
  'ncbi.nlm.nih.gov',
  'nih.gov',
  'who.int',
  'nasa.gov',
  'noaa.gov',
  'cdc.gov',
  'mayoclinic.org',
  'nationalgeographic.com',
  'smithsonianmag.com',
  'si.edu',
  'bbc.co.uk',
  'history.com',
  'merriam-webster.com',
  'dictionary.cambridge.org',
  'oxfordreference.com',
  'mathsisfun.com',
  'wolframalpha.com',
  'mathworld.wolfram.com',
  'libretexts.org',
  // Culture, for languages.
  'japan-guide.com',
  'nippon.com',
  'web-japan.org',
  'nhk.or.jp',
  'tofugu.com',
  'koreana.or.kr',
  'korea.net',
  'france.fr',
  'goethe.de',
  'cervantes.es',
  'unesco.org',
];

/** Universities, governments and academic sites anywhere. */
const TRUSTED_ENDINGS = ['.edu', '.gov', '.ac.uk', '.ac.jp', '.edu.au', '.ac.kr', '.go.jp', '.go.kr', '.gov.uk', '.gc.ca', '.europa.eu'];

/** Whether a page is from a source trusted for facts. Pure. */
export function isTrusted(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  return TRUSTED_SITES.some((site) => host === site || host.endsWith(`.${site}`)) || TRUSTED_ENDINGS.some((end) => host.endsWith(end));
}

/**
 * For a language, whether her stories are about its culture or her own
 * life, from who she is: a historian shows you a festival, a chaotic big
 * sister drags you through her week. Pure.
 */
export function languageMode(persona: Pick<CompanionPersona, 'archetype' | 'personality' | 'specialty'>): Exclude<StoryMode, 'lesson'> {
  const text = `${persona.personality} ${persona.specialty}`.toLowerCase();
  const culture = (text.match(/histor|tradition|cultur|scholar|museum|travel|food|cook|festival|etiquette|polite|refined|elegan|myth|folklore|art|literat|calligraph|tea|shrine|temple/g) ?? []).length;
  const personal = (text.match(/loud|chaotic|affection|shy|gamer|gaming|idol|cheer|gossip|dram|romantic|teas|playful|friend|sibling|sister|energetic|moody|slang|internet|meme|clumsy|sleepy|lazy|bubbly/g) ?? []).length;
  const lean = { professor: 1, historian: 2, detective: 1, idol: -2, big_sister: -1 }[persona.archetype] ?? 0;
  return culture + lean >= personal ? 'culture' : 'personal';
}

/**
 * Who tells the next story and who joins her: the one asked for, else
 * whoever has told the fewest (the first in `people` wins a tie: the one
 * the player talks to); her guest is whoever she has shared the fewest
 * stories with. Alone when she's the only one. Pure.
 */
export function pickCast<P extends { characterId: string }>(people: P[], told: { host?: string; cast: string[] }[], wanted?: string | null): P[] {
  if (people.length === 0) return [];
  const hosted = (id: string) => told.filter((s) => (s.host ?? s.cast[0]) === id).length;
  const host = people.find((p) => p.characterId === wanted) ?? people.reduce((best, p) => (hosted(p.characterId) < hosted(best.characterId) ? p : best));
  const others = people.filter((p) => p.characterId !== host.characterId);
  if (others.length === 0) return [host];
  const together = (id: string) => told.filter((s) => s.cast.includes(id) && s.cast.includes(host.characterId)).length;
  const guest = others.reduce((best, p) => (together(p.characterId) < together(best.characterId) ? p : best));
  return [host, guest];
}
