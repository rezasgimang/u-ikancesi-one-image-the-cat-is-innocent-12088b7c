// "The Saintly Alibi" — a cat drawn entirely with code.
// One frozen moment: a ginger tabby sits bolt upright like a little
// saint — paws together, eyes half-closed in perfect serenity, a soft
// halo glow behind its head — while beside it a terracotta pot lies
// tipped on its side, soil spilled, and a trail of muddy pawprints
// leads from the wreck straight to the cat. One green leaf is stuck
// to its whisker and a soil clod is still mid-bounce. The cat denies
// everything. No image assets, no network: every pixel is computed
// here from shapes, gradients and seeded strokes, then written as PNG.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024, H = 1024, SS = 2; // supersample 2x for soft edges
const BW = W * SS, BH = H * SS;
const buf = new Float32Array(BW * BH * 3);

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];

// deterministic RNG so every run draws the identical picture
let seed = 20261213;
const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

function blend(x: number, y: number, c: RGB, alpha: number) {
  if (x < 0 || y < 0 || x >= BW || y >= BH || alpha <= 0) return;
  const i = (y * BW + x) * 3, a = Math.min(1, alpha);
  buf[i] = buf[i] * (1 - a) + c[0] * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + c[1] * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + c[2] * a;
}

// Fill a polygon (points in 1024-space). colour may vary with y (0..1 of bbox).
function poly(pts: [number, number][], colour: RGB | ((t: number, x: number, y: number) => RGB), alpha = 1) {
  const P = pts.map(([x, y]) => [x * SS, y * SS] as [number, number]);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [x, y] of P) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const x0 = Math.max(0, Math.floor(minX)), x1 = Math.min(BW - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(BH - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const xs: number[] = [];
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((a, b) => a - b);
    const t = (y - minY) / Math.max(1, maxY - minY);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(x0, Math.ceil(xs[k])), xb = Math.min(x1, Math.floor(xs[k + 1]));
      for (let x = xa; x <= xb; x++) {
        const c = typeof colour === "function" ? colour(t, x / SS, y / SS) : colour;
        blend(x, y, c, alpha);
      }
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0, n = 72): [number, number][] {
  const pts: [number, number][] = [], cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
    pts.push([cx + ex * cr - ey * sr, cy + ex * sr + ey * cr]);
  }
  return pts;
}

// cubic bezier blob from control points (closed, smooth through anchors)
function blob(anchors: [number, number][], bulge = 0.22): [number, number][] {
  const pts: [number, number][] = [], n = anchors.length;
  for (let i = 0; i < n; i++) {
    const p0 = anchors[(i - 1 + n) % n], p1 = anchors[i], p2 = anchors[(i + 1) % n], p3 = anchors[(i + 2) % n];
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) * bulge, p1[1] + (p2[1] - p0[1]) * bulge];
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) * bulge, p2[1] - (p3[1] - p1[1]) * bulge];
    for (let s = 0; s < 16; s++) {
      const t = s / 16, u = 1 - t;
      pts.push([
        u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0],
        u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1],
      ]);
    }
  }
  return pts;
}

// thick stroked path (round caps/joins via stamped discs)
function stroke(path: [number, number][], width: number, colour: RGB, alpha = 1) {
  const r = (width / 2) * SS;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1];
    const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) * SS / 2));
    for (let s = 0; s <= steps; s++) {
      const cx = (ax + (bx - ax) * (s / steps)) * SS, cy = (ay + (by - ay) * (s / steps)) * SS;
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++)
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) blend(x, y, colour, alpha);
    }
  }
}
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 40): [number, number][] => {
  const p: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return p;
};
const grad = (top: string, bottom: string) => (t: number) => mix(hex(top), hex(bottom), t);

// ---------- background: dark warm room, golden halo glow behind the cat ----------
for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
  const dx = x / SS - 640, dy = y / SS - 330;
  const glow = Math.max(0, 1 - Math.hypot(dx, dy) / 620);
  const base = mix(hex("#332016"), hex("#1c100a"), y / BH);
  const c = mix(base, hex("#8a5a28"), glow * glow * 0.55);
  const i = (y * BW + x) * 3; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
// halo ring behind the cat's head
stroke(arc(640, 330, 272, 272, 0, Math.PI * 2, 96), 14, hex("#ffd97a"), 0.6);
stroke(arc(640, 330, 300, 300, 0, Math.PI * 2, 96), 6, hex("#ffe9b0"), 0.35);
// warm bokeh
for (let i = 0; i < 26; i++) {
  const cx = rand() * 1024, cy = rand() * 560, r = 12 + rand() * 42;
  poly(ellipse(cx, cy, r, r), hex(i % 3 ? "#ffdf9e" : "#ffb066"), 0.05 + rand() * 0.07);
}
// wooden floor
poly([[0, 800], [1024, 800], [1024, 1024], [0, 1024]], grad("#6b4226", "#4a2a16"));
for (let i = 0; i < 5; i++) stroke([[0, 836 + i * 44], [1024, 836 + i * 44]], 3, hex("#3a2110"), 0.22);
for (let i = 0; i < 7; i++) { // plank seams
  const x = 60 + i * 150 + (i % 2) * 70;
  stroke([[x, 800], [x + 24, 1024]], 3, hex("#3a2110"), 0.16);
}
poly(ellipse(640, 952, 300, 46), hex("#2a180c"), 0.4); // soft shadow under the cat

// ---------- the crime scene: tipped pot, spilled soil, pawprint trail ----------
// tipped terracotta pot on its side (viewer left), mouth facing right
poly(blob([[92, 806], [130, 756], [306, 734], [366, 778], [340, 846], [180, 872], [100, 850]]),
  grad("#c96f4a", "#9c4a2e"));
poly(ellipse(340, 792, 30, 60, 0.35), hex("#7a3520")); // pot mouth (dark opening)
poly(ellipse(340, 792, 21, 44, 0.35), hex("#2a1608")); // inside the pot
stroke([[130, 756], [306, 734]], 9, hex("#e08a5e"), 0.8); // rim highlight
// plant sprawled out of the pot: leaves fanning left and down
for (const [lx, ly, rot, len] of [[300, 800, -0.5, 120], [268, 830, -1.1, 110], [318, 838, 0.15, 100], [240, 806, -1.7, 95]] as [number, number, number, number][]) {
  poly(ellipse(lx + Math.cos(rot) * len * 0.5, ly + Math.sin(rot) * len * 0.5, len * 0.52, 26, rot), grad("#6da344", "#4a7a2e"));
  stroke([[lx, ly], [lx + Math.cos(rot) * len, ly + Math.sin(rot) * len]], 4, hex("#3c6423"), 0.6);
}
// spilled soil mound pouring from the pot mouth
poly(blob([[330, 800], [420, 780], [500, 800], [540, 846], [480, 880], [380, 872], [330, 842]]),
  grad("#5a3a22", "#3a2412"));
for (let i = 0; i < 26; i++) { // soil clods
  const cx = 340 + rand() * 190, cy = 786 + rand() * 84, r = 6 + rand() * 14;
  poly(ellipse(cx, cy, r, r * 0.75, rand() * 3), hex(rand() < 0.5 ? "#4a2f1a" : "#6b4526"), 0.9);
}
// the frozen moment: one soil clod still mid-bounce above the mound + motion arcs
poly(ellipse(400, 700, 22, 17, 0.4), hex("#5a3a22"));
poly(ellipse(392, 693, 9, 7, 0.4), hex("#7a5230"));
stroke(arc(366, 664, 66, 46, -0.5, 0.9), 5, hex("#c9a06a"), 0.55);
stroke(arc(382, 640, 96, 66, -0.45, 0.7), 5, hex("#c9a06a"), 0.3);
// a leaf still fluttering down from the plant
poly(ellipse(330, 620, 32, 14, -0.7), grad("#6da344", "#4a7a2e"));
stroke([[330, 620], [302, 598]], 3, hex("#3c6423"), 0.6);

// muddy pawprint trail: pot -> cat (the giveaway, readable at thumbnail size)
function pawprint(cx: number, cy: number, s: number, rot: number) {
  poly(ellipse(cx, cy, 15 * s, 12 * s, rot), hex("#3a2412"), 0.92);
  for (const [dx, dy] of [[-13, -13], [0, -17], [13, -13]] as [number, number][]) {
    const a = rot, rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
    poly(ellipse(cx + rx * s, cy + ry * s, 6.5 * s, 7.5 * s, rot), hex("#3a2412"), 0.92);
  }
}
// (the trail itself is drawn after the cat, so it stays visible on the open floor)

// ---------- the cat: bolt upright, saintly, denying everything ----------
// tail curled around the base (behind body), tip smudged with soil
stroke(arc(640, 920, 210, 90, Math.PI * 1.05, Math.PI * 1.95), 56, hex("#d98a3e"));
stroke(arc(640, 920, 210, 90, Math.PI * 1.05, Math.PI * 1.95), 40, hex("#eda95e"));

// body: upright sitting loaf, haunches wide, chest cream
poly(blob([[640, 470], [800, 540], [836, 720], [800, 900], [640, 946], [480, 900], [444, 720], [480, 540]]),
  grad("#eda95e", "#d98a3e"));
poly(ellipse(640, 740, 128, 170), grad("#fff3df", "#ffe3ba")); // cream chest
// tabby stripes on the body sides
for (const sx of [-1, 1]) {
  for (let i = 0; i < 3; i++)
    stroke([[640 + sx * (128 + i * 8), 600 + i * 66], [640 + sx * (168 + i * 6), 620 + i * 66]], 12, hex("#c97e3f"), 0.55);
}
// front paws together, dainty and spotless (or so the cat claims)
for (const sx of [-1, 1]) {
  poly(ellipse(640 + sx * 62, 916, 62, 40), grad("#f6c98a", "#eda95e"));
  poly(ellipse(640 + sx * 62, 928, 40, 22), hex("#fff1dc"));
  for (let tIdx = -1; tIdx <= 1; tIdx++)
    stroke([[640 + sx * 62 + tIdx * 26, 906], [640 + sx * 62 + tIdx * 26, 930]], 4, hex("#c97e3f"), 0.5);
}
// one muddy print ON the cat's own paw — the clue it forgot
poly(ellipse(706, 930, 20, 12, 0.2), hex("#3a2412"), 0.75);

// muddy pawprint trail on the open floor: pot -> the cat's paws (drawn
// after the cat so it stays visible; the giveaway, big and dark)
pawprint(396, 864, 1.25, 0.55);
pawprint(458, 908, 1.3, 0.4);
pawprint(520, 944, 1.35, 0.25); // last print, arriving at the paws
poly(ellipse(428, 886, 22, 8, 0.4), hex("#4a2f1a"), 0.7); // one soil smear along the trail

// ---------- ears ----------
for (const sx of [-1, 1]) {
  poly(blob([
    [640 + sx * 150, 190], [640 + sx * 216, 118], [640 + sx * 252, 196],
    [640 + sx * 214, 252], [640 + sx * 158, 246],
  ]), grad("#eda95e", "#d98a3e"));
  poly(blob([
    [640 + sx * 168, 186], [640 + sx * 204, 146], [640 + sx * 224, 196],
    [640 + sx * 196, 226], [640 + sx * 172, 218],
  ]), hex("#e8a0a8"), 0.6); // inner ear
}

// ---------- head ----------
poly(blob([[640, 96], [820, 150], [880, 300], [820, 452], [640, 512], [460, 452], [400, 300], [460, 150]]),
  grad("#fbd9a0", "#f2b96e"));
// forehead tabby stripes
for (const [dx, lean] of [[-70, -0.25], [0, 0], [70, 0.25]] as [number, number][])
  stroke([[640 + dx, 128], [640 + dx + lean * 40, 196]], 13, hex("#c97e3f"), 0.6);
stroke(arc(640, 330, 190, 190, Math.PI * 1.15, Math.PI * 1.85), 10, hex("#c97e3f"), 0.35); // crown stripe arc
// muzzle + cheeks
poly(ellipse(640, 428, 150, 92), grad("#fff6e6", "#ffe9c9"));
for (const sx of [-1, 1]) poly(ellipse(640 + sx * 178, 408, 44, 26, sx * 0.2), hex("#f4c0a0"), 0.5);
// a soil smudge on the cheek — the clue on the cat itself
poly(ellipse(508, 396, 26, 18, -0.3), hex("#3a2412"), 0.6);
poly(ellipse(518, 402, 12, 8, -0.3), hex("#5a3a22"), 0.7);

// eyes: half-closed in perfect serenity — lids lowered, tiny calm gaze
for (const sx of [-1, 1]) {
  const ex = 640 + sx * 112, ey = 300;
  poly(ellipse(ex, ey, 56, 62), hex("#3a2417")); // eye
  poly(ellipse(ex, ey + 12, 44, 48), hex("#5a3822"), 0.85);
  poly(ellipse(ex + 6, ey + 26, 26, 28), hex("#1c0f08")); // pupil, low and calm
  poly(ellipse(ex - 16, ey + 24, 12, 13), hex("#ffffff"), 0.9); // highlight, low in the calm gaze
  // the heavy serene lid: a cap over the top ~60% of the eye, head-coloured
  const lid: [number, number][] = [];
  for (let a = Math.PI; a <= Math.PI * 2.001; a += Math.PI / 24)
    lid.push([ex + Math.cos(a) * 60, ey + 6 + Math.sin(a) * 66]);
  lid.push([ex + 60, ey + 6]);
  poly(lid, grad("#fbd9a0", "#f2b96e"));
  stroke(arc(ex, ey + 6, 60, 66, Math.PI * 1.08, Math.PI * 1.92), 9, hex("#8a5a30")); // lid line
  for (let l = 0; l < 3; l++) { // lashes along the lid
    const a = Math.PI * (1.25 + l * 0.18);
    stroke([[ex + Math.cos(a) * 58, ey - 4 + Math.sin(a) * 62],
            [ex + Math.cos(a) * 76, ey - 4 + Math.sin(a) * 80]], 7, hex("#3a2417"));
  }
  poly(ellipse(ex, ey - 92, 26, 11, sx * -0.3), hex("#c97e3f"), 0.75); // calm brow
}

// nose + tiny innocent mouth
poly(blob([[612, 392], [668, 392], [656, 428], [640, 438], [624, 428]]), grad("#d96a7a", "#b84a5e"));
poly(ellipse(626, 402, 14, 7, -0.4), hex("#ffffff"), 0.7);
stroke([[640, 436], [640, 456]], 7, hex("#8a5a30"));
stroke(arc(612, 448, 30, 24, 0.15, Math.PI * 0.85), 7, hex("#8a5a30")); // small smile left
stroke(arc(668, 448, 30, 24, Math.PI * 0.15, Math.PI * 0.85), 7, hex("#8a5a30")); // small smile right

// whiskers — and one green leaf stuck to the left whisker (the smoking gun)
for (const sx of [-1, 1]) {
  for (let w = -1; w <= 1; w++) {
    const y0 = 420 + w * 16;
    stroke([[640 + sx * 130, y0], [640 + sx * 290, y0 + w * 22]], 4, hex("#fff1dc"), 0.85);
  }
}
poly(ellipse(420, 436, 34, 14, -0.55), grad("#6da344", "#4a7a2e")); // the leaf on the whisker
stroke([[420, 436], [392, 414]], 3, hex("#3c6423"), 0.7);
poly(ellipse(436, 430, 10, 5, -0.55), hex("#8fbf6f"), 0.8);

// ---------- fur strokes (seeded, kept off the face's clean areas) ----------
const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 0.92;
for (let i = 0; i < 420; i++) {
  const onHead = rand() < 0.55;
  const cx = 640, cy = onHead ? 300 : 720;
  const rx = onHead ? 228 : 190, ry = onHead ? 200 : 210;
  const x = cx + (rand() * 2 - 1) * rx, y = cy + (rand() * 2 - 1) * ry;
  if (!inEllipse(x, y, cx, cy, rx, ry)) continue;
  if (onHead && inEllipse(x, y, 640, 428, 158, 98)) continue; // muzzle
  if (onHead && (inEllipse(x, y, 528, 300, 72, 78) || inEllipse(x, y, 752, 300, 72, 78))) continue; // eyes
  if (!onHead && inEllipse(x, y, 640, 740, 132, 172)) continue; // chest
  const len = 8 + rand() * 11, ang = Math.PI / 2 + (rand() - 0.5) * 1.1;
  stroke([[x, y], [x + Math.cos(ang) * len, y + Math.sin(ang) * len]], 2.6,
    hex(rand() < 0.5 ? "#c97e3f" : "#fff1dc"), 0.08 + rand() * 0.09);
}

// ---------- warm rim light on the cat's right side + vignette ----------
stroke(arc(640, 330, 252, 252, -0.9, 0.9), 14, hex("#ffd97a"), 0.25);
for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
  const dx = x / SS - 512, dy = y / SS - 512;
  const d = Math.hypot(dx, dy) / 724;
  if (d > 0.82) {
    const a = (d - 0.82) * 2.2;
    const i = (y * BW + x) * 3;
    buf[i] = buf[i] * (1 - a); buf[i + 1] = buf[i + 1] * (1 - a); buf[i + 2] = buf[i + 2] * (1 - a);
  }
}

// ---------- downsample + PNG encode ----------
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
        sum += buf[((y * SS + dy) * BW + x * SS + dx) * 3 + ch];
      raw[y * (1 + W * 3) + 1 + x * 3 + ch] = Math.round(sum / (SS * SS));
    }
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const byte of b) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolour
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`wrote ${join(outDir, "entry.png")} (${W}x${H}, ${png.length} bytes)`);
