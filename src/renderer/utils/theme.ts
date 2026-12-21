export interface AccentPreset {
  name: string;
  hex: string;
}

/** The accent that follows the theme: tokens.css has a light and a dark shade of it. */
export const DEFAULT_ACCENT = '#2F96E0';

// The default before this one. New and reset settings still store it, so it also means "not chosen".
const EARLIER_DEFAULT_ACCENT = '#1B88FF';

export function isDefaultAccent(hex: string): boolean {
  const value = hex.toUpperCase();
  return value === DEFAULT_ACCENT || value === EARLIER_DEFAULT_ACCENT;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: 'Blue', hex: DEFAULT_ACCENT },
  { name: 'Emerald', hex: '#27AE60' },
  { name: 'Coral', hex: '#E74C3C' },
  { name: 'Violet', hex: '#8E44AD' },
  { name: 'Amber', hex: '#F39C12' },
  { name: 'Rose', hex: '#E91E8C' },
  { name: 'Teal', hex: '#1ABC9C' },
  { name: 'Slate', hex: '#64748B' },
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

function adjustBrightness(hex: string, percent: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const adjust = (val: number) => Math.max(0, Math.min(255, Math.round(val + (val * percent) / 100)));
  const r = adjust(rgb.r).toString(16).padStart(2, '0');
  const g = adjust(rgb.g).toString(16).padStart(2, '0');
  const b = adjust(rgb.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

/** The tokens a chosen accent replaces. */
const ACCENT_TOKENS = [
  '--accent',
  '--accent-hover',
  '--accent-active',
  '--accent-muted',
  '--accent-border',
  '--surface-selected',
  '--surface-active',
  '--text-link',
  '--text-on-accent',
] as const;

/**
 * Applies runtime accent color. The default accent (or a value that is not a colour) leaves the tokens
 * to tokens.css, which differ between light and dark. Any other accent replaces them in both.
 */
export function applyAccentColor(hex: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const rgb = /^#[0-9A-Fa-f]{6}$/.test(hex) && !isDefaultAccent(hex) ? hexToRgb(hex) : null;
  if (!rgb) {
    for (const token of ACCENT_TOKENS) root.style.removeProperty(token);
    return;
  }

  const muted = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`;
  const values: Record<(typeof ACCENT_TOKENS)[number], string> = {
    '--accent': hex,
    '--accent-hover': adjustBrightness(hex, -10),
    '--accent-active': adjustBrightness(hex, -20),
    '--accent-muted': muted,
    '--accent-border': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.30)`,
    '--surface-selected': muted,
    '--surface-active': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.07)`,
    '--text-link': hex,
    // The default dark accent is pale and takes dark text; a chosen accent keeps white text.
    '--text-on-accent': '#FFFFFF',
  };
  for (const token of ACCENT_TOKENS) root.style.setProperty(token, values[token]);
}

/**
 * Applies theme attribute to <html> element ('dark' or 'light')
 */
export function applyTheme(theme: 'light' | 'dark' | 'auto' | 'system', effectiveTheme?: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  let finalTheme: 'light' | 'dark' = 'light';
  if (theme === 'dark' || theme === 'light') {
    finalTheme = theme;
  } else if (effectiveTheme) {
    finalTheme = effectiveTheme;
  } else {
    // Check OS preference
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    finalTheme = prefersDark ? 'dark' : 'light';
  }

  if (finalTheme === 'dark') {
    root.setAttribute('data-theme', 'dark');
  } else {
    root.removeAttribute('data-theme');
  }
}

/**
 * Applies UI density ('compact', 'comfortable', 'spacious')
 */
export function applyDensity(density: 'compact' | 'comfortable' | 'spacious'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-density', density);
  if (density === 'compact') {
    root.style.setProperty('--task-row-height', '36px');
    root.style.setProperty('--task-row-gap', 'var(--space-1)');
  } else if (density === 'spacious') {
    root.style.setProperty('--task-row-height', '52px');
    root.style.setProperty('--task-row-gap', 'var(--space-3)');
  } else {
    root.style.setProperty('--task-row-height', '44px');
    root.style.setProperty('--task-row-gap', 'var(--space-2)');
  }
}

/**
 * Applies font size scale ('sm' | 'md' | 'lg' or custom px number)
 */
export function applyFontSize(size: string | number): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  let basePx = 14;

  if (size === 'sm') basePx = 13;
  else if (size === 'lg') basePx = 16;
  else if (typeof size === 'number') basePx = Math.max(12, Math.min(20, size));
  else if (!isNaN(Number(size))) basePx = Math.max(12, Math.min(20, Number(size)));

  root.style.setProperty('--text-base', `${basePx}px`);
  root.style.setProperty('--text-sm', `${basePx - 1.5}px`);
  root.style.setProperty('--text-xs', `${basePx - 3}px`);
  root.style.setProperty('--text-lg', `${basePx + 2}px`);
  root.style.setProperty('--text-xl', `${basePx + 5}px`);
}

/** The font tokens.css names first. */
export const DEFAULT_FONT = 'Inter';

// New installs store this, so it also means "not chosen". It is not the "System UI" choice in Settings.
export function isDefaultFont(fontFamily: string): boolean {
  return !fontFamily || fontFamily === DEFAULT_FONT || fontFamily === 'system';
}

/**
 * Applies font family
 */
export function applyFontFamily(fontFamily: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (isDefaultFont(fontFamily)) {
    root.style.removeProperty('--font-sans');
  } else {
    // Wrap font name in quotes if not already formatted with quotes/fallbacks
    const formatted = fontFamily.includes(',') || fontFamily.startsWith('"') || fontFamily.startsWith("'")
      ? fontFamily
      : `'${fontFamily}', sans-serif`;
    root.style.setProperty('--font-sans', formatted);
  }
}

/** Lets the blurred window material show through the sidebar. tokens.css and the sidebar's CSS do the rest. */
export function applySidebarGlass(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.toggleAttribute('data-sidebar-glass', on);
}
