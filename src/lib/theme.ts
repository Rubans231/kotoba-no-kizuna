import type { Rounding, UiSettings } from '../core/types/ui';

/** The colours of the app, as the CSS variables of src/theme.css. */
export interface Theme {
  id: string;
  label: string;
  light: boolean;
  vars: Record<string, string>;
}

const dark = (id: string, label: string, vars: Record<string, string>): Theme => ({ id, label, light: false, vars });

export const THEMES: Theme[] = [
  // The app as it always was: no variables to set.
  dark('dark', 'Dark', {}),
  dark('amoled', 'Black', {
    '--bg': '#000000', '--surface': '#0d0d0f', '--surface-2': '#1a1a1e', '--surface-sunken': '#050506', '--border': '#2a2a30',
  }),
  dark('warm', 'Warm night', {
    '--bg': '#2a2321', '--surface': '#352c29', '--surface-2': '#42372f', '--surface-sunken': '#241e1c', '--border': '#5a4a40',
    '--text': '#f3ebe4', '--text-2': '#cdbfb3', '--muted': '#a89988', '--accent': '#e0956a', '--accent-ink': '#2c1305', '--accent-strong': '#a8542b',
  }),
  dark('forest', 'Forest', {
    '--bg': '#1e2a26', '--surface': '#26352f', '--surface-2': '#314239', '--surface-sunken': '#1a2420', '--border': '#41574c',
    '--accent': '#6fcf97', '--accent-ink': '#0a2415', '--accent-strong': '#2f7a50',
  }),
  dark('rose', 'Rose', {
    '--bg': '#2e2230', '--surface': '#392a3b', '--surface-2': '#46344a', '--surface-sunken': '#281d2a', '--border': '#5e4562',
    '--accent': '#f08fb7', '--accent-ink': '#33081b', '--accent-strong': '#b0406f',
  }),
  {
    id: 'light',
    label: 'Light',
    light: true,
    vars: {
      '--bg': '#e9ebf2', '--surface': '#ffffff', '--surface-2': '#eef0f6', '--surface-sunken': '#f4f5f9', '--border': '#cfd2de',
      '--text': '#1d1e26', '--text-2': '#454859', '--muted': '#6b6e80', '--accent': '#1f8fa1', '--accent-ink': '#ffffff', '--accent-strong': '#17707f',
      '--danger': '#c0392b', '--gold': '#b98500',
    },
  },
  {
    id: 'paper',
    label: 'Paper',
    light: true,
    vars: {
      '--bg': '#efe8da', '--surface': '#faf6ec', '--surface-2': '#f0e9d8', '--surface-sunken': '#f5efe0', '--border': '#d6cbb2',
      '--text': '#2b2519', '--text-2': '#5a503b', '--muted': '#80745a', '--accent': '#b5532a', '--accent-ink': '#ffffff', '--accent-strong': '#8d3f1d',
      '--danger': '#b3261e', '--gold': '#a67600',
    },
  },
];

export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

const ROUNDING: Record<Rounding, { '--radius': string; '--radius-small': string }> = {
  sharp: { '--radius': '4px', '--radius-small': '3px' },
  normal: { '--radius': '16px', '--radius-small': '10px' },
  round: { '--radius': '24px', '--radius-small': '16px' },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** 0 (black) to 1 (white), as the eye sees it. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Dark text on a light accent, white on a dark one. */
export function inkFor(hex: string): string {
  return luminance(hex) > 0.4 ? '#101418' : '#ffffff';
}

/** The accent mixed toward black, for white text on it. */
export function darken(hex: string, by: number): string {
  return `#${channels(hex).map((c) => Math.round(c * (1 - by)).toString(16).padStart(2, '0')).join('')}`;
}

/** Every variable the settings set, theme and own colours together. */
export function themeVars(ui: Pick<UiSettings, 'theme' | 'accent' | 'background' | 'rounding'>): Record<string, string> {
  const vars: Record<string, string> = { ...themeById(ui.theme).vars, ...ROUNDING[ui.rounding] };
  if (HEX.test(ui.accent)) {
    vars['--accent'] = ui.accent;
    vars['--accent-ink'] = inkFor(ui.accent);
    vars['--accent-strong'] = luminance(ui.accent) > 0.25 ? darken(ui.accent, 0.4) : ui.accent;
  }
  if (HEX.test(ui.background)) vars['--bg'] = ui.background;
  return vars;
}

const ALL_VARS = Array.from(new Set(THEMES.flatMap((t) => Object.keys(t.vars)).concat(['--accent', '--accent-ink', '--accent-strong', '--bg', '--radius', '--radius-small'])));

/** Puts the settings on the page. Unset variables fall back to src/theme.css. */
export function applyTheme(ui: UiSettings): void {
  const root = document.documentElement;
  const vars = themeVars(ui);
  for (const name of ALL_VARS) {
    if (name in vars) root.style.setProperty(name, vars[name]);
    else root.style.removeProperty(name);
  }
  root.style.colorScheme = themeById(ui.theme).light ? 'light' : 'dark';
  root.classList.toggle('reduce-motion', ui.reduceMotion);
  root.dataset.characterMotion = ui.characterMotion;
}
