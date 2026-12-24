import type { Effects3d } from '../../lib/scene3d/quality';

/** How the player has set up the app's look, layout and keys (Settings > Appearance, Layout, Keys). */

/** `auto` is compact on the pages that need the width, expanded on the others. */
export type SidebarMode = 'auto' | 'expanded' | 'compact';
/** Where a page is in the sidebar: in the list, under More, or not at all. */
export type NavPlace = 'main' | 'more' | 'off';
export type CharacterMotion = 'full' | 'subtle' | 'off';
export type Rounding = 'sharp' | 'normal' | 'round';
export type KeyMode = 'normal' | 'vim';

/** One widget on the home page. `id` is a built-in widget or `page:<tab>`. */
export interface HomeWidget {
  id: string;
  /** Width, in columns of four. */
  cols: 1 | 2 | 3 | 4;
  /** Pages shown as widgets scroll inside a box; this makes it taller. */
  tall: boolean;
}

/** Only what the player changed: everything else follows the defaults of the mode. */
export interface KeybindSettings {
  mode: KeyMode;
  normal: Record<string, string[]>;
  vim: Record<string, string[]>;
}

export interface UiSettings {
  theme: string;
  /** Empty: the theme's own. */
  accent: string;
  background: string;
  /** 0.8 to 1.4, the size of everything. */
  scale: number;
  rounding: Rounding;
  /** No animations anywhere, characters included. */
  reduceMotion: boolean;
  characterMotion: CharacterMotion;
  /** Waits this long before the lips follow the voice: sound reaches the speakers after it is measured. */
  lipSyncDelayMs: number;
  /** Sound effects of the summons. */
  summonSound: boolean;
  /** 3D scenes for the summons and the farewell; `off` keeps the 2D ones. */
  effects3d: Effects3d;
  /** Where the player dragged the background generation popup to; null: top right. */
  barPos: { x: number; y: number } | null;
  /** The same, for the card that shows what the Studio is drawing. */
  studioBarPos: { x: number; y: number } | null;
  /** Where the player dragged the notifications to; null: top right. */
  toastPos: { x: number; y: number } | null;
  /** The background progress cards: shown, shrunk to a pill, or not at all. */
  floatingCards: 'shown' | 'minimized' | 'hidden';
  sidebar: SidebarMode;
  /** Gone until shown again with the same key. */
  sidebarHidden: boolean;
  /** Every page in the order of the sidebar; pages missing here follow the defaults. */
  navOrder: string[];
  navPlace: Record<string, NavPlace>;
  /** null: the default home page. */
  home: HomeWidget[] | null;
  keybinds: KeybindSettings;
}

export const DEFAULT_UI: UiSettings = {
  theme: 'dark',
  accent: '',
  background: '',
  scale: 1,
  rounding: 'normal',
  reduceMotion: false,
  characterMotion: 'full',
  lipSyncDelayMs: 80,
  summonSound: true,
  effects3d: 'auto',
  barPos: null,
  studioBarPos: null,
  toastPos: null,
  floatingCards: 'shown',
  sidebar: 'auto',
  sidebarHidden: false,
  navOrder: [],
  navPlace: {},
  home: null,
  keybinds: { mode: 'normal', normal: {}, vim: {} },
};

/** Saved settings from an older version lack what was added since. */
export function mergeUi(saved: Partial<UiSettings> | undefined): UiSettings {
  return {
    ...DEFAULT_UI,
    ...saved,
    navPlace: { ...saved?.navPlace },
    keybinds: { ...DEFAULT_UI.keybinds, ...saved?.keybinds },
  };
}
