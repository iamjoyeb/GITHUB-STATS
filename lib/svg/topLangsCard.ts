/** SVG renderer for /api/top-langs — language bars card. */

import type { LanguageStat } from '@/lib/github/languages';
import { escapeXml } from '@/lib/utils';
import type { Theme } from './themes';
import { cardFrame, svgDocument } from './card';

export interface TopLangsCardOptions {
  username: string;
  theme: Theme;
  langs: LanguageStat[];
  count: number;
  hide: string[];
}

const WIDTH = 380;
const PAD_X = 24;
const ROW_H = 40;
const BAR_H = 10;

// Row layout (relative to the row's translated group):
//   line 1: name (left) + percent (right), both at baseline y=16
//   line 2: full-width bar at y=26..36
// Even 10px rhythm: text baseline->bar = 10, bar->next row text = 10.
const TEXT_Y = 16;
const BAR_Y = 26;

export function renderTopLangsCard(opts: TopLangsCardOptions): string {
  const { username, theme } = opts;
  const hide = new Set(opts.hide.map((l) => l.toLowerCase()));
  const langs = opts.langs.filter((l) => !hide.has(l.name.toLowerCase())).slice(0, opts.count);

  const headerY = 48;
  const firstRowY = 80;
  const barX = PAD_X;
  const barW = WIDTH - PAD_X * 2;
  const valueX = WIDTH - PAD_X;

  if (langs.length === 0) {
    const height = 160;
    const content = `
      ${cardFrame(theme, WIDTH, height)}
      <text x="${PAD_X}" y="${headerY}" font-size="20" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Top Languages</text>
      <text x="${PAD_X}" y="${headerY + 34}" font-size="14" fill="${theme.text}">No language data found</text>
    `;
    return svgDocument(WIDTH, height, content, `${username}'s top languages`);
  }

  const height = firstRowY + langs.length * ROW_H + 30;

  const rows = langs
    .map((lang, i) => {
      const rowY = firstRowY + i * ROW_H;
      const pct = Math.min(100, lang.percent);
      const fillW = ((barW * pct) / 100).toFixed(1);
      // shrink the corner radius on very short bars so they stay pill-shaped
      const fillRx = pct > 0 ? Math.min(BAR_H / 2, Number(fillW) / 2).toFixed(1) : '0';
      const fill =
        pct > 0
          ? `<rect x="${barX}" y="${BAR_Y}" width="${fillW}" height="${BAR_H}" rx="${fillRx}" fill="${theme.accent}"/>`
          : '';
      return (
        `<g transform="translate(0 ${rowY})">` +
        `<text x="${PAD_X}" y="${TEXT_Y}" font-size="14" fill="${theme.text}">${escapeXml(lang.name)}</text>` +
        `<text x="${valueX}" y="${TEXT_Y}" text-anchor="end" font-size="13" fill="${theme.subtext}">${lang.percent.toFixed(1)}%</text>` +
        `<rect x="${barX}" y="${BAR_Y}" width="${barW}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${theme.border}" opacity="0.35"/>` +
        fill +
        `</g>`
      );
    })
    .join('');

  const content = `
    ${cardFrame(theme, WIDTH, height)}
    <text x="${PAD_X}" y="${headerY}" font-size="20" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Top Languages</text>
    ${rows}
  `;

  return svgDocument(WIDTH, height, content, `${username}'s top languages`);
}
