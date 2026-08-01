/** Fallback SVG shown whenever the GitHub API fails or the token is missing/invalid. */

import { escapeXml } from '@/lib/utils';
import type { Theme } from './themes';
import { cardFrame, svgDocument } from './card';

export function renderErrorCard(theme: Theme, message = 'Unable to load stats'): string {
  const width = 460;
  const height = 170;

  const content = `
    ${cardFrame(theme, width, height)}
    <g transform="translate(24 28)">
      <text x="0" y="0" font-size="19" font-weight="700" fill="${theme.error}">${escapeXml(message)}</text>
      <text x="0" y="28" font-size="13" fill="${theme.text}">Check that the username is correct and that the</text>
      <text x="0" y="48" font-size="13" fill="${theme.text}">GITHUB_TOKEN environment variable is set.</text>
      <text x="0" y="78" font-size="12" fill="${theme.subtext}">GitHub API errors are cached for 30 minutes, then retried.</text>
    </g>`;

  return svgDocument(width, height, content, message);
}
