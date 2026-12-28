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

/** What small models call the narrator, in the languages stories are told in. */
const NARRATES = /^(the )?(narrat\w*|narrador\w*|erzähler\w*|voice ?over|ナレーター|ナレーション|語り手|旁白|解说|내레이터|내레이션)$/i;
const HONORIFIC = /(chan|san|kun|sama|sensei|senpai|ちゃん|さん|くん|さま|せんせい|せんぱい|君|様|先生|先輩|씨|님)$/;
/** A name as it is compared: no case, spaces, dashes or brackets. */
const plain = (name: string) => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}ー]+/gu, '');
const bare = (name: string) => plain(name).replace(HONORIFIC, '') || plain(name);
/** "Miyabi-chan (みやびちゃん)" is also each of the two. */
const namesOf = (name: string) => {
  const parts = name.normalize('NFKC').split(/[()[\]「」/]+/).map((part) => part.trim()).filter(Boolean);
  return [name, ...parts];
};

/**
 * Who of the cast a line's "who" means, however the model wrote it: the ID,
 * the name or either half of it ("Miyabi-chan (みやびちゃん)"), without its
 * honorific, its first word, or the part played ("host", "guest"). The surest
 * way that names one of them decides. Null: none of them. Pure.
 */
export function castMember(written: string, cast: { id: string; name: string }[]): string | null {
  const [said] = namesOf(written).slice(1);
  if (!said || NARRATES.test(said)) return null;
  const role = /^(?:cast|character|speaker|person)?[ _#-]*(\d)$/i.exec(said);
  if (role) return cast[Number(role[1]) - 1]?.id ?? null;
  if (/^host(ess)?$/i.test(said)) return cast[0]?.id ?? null;
  if (/^guest$/i.test(said)) return cast[1]?.id ?? null;
  const wrote = [...new Set(namesOf(written).map(plain))].filter(Boolean);
  // Someone's mother is not them.
  const whose = /['’]s\b|の.|\bof\b/i.test(said);
  const first = (name: string) => bare(name.trim().split(/[\s,:;]+/)[0]);
  const ways: ((c: { id: string; name: string }) => boolean)[] = [
    (c) => wrote.includes(plain(c.id)),
    (c) => namesOf(c.name).some((n) => wrote.includes(plain(n))),
    (c) => namesOf(c.name).some((n) => wrote.some((w) => bare(w) === bare(n))),
    (c) => !whose && namesOf(c.name).some((n) => first(n).length > 1 && first(n) === first(said)),
  ];
  let several: string | null = null;
  for (const way of ways) {
    const found = cast.filter(way);
    if (found.length === 1) return found[0].id;
    several ??= found[0]?.id ?? null;
  }
  // Two of the same name: one of them rather than neither.
  return several;
}

/**
 * Who each speaker of a script is: `castMember` where that can be told. A name
 * it can't place is someone of the cast who hasn't been named at all (Rin,
 * written リン), if they speak more than in passing; the rest are the narrator's. Pure.
 */
export function speakers(written: string[], cast: { id: string; name: string }[]): Map<string, string> {
  const who = new Map<string, string>();
  const lines = new Map<string, number>();
  for (const name of written) {
    lines.set(name, (lines.get(name) ?? 0) + 1);
    const found = castMember(name, cast);
    if (found) who.set(name, found);
  }
  const surest = new Set(who.values());
  const waiting = cast.filter((c) => !surest.has(c.id));
  const strangers = [...lines.keys()].filter((name) => !who.has(name) && plain(name) && !NARRATES.test(name.trim()));
  for (const name of strangers) if (waiting.length && (surest.size === 0 || (lines.get(name) ?? 0) > 1)) who.set(name, waiting.shift()!.id);
  return who;
}
