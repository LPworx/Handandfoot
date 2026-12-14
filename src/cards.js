// SVG card faces. Cards are 100x140 user units with a shared rounded clip.
export const RED = '#a8352a', NAVY = '#1d2b4a', CREAM = '#fbf3e0';
const red = s => s === 'H' || s === 'D' || s === 'R';

export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<clipPath id="cc"><rect width="100" height="140" rx="9"/></clipPath>
<symbol id="sH" viewBox="0 0 20 20"><path d="M10 18.5C4 13.8 0 10.4 0 6.1A5.3 5.3 0 0 1 10 3.4A5.3 5.3 0 0 1 20 6.1C20 10.4 16 13.8 10 18.5Z"/></symbol>
<symbol id="sD" viewBox="0 0 20 20"><path d="M10 0L18 10L10 20L2 10Z"/></symbol>
<symbol id="sS" viewBox="0 0 20 20"><path d="M10 0C13 4.5 20 8 20 12.3A4.4 4.4 0 0 1 11.2 14C11.5 16.5 12.6 18.4 14.5 20H5.5C7.4 18.4 8.5 16.5 8.8 14A4.4 4.4 0 0 1 0 12.3C0 8 7 4.5 10 0Z"/></symbol>
<symbol id="sC" viewBox="0 0 20 20"><circle cx="10" cy="5" r="4.6"/><circle cx="4.7" cy="11.6" r="4.6"/><circle cx="15.3" cy="11.6" r="4.6"/><path d="M8.8 9H11.2L12 16.5C12.3 18.2 13.3 19.3 14.6 20H5.4C6.7 19.3 7.7 18.2 8 16.5Z"/></symbol>
<symbol id="sStar" viewBox="0 0 20 20"><path d="M10 0L12.4 7H20L13.8 11.4L16.2 19L10 14.4L3.8 19L6.2 11.4L0 7H7.6Z"/></symbol>
</defs></svg>`;

const P = {
  A: [[50, 70, 1]],
  2: [[50, 34], [50, 106]],
  3: [[50, 34], [50, 70], [50, 106]],
  4: [[36, 34], [64, 34], [36, 106], [64, 106]],
  5: [[36, 34], [64, 34], [50, 70], [36, 106], [64, 106]],
  6: [[36, 34], [64, 34], [36, 70], [64, 70], [36, 106], [64, 106]],
  7: [[36, 34], [64, 34], [50, 52], [36, 70], [64, 70], [36, 106], [64, 106]],
  8: [[36, 34], [64, 34], [50, 52], [36, 70], [64, 70], [50, 88], [36, 106], [64, 106]],
  9: [[36, 34], [64, 34], [36, 58], [64, 58], [50, 70], [36, 82], [64, 82], [36, 106], [64, 106]],
  10: [[36, 34], [64, 34], [50, 46], [36, 58], [64, 58], [36, 82], [64, 82], [50, 94], [36, 106], [64, 106]],
};
const ART = { J: 'jack', Q: 'queen', K: 'king', X: 'joker' };

function corner(c, col) {
  const big = c.r === 'X' ? '' : `<text x="13" y="29" font-size="${c.r === '10' ? 25 : 30}" text-anchor="middle" letter-spacing="${c.r === '10' ? -2 : 0}">${c.r}</text>`;
  const suit = c.r === 'X' ? 'sStar' : 's' + c.s;
  const y = c.r === 'X' ? 6 : 33;
  return `<g fill="${col}" font-family="Georgia,serif" font-weight="700">${big}<use href="#${suit}" x="4" y="${y}" width="18" height="18"/></g>`;
}

const cache = new Map();
export function faceSVG(c) {
  const key = c.r + c.s;
  if (cache.has(key)) return cache.get(key);
  const col = red(c.s) ? RED : NAVY;
  let body = '';
  if (ART[c.r]) {
    const img = c.r === 'J' && !red(c.s) ? 'jack2' : ART[c.r];
    body = `<image href="img/${img}.webp" width="100" height="140" preserveAspectRatio="none"/>
<rect x="1" y="1" width="25" height="${c.r === 'X' ? 27 : 54}" rx="6" fill="${CREAM}" opacity=".92"/>
<g transform="rotate(180 50 70)"><rect x="1" y="1" width="25" height="${c.r === 'X' ? 27 : 54}" rx="6" fill="${CREAM}" opacity=".92"/>${corner(c, col)}</g>`;
  } else {
    const pips = P[c.r].map(([x, y, a]) => {
      const s = a ? 34 : 17;
      const rot = y > 72 ? ` transform="rotate(180 ${x} ${y})"` : '';
      return `<use href="#s${c.s}" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}"${rot}/>`;
    }).join('');
    body = `<g fill="${col}">${pips}</g><g transform="rotate(180 50 70)">${corner(c, col)}</g>`;
  }
  const svg = `<svg viewBox="0 0 100 140" class="cardsvg"><g clip-path="url(#cc)"><rect width="100" height="140" fill="${CREAM}"/>${body}${corner(c, col)}</g><rect x=".5" y=".5" width="99" height="139" rx="9" fill="none" stroke="#0003"/></svg>`;
  cache.set(key, svg);
  return svg;
}

export const BACK = `<svg viewBox="0 0 100 140" class="cardsvg"><g clip-path="url(#cc)"><image href="img/back.webp" width="100" height="140" preserveAspectRatio="none"/></g><rect x=".5" y=".5" width="99" height="139" rx="9" fill="none" stroke="#0003"/></svg>`;
