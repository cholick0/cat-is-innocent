// One Image: The Cat Is Innocent — make.fun bounty entry.
//
// A single-frame visual joke, drawn with flat shapes only: a cat sits
// perfectly composed, eyes serenely closed, paws neatly together —
// while its head is still inside the goldfish bowl, water and goldfish
// included. A trail of wet pawprints leads across the floor to the
// puddle under the blameless suspect. One clue, no caption.
//
// Everything is rendered by hand with signed-distance shapes and a
// manual PNG encoder, using only the Node standard library (node:fs,
// node:path, node:zlib), so the program runs anywhere Node 22 does.
// The output is deterministic: same bytes on every run.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

type RGB = [number, number, number];

interface Shape {
  // Signed distance: negative inside, positive outside, in pixels.
  d: (x: number, y: number) => number;
  color: RGB;
  alpha: number;
  // Bounding box [x0, y0, x1, y1] outside which the shape cannot paint.
  box: [number, number, number, number];
}

const shapes: Shape[] = [];

function add(
  d: (x: number, y: number) => number,
  color: RGB,
  box: [number, number, number, number],
  alpha = 1,
): void {
  shapes.push({ d, color, alpha, box });
}

// --- distance primitives -------------------------------------------------

function circle(cx: number, cy: number, r: number) {
  return (x: number, y: number) => Math.hypot(x - cx, y - cy) - r;
}

// Ellipse distance (iq's approximation), optionally rotated (radians).
function ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0) {
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  return (x: number, y: number) => {
    const dx = x - cx;
    const dy = y - cy;
    const px = Math.abs(dx * cos - dy * sin);
    const py = Math.abs(dx * sin + dy * cos);
    const k1 = Math.hypot(px / rx, py / ry);
    const k2 = Math.hypot(px / (rx * rx), py / (ry * ry));
    return k2 === 0 ? -Math.min(rx, ry) : (k1 * (k1 - 1)) / k2;
  };
}

// Thick line segment (capsule) of half-width w.
function capsule(x1: number, y1: number, x2: number, y2: number, w: number) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  return (x: number, y: number) => {
    let t = len2 === 0 ? 0 : ((x - x1) * vx + (y - y1) * vy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (x1 + vx * t), y - (y1 + vy * t)) - w;
  };
}

// Triangle signed distance.
function triangle(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
) {
  const edge = (px: number, py: number, ex: number, ey: number, fx: number, fy: number) => {
    const vx = fx - ex;
    const vy = fy - ey;
    const wx = px - ex;
    const wy = py - ey;
    const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
    return Math.hypot(wx - vx * t, wy - vy * t);
  };
  const sign = (px: number, py: number, ex: number, ey: number, fx: number, fy: number) =>
    (px - fx) * (ey - fy) - (ex - fx) * (py - fy);
  return (x: number, y: number) => {
    const d = Math.min(
      edge(x, y, ax, ay, bx, by),
      edge(x, y, bx, by, cx, cy),
      edge(x, y, cx, cy, ax, ay),
    );
    const s1 = sign(x, y, ax, ay, bx, by);
    const s2 = sign(x, y, bx, by, cx, cy);
    const s3 = sign(x, y, cx, cy, ax, ay);
    const inside = (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
    return inside ? -d : d;
  };
}

// Rounded rectangle centred at (cx, cy) with half-size (hx, hy).
function rrect(cx: number, cy: number, hx: number, hy: number, r: number) {
  return (x: number, y: number) => {
    const qx = Math.abs(x - cx) - (hx - r);
    const qy = Math.abs(y - cy) - (hy - r);
    const ax = Math.max(qx, 0);
    const ay = Math.max(qy, 0);
    return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
  };
}

// Stroke of another shape: |d| - t.
function stroke(
  d: (x: number, y: number) => number, t: number,
) {
  return (x: number, y: number) => Math.abs(d(x, y)) - t;
}

// Union / intersection of two shapes.
function union(
  a: (x: number, y: number) => number, b: (x: number, y: number) => number,
) {
  return (x: number, y: number) => Math.min(a(x, y), b(x, y));
}
function intersect(
  a: (x: number, y: number) => number, b: (x: number, y: number) => number,
) {
  return (x: number, y: number) => Math.max(a(x, y), b(x, y));
}

// A chain of small capsules along an arc — for closed eyes, smiles,
// the curled tail and other curved strokes.
function arc(
  cx: number, cy: number, rx: number, ry: number,
  a0: number, a1: number, w: number, color: RGB, alpha = 1,
): void {
  const steps = 24;
  let prevX = cx + rx * Math.cos(a0);
  let prevY = cy + ry * Math.sin(a0);
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    add(capsule(prevX, prevY, x, y, w), color,
      [Math.min(prevX, x) - w - 2, Math.min(prevY, y) - w - 2,
       Math.max(prevX, x) + w + 2, Math.max(prevY, y) + w + 2], alpha);
    prevX = x;
    prevY = y;
  }
}

// --- palette ---------------------------------------------------------------

const INK: RGB = [74, 44, 32];          // warm dark brown outlines
const ORANGE: RGB = [243, 156, 61];     // cat
const ORANGE_D: RGB = [217, 116, 36];   // cat stripes / shading
const CREAM: RGB = [255, 243, 222];     // chest, muzzle, paws
const PINK: RGB = [244, 143, 160];      // nose, inner ears, blush
const GLASS: RGB = [191, 230, 242];     // fishbowl glass
const WATER: RGB = [79, 172, 205];      // bowl water / puddle
const WATER_D: RGB = [38, 110, 140];    // wet pawprints
const FISH: RGB = [230, 69, 51];        // goldfish red
const FISH_D: RGB = [190, 44, 34];
const GOLD: RGB = [246, 196, 69];

// --- scene -----------------------------------------------------------------
// The bowl the cat is wearing: a dome (round top, straight sides) so its
// rim can sit around the cat's neck like a helmet collar.
const dome = union(circle(512, 362, 242), rrect(512, 486, 242, 132, 36));

// Rug and the cat's soft shadow.
add(ellipse(512, 908, 362, 92), [46, 127, 134], [144, 810, 880, 1006]);
add(stroke(ellipse(512, 908, 320, 74), 7), [94, 168, 172], [184, 826, 840, 992]);
add(ellipse(512, 892, 300, 62), [0, 0, 0], [206, 824, 818, 960], 0.16);

// Haunches and body: a prim, upright pear.
add(ellipse(348, 818, 112, 98), ORANGE, [230, 714, 466, 922]);
add(ellipse(676, 818, 112, 98), ORANGE, [558, 714, 794, 922]);
add(ellipse(512, 676, 216, 248), ORANGE, [290, 422, 734, 930]);
// Cream chest.
add(ellipse(512, 676, 72, 156), CREAM, [434, 514, 590, 838]);

// Tail, curled neatly around the front of the haunches — the pose of a
// cat with nothing to hide. A darker underlay outlines it against the
// body; striped, with a pale tip resting by the paws.
arc(512, 780, 264, 100, Math.PI * 0.10, Math.PI * 0.92, 34, ORANGE_D);
arc(512, 780, 264, 100, Math.PI * 0.10, Math.PI * 0.92, 29, ORANGE);
arc(512, 780, 264, 100, Math.PI * 0.86, Math.PI * 0.92, 29, CREAM); // pale tip
for (const a of [0.24, 0.74]) {
  const tx = 512 + 264 * Math.cos(Math.PI * a);
  const ty = 780 + 100 * Math.sin(Math.PI * a);
  add(capsule(tx, ty - 20, tx, ty + 20, 8), ORANGE_D,
    [tx - 13, ty - 33, tx + 13, ty + 33], 0.75);
}

// Front legs straight down, paws pressed neatly together.
add(capsule(462, 646, 462, 862, 45), ORANGE_D, [411, 595, 513, 913]);
add(capsule(562, 646, 562, 862, 45), ORANGE_D, [511, 595, 613, 913]);
add(capsule(462, 646, 462, 862, 40), ORANGE, [416, 600, 508, 908]);
add(capsule(562, 646, 562, 862, 40), ORANGE, [516, 600, 608, 908]);
add(ellipse(464, 874, 54, 31), CREAM, [404, 838, 524, 910]);
add(ellipse(560, 874, 54, 31), CREAM, [500, 838, 620, 910]);
for (const px of [464, 560]) {
  add(capsule(px - 18, 856, px - 18, 884, 4), INK, [px - 26, 848, px - 10, 892], 0.55);
  add(capsule(px + 18, 856, px + 18, 884, 4), INK, [px + 10, 848, px + 26, 892], 0.55);
}

// Ears (inside the bowl, slightly flattened by the glass, as ears are).
add(triangle(396, 310, 382, 178, 494, 238), ORANGE, [376, 172, 500, 316]);
add(triangle(628, 310, 642, 178, 530, 238), ORANGE, [524, 172, 648, 316]);
add(triangle(410, 284, 402, 214, 464, 248), PINK, [396, 208, 470, 290]);
add(triangle(614, 284, 622, 214, 560, 248), PINK, [554, 208, 628, 290]);

// Head, chin up.
add(circle(512, 388, 176), ORANGE, [330, 206, 694, 570]);
// Forehead stripes.
for (const dx of [-56, 0, 56]) {
  add(capsule(512 + dx, 232, 512 + dx * 1.12, 282, 9), ORANGE_D,
    [492 + dx, 222, 532 + dx, 292], 0.8);
}
// Cheek stripes.
for (const s of [-1, 1]) {
  add(capsule(512 + s * 158, 420, 512 + s * 118, 432, 8), ORANGE_D,
    [Math.min(512 + s * 158, 512 + s * 118) - 10, 410,
     Math.max(512 + s * 158, 512 + s * 118) + 10, 442], 0.7);
}

// Muzzle, nose, and the small serene mouth of the falsely accused.
add(ellipse(512, 474, 94, 64), CREAM, [412, 404, 612, 544]);
add(triangle(488, 446, 536, 446, 512, 476), PINK, [482, 440, 542, 482]);
arc(488, 478, 24, 18, Math.PI * 0.08, Math.PI * 0.92, 5, INK, 0.85);
arc(536, 478, 24, 18, Math.PI * 0.08, Math.PI * 0.92, 5, INK, 0.85);

// Eyes serenely closed: two calm arcs. This cat has never done anything.
arc(438, 404, 44, 34, Math.PI * 1.08, Math.PI * 1.92, 8, INK);
arc(586, 404, 44, 34, Math.PI * 1.08, Math.PI * 1.92, 8, INK);
// Raised innocent brows.
arc(438, 356, 40, 26, Math.PI * 1.15, Math.PI * 1.85, 6, ORANGE_D, 0.9);
arc(586, 356, 40, 26, Math.PI * 1.15, Math.PI * 1.85, 6, ORANGE_D, 0.9);

// Blush.
add(ellipse(392, 468, 34, 20), PINK, [352, 442, 432, 494], 0.45);
add(ellipse(632, 468, 34, 20), PINK, [592, 442, 672, 494], 0.45);

// Whiskers, pressed flat against the inside of the glass.
for (const s of [-1, 1]) {
  const rows: Array<[number, number, number]> = [
    [452, 700, -26], [478, 716, 2], [504, 700, 30],
  ];
  for (const [wy, reach, dy] of rows) {
    const x1 = 512 + s * 70;
    const x2 = 512 + s * (reach - 512);
    add(capsule(x1, wy, x2, wy + dy, 4), INK,
      [Math.min(x1, x2) - 6, wy + Math.min(0, dy) - 6,
       Math.max(x1, x2) + 6, wy + Math.max(0, dy) + 6], 0.5);
  }
}

// --- the evidence ----------------------------------------------------------
// Water still inside the bowl, up to just under the cat's closed eyes.
add(intersect(dome, (_x, y) => 420 - y), WATER, [264, 412, 760, 626], 0.32);
add(ellipse(512, 420, 230, 12), WATER, [276, 402, 748, 438], 0.3);

// The goldfish, unharmed, swimming beside the suspect's cheek and
// staring at it. The whole case, in one fish.
add(triangle(340, 480, 292, 436, 300, 526), FISH, [286, 430, 346, 532]); // tail
add(ellipse(392, 482, 58, 36, -0.10), FISH, [328, 438, 456, 526]);      // body
add(ellipse(408, 500, 38, 19, -0.10), GOLD, [364, 475, 452, 525], 0.85); // belly
add(triangle(382, 454, 412, 424, 426, 458), FISH_D, [376, 418, 432, 464]); // fin
add(circle(430, 470, 11), [255, 255, 255], [416, 456, 444, 484]);        // eye
add(circle(433, 470, 6), INK, [424, 461, 442, 479]);
arc(449, 488, 10, 9, Math.PI * 0.5, Math.PI * 1.5, 4, FISH_D);          // mouth
// Bubbles rising from the fish toward the glass.
for (const [bx, by, br] of [[322, 402, 8], [314, 354, 11], [320, 300, 14]] as const) {
  add(stroke(circle(bx, by, br), 3.5), [255, 255, 255],
    [bx - br - 6, by - br - 6, bx + br + 6, by + br + 6], 0.85);
}

// Glass over everything: tint, outline, highlight, and the rim collar.
add(dome, GLASS, [264, 114, 760, 624], 0.13);
add(stroke(dome, 7), GLASS, [258, 108, 766, 630], 0.95);
arc(512, 362, 208, 208, Math.PI * 1.12, Math.PI * 1.52, 13, [255, 255, 255], 0.75);
add(stroke(ellipse(512, 614, 244, 34), 9), [140, 205, 226], [258, 570, 766, 658], 0.95);
add(ellipse(512, 614, 244, 34), WATER, [262, 574, 762, 654], 0.14);

// Drips falling from the rim.
for (const [dx, dy] of [[322, 676], [706, 692], [664, 652]] as const) {
  add(union(circle(dx, dy, 13), triangle(dx - 11, dy - 4, dx + 11, dy - 4, dx, dy - 34)),
    WATER, [dx - 18, dy - 40, dx + 18, dy + 18], 0.8);
}

// Puddle spreading from under the suspect.
add(ellipse(512, 942, 292, 44), WATER, [214, 892, 810, 992], 0.5);
add(ellipse(288, 924, 100, 27), WATER, [182, 891, 394, 957], 0.5);
add(ellipse(748, 926, 114, 29), WATER, [628, 891, 868, 961], 0.5);

// Wet pawprints: the trail that solves the crime, leading from the
// puddle away across the floor — every print pointing back at the cat.
function pawprint(cx: number, cy: number, rot: number, s: number): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const place = (ox: number, oy: number): [number, number] =>
    [cx + (ox * cos - oy * sin) * s, cy + (ox * sin + oy * cos) * s];
  const [px, py] = place(0, 8);
  add(ellipse(px, py, 27 * s, 21 * s, rot), WATER_D,
    [px - 34 * s, py - 34 * s, px + 34 * s, py + 34 * s], 0.78);
  for (const [ox, oy] of [[-26, -16], [0, -24], [26, -16]] as const) {
    const [tx, ty] = place(ox, oy);
    add(ellipse(tx, ty, 11 * s, 14 * s, rot), WATER_D,
      [tx - 18 * s, ty - 18 * s, tx + 18 * s, ty + 18 * s], 0.78);
  }
}
pawprint(856, 862, 0.5, 1.05);
pawprint(928, 916, 0.9, 1.1);
pawprint(168, 862, -0.5, 1.0);
pawprint(96, 916, -0.9, 1.05);

// --- render ----------------------------------------------------------------

function render(): Uint8ClampedArray {
  const img = new Uint8ClampedArray(W * H * 3);
  // Room: warm wall, skirting board, terracotta floor planks.
  for (let y = 0; y < H; y++) {
    let r: number, g: number, b: number;
    if (y < 736) {
      const t = y / 736;
      r = 250 - 14 * t; g = 233 - 22 * t; b = 199 - 34 * t;
    } else if (y < 760) {
      r = 255; g = 248; b = 236;
    } else {
      const t = (y - 760) / (H - 760);
      r = 204 - 26 * t; g = 128 - 20 * t; b = 82 - 14 * t;
    }
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      img[i] = r; img[i + 1] = g; img[i + 2] = b;
    }
  }
  // Floor plank seams.
  for (const py of [824, 896, 968]) {
    add(capsule(0, py, W, py, 3), [160, 94, 58], [0, py - 6, W, py + 6], 0.55);
  }

  // Paint shapes in order with one-pixel anti-aliasing from the distance.
  for (const s of shapes) {
    const x0 = Math.max(0, Math.floor(s.box[0]));
    const y0 = Math.max(0, Math.floor(s.box[1]));
    const x1 = Math.min(W - 1, Math.ceil(s.box[2]));
    const y1 = Math.min(H - 1, Math.ceil(s.box[3]));
    const [sr, sg, sb] = s.color;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cover = Math.max(0, Math.min(1, 0.5 - s.d(x + 0.5, y + 0.5))) * s.alpha;
        if (cover <= 0) continue;
        const i = (y * W + x) * 3;
        img[i] = sr * cover + img[i] * (1 - cover);
        img[i + 1] = sg * cover + img[i + 1] * (1 - cover);
        img[i + 2] = sb * cover + img[i + 2] * (1 - cover);
      }
    }
  }
  return img;
}

// --- PNG encoder (stdlib only) ---------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

function encodePng(img: Uint8ClampedArray): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    Buffer.from(img.buffer, y * W * 3, W * 3)
      .copy(raw, y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// The grader provides the output directory; locally MAKEFUN_OUTPUT_DIR
// points at a test folder. The folder already exists — never delete it.
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
writeFileSync(join(outDir, "entry.png"), encodePng(render()));
