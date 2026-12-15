// Draws every card in light and dark into cards/, then writes ../README.md and a local preview.html.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const dir = new URL('./', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, dir));
const config = JSON.parse(read('config.json'));
const dataFile = new URL('data/github.json', dir);
const live = fs.existsSync(dataFile);
const data = live ? JSON.parse(fs.readFileSync(dataFile)) : sampleData();

const LOOP = 13; // seconds: build, hold, clear, repeat
const FONT = {
  400: read('node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'),
  700: read('node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'),
};

// ---------- helpers ----------

// Seeded random numbers, so a card only changes when its data does.
function seeded(seed) {
  let s = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleData() {
  const rand = seeded('sample');
  const start = Date.now() - 364 * 864e5;
  const days = Array.from({ length: 365 }, (_, i) => {
    const count = rand() < 0.45 ? 0 : Math.ceil(rand() * 9);
    return { date: new Date(start + i * 864e5).toISOString().slice(0, 10), count, level: Math.ceil(count / 2.5) };
  });
  return {
    totals: { commits: 480, prs: 24, issues: 9, stars: 32, repos: 18 },
    languages: { JavaScript: 62, Python: 18, CSS: 12, HTML: 8 },
    pushedAt: {},
    year: { total: days.reduce((n, d) => n + d.count, 0), days },
  };
}

const n1 = (v) => +v.toFixed(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const widthOf = (str, size) => str.length * size * 0.6; // JetBrains Mono is 0.6em per letter
const fit = (str, size, max) => Math.min(size, max / (str.length * 0.6));
const square = (x, y, size, fill, extra = '') =>
  `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(size)}" height="${n1(size)}" rx="${n1(size * 0.2)}" fill="${fill}"${extra}/>`;
const delay = (s) => `style="animation-delay:${n1(s)}s"`;

// Many same-coloured squares as one path. The round-joined stroke gives them rounded corners.
function squares(cells, size, fill) {
  if (!cells.length) return '';
  const r = size * 0.18;
  const s = n1(size - 2 * r);
  const d = cells.map(([x, y]) => `M${n1(x + r)} ${n1(y + r)}h${s}v${s}h-${s}z`).join('');
  return `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="${n1(2 * r)}" stroke-linejoin="round"/>`;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const [x, y] = [rgb(a), rgb(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const dayMonth = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;

function relativeDate(iso) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  if (days < 1) return 'today';
  if (days < 7) return 'this week';
  if (days < 14) return 'last week';
  return monthYear(iso);
}

// Icons that simple-icons does not have, drawn on the same 24x24 box.
const OWN_ICONS = {
  linkedin: { path: 'M2 2h20v20H2zM5.3 9.6v9h2.9v-9zM6.75 5.2a1.65 1.65 0 1 0 0 3.3 1.65 1.65 0 0 0 0-3.3zM10 9.6v9h2.9v-4.7c0-1.3.6-2.1 1.7-2.1s1.6.8 1.6 2.1v4.7h2.9v-5.3c0-2.6-1.4-3.9-3.4-3.9-1.4 0-2.3.7-2.8 1.5V9.6z', hex: '0A66C2' },
  globe: { line: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c3 2.7 4.2 6 4.2 9.5s-1.2 6.8-4.2 9.5c-3-2.7-4.2-6-4.2-9.5S9 5.2 12 2.5z' },
  mail: { line: 'M3 5h18v14H3zM3.5 6l8.5 7 8.5-7' },
  code: { line: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16' },
};

function icon(slug, x, y, size, c, background) {
  const own = OWN_ICONS[slug];
  const simple = simpleIcons['si' + slug[0].toUpperCase() + slug.slice(1)];
  const art = own ?? simple ?? OWN_ICONS.code;
  const at = `transform="translate(${n1(x)} ${n1(y)}) scale(${n1(size / 24)})"`;
  if (art.line) {
    return `<path ${at} d="${art.line}" fill="none" stroke="${c.squares[3]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const brand = '#' + art.hex;
  return `<path ${at} d="${art.path}" fill-rule="evenodd" fill="${contrast(brand, background) < 2.2 ? c.text : brand}"/>`;
}

// ---------- card frame ----------

const STYLE = `
.p,.d,.i,.f{animation:${LOOP}s linear infinite backwards;transform-box:fill-box;transform-origin:center}
.p{animation-name:pop}.d{animation-name:drop}.i{animation-name:slide}.f{animation-name:flip}
.o{animation:show ${LOOP}s linear infinite backwards}
.g{animation:grow ${LOOP}s linear infinite backwards;transform-box:fill-box;transform-origin:top}
.n{opacity:0;animation:noise ${LOOP}s linear infinite}
.s{transform:translateX(-300px);animation:sweep ${LOOP}s ease-in-out infinite}
@keyframes pop{0%{opacity:0;transform:scale(0)}2.5%{opacity:1;transform:scale(1.18)}4%,80%{opacity:1;transform:none}82%,100%{opacity:0;transform:scale(.2)}}
@keyframes show{0%{opacity:0}3%,80%{opacity:1}83%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-70px)}1%{opacity:1}3%{transform:translateY(0)}3.8%{transform:translateY(-5px)}4.6%,80%{opacity:1;transform:none}83%,100%{opacity:0;transform:none}}
@keyframes slide{0%{opacity:0;transform:translateX(-14px)}3%,80%{opacity:1;transform:none}83%,100%{opacity:0;transform:none}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}1%{opacity:1}4%,80%{opacity:1;transform:none}83%,100%{opacity:0;transform:scaleX(0)}}
@keyframes grow{0%{transform:scaleY(0)}14%,82%{transform:none;opacity:1}85%,100%{opacity:0}}
@keyframes noise{0%{opacity:0}2%,7%{opacity:1}11%,100%{opacity:0}}
@keyframes sweep{0%,28%{transform:translateX(-300px)}44%,100%{transform:translateX(1100px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}`;

async function card(c, width, height, draw) {
  const used = { 400: new Set(), 700: new Set() };
  const text = (x, y, str, { size = 18, bold = false, fill = c.text, anchor = 'start', extra = '' } = {}) => {
    for (const ch of str) used[bold ? 700 : 400].add(ch);
    const end = anchor === 'start' ? '' : ` text-anchor="${anchor}"`;
    return `<text x="${n1(x)}" y="${n1(y)}" font-size="${n1(size)}"${bold ? ' font-weight="700"' : ''} fill="${fill}"${end}${extra}>${esc(str)}</text>`;
  };
  // The small square, the title and the grey command next to it.
  const title = (name, command, x = 40, y = 50) =>
    square(x, y - 13, 13, c.squares[3]) +
    text(x + 24, y, name, { size: 20, bold: true }) +
    text(x + 24 + widthOf(name, 20) + 16, y, command, { size: 16, fill: c.muted });
  const sample = () => (live ? '' : text(width - 32, 50, 'Sample data', { size: 15, fill: c.muted, anchor: 'end' }));

  const body = draw({ c, text, title, sample });
  let fonts = '';
  for (const weight of [400, 700]) {
    if (!used[weight].size) continue;
    const font = await subsetFont(FONT[weight], [...used[weight]].join(''), { targetFormat: 'woff2' });
    fonts += `@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="JBM,ui-monospace,Menlo,Consolas,monospace">` +
    `<style>${fonts}text{white-space:pre;font-variant-ligatures:none}${STYLE.replace(/\n/g, '')}</style>` +
    `<rect x=".75" y=".75" width="${width - 1.5}" height="${height - 1.5}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="1.5"/>` +
    `${body}</svg>\n`
  );
}

// ---------- photo ----------

// The photo as a 40x40 grid of brightness values, null where there is background.
async function photoGrid(cells = 40) {
  const path = new URL(config.photo, dir);
  const { width, height } = await sharp(fs.readFileSync(path)).metadata();
  const side = Math.round(Math.min(width, height) * config.crop.size);
  const { data: px, info } = await sharp(fs.readFileSync(path))
    .ensureAlpha()
    .extract({
      left: Math.min(width - side, Math.round(width * config.crop.x)),
      top: Math.min(height - side, Math.round(height * config.crop.y)),
      width: side,
      height: side,
    })
    .resize(cells, cells, { kernel: 'lanczos3' })
    .sharpen({ sigma: 1.2 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const at = (i) => [0, 1, 2, 3].map((k) => px[i * info.channels + k]);
  const corner = at(0);
  const cut = corner[3] < 128; // transparent background, otherwise compare with the top left corner
  const values = Array.from({ length: cells * cells }, (_, i) => {
    const [r, g, b, a] = at(i);
    const background = cut ? a < 140 : Math.hypot(r - corner[0], g - corner[1], b - corner[2]) < 42;
    return background ? null : 0.35 * r + 0.55 * g + 0.1 * b;
  });
  const even = evenLight(values, cells);
  // Mostly real brightness, partly rank: keeps the shape of the face and uses all seven shades.
  const sorted = even.filter((v) => v !== null).sort((a, b) => a - b);
  const [lo, hi] = [sorted[Math.floor(sorted.length * 0.02)], sorted[Math.floor(sorted.length * 0.98)]];
  return even.map((v) => {
    if (v === null) return null;
    const real = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    const rank = sorted.findIndex((s) => s >= v) / sorted.length;
    return 0.75 * real + 0.25 * rank;
  });
}

// Divides out light that falls on one side of the face, so both eyes read equally well.
function evenLight(values, cells, sigma = 3.5) {
  const skin = values.flatMap((v, i) => (v !== null && v > 45 ? [[i % cells, Math.floor(i / cells), v]] : []));
  if (!skin.length) return values;
  const mean = skin.reduce((n, [, , v]) => n + v, 0) / skin.length;
  return values.map((v, i) => {
    if (v === null) return null;
    let [sum, weight] = [0, 1e-9];
    for (const [x, y, s] of skin) {
      const k = Math.exp(-(((i % cells) - x) ** 2 + (Math.floor(i / cells) - y) ** 2) / (2 * sigma ** 2));
      sum += k * s;
      weight += k;
    }
    return sum ? (v * mean) / (sum / weight) : v;
  });
}

// ---------- cards ----------

const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 11001 10101 10011 10011 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
};

const header = (grid, theme) => ({ c, text }) => {
  const rand = seeded('header');
  let out = '';

  // Photo: seven shades between the weakest and the strongest square.
  const shades = Array.from({ length: 7 }, (_, i) => {
    const pos = 1 + (i / 6) * 3;
    const low = Math.min(3, Math.floor(pos));
    return mix(c.squares[low], c.squares[low + 1], pos - low);
  });
  const [px, py, pitch, size] = [40, 30, 9, 7.6];
  const empty = [];
  const waves = new Map();
  grid.forEach((v, i) => {
    const [col, row] = [i % 40, Math.floor(i / 40)];
    const cell = [px + col * pitch, py + row * pitch];
    empty.push(cell);
    if (v === null) return;
    const shade = shades[Math.min(6, Math.floor((theme === 'dark' ? v : 1 - v) * 7))];
    const wave = Math.round((col + (39 - row) + rand() * 16) / 2.4);
    if (!waves.has(wave)) waves.set(wave, new Map());
    const byShade = waves.get(wave);
    byShade.set(shade, [...(byShade.get(shade) ?? []), cell]);
  });
  out += squares(empty, size, c.squares[0]);
  for (const [wave, byShade] of waves) {
    out += `<g class="o" ${delay(wave * 0.055)}>${[...byShade].map(([shade, cells]) => squares(cells, size, shade)).join('')}</g>`;
  }

  // Name: 5x7 letters on a contribution grid.
  const letters = [...config.name.toUpperCase()].map((ch) => {
    if (!GLYPHS[ch]) throw new Error(`config.json "name" has a letter I cannot draw: ${ch}`);
    return GLYPHS[ch].split(' ');
  });
  const cols = letters.length * 6 - 1 + 4;
  const p = Math.min(26, 800 / cols);
  const s = p * 0.84;
  const x0 = 440 + (800 - cols * p) / 2;
  const y0 = 152 - (9 * p) / 2 + (26 - p);
  const all = [];
  let noise = '';
  let name = '';
  let clip = '';
  for (let col = 0; col < cols; col++) {
    const levels = [[], [], [], []];
    for (let row = 0; row < 9; row++) {
      const cell = [x0 + col * p, y0 + row * p];
      all.push(cell);
      const letter = Math.floor((col - 2) / 6);
      const lit = letters[letter]?.[row - 1]?.[(col - 2) % 6] === '1';
      const level = Math.floor(rand() * 1.7 * 3);
      if (level < 4) levels[level].push(cell);
      if (lit) {
        name += square(...cell, s, c.squares[3], ` class="p" ${delay(0.9 + col * 0.045 + row * 0.02)}`);
        clip += square(...cell, s, '#fff');
      }
    }
    noise += `<g class="n" ${delay(col * 0.03)}>${levels.map((cells, i) => squares(cells, s, c.squares[i + 1])).join('')}</g>`;
  }
  out += squares(all, s, c.squares[0]) + noise + name;
  out +=
    `<defs><clipPath id="k">${clip}</clipPath><linearGradient id="l"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
    `<g clip-path="url(#k)"><rect class="s" x="${n1(x0)}" y="${n1(y0)}" width="220" height="${n1(9 * p)}" fill="url(#l)"/></g>`;

  out += text(x0, 324, config.role, { size: fit(config.role, 24, cols * p), bold: true });
  out += square(x0, 355, 13, c.squares[3]) + text(x0 + 26, 367, config.location, { size: 19, fill: c.muted });
  return out;
};

const aboutLines = config.about
  .map((a) => {
    const pushed = a.repo && data.pushedAt[a.repo];
    return { ...a, sort: pushed ?? a.date, when: pushed ? relativeDate(pushed) : monthYear(a.date), hash: createHash('sha1').update(a.text).digest('hex').slice(0, 7) };
  })
  .sort((a, b) => b.sort.localeCompare(a.sort));
const aboutHeight = 92 + aboutLines.length * 46;

const about = ({ c, text, title }) => {
  const y = (i) => 106 + i * 46;
  let out = title('about', 'git log --graph');
  out += `<rect class="g" x="51.5" y="${y(0) - 6}" width="3" height="${(aboutLines.length - 1) * 46}" fill="${c.squares[3]}"/>`;
  aboutLines.forEach((a, i) => {
    const at = delay(0.15 + i * 0.28);
    const head = i === 0;
    out += head
      ? `<g class="p" ${at}><rect x="46" y="${y(i) - 13}" width="14" height="14" rx="3" fill="${c.card}" stroke="${c.squares[3]}" stroke-width="3"/></g>`
      : square(45, y(i) - 14, 16, c.squares[3], ` class="p" ${at}`);
    let x = 88;
    let line = text(x, y(i), a.hash, { size: 18, fill: c.muted });
    x += widthOf(a.hash, 18) + 14;
    if (head) {
      line += text(x, y(i), '(HEAD -> main)', { size: 18, bold: true, fill: c.squares[theme(c) === 'dark' ? 4 : 3] });
      x += widthOf('(HEAD -> main)', 18) + 14;
    }
    line += text(x, y(i), a.text, { size: 18, bold: true });
    line += text(1240, y(i), a.when, { size: 16, fill: c.muted, anchor: 'end' });
    out += `<g class="i" ${at}>${line}</g>`;
  });
  return out;
};
const theme = (c) => (c === config.colors.dark ? 'dark' : 'light');

const stackRows = Math.ceil(config.stack.length / 8);
const stack = ({ c, text, title }) => {
  const [w, h, gap] = [138, 126, 13.7];
  let out = title('stack', `ls ~/stack | wc -l  ${config.stack.length}`);
  config.stack.forEach((tool, i) => {
    const x = 40 + (i % 8) * (w + gap);
    const y = 80 + Math.floor(i / 8) * (h + gap);
    out +=
      `<g class="f" ${delay(0.1 + i * 0.11)}><rect x="${n1(x)}" y="${n1(y)}" width="${w}" height="${h}" rx="12" fill="${c.tile}" stroke="${c.border}"/>` +
      icon(tool.icon, x + w / 2 - 23, y + 24, 46, c, c.tile) +
      text(x + w / 2, y + 102, tool.name, { size: fit(tool.name, 16, w - 12), bold: true, anchor: 'middle' }) +
      '</g>';
  });
  return out;
};

const stats = ({ c, text, title, sample }) => {
  const items = Object.entries({ commits: 'commits', prs: 'PRs', issues: 'issues', stars: 'stars', repos: 'repos' });
  const [rows, pitch, size] = [9, 24, 20.5];
  const max = Math.max(1, ...items.map(([key]) => data.totals[key]));
  let out = title('stats', 'all time, log scale', 32) + sample();
  items.forEach(([key, label], i) => {
    const value = data.totals[key];
    const x = 36 + i * 118;
    const height = value ? Math.max(1, Math.round((Math.log(value + 1) / Math.log(max + 1)) * rows)) : 0;
    const cells = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < 3; col++) cells.push([x + 8 + col * pitch, 342 - row * pitch]);
    }
    out += squares(cells, size, c.squares[0]);
    for (let row = 0; row < height; row++) {
      const shade = c.squares[1 + Math.min(3, Math.floor((row / rows) * 4))];
      out += `<g class="d" ${delay(0.1 + i * 0.18 + row * 0.13)}>${squares(cells.slice(row * 3, row * 3 + 3), size, shade)}</g>`;
    }
    out += text(x + 42, 126, value.toLocaleString('en-US'), { size: 26, bold: true, anchor: 'middle', extra: ` class="o" ${delay(0.3 + i * 0.18 + height * 0.13)}` });
    out += text(x + 42, 392, label, { size: 17, fill: c.muted, anchor: 'middle' });
  });
  return out;
};

const languages = ({ c, text, title, sample }) => {
  // Largest remainder rounding, so the squares always add up to exactly 100.
  const counted = Object.entries(data.languages).filter(([name]) => !config.hideLanguages?.includes(name));
  const total = counted.reduce((n, [, bytes]) => n + bytes, 0) || 1;
  const list = counted.map(([name, bytes]) => ({ name, exact: (bytes / total) * 100 }));
  list.forEach((l) => (l.share = Math.floor(l.exact)));
  let left = 100 - list.reduce((n, l) => n + l.share, 0);
  for (const l of [...list].sort((a, b) => b.exact - b.share - (a.exact - a.share))) if (left-- > 0) l.share++;
  let shown = list.filter((l) => l.share > 0).sort((a, b) => b.exact - a.exact);
  if (shown.length > 6) {
    const rest = shown.slice(5).reduce((n, l) => n + l.share, 0);
    shown = [...shown.slice(0, 5), { name: 'Other', share: rest }];
  }
  const q = c.squares;
  const shades = theme(c) === 'dark'
    ? [q[3], mix(q[4], '#FFFFFF', 0.6), mix(c.muted, c.card, 0.35), q[4], c.text, q[2]]
    : [q[3], mix(q[4], '#000000', 0.45), mix(c.muted, c.card, 0.45), q[2], c.text, q[4]];

  let out = title('languages', '1 square = 1%', 32) + sample();
  const order = shown.flatMap((l, i) => Array(l.share).fill(i));
  order.forEach((lang, i) => {
    const [x, y] = [36 + (i % 10) * 30, 84 + Math.floor(i / 10) * 30];
    out += square(x, y, 25.5, q[0]) + square(x, y, 25.5, shades[lang], ` class="p" ${delay(0.1 + i * 0.022)}`);
  });
  let seen = 0;
  shown.forEach((l, i) => {
    const y = 104 + i * 46;
    out +=
      `<g class="i" ${delay(0.15 + seen * 0.022)}>` +
      square(372, y - 14, 17, shades[i]) +
      text(402, y, l.name, { size: 18, bold: true }) +
      text(598, y, `${l.share}%`, { size: 18, fill: c.muted, anchor: 'end' }) +
      '</g>';
    seen += l.share;
  });
  return out;
};

function streaks(days) {
  let longest = { length: 0, start: 0 };
  let run = 0;
  days.forEach((d, i) => {
    run = d.count ? run + 1 : 0;
    if (run > longest.length) longest = { length: run, start: i - run + 1 };
  });
  // Today may still be empty, so the current streak can also end yesterday.
  let end = days.length - 1;
  if (!days[end].count) end--;
  let start = end;
  while (start >= 0 && days[start].count) start--;
  return { longest, current: { length: end - start, start: start + 1, end } };
}

const streak = ({ c, text, title, sample }) => {
  const { days, total } = data.year;
  const { longest, current } = streaks(days);
  const [pitch, size, x0, y0] = [17.2, 14.4, 40, 112];
  const offset = new Date(days[0].date).getUTCDay();
  const place = (i) => [x0 + Math.floor((i + offset) / 7) * pitch, y0 + ((i + offset) % 7) * pitch];
  let out = title('streak', 'the last 12 months') + sample();

  const weeks = [];
  let lastLabel = -9;
  days.forEach((d, i) => {
    const week = Math.floor((i + offset) / 7);
    (weeks[week] ??= [[], [], [], [], []])[d.level].push(place(i));
    if (d.date.endsWith('-01') && week - lastLabel > 2 && week < 52) {
      out += text(place(i)[0], 98, MONTHS[+d.date.slice(5, 7) - 1], { size: 14, fill: c.muted });
      lastLabel = week;
    }
  });
  out += squares(days.map((_, i) => place(i)), size, c.squares[0]);
  weeks.forEach((levels, w) => {
    const body = levels.slice(1).map((cells, i) => squares(cells, size, c.squares[i + 1])).join('');
    if (body) out += `<g class="o" ${delay(w * 0.035)}>${body}</g>`;
  });
  for (let k = 0; k < longest.length; k++) {
    const [x, y] = place(longest.start + k);
    out += `<g class="p" ${delay(2.1 + (k * 1.6) / longest.length)}>${square(x - 1, y - 1, size + 2, c.squares[4], ` stroke="${c.text}" stroke-width="2"`)}</g>`;
  }

  const range = (a, b) => (a === b ? dayMonth(days[a].date) : `${dayMonth(days[a].date)} to ${dayMonth(days[b].date)}`);
  const daysText = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const facts = [
    [total.toLocaleString('en-US'), 'contributions', 'in the last year'],
    [daysText(current.length), 'current streak', current.length ? range(current.start, current.end) : 'starts with the next commit'],
    [daysText(longest.length), 'longest streak', longest.length ? range(longest.start, longest.start + longest.length - 1) : 'none yet'],
  ];
  facts.forEach(([big, label, note], i) => {
    const y = 78 + i * 70;
    out +=
      `<g class="i" ${delay(0.3 + i * 0.5)}>` +
      text(992, y, big, { size: 28, bold: true, fill: i === 2 ? c.squares[theme(c) === 'dark' ? 4 : 3] : c.text }) +
      text(992 + widthOf(big, 28) + 12, y, label, { size: fit(label, 15, 1256 - 992 - widthOf(big, 28) - 12), fill: c.muted }) +
      text(992, y + 23, note, { size: fit(note, 15, 250), fill: c.muted }) +
      '</g>';
  });
  return out;
};

const projectsHeading = ({ title }) => title('projects', 'ls ~/projects --pinned', 40, 45);

function wrap(str, max) {
  const lines = [''];
  for (const word of str.split(' ')) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (next.length <= max) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines;
}

const project = (item, index) => ({ c, text }) => {
  let out = text(32, 56, item.name, { size: 26, bold: true });
  // A small square pattern made from the repo name.
  const bits = createHash('sha1').update(item.url).digest();
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row < 5; row++) {
      const value = bits[Math.min(col, 4 - col) * 5 + row];
      const [x, y] = [536 + col * 12.5, 28 + row * 12.5];
      out += square(x, y, 10.5, c.squares[0]);
      if (value > 110) out += square(x, y, 10.5, c.squares[1 + (value % 4)], ` class="p" ${delay(0.2 + index * 0.15 + (col + row) * 0.09)}`);
    }
  }
  wrap(item.description, 47).slice(0, 3).forEach((line, i) => {
    out += text(32, 96 + i * 26, line, { size: 17, fill: c.muted });
  });
  out += square(32, 187, 13, c.squares[3], ` class="p" ${delay(0.3 + index * 0.15)}`) + text(54, 199, item.language, { size: 16, bold: true });
  let x = 598;
  [...item.tags].reverse().forEach((tag, i) => {
    const w = widthOf(tag, 15) + 22;
    x -= w;
    out +=
      `<g class="f" ${delay(0.5 + index * 0.15 + (item.tags.length - i) * 0.15)}><rect x="${n1(x)}" y="179" width="${n1(w)}" height="30" rx="7" fill="${c.tile}" stroke="${c.border}"/>` +
      text(x + w / 2, 199, tag, { size: 15, fill: c.muted, anchor: 'middle' }) +
      '</g>';
    x -= 8;
  });
  return out;
};

const link = (item, index) => ({ c, text }) => {
  const size = 24;
  const x = (300 - 32 - 14 - widthOf(item.name, size)) / 2;
  return (
    `<g class="p" ${delay(0.1 + index * 0.2)}>${icon(item.icon, x, 28, 32, c, c.card)}</g>` +
    text(x + 46, 52, item.name, { size, bold: true })
  );
};

const footer = ({ c, text }) => {
  const [count, pitch] = [60, 20];
  let out =
    text(40, 52, '$', { size: 20, fill: c.squares[3], bold: true }) +
    text(64, 52, 'git push origin main', { size: 20, bold: true, extra: ` class="i" ${delay(0)}` });
  for (let i = 0; i < count; i++) {
    const shade = c.squares[1 + Math.min(3, Math.floor((i / count) * 4))];
    out += square(40 + i * pitch, 76, 16.8, c.squares[0]) + square(40 + i * pitch, 76, 16.8, shade, ` class="p" ${delay(0.4 + i * 0.035)}`);
  }
  return out + text(40, 128, 'Everything up-to-date', { size: 18, fill: c.muted, extra: ` class="i" ${delay(2.7)}` });
};

// ---------- write everything ----------

const grid = await photoGrid();
const t = data.totals;
const firstName = config.name[0].toUpperCase() + config.name.slice(1).toLowerCase();
const cards = [
  { file: 'header', size: [1280, 420], width: '100%', alt: `${firstName}. ${config.role}. ${config.location}.`, draw: (th) => header(grid, th) },
  { file: 'about', size: [1280, aboutHeight], width: '100%', alt: `About me, as a git log: ${aboutLines.map((a) => a.text).join('; ')}.`, draw: () => about },
  { file: 'stack', size: [1280, 80 + stackRows * 139.7 + 22], width: '100%', alt: `Stack: ${config.stack.map((s) => s.name).join(', ')}.`, draw: () => stack },
  { file: 'stats', size: [630, 420], width: '49%', alt: `GitHub stats: ${t.commits} commits, ${t.prs} pull requests, ${t.issues} issues, ${t.stars} stars, ${t.repos} repos.`, draw: () => stats },
  { file: 'languages', size: [630, 420], width: '49%', alt: 'The languages in my public repos, as 100 squares.', draw: () => languages },
  { file: 'streak', size: [1280, 262], width: '100%', alt: `${data.year.total} contributions in the last year, with my longest streak marked.`, draw: () => streak },
  { file: 'projects', size: [1280, 76], width: '100%', alt: 'Projects', draw: () => projectsHeading },
  ...config.projects.map((item, i) => ({ file: `project-${i + 1}`, size: [630, 230], width: '49%', alt: `${item.name}: ${item.description}`, url: item.url, draw: () => project(item, i) })),
  ...config.links.map((item, i) => ({ file: `link-${i + 1}`, size: [300, 88], width: `${Math.floor(94 / Math.max(4, config.links.length))}%`, alt: item.name, url: item.url, draw: () => link(item, i) })),
  { file: 'footer', size: [1280, 156], width: '100%', alt: 'git push origin main. Everything up-to-date.', draw: () => footer },
];

fs.rmSync(new URL('cards/', dir), { recursive: true, force: true });
fs.mkdirSync(new URL('cards/', dir));
for (const item of cards) {
  for (const th of ['light', 'dark']) {
    fs.writeFileSync(new URL(`cards/${item.file}-${th}.svg`, dir), await card(config.colors[th], item.size[0], Math.round(item.size[1]), item.draw(th)));
  }
}

const picture = (item) => {
  // The ?v= part changes with the card, so browsers never keep showing an old copy.
  const src = (th) => {
    const path = `cards/${item.file}-${th}.svg`;
    return `profile/${path}?v=${createHash('sha1').update(read(path)).digest('hex').slice(0, 8)}`;
  };
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="${src('dark')}"><img src="${src('light')}" width="${item.width}" alt="${esc(item.alt)}"></picture>`;
  return item.url ? `<a href="${esc(item.url)}">${img}</a>` : img;
};
const readme =
  `<!-- Made by profile/render.mjs. Edit profile/config.json, not this file. -->\n\n<p align="center">\n` +
  `${cards.map(picture).join('\n')}\n</p>\n`;
fs.writeFileSync(new URL('../README.md', dir), readme);

// Local preview: the same README in both themes, at GitHub's width.
const page = (th) => {
  const html = cards
    .map((item) => {
      const img = `<img src="cards/${item.file}-${th}.svg" width="${item.width}" alt="${esc(item.alt)}">`;
      return item.url ? `<a href="${esc(item.url)}">${img}</a>` : img;
    })
    .join('\n');
  return `<section class="${th}"><p align="center">${html}</p></section>`;
};
fs.writeFileSync(
  new URL('preview.html', dir),
  `<!doctype html><meta charset="utf-8"><title>Profile preview</title><style>body{margin:0;display:flex;flex-wrap:wrap}section{flex:1 0 894px;padding:24px;box-sizing:border-box}p{width:846px;max-width:100%;margin:0 auto;font-size:16px;line-height:1.5}.dark{background:#0d1117}.light{background:#fff}</style>${page('dark')}${page('light')}\n`,
);
console.log(`Drew ${cards.length} cards in light and dark${live ? '' : ' with sample data'}.`);
