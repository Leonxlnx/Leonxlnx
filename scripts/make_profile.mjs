// Rebuild the profile from the public projects with Node 22 or later.
// cd scripts && npm ci && npm run build
// Artwork is cached locally. Star milestones are fetched afresh on every build.
// npm run build -- --sponsors refreshes sponsor images separately.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'assets', 'profile');
const CACHE = path.join(HERE, '.cache');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const RAW = 'https://raw.githubusercontent.com/Leonxlnx';

async function milestone(repo) {
  const res = await fetch(`https://api.github.com/repos/Leonxlnx/${repo}`);
  if (!res.ok) throw new Error(`Reading stars for ${repo}: HTTP ${res.status}`);
  const count = (await res.json()).stargazers_count;
  if (!Number.isInteger(count)) throw new Error(`Missing star count for ${repo}`);
  // Round down. Each milestone stays true between updates.
  if (count >= 10000) return Math.floor(count / 1000) + 'k+';
  if (count >= 1000) return Math.floor(count / 100) / 10 + 'k+';
  if (count >= 100) return Math.floor(count / 100) * 100 + '+';
  return Math.floor(count / 10) * 10 + '+';
}

const font = (pkg, file) => {
  const b = fs.readFileSync(path.join(HERE, 'node_modules', '@fontsource', pkg, 'files', file));
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const SANS = font('geist-sans', 'geist-sans-latin-500-normal.woff');
const BOLD = font('geist-sans', 'geist-sans-latin-600-normal.woff');

// Outlined text. `track` is letter spacing in px, `anchor` is start, middle or end.
const width = (f, s, size, track = 0) => f.getAdvanceWidth(s, size) + track * (s.length - 1);
function d(f, s, x, y, size, { anchor = 'start', track = 0 } = {}) {
  const w = width(f, s, size, track);
  const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
  return f.getPath(s, x0, y, size, { letterSpacing: track / size }).toPathData(size > 30 ? 1 : 2);
}
const text = (f, s, x, y, size, fill, o = {}) =>
  `<path fill="${fill}" d="${d(f, s, x, y, size, o)}"${o.cls ? ` class="${o.cls}"` : ''}/>`;

// The same spinning ASCII knot as the original terminal. Keep the name and
// location visible from the first frame, even when animations are disabled.
const ART = { cols: 52, rows: 30, size: 8.6, frames: 72, loop: 6 };
const RAMP = '.,-~:;=!*#$@';

function knotFrames() {
  const { cols, rows, frames } = ART;
  const aspect = 0.6; // a Geist Mono cell is 0.6em wide and 1em tall here
  const p = 2,
    q = 3,
    tube = 0.42,
    K2 = 7.2,
    K1 = 20.7;
  const curve = (t) => {
    const r = Math.cos(q * t) + 2.1;
    return [r * Math.cos(p * t), r * Math.sin(p * t), -Math.sin(q * t) * 1.15];
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  // Sample the tube once, with a Frenet frame along the curve.
  const pts = [];
  const U = 1500,
    V = 44,
    e = 1e-3;
  for (let i = 0; i < U; i++) {
    const t = (i / U) * Math.PI * 2;
    const c = curve(t);
    const T = norm(sub(curve(t + e), curve(t - e)));
    const T2 = norm(sub(curve(t + 2 * e), c));
    const N = norm(sub(T2, T));
    const B = cross(T, N);
    for (let j = 0; j < V; j++) {
      const a = (j / V) * Math.PI * 2;
      const n = [
        N[0] * Math.cos(a) + B[0] * Math.sin(a),
        N[1] * Math.cos(a) + B[1] * Math.sin(a),
        N[2] * Math.cos(a) + B[2] * Math.sin(a),
      ];
      pts.push([c[0] + tube * n[0], c[1] + tube * n[1], c[2] + tube * n[2], ...n]);
    }
  }

  const light = norm([-0.4, 0.8, -1]);
  const out = [];
  // The knot maps onto itself after a third of a turn about its axis, so spinning 120 degrees
  // per loop is seamless; tilt and yaw wobble on the same period to show its depth.
  for (let f = 0; f < frames; f++) {
    const A = (f / frames) * Math.PI * 2;
    const spin = A / 3,
      tilt = 0.62 + 0.28 * Math.sin(A),
      yaw = 0.38 * Math.sin(A + 1.2);
    const [cs, ss, ct, st, cy, sy] = [
      Math.cos(spin),
      Math.sin(spin),
      Math.cos(tilt),
      Math.sin(tilt),
      Math.cos(yaw),
      Math.sin(yaw),
    ];
    const rot = (x, y, z) => {
      const x1 = x * cs - y * ss,
        y1 = x * ss + y * cs; // spin about the knot's axis
      const y2 = y1 * ct - z * st,
        z2 = y1 * st + z * ct; // tilt about x
      return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy]; // yaw about y
    };
    const zbuf = new Float32Array(cols * rows);
    const chars = new Array(cols * rows).fill(' ');
    for (const [x, y, z, nx, ny, nz] of pts) {
      const [X, Y, Z] = rot(x, y, z);
      const ooz = 1 / (Z + K2);
      const col = Math.round(cols / 2 + (K1 * X * ooz) / aspect);
      const row = Math.round(rows / 2 - K1 * Y * ooz);
      if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
      const k = row * cols + col;
      if (ooz <= zbuf[k]) continue;
      zbuf[k] = ooz;
      const [NX, NY, NZ] = rot(nx, ny, nz);
      const lum = NX * light[0] + NY * light[1] + NZ * light[2];
      chars[k] = RAMP[Math.min(RAMP.length - 1, Math.floor(((lum + 1) / 2) ** 1.6 * RAMP.length))];
    }
    const lines = [];
    for (let r = 0; r < rows; r++) lines.push(chars.slice(r * cols, (r + 1) * cols).join(''));
    out.push(lines);
  }
  return out;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tone = (ch) => ('.,-~'.includes(ch) ? 'd' : ':;=!'.includes(ch) ? 'm' : 'h');

// One frame as one <text>: each line starts at its first character, runs of a tone share a tspan.
function frameText(lines, cls, style) {
  const { size } = ART;
  const adv = size * 0.6;
  let body = '';
  lines.forEach((line, r) => {
    const lead = line.length - line.trimStart().length;
    const s = line.trim();
    if (!s) return;
    let runs = '',
      cur = null,
      buf = '';
    for (const ch of s) {
      const t = ch === ' ' ? cur : tone(ch);
      if (t !== cur && buf) {
        runs += `<tspan class="${cur}">${esc(buf)}</tspan>`;
        buf = '';
      }
      cur = t;
      buf += ch;
    }
    if (buf) runs += `<tspan class="${cur}">${esc(buf)}</tspan>`;
    body += `<tspan x="${(lead * adv).toFixed(1)}" y="${((r + 1) * size - 2).toFixed(1)}">${runs}</tspan>`;
  });
  return `<text class="${cls}"${style ? ` style="${style}"` : ''}>${body}</text>`;
}

function hero() {
  const { cols, rows, size, frames, loop } = ART;
  const mono = fs
    .readFileSync(
      path.join(
        HERE,
        'node_modules',
        '@fontsource',
        'geist-mono',
        'files',
        'geist-mono-latin-500-normal.woff2',
      ),
    )
    .toString('base64');
  const duration = (100 / frames).toFixed(4);
  const art = knotFrames()
    .map((lines, i) =>
      frameText(lines, i ? 'f' : 'f first', `animation-delay:${(loop * (i / frames - 1)).toFixed(4)}s`),
    )
    .join('');
  const x = 628 - cols * size * 0.3,
    y = 94 - (rows * size) / 2;

  // Sparse, deterministic pinpoints behind the knot.
  let seed = 321;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 360 }, () => {
    const sx = 288 + 560 * random(),
      sy = 220 * random();
    const r = (0.32 + 0.81 * random() ** 3).toFixed(2);
    const opacity = (Math.min(1, (sx - 288) / 200) * (0.12 + 0.6 * random() ** 3)).toFixed(2);
    return `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r}" opacity="${opacity}"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="846" height="220" viewBox="0 0 846 220" role="img" aria-labelledby="name">
<title id="name">Leon Lin, Munich, Germany</title>
<defs><clipPath id="frame"><rect x="5" y="0" width="836" height="218" rx="16"/></clipPath></defs>
<style>
@font-face{font-family:GM;font-weight:500;src:url(data:font/woff2;base64,${mono}) format('woff2')}
.f{font:500 ${size}px GM,monospace;white-space:pre;opacity:0}
.first{opacity:1}.d{fill:#934351}.m{fill:#ff744e}.h{fill:#ffdb9d}
@keyframes spin{0%{opacity:1}${duration}%,100%{opacity:0}}
@media(prefers-reduced-motion:no-preference){.f{animation:spin ${loop}s step-end infinite}}
@media(max-width:530px){.name{transform:translate(-23px,-18px) scale(1.2)}.location{transform:translate(-28px,-65px) scale(1.5)}}
</style>
<g clip-path="url(#frame)"><rect width="846" height="220" fill="#101013"/>
<g fill="#ffc59f">${stars}</g>
<g class="name">${text(BOLD, 'Leon Lin', 47, 118, 72, '#fffaf3', { track: -3.2 })}</g>
<g class="location"><g transform="translate(49 138)" fill="none" stroke="#bcb8b5" stroke-width="1.7"><path d="M8 18C7 17 1 11.6 1 7.5a7 7 0 1 1 14 0C15 11.6 9 17 8 18Z"/><circle cx="8" cy="7.5" r="2.35"/></g>
${text(SANS, 'Munich, Germany', 74, 154, 19, '#bcb8b5', { track: -0.3 })}</g>
<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${art}</g>
</g></svg>`;
}

async function raw(url) {
  const file = path.join(CACHE, url.replace(/[^a-z0-9.]+/gi, '_').slice(-80));
  if (!fs.existsSync(file)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return fs.readFileSync(file);
}

// Each source is { url, page?, crop?: [left, top, width, height], pos? }, scaled to w x h at 2x.
async function still(src, w, h, quality = 68) {
  let img = sharp(await raw(src.url), src.page !== undefined ? { page: src.page } : {});
  if (src.crop)
    img = img.extract({ left: src.crop[0], top: src.crop[1], width: src.crop[2], height: src.crop[3] });
  img = img.resize(w * 2, h * 2, { fit: 'cover', position: src.pos ?? 'centre' });
  const out = await img.webp({ quality }).toBuffer();
  return `data:image/webp;base64,${out.toString('base64')}`;
}

const INK = '#121216',
  SOFT = '#b9b9c1';

function star(x, y, r, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      q = i % 2 ? r * 0.45 : r;
    pts.push(`${(x + q * Math.cos(a)).toFixed(2)},${(y + q * Math.sin(a)).toFixed(2)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
}

function slideshow(images, w, h, hold) {
  // Leave the opening image in place. Subsequent images fade over it in turn.
  const length = images.length * hold;
  const pct = (t) => ((100 * t) / length).toFixed(3) + '%';
  return images
    .map((image, i) => {
      const start = i * hold,
        end = start + hold;
      const fade = Math.min(hold / 4, 0.6);
      const css = i
        ? `<style>
@keyframes frame${i}{0%,${pct(start - fade)}{opacity:0}${pct(start)},${pct(i === images.length - 1 ? end - fade : end)}{opacity:1}${pct(i === images.length - 1 ? end : end + fade)}{opacity:0}}
.slide${i}{opacity:0;animation:frame${i} ${length}s linear infinite}</style>`
        : '';
      return `${css}<image class="slide${i}" href="${image}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`;
    })
    .join('');
}

function checkTree(w, h) {
  // The unlazy tree reads from the leaves back to the original task.
  const node = (
    x,
    y,
    delay,
  ) => `<g transform="translate(${x} ${y})"><circle r="9" fill="#192d2c" stroke="#538c79"/>
<g class="tick" style="animation-delay:${delay}s"><circle r="9" fill="#85ebbc"/><path d="M-4 0l2.7 2.8L4 -3" fill="none" stroke="#12322c" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></g></g>`;
  const edge = (x1, y1, x2, y2) =>
    `<path d="M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}" fill="none" stroke="#609783" stroke-width="1.5"/>`;
  let edges = '',
    nodes = '';
  for (let i = 0; i < 3; i++) {
    const x = w / 2 + (i - 1) * 84;
    edges += edge(w / 2, 20, x, h / 2);
    for (let j = 0; j < 2; j++) {
      const px = x + (j ? 19 : -19);
      edges += edge(x, h / 2, px, h - 20);
      nodes += node(px, h - 20, i * 0.28 + j * 0.14);
    }
    nodes += node(x, h / 2, 1 + i * 0.2);
  }
  return `<style>@keyframes check{0%,10%,93%,100%{opacity:0}15%,88%{opacity:1}}.tick{animation:check 7s both infinite}</style>
<rect width="${w}" height="${h}" fill="#101d1e"/>${edges}${nodes}${node(w / 2, 20, 1.8)}`;
}

async function project({ repo, name, desc, big = false, images, hold = 3.2, art }) {
  const w = big ? 423 : 282,
    h = big ? 206 : 172,
    tw = w - 10,
    th = h - 4;
  const ih = th - (big ? 62 : 59),
    x = big ? 16 : 14,
    size = big ? 22 : 18;
  const id = repo ?? 'demos';
  const stars = repo ? await milestone(repo) : null;
  const label = stars ? `${name}. ${desc}. ${stars} GitHub stars.` : `${name}. ${desc}.`;
  let picture;
  if (art) picture = art(tw, ih);
  else {
    const stills = await Promise.all(images.map((src) => still(src, tw, ih, src.quality ?? 76)));
    picture = slideshow(stills, tw, ih, hold);
  }
  const stat = stars ?? 'leonlin.de';
  const right = tw - x;
  const start = right - width(BOLD, stat, 14);
  if (width(BOLD, name, size) + x > start - 22 || width(SANS, desc, 13.5) > tw - x * 2)
    throw new Error(`Label too wide on ${id}`);
  const baseline = ih + 25;
  const mobileSize = big ? 30 : 26;
  write(
    `tile-${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="name">
<title id="name">${esc(label)}</title>
<defs><clipPath id="card"><rect width="${tw}" height="${th}" rx="14"/></clipPath></defs>
<style>.small{display:none}@media(max-width:${big ? 300 : 216}px){.small{display:inline}.full{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<g transform="translate(5 0)" clip-path="url(#card)"><rect width="${tw}" height="${th}" fill="${INK}"/>${picture}
<g class="full">
${text(BOLD, name, x, baseline, size, '#f8f8fb', { track: -0.35 })}
${text(SANS, desc, x, ih + 46, 13.5, SOFT)}
${stars ? star(start - 11, baseline - 5.5, 6.2, '#ffd28c') : ''}
${text(BOLD, stat, right, baseline - 0.5, 14, '#e8e8ec', { anchor: 'end' })}</g>
<g class="small">${text(BOLD, repo === 'tastecode' ? 'Syntax' : name, tw / 2, ih + 39, mobileSize, '#fff', { anchor: 'middle', track: -0.4 })}</g></g></svg>`,
  );
}

const write = (name, svg) => {
  const clean = svg.replace(/\n/g, '');
  fs.writeFileSync(path.join(OUT, name), clean);
  console.log(name.padEnd(28), `${(Buffer.byteLength(clean) / 1024).toFixed(0)} KB`);
};

async function build() {
  write('hero.svg', hero());

  const work = (file) => `${RAW}/leons-demos/main/public/work/${file}`;
  const poster = (id) => ({ url: `${RAW}/leons-demos/main/public/demos/posters/${id}.webp` });
  await project({
    repo: 'taste-skill',
    name: 'Taste Skill',
    big: true,
    desc: 'Design and test websites with a coding agent',
    images: ['late-rally', 'tracewell', 'rimshot', 'haus-august'].map((file) => ({
      url: `${RAW}/taste-skill/main/examples/v2.6/launch/${file}.webp`,
      pos: 'top',
    })),
  });
  await project({
    repo: 'cinetic',
    name: 'Cinetic Studio',
    big: true,
    hold: 2.6,
    desc: 'Turn a brief into a film you can edit in code',
    images: [
      poster('2133244776971698626'),
      ...[36, 24, 55].map((page) => ({
        url: `${RAW}/cinetic/media/cinetic-v3-launch.gif`,
        page,
      })),
    ],
  });
  await project({
    repo: 'earshot',
    name: 'earshot',
    desc: 'Make and analyze sound effects',
    images: [
      [1, 0],
      [2, 0],
      [3, 1],
      [0, 2],
    ].map(([c, r]) => ({
      url: `${RAW}/earshot/main/docs/media/launch_frames.png`,
      crop: [c * 483 + 2, Math.round(r * 272.67) + 2, 479, 268],
    })),
    hold: 2.8,
  });
  await project({
    repo: 'unlazy',
    name: 'unlazy',
    desc: 'Run checks before calling it done',
    art: checkTree,
  });
  await project({
    repo: 'cook',
    name: 'cook',
    desc: 'Match a visual reference in code',
    hold: 3.1,
    images: [0, 800].map((left) => ({
      url: `${RAW}/athenaion/main/media/reference_vs_render.jpg`,
      crop: [left, 1800, 800, 450],
    })),
  });
  await project({
    repo: 'tastecode',
    name: 'Syntax (TasteCode)',
    desc: 'Work with multiple coding agents',
    images: [{ url: work('tastecode-app.webp'), crop: [0, 350, 848, 340], quality: 85 }],
  });
  await project({
    repo: 'sable',
    name: 'Sable',
    desc: 'Steer agents from your phone',
    images: [{ url: `${RAW}/sable/main/docs/home.png`, crop: [720, 552, 1920, 770], quality: 85 }],
  });
  await project({
    name: 'Demos',
    desc: '3D worlds, games and short films',
    hold: 4,
    images: [
      poster('2132279413462974506'),
      poster('2131699257438540273'),
      { url: `${RAW}/open-water/main/media/golden-hour.jpg` },
    ],
  });
}

// Keep the sponsor artwork independent of project rebuilds.
const chipTones = (theme) => (theme === 'dark' ? ['#efebe2', '#a8a49b'] : ['#0a0a0a', '#5c5c5c']);

// Four chips sit on one line under the 844-wide lead, so each is 211.
async function sponsorChip({ name, desc, logo, title }, theme) {
  const [ink, soft] = chipTones(theme);
  const w = 211,
    h = 52;
  const nameX = 5 + 44 + 11;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}">
<title>${title}</title><defs><clipPath id="c"><rect x="5" y="4" width="44" height="44" rx="11"/></clipPath></defs>
<image href="${logo[theme] ?? logo.any}" x="5" y="4" width="44" height="44" clip-path="url(#c)"/>
${text(BOLD, name, nameX, 24, 15, ink)}${text(SANS, desc, nameX, 41, 12.5, soft)}
</svg>`;
}

// Splits a line into two of near equal width.
function balance(f, s, size) {
  const words = s.split(' ');
  let best = [s, ''],
    widest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '),
      b = words.slice(i).join(' ');
    const m = Math.max(width(f, a, size), width(f, b, size));
    if (m < widest) [best, widest] = [[a, b], m];
  }
  return best;
}

// The lead sponsor takes the whole row above the chips, one step larger than them, with its own
// line in full on two lines.
function sponsorLead({ name, desc, logo }, theme) {
  const [ink, soft] = chipTones(theme);
  const w = 844,
    h = 84;
  const nameX = 5 + 60 + 16;
  const [a, b] = balance(SANS, desc, 13.5);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${desc}">
<title>${desc}</title><defs><clipPath id="c"><rect x="5" y="12" width="60" height="60" rx="15"/></clipPath></defs>
<image href="${logo[theme] ?? logo.any}" x="5" y="12" width="60" height="60" clip-path="url(#c)"/>
${text(BOLD, name, nameX, 31, 19, ink, { track: -0.2 })}${text(SANS, a, nameX, 52, 13.5, soft)}${text(SANS, b, nameX, 70, 13.5, soft)}
</svg>`;
}

function compactLead({ name, desc, logo }) {
  const size = 12.5;
  const lines = [''];
  for (const word of desc.split(' ')) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (width(SANS, next, size) > 278) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  const height = 37 + 17 * lines.length;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="344" height="${height}" viewBox="0 0 344 ${height}" role="img" aria-labelledby="label">
<title id="label">${esc(desc)}</title>
<style>@media (prefers-color-scheme:dark){.brand{fill:#efebe2}.body{fill:#bfbab2}}</style>
<image href="${logo.any}" x="5" y="9" width="44" height="44"/>
${text(BOLD, name, 60, 25, 16, '#0a0a0a', { cls: 'brand' })}
${lines.map((s, i) => text(SANS, s, 60, 44 + i * 17, size, '#5c5c5c', { cls: 'body' })).join('')}
</svg>`;
}

async function buildSponsors() {
  const S = `${RAW}/taste-skill/main/assets/sponsors`;
  const svgLogo = async (f) =>
    `data:image/svg+xml;base64,${(await raw(`${S}/${f}`)).toString('base64')}`;
  const pngLogo = async (f) =>
    `data:image/png;base64,${(
      await sharp(await raw(`${S}/${f}`))
        .resize(96, 96, { fit: 'contain', background: '#ffffff' })
        .png()
        .toBuffer()
    ).toString('base64')}`;
  const sponsors = [
    {
      id: 'interfaces',
      name: 'interfaces.dev',
      desc: 'Design magazine',
      title: 'interfaces.dev, a design engineering magazine',
      logo: { any: await pngLogo('interfaces-dev-icon.webp') },
    },
    {
      id: 'reactbits',
      name: 'React Bits',
      desc: 'React components',
      title: 'React Bits, animated React components',
      logo: {
        light: await svgLogo('reactbits-icon-light.svg'),
        dark: await svgLogo('reactbits-icon-dark.svg'),
      },
    },
    {
      id: 'imgly',
      name: 'IMG.LY',
      desc: 'Creative SDKs',
      title: 'IMG.LY, creative editing SDKs',
      logo: { any: await svgLogo('imgly-logo.svg') },
    },
    {
      id: 'sentdm',
      name: 'Sent.dm',
      desc: 'Messaging API',
      title: 'Sent.dm, messaging API for SMS, WhatsApp and RCS',
      logo: { any: await pngLogo('sentdm.png') },
    },
  ];
  for (const s of sponsors)
    for (const theme of ['light', 'dark'])
      write(`sponsor-${s.id}-${theme}.svg`, await sponsorChip(s, theme));
  // SerpApi's line is theirs, word for word.
  const lead = {
    id: 'serpapi',
    name: 'SerpApi',
    desc: "SerpApi is the world's leading provider of search data, pioneering APIs that turn search engine results into structured, developer-ready information.",
    logo: { any: await svgLogo('serpapi-icon.svg') },
  };
  for (const theme of ['light', 'dark'])
    write(`sponsor-${lead.id}-${theme}.svg`, sponsorLead(lead, theme));
  write('sponsor-serpapi-compact.svg', compactLead(lead));
}

if (process.argv.includes('--sponsors')) await buildSponsors();
else await build();
