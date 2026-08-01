/** Theme definitions. Dark matches GitHub's dark_dimmed-ish palette (bg #0d1117, accent #58a6ff, text #8b949e). */

export interface Theme {
  id: 'dark' | 'light';
  bg: string;
  card: string;
  border: string;
  title: string;
  text: string;
  subtext: string;
  accent: string;
  icon: string;
  error: string;
}

export const THEMES: Record<'dark' | 'light', Theme> = {
  dark: {
    id: 'dark',
    bg: '#0d1117',
    card: '#0d1117',
    border: '#30363d',
    title: '#58a6ff',
    text: '#8b949e',
    subtext: '#6e7681',
    accent: '#58a6ff',
    icon: '#58a6ff',
    error: '#f85149',
  },
  light: {
    id: 'light',
    bg: '#ffffff',
    card: '#ffffff',
    border: '#d0d7de',
    title: '#0969da',
    text: '#57606a',
    subtext: '#6e7781',
    accent: '#0969da',
    icon: '#0969da',
    error: '#cf222e',
  },
};

/**
 * Accepts: dark, light, github-dark, github-dark_dimmed, github-light, ...
 * Anything containing "light" -> light theme, everything else -> dark.
 */
export function resolveTheme(theme: string | null | undefined): Theme {
  const key = (theme ?? '').toLowerCase().replace(/_/g, '-');
  if (key.includes('light')) return THEMES.light;
  return THEMES.dark;
}

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji'";
