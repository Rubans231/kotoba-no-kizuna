/** The player's profile page: what is on it, and what they own to put there (src/data/cosmetics.ts). */

export type ProfileCardKind = 'stats' | 'showcase' | 'bio' | 'bonds' | 'activity';

/** One foreground card. `items` are stat ids on a stats card, character ids on a splash gallery card. */
export interface ProfileCard {
  id: string;
  kind: ProfileCardKind;
  /** 1 or 2 of the two columns. */
  cols: 1 | 2;
  items: string[];
}

export type ProfilePicture =
  /** A companion's face; null: the one in the chat. */
  | { kind: 'companion'; characterId: string | null }
  /** A file the player chose, kept in the app data folder. */
  | { kind: 'upload'; path: string };

/** The character shown large on the right: who, and what of her (src/lib/heroMedia.ts). */
export interface ProfileHero {
  /** null: the companion in the chat. */
  characterId: string | null;
  media: string;
}

export const MAX_HIGHLIGHTS = 5;

export interface ProfileSettings {
  /** Ids of the cosmetics bought. */
  owned: string[];
  picture: ProfilePicture;
  bio: string;
  /** A title (cosmetic id). */
  title: string;
  /** A cosmetic id, or "splash:<characterId>" for a companion's splash art. */
  background: string;
  frame: string;
  cardStyle: string;
  /** Empty: the app's accent. */
  accent: string;
  /** The stats shown big under the name. */
  highlights: string[];
  hero: ProfileHero;
  cards: ProfileCard[];
}

export const DEFAULT_PROFILE_STATS = ['level', 'streak', 'reviews', 'mature', 'retention', 'companions'];

export const DEFAULT_PROFILE: ProfileSettings = {
  owned: [],
  picture: { kind: 'companion', characterId: null },
  bio: '',
  title: 'learner',
  background: 'dusk',
  frame: 'ring',
  cardStyle: 'solid',
  accent: '',
  highlights: ['level', 'streak', 'reviews', 'companions'],
  hero: { characterId: null, media: 'splash' },
  cards: [
    { id: 'stats', kind: 'stats', cols: 2, items: DEFAULT_PROFILE_STATS },
    { id: 'showcase', kind: 'showcase', cols: 2, items: [] },
    { id: 'bonds', kind: 'bonds', cols: 1, items: [] },
    { id: 'bio', kind: 'bio', cols: 1, items: [] },
  ],
};

export function mergeProfile(saved: Partial<ProfileSettings> | undefined): ProfileSettings {
  return { ...DEFAULT_PROFILE, ...saved, owned: saved?.owned ?? [], hero: { ...DEFAULT_PROFILE.hero, ...saved?.hero } };
}
