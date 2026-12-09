export type ThemeBase = 'light' | 'dark' | 'oled';
export type CustomThemeBase = 'light' | 'dark';

/** Colors a person can edit in the custom-theme editor. Derived colors are not stored. */
export type CustomThemeColors = {
  appBackground: string;
  surface: string;
  surfaceSoft: string;
  surfaceRaised: string;
  line: string;
  lineStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  sidebarBackground: string;
  sidebarText: string;
  sidebarTextMuted: string;
};

export type ThemeTokens = CustomThemeColors & {
  accentHover: string;
  accentTint: string;
  accentContrast: string;
  sidebarBorder: string;
};

export type ThemeSwatch = {
  background: string;
  surface: string;
  accent: string;
  sidebar: string;
};

export type ThemeOption = {
  id: string;
  name: string;
  description: string;
  base: ThemeBase;
  /** When present, the palette is applied as inline CSS variables over the base. */
  colors?: CustomThemeColors;
  preview: ThemeSwatch;
  builtin: boolean;
};

export type CustomTheme = {
  id: string;
  name: string;
  base: CustomThemeBase;
  colors: CustomThemeColors;
};

export type ThemePreference =
  | { mode: 'system' }
  | { mode: 'preset'; id: string }
  | { mode: 'custom'; id: string };

export type ResolvedTheme = {
  id: string;
  name: string;
  base: ThemeBase;
  colors?: CustomThemeColors;
  preview: ThemeSwatch;
};

export const THEME_PREFERENCE_KEY = 'passvault-theme';
export const CUSTOM_THEMES_KEY = 'passvault-custom-themes-v1';

const COLOR_KEYS: (keyof CustomThemeColors)[] = [
  'appBackground',
  'surface',
  'surfaceSoft',
  'surfaceRaised',
  'line',
  'lineStrong',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'accent',
  'sidebarBackground',
  'sidebarText',
  'sidebarTextMuted',
];

export const CUSTOM_THEME_COLOR_FIELDS: { key: keyof CustomThemeColors; label: string }[] = [
  { key: 'appBackground', label: 'App background' },
  { key: 'surface', label: 'Surface' },
  { key: 'surfaceSoft', label: 'Soft surface' },
  { key: 'surfaceRaised', label: 'Raised surface' },
  { key: 'line', label: 'Border' },
  { key: 'lineStrong', label: 'Strong border' },
  { key: 'textPrimary', label: 'Primary text' },
  { key: 'textSecondary', label: 'Secondary text' },
  { key: 'textMuted', label: 'Muted text' },
  { key: 'accent', label: 'Accent' },
  { key: 'sidebarBackground', label: 'Sidebar background' },
  { key: 'sidebarText', label: 'Sidebar text' },
  { key: 'sidebarTextMuted', label: 'Sidebar muted text' },
];

export const BASE_THEME_COLORS: Record<CustomThemeBase, CustomThemeColors> = {
  light: {
    appBackground: '#edf2f0',
    surface: '#ffffff',
    surfaceSoft: '#f7f9f8',
    surfaceRaised: '#f1f5f3',
    line: '#e2e9e5',
    lineStrong: '#cad8d1',
    textPrimary: '#24382f',
    textSecondary: '#667970',
    textMuted: '#84928b',
    accent: '#286d61',
    sidebarBackground: '#1b2d37',
    sidebarText: '#e5eeea',
    sidebarTextMuted: '#a9bcb5',
  },
  dark: {
    appBackground: '#161616',
    surface: '#202020',
    surfaceSoft: '#1a1a1a',
    surfaceRaised: '#2a2a2a',
    line: '#353535',
    lineStrong: '#4a4a4a',
    textPrimary: '#e5e5e5',
    textSecondary: '#b5b5b5',
    textMuted: '#8e8e8e',
    accent: '#b8b8b8',
    sidebarBackground: '#111111',
    sidebarText: '#e5eeea',
    sidebarTextMuted: '#9fb0a9',
  },
};

function preset(
  id: string,
  name: string,
  description: string,
  base: CustomThemeBase,
  colors: CustomThemeColors,
): ThemeOption {
  return {
    id,
    name,
    description,
    base,
    colors,
    preview: {
      background: colors.appBackground,
      surface: colors.surface,
      accent: colors.accent,
      sidebar: colors.sidebarBackground,
    },
    builtin: true,
  };
}

export const THEME_PRESETS: ThemeOption[] = [
  {
    id: 'light',
    name: 'Light',
    description: 'Soft, bright surfaces',
    base: 'light',
    preview: { background: '#edf2f0', surface: '#ffffff', accent: '#286d61', sidebar: '#1b2d37' },
    builtin: true,
  },
  {
    id: 'dark',
    name: 'Dark',
    description: 'Low-light neutral',
    base: 'dark',
    preview: { background: '#161616', surface: '#202020', accent: '#b8b8b8', sidebar: '#111111' },
    builtin: true,
  },
  {
    id: 'oled',
    name: 'OLED',
    description: 'Pure black surfaces',
    base: 'oled',
    preview: { background: '#000000', surface: '#0a0a0a', accent: '#b3beb8', sidebar: '#000000' },
    builtin: true,
  },
  preset('midnight', 'Midnight', 'Deep blue with a cool accent', 'dark', {
    appBackground: '#0b1220',
    surface: '#121c30',
    surfaceSoft: '#0e1626',
    surfaceRaised: '#1a2740',
    line: '#23324d',
    lineStrong: '#35496b',
    textPrimary: '#e7edf8',
    textSecondary: '#a9b8d0',
    textMuted: '#7f92ae',
    accent: '#6ea8fe',
    sidebarBackground: '#080f1c',
    sidebarText: '#dce7f7',
    sidebarTextMuted: '#8ea1bd',
  }),
  preset('ocean', 'Ocean', 'Teal glass for late nights', 'dark', {
    appBackground: '#061a1c',
    surface: '#0b2528',
    surfaceSoft: '#081f21',
    surfaceRaised: '#123438',
    line: '#1b4247',
    lineStrong: '#2b5d64',
    textPrimary: '#e2f5f3',
    textSecondary: '#a6cecb',
    textMuted: '#7aa7a4',
    accent: '#4fd1c5',
    sidebarBackground: '#041416',
    sidebarText: '#d8f3f1',
    sidebarTextMuted: '#84b3b0',
  }),
  preset('forest', 'Forest', 'Muted greens and warm contrast', 'dark', {
    appBackground: '#0d1810',
    surface: '#14251a',
    surfaceSoft: '#101e14',
    surfaceRaised: '#1d3323',
    line: '#29462f',
    lineStrong: '#3a6144',
    textPrimary: '#e8f4ea',
    textSecondary: '#b4d0b9',
    textMuted: '#87a98f',
    accent: '#7acb8d',
    sidebarBackground: '#09130c',
    sidebarText: '#dcf0df',
    sidebarTextMuted: '#8fb298',
  }),
  preset('graphite', 'Graphite', 'Neutral dark with a soft blue accent', 'dark', {
    appBackground: '#17171a',
    surface: '#202024',
    surfaceSoft: '#1b1b1f',
    surfaceRaised: '#2a2a30',
    line: '#35353c',
    lineStrong: '#4b4b55',
    textPrimary: '#ededf2',
    textSecondary: '#babac6',
    textMuted: '#8f8f9c',
    accent: '#8ab4f8',
    sidebarBackground: '#101013',
    sidebarText: '#e6e6ec',
    sidebarTextMuted: '#9d9dab',
  }),
  preset('rose', 'Rose', 'Warm rose with a deep plum sidebar', 'light', {
    appBackground: '#fdf1f5',
    surface: '#ffffff',
    surfaceSoft: '#fdf6f8',
    surfaceRaised: '#f7e8ee',
    line: '#f0dae2',
    lineStrong: '#e2c2cf',
    textPrimary: '#3d2531',
    textSecondary: '#7e6271',
    textMuted: '#a08a96',
    accent: '#b34770',
    sidebarBackground: '#3a1f2b',
    sidebarText: '#f9e9ef',
    sidebarTextMuted: '#d7b9c5',
  }),
  preset('sand', 'Sand', 'Warm paper tones with a copper accent', 'light', {
    appBackground: '#f6f1e8',
    surface: '#fffdf8',
    surfaceSoft: '#faf6ee',
    surfaceRaised: '#f0e8da',
    line: '#e5dccb',
    lineStrong: '#d4c7b2',
    textPrimary: '#3c3428',
    textSecondary: '#7a6e5c',
    textMuted: '#9c907f',
    accent: '#a06b32',
    sidebarBackground: '#2f2820',
    sidebarText: '#f4ecdf',
    sidebarTextMuted: '#c9bba6',
  }),
];

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split('').map((part) => part + part).join('');
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function toHex([red, green, blue]: [number, number, number]): string {
  return `#${[red, green, blue].map((value) => clampByte(value).toString(16).padStart(2, '0')).join('')}`;
}

function mixColors(from: string, to: string, weight: number): string {
  const start = parseHex(from) ?? [0, 0, 0];
  const end = parseHex(to) ?? [255, 255, 255];
  const amount = Math.max(0, Math.min(1, weight));
  return toHex([
    start[0] + (end[0] - start[0]) * amount,
    start[1] + (end[1] - start[1]) * amount,
    start[2] + (end[2] - start[2]) * amount,
  ]);
}

function relativeLuminance([red, green, blue]: [number, number, number]): number {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** Chooses light or dark text for a solid accent-colored button. */
function contrastText(color: string): string {
  const luminance = relativeLuminance(parseHex(color) ?? [0, 0, 0]);
  const againstWhite = 1.05 / (luminance + 0.05);
  const againstBlack = (luminance + 0.05) / 0.05;
  return againstBlack > againstWhite ? '#111111' : '#ffffff';
}

export function expandThemeColors(
  colors: CustomThemeColors,
  base: CustomThemeBase,
): ThemeTokens {
  const lighter = base === 'dark';
  return {
    ...colors,
    accentHover: mixColors(colors.accent, lighter ? '#ffffff' : '#000000', lighter ? 0.18 : 0.14),
    accentTint: mixColors(colors.surface, colors.accent, lighter ? 0.16 : 0.1),
    accentContrast: contrastText(colors.accent),
    sidebarBorder: mixColors(colors.sidebarBackground, colors.sidebarText, 0.16),
  };
}

export function previewForColors(colors: CustomThemeColors): ThemeSwatch {
  return {
    background: colors.appBackground,
    surface: colors.surface,
    accent: colors.accent,
    sidebar: colors.sidebarBackground,
  };
}

function resolvedFromOption(option: ThemeOption): ResolvedTheme {
  return {
    id: option.id,
    name: option.name,
    base: option.base,
    colors: option.colors,
    preview: option.preview,
  };
}

function resolvedFromCustom(theme: CustomTheme): ResolvedTheme {
  return {
    id: theme.id,
    name: theme.name,
    base: theme.base,
    colors: theme.colors,
    preview: previewForColors(theme.colors),
  };
}

export function resolveTheme(
  preference: ThemePreference,
  systemBase: CustomThemeBase,
  customThemes: CustomTheme[],
): ResolvedTheme {
  if (preference.mode === 'system') {
    return {
      id: 'system',
      name: 'System',
      base: systemBase,
      preview: previewForColors(BASE_THEME_COLORS[systemBase]),
    };
  }
  if (preference.mode === 'custom') {
    const custom = customThemes.find((theme) => theme.id === preference.id);
    if (custom) return resolvedFromCustom(custom);
  }
  const preset = THEME_PRESETS.find((theme) => theme.id === preference.id);
  return resolvedFromOption(preset ?? THEME_PRESETS[0]);
}

const TOKEN_VARIABLES: Record<keyof ThemeTokens, string> = {
  appBackground: '--app-background',
  surface: '--surface',
  surfaceSoft: '--surface-soft',
  surfaceRaised: '--surface-raised',
  line: '--line',
  lineStrong: '--line-strong',
  textPrimary: '--text-primary',
  textSecondary: '--text-secondary',
  textMuted: '--text-muted',
  accent: '--accent',
  accentHover: '--accent-hover',
  accentTint: '--accent-tint',
  accentContrast: '--accent-contrast',
  sidebarBackground: '--sidebar-background',
  sidebarText: '--sidebar-text',
  sidebarTextMuted: '--sidebar-text-muted',
  sidebarBorder: '--sidebar-border',
};

const THEME_VARIABLES = Object.values(TOKEN_VARIABLES);

function clearAppliedVariables(root: HTMLElement) {
  for (const variable of THEME_VARIABLES) root.style.removeProperty(variable);
}

function updateThemeColorMeta(resolved: ResolvedTheme) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  const fallback = resolved.base === 'oled' ? '#000000' : resolved.base === 'dark' ? '#161616' : '#edf2f0';
  meta.content = resolved.colors?.appBackground ?? fallback;
}

export function applyTheme(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolved.base;
  clearAppliedVariables(root);
  if (resolved.colors) {
    const tokens = expandThemeColors(resolved.colors, resolved.base === 'light' ? 'light' : 'dark');
    const variables: Record<string, string> = Object.fromEntries(
      (Object.keys(TOKEN_VARIABLES) as (keyof ThemeTokens)[]).map((key) => [
        TOKEN_VARIABLES[key],
        tokens[key],
      ]),
    );
    for (const [variable, value] of Object.entries(variables)) {
      root.style.setProperty(variable, value);
    }
  }
  updateThemeColorMeta(resolved);
}

export function readThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_PREFERENCE_KEY);
    if (!raw) return { mode: 'system' };
    if (raw === 'light' || raw === 'dark' || raw === 'oled') return { mode: 'preset', id: raw };
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const candidate = parsed as Record<string, unknown>;
      if (candidate.mode === 'system') return { mode: 'system' };
      if (candidate.mode === 'preset' && typeof candidate.id === 'string') {
        return { mode: 'preset', id: candidate.id };
      }
      if (candidate.mode === 'custom' && typeof candidate.id === 'string') {
        return { mode: 'custom', id: candidate.id };
      }
    }
    return { mode: 'system' };
  } catch {
    return { mode: 'system' };
  }
}

export function saveThemePreference(preference: ThemePreference) {
  try {
    localStorage.setItem(THEME_PREFERENCE_KEY, JSON.stringify(preference));
  } catch {
    /* Theme preference is optional. */
  }
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function sanitizeColors(value: unknown): CustomThemeColors | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const colors = {} as CustomThemeColors;
  for (const key of COLOR_KEYS) {
    const color = candidate[key];
    if (!isHexColor(color)) return null;
    colors[key] = color;
  }
  return colors;
}

export function readCustomThemes(): CustomTheme[] {
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const themes: CustomTheme[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const candidate = item as Record<string, unknown>;
      if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') continue;
      if (candidate.base !== 'light' && candidate.base !== 'dark') continue;
      const colors = sanitizeColors(candidate.colors);
      if (!colors) continue;
      const name = candidate.name.trim().slice(0, 40);
      if (!name) continue;
      themes.push({ id: candidate.id, name, base: candidate.base, colors });
    }
    return themes;
  } catch {
    return [];
  }
}

export function saveCustomThemes(themes: CustomTheme[]) {
  try {
    localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes));
  } catch {
    /* Custom themes are optional. */
  }
}

export function createCustomThemeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `custom-${crypto.randomUUID()}`;
  }
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function detectSystemThemeBase(): CustomThemeBase {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyInitialTheme() {
  if (typeof document === 'undefined') return;
  const preference = readThemePreference();
  const resolved = resolveTheme(preference, detectSystemThemeBase(), readCustomThemes());
  applyTheme(resolved);
}
