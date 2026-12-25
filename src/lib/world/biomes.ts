/**
 * The kinds of land a world can be. Each has the colours of the kit's roles
 * (scripts/blender/world_assets.py), of the ground, sky, light and fog, the
 * shape of its terrain, and what grows there.
 *
 * The look follows the app's backgrounds: anime background painting, soft
 * and warm. Muted teal-greens and warm browns, golden light from a low sun,
 * cool blue-teal shade, hazy distance, and windows that glow.
 */

export type BiomeId = 'meadow' | 'sakura' | 'forest' | 'coast' | 'autumn' | 'snow';

export interface Biome {
  id: BiomeId;
  label: string;
  /** Colour of each material role of the kit. */
  palette: Record<string, string>;
  ground: { grass: string; grass2: string; dirt: string; sand: string; rock: string; snow: string | null };
  water: string;
  sky: { zenith: string; horizon: string; sun: string };
  fog: string;
  light: { sun: string; sunIntensity: number; sky: string; ground: string; hemiIntensity: number; elevation: number; azimuth: number };
  terrain: {
    /** Height of the hills, m. */
    amplitude: number;
    /** How much of it is mountains (ridges) at the edge. */
    mountains: number;
    /** Sea level, as a share of the amplitude: more for an island coast. */
    water: number;
    /** How strongly the land falls into the sea towards the edge: 0 inland, 1 an island. */
    island: number;
  };
  /** Plants and rocks per 100 m², by asset name. */
  flora: Record<string, number>;
}

/** Colours the roles share unless a biome says otherwise. */
const BASE_PALETTE: Record<string, string> = {
  bark: '#6b4e3d',
  leaf: '#5f8f6b',
  blossom: '#f2b8c6',
  grass: '#7ea46a',
  flower: '#f3e3a0',
  stone: '#9a958c',
  wood: '#8a5f43',
  wall: '#e6dccb',
  roof: '#3f5f6e',
  window: '#ffd79a',
  accent: '#b8493e',
  cloth: '#3e6a72',
  skin: '#f1d2bd',
  glow: '#ffb561',
  sand: '#dcc9a0',
};

const palette = (over: Record<string, string>) => ({ ...BASE_PALETTE, ...over });

export const BIOMES: Record<BiomeId, Biome> = {
  meadow: {
    id: 'meadow',
    label: 'Green hills',
    palette: palette({}),
    ground: { grass: '#7fa56b', grass2: '#6a9160', dirt: '#a8896a', sand: '#d8c59b', rock: '#8e8a82', snow: null },
    water: '#4f8c96',
    sky: { zenith: '#5f8fa8', horizon: '#f3dcb5', sun: '#fff1cf' },
    fog: '#cfd9cf',
    light: { sun: '#ffe2b0', sunIntensity: 2.4, sky: '#a9c7d4', ground: '#6f6a4f', hemiIntensity: 1.1, elevation: 32, azimuth: 215 },
    terrain: { amplitude: 22, mountains: 0.5, water: 0.12, island: 0.2 },
    flora: { tree_broad_0: 0.5, tree_broad_1: 0.5, tree_broad_2: 0.4, tree_broad_3: 0.4, tree_pine_0: 0.15, bush_0: 0.5, bush_1: 0.4, bush_2: 0.4, rock_0: 0.2, rock_1: 0.15, rock_2: 0.15, grass_0: 6, grass_1: 6, flowers_0: 1.2 },
  },
  sakura: {
    id: 'sakura',
    label: 'Cherry blossom valley',
    palette: palette({ leaf: '#6f9a72', roof: '#4a4f63', wall: '#efe4d2' }),
    ground: { grass: '#8aac72', grass2: '#76996a', dirt: '#b09073', sand: '#dccaa4', rock: '#918c85', snow: null },
    water: '#5a93a0',
    sky: { zenith: '#7f9fbf', horizon: '#f6d9c8', sun: '#fff0da' },
    fog: '#e3d6d4',
    light: { sun: '#ffe0bd', sunIntensity: 2.3, sky: '#c7cfe0', ground: '#75654f', hemiIntensity: 1.15, elevation: 28, azimuth: 205 },
    terrain: { amplitude: 24, mountains: 0.6, water: 0.1, island: 0.15 },
    flora: { tree_blossom_0: 0.5, tree_blossom_1: 0.5, tree_blossom_2: 0.4, tree_broad_1: 0.25, tree_pine_1: 0.15, bush_0: 0.4, bush_1: 0.4, rock_0: 0.2, rock_3: 0.15, grass_0: 5, grass_1: 5, flowers_0: 1.5 },
  },
  forest: {
    id: 'forest',
    label: 'Misty forest',
    palette: palette({ leaf: '#4e7a5d', grass: '#6b9460', roof: '#5a4a3f' }),
    ground: { grass: '#6a9160', grass2: '#587f55', dirt: '#8f735c', sand: '#c7b791', rock: '#7e7b74', snow: null },
    water: '#3f7a80',
    sky: { zenith: '#6f8f9a', horizon: '#d9dfcf', sun: '#f8f0d8' },
    fog: '#b9c8bd',
    light: { sun: '#f7e3bd', sunIntensity: 2.0, sky: '#9fb8b4', ground: '#5a5a45', hemiIntensity: 1.2, elevation: 38, azimuth: 200 },
    terrain: { amplitude: 28, mountains: 0.7, water: 0.08, island: 0.1 },
    flora: { tree_pine_0: 1.0, tree_pine_1: 0.9, tree_pine_2: 0.9, tree_broad_2: 0.3, bush_0: 0.7, bush_2: 0.6, rock_1: 0.3, rock_2: 0.3, grass_0: 5, grass_1: 4 },
  },
  coast: {
    id: 'coast',
    label: 'Sunny coast',
    palette: palette({ leaf: '#6d9a63', roof: '#3f6f86', wall: '#f1e8d6' }),
    ground: { grass: '#8bae6c', grass2: '#7ba163', dirt: '#bb9d76', sand: '#e6d3a6', rock: '#9c968b', snow: null },
    water: '#3f9aa6',
    sky: { zenith: '#4f93b8', horizon: '#f4e2c0', sun: '#fff3d6' },
    fog: '#d3e3e3',
    light: { sun: '#ffe9c2', sunIntensity: 2.6, sky: '#a6d0dd', ground: '#7a6c52', hemiIntensity: 1.1, elevation: 42, azimuth: 220 },
    terrain: { amplitude: 18, mountains: 0.3, water: 0.3, island: 1 },
    flora: { tree_palm_0: 0.5, tree_palm_1: 0.5, tree_broad_0: 0.2, bush_1: 0.5, bush_2: 0.4, rock_0: 0.25, rock_3: 0.25, grass_0: 4, grass_1: 4, flowers_0: 0.8 },
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn hills',
    palette: palette({ leaf: '#d08a45', blossom: '#c4623f', grass: '#b39a5a', roof: '#5b3f3a' }),
    ground: { grass: '#a89a5e', grass2: '#968a53', dirt: '#9b7b5e', sand: '#d3bf95', rock: '#8b857c', snow: null },
    water: '#4d7f86',
    sky: { zenith: '#7c8fa6', horizon: '#f2cda6', sun: '#ffe1b8' },
    fog: '#dac9b4',
    light: { sun: '#ffcf98', sunIntensity: 2.3, sky: '#b9bcc4', ground: '#6e5a40', hemiIntensity: 1.1, elevation: 24, azimuth: 235 },
    terrain: { amplitude: 24, mountains: 0.55, water: 0.1, island: 0.2 },
    flora: { tree_broad_0: 0.5, tree_broad_1: 0.5, tree_broad_2: 0.45, tree_broad_3: 0.45, tree_pine_2: 0.2, bush_0: 0.5, bush_1: 0.4, rock_0: 0.2, rock_2: 0.2, grass_0: 4, grass_1: 4 },
  },
  snow: {
    id: 'snow',
    label: 'Snowy peaks',
    palette: palette({ leaf: '#4f7468', grass: '#c9d3d2', roof: '#4a5a6e', wall: '#e9e4dc' }),
    ground: { grass: '#dfe6e6', grass2: '#cfd9db', dirt: '#a89a8a', sand: '#d7d2c6', rock: '#8d8d92', snow: '#f4f6f7' },
    water: '#5b8c9e',
    sky: { zenith: '#7f9fbc', horizon: '#e7e6e6', sun: '#fff6e6' },
    fog: '#dbe3e7',
    light: { sun: '#fff0d9', sunIntensity: 2.2, sky: '#c3d4e0', ground: '#8a8a8a', hemiIntensity: 1.25, elevation: 26, azimuth: 210 },
    terrain: { amplitude: 34, mountains: 0.9, water: 0.06, island: 0.1 },
    flora: { tree_pine_0: 0.7, tree_pine_1: 0.7, tree_pine_2: 0.6, rock_0: 0.3, rock_1: 0.3, rock_2: 0.25, bush_2: 0.2 },
  },
};

export const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];

/** The land of a subject: Japanese under cherry blossom, the others by their seed. Pure. */
export function biomeFor(language: string, seed: number): BiomeId {
  if (language === 'ja') return 'sakura';
  const others = BIOME_IDS.filter((id) => id !== 'sakura');
  return others[seed % others.length];
}
