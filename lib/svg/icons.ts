/** Simple hand-drawn 16x16 icons used inside the cards (no external assets). */

export type IconName =
  | 'star'
  | 'commit'
  | 'pr'
  | 'issue'
  | 'repo'
  | 'followers'
  | 'flame'
  | 'calendar'
  | 'bolt'
  | 'trophy';

export function renderIcon(name: IconName, color: string, size = 16, bg = '#000000'): string {
  const shapes: Record<IconName, string> = {
    star: `<path fill="${color}" d="M8 .75a.75.75 0 0 1 .67.42l1.9 3.84 4.24.61a.75.75 0 0 1 .42 1.28l-3.06 2.99.71 4.15a.75.75 0 0 1-1.09.79L8 12.9 4.21 14.83a.75.75 0 0 1-1.09-.79l.71-4.15L.77 6.9a.75.75 0 0 1 .42-1.28l4.24-.61L7.33 1.17A.75.75 0 0 1 8 .75Z"/>`,
    commit: `<circle cx="8" cy="8" r="2.9" fill="${color}"/><path d="M8 1v4.2M8 10.8V15" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/>`,
    pr: `<path d="M3.5 5.6v4.9" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/><circle cx="3.5" cy="3.5" r="1.7" fill="${color}"/><circle cx="3.5" cy="12.5" r="1.7" fill="${color}"/><path d="M5 4.4h3.1a2.6 2.6 0 0 1 2.6 2.6v2.9" stroke="${color}" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="12" cy="12.5" r="1.7" fill="${color}"/>`,
    issue: `<path fill-rule="evenodd" fill="${color}" d="M8 3.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2Zm0 1.4a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Z"/><circle cx="8" cy="8" r="1.4" fill="${color}"/>`,
    repo: `<path fill="${color}" d="M1.5 4.2h4.3l1.4 1.4h7.3a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H1.5a1 1 0 0 1-1-1V5.2a1 1 0 0 1 1-1Z"/>`,
    followers: `<circle cx="8" cy="5.4" r="2.8" fill="${color}"/><path fill="${color}" d="M2.7 14.6c0-2.9 2.4-4.9 5.3-4.9s5.3 2 5.3 4.9H2.7Z"/>`,
    flame: `<path fill="${color}" d="M8 1C10.3 3.5 12 5.7 12 8.5a4 4 0 0 1-8 0C4 5.6 5.7 3.4 8 1Z"/><path fill="${bg}" d="M8 6c1.2 1.1 2 2.2 2 3.6a2 2 0 0 1-4 0c0-1.3.8-2.4 2-3.6Z"/>`,
    calendar: `<rect x="1.5" y="3" width="13" height="11.5" rx="2" fill="${color}"/><path d="M1.5 6.8h13M5.4 1.2v3.6M10.6 1.2v3.6" stroke="${bg}" stroke-width="1.5" stroke-linecap="round"/>`,
    bolt: `<path fill="${color}" d="M9.3 1 2.6 9.2h4.1L6.7 15l6.7-8.2H9.3l.6-5.8Z"/>`,
    trophy: `<path fill="${color}" d="M4 2h8v3.4a4 4 0 0 1-8 0V2Z"/><path fill="${color}" d="M4 3.2H2.3a.9.9 0 0 0 0 1.8H4M12 3.2h1.7a.9.9 0 0 1 0 1.8H12"/><rect x="7.2" y="9.4" width="1.6" height="3" fill="${color}"/><rect x="5" y="12.6" width="6" height="1.6" rx="0.8" fill="${color}"/>`,
  };

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none">` +
    shapes[name] +
    `</svg>`
  );
}
