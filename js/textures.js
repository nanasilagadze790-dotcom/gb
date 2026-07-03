/* MiniCraft 3D — textures.js
 * Procedurally generated 16x16 pixel-art texture atlas + block definitions.
 * Everything is drawn at runtime on a canvas — zero image downloads.
 */
'use strict';

const TILE = 16;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 8;
const ATLAS_W = ATLAS_COLS * TILE;
const ATLAS_H = ATLAS_ROWS * TILE;

/* Tile indices in the atlas */
const T = {
  GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3, COBBLE: 4, SAND: 5,
  WATER: 6, LOG_SIDE: 7, LOG_TOP: 8, LEAVES: 9, PLANKS: 10, GLASS: 11,
  BRICK: 12, SNOW: 13, SNOW_SIDE: 14, BEDROCK: 15, GRAVEL: 16,
  COAL: 17, IRON: 18, GOLD: 19, DIAMOND: 20,
  CACTUS_SIDE: 21, CACTUS_TOP: 22, FLOWER_RED: 23, FLOWER_YELLOW: 24,
  TALL_GRASS: 25, SANDSTONE_SIDE: 26, SANDSTONE_TOP: 27, ICE: 28,
  PUMPKIN_SIDE: 29, PUMPKIN_FACE: 30, PUMPKIN_TOP: 31,
  TNT_SIDE: 32, TNT_TOP: 33, BOOKSHELF: 34, OBSIDIAN: 35, GLOWSTONE: 36,
  CRACK1: 37, CRACK2: 38, CRACK3: 39, CRACK4: 40,
  BIRCH_SIDE: 41, BIRCH_TOP: 42, MOSSY: 43, LAPIS: 44, WOOL_WHITE: 45,
  WOOL_RED: 46, WOOL_BLUE: 47
};

/* ---------- Block ids ---------- */
const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, SAND: 5, WATER: 6,
  LOG: 7, LEAVES: 8, PLANKS: 9, GLASS: 10, BRICK: 11, SNOWY_GRASS: 12,
  BEDROCK: 13, GRAVEL: 14, COAL_ORE: 15, IRON_ORE: 16, GOLD_ORE: 17,
  DIAMOND_ORE: 18, CACTUS: 19, FLOWER_RED: 20, FLOWER_YELLOW: 21,
  TALL_GRASS: 22, SANDSTONE: 23, ICE: 24, PUMPKIN: 25, TNT: 26,
  BOOKSHELF: 27, OBSIDIAN: 28, SNOW_BLOCK: 29, GLOWSTONE: 30, JACK: 31,
  BIRCH_LOG: 32, MOSSY_COBBLE: 33, LAPIS_ORE: 34,
  WOOL_WHITE: 35, WOOL_RED: 36, WOOL_BLUE: 37
};

/* def: tiles [top, bottom, side], solid=collision, opaque=culls neighbours,
 * cross=X-shaped plant, liquid, cutout=alpha-tested, hard=seconds to break
 * (-1 = unbreakable), place=appears in the palette, light=emissive */
const BLOCKS = [];
function def(id, name, tiles, opts) {
  BLOCKS[id] = Object.assign({
    id, name, tiles,
    solid: true, opaque: true, cross: false, liquid: false,
    cutout: false, hard: 0.8, place: true, light: false
  }, opts || {});
}

def(B.AIR, 'ჰაერი', null, { solid: false, opaque: false, place: false, hard: 0 });
def(B.GRASS, 'ბალახი', [T.GRASS_TOP, T.DIRT, T.GRASS_SIDE], { hard: 0.6 });
def(B.DIRT, 'მიწა', [T.DIRT, T.DIRT, T.DIRT], { hard: 0.5 });
def(B.STONE, 'ქვა', [T.STONE, T.STONE, T.STONE], { hard: 1.2 });
def(B.COBBLE, 'რიყის ქვა', [T.COBBLE, T.COBBLE, T.COBBLE], { hard: 1.2 });
def(B.SAND, 'ქვიშა', [T.SAND, T.SAND, T.SAND], { hard: 0.5 });
def(B.WATER, 'წყალი', [T.WATER, T.WATER, T.WATER],
  { solid: false, opaque: false, liquid: true, place: false, hard: 0 });
def(B.LOG, 'მუხის მორი', [T.LOG_TOP, T.LOG_TOP, T.LOG_SIDE], { hard: 0.9 });
def(B.LEAVES, 'ფოთლები', [T.LEAVES, T.LEAVES, T.LEAVES],
  { opaque: false, cutout: true, hard: 0.25 });
def(B.PLANKS, 'ფიცარი', [T.PLANKS, T.PLANKS, T.PLANKS], { hard: 0.9 });
def(B.GLASS, 'მინა', [T.GLASS, T.GLASS, T.GLASS],
  { opaque: false, cutout: true, hard: 0.3 });
def(B.BRICK, 'აგური', [T.BRICK, T.BRICK, T.BRICK], { hard: 1.2 });
def(B.SNOWY_GRASS, 'თოვლიანი ბალახი', [T.SNOW, T.DIRT, T.SNOW_SIDE],
  { hard: 0.6, place: false });
def(B.BEDROCK, 'ბედროკი', [T.BEDROCK, T.BEDROCK, T.BEDROCK],
  { hard: -1, place: false });
def(B.GRAVEL, 'ხრეში', [T.GRAVEL, T.GRAVEL, T.GRAVEL], { hard: 0.5 });
def(B.COAL_ORE, 'ნახშირის მადანი', [T.COAL, T.COAL, T.COAL], { hard: 1.5 });
def(B.IRON_ORE, 'რკინის მადანი', [T.IRON, T.IRON, T.IRON], { hard: 1.6 });
def(B.GOLD_ORE, 'ოქროს მადანი', [T.GOLD, T.GOLD, T.GOLD], { hard: 1.6 });
def(B.DIAMOND_ORE, 'ალმასის მადანი', [T.DIAMOND, T.DIAMOND, T.DIAMOND], { hard: 1.8 });
def(B.CACTUS, 'კაქტუსი', [T.CACTUS_TOP, T.CACTUS_TOP, T.CACTUS_SIDE],
  { opaque: false, hard: 0.4 });
def(B.FLOWER_RED, 'ვარდისფერი ყვავილი', [T.FLOWER_RED, T.FLOWER_RED, T.FLOWER_RED],
  { solid: false, opaque: false, cross: true, cutout: true, hard: 0.05 });
def(B.FLOWER_YELLOW, 'ბაბუაწვერა', [T.FLOWER_YELLOW, T.FLOWER_YELLOW, T.FLOWER_YELLOW],
  { solid: false, opaque: false, cross: true, cutout: true, hard: 0.05 });
def(B.TALL_GRASS, 'მაღალი ბალახი', [T.TALL_GRASS, T.TALL_GRASS, T.TALL_GRASS],
  { solid: false, opaque: false, cross: true, cutout: true, hard: 0.05 });
def(B.SANDSTONE, 'ქვიშაქვა', [T.SANDSTONE_TOP, T.SANDSTONE_TOP, T.SANDSTONE_SIDE], { hard: 1.1 });
def(B.ICE, 'ყინული', [T.ICE, T.ICE, T.ICE], { hard: 0.6 });
def(B.PUMPKIN, 'გოგრა', [T.PUMPKIN_TOP, T.PUMPKIN_TOP, T.PUMPKIN_SIDE], { hard: 0.9 });
def(B.TNT, 'TNT', [T.TNT_TOP, T.TNT_TOP, T.TNT_SIDE], { hard: 0.4 });
def(B.BOOKSHELF, 'წიგნების თარო', [T.PLANKS, T.PLANKS, T.BOOKSHELF], { hard: 0.9 });
def(B.OBSIDIAN, 'ობსიდიანი', [T.OBSIDIAN, T.OBSIDIAN, T.OBSIDIAN], { hard: 3.0 });
def(B.SNOW_BLOCK, 'თოვლის ბლოკი', [T.SNOW, T.SNOW, T.SNOW], { hard: 0.4 });
def(B.GLOWSTONE, 'მბზინავი ქვა', [T.GLOWSTONE, T.GLOWSTONE, T.GLOWSTONE],
  { hard: 0.6, light: true });
def(B.JACK, 'გოგრის ფარანი', [T.PUMPKIN_TOP, T.PUMPKIN_TOP, T.PUMPKIN_FACE],
  { hard: 0.9, light: true });
def(B.BIRCH_LOG, 'არყის მორი', [T.BIRCH_TOP, T.BIRCH_TOP, T.BIRCH_SIDE], { hard: 0.9 });
def(B.MOSSY_COBBLE, 'ხავსიანი ქვა', [T.MOSSY, T.MOSSY, T.MOSSY], { hard: 1.2 });
def(B.LAPIS_ORE, 'ლაზურიტის მადანი', [T.LAPIS, T.LAPIS, T.LAPIS], { hard: 1.5 });
def(B.WOOL_WHITE, 'თეთრი შალი', [T.WOOL_WHITE, T.WOOL_WHITE, T.WOOL_WHITE], { hard: 0.4 });
def(B.WOOL_RED, 'წითელი შალი', [T.WOOL_RED, T.WOOL_RED, T.WOOL_RED], { hard: 0.4 });
def(B.WOOL_BLUE, 'ლურჯი შალი', [T.WOOL_BLUE, T.WOOL_BLUE, T.WOOL_BLUE], { hard: 0.4 });

/* ---------- Texture painting helpers ---------- */

function makePainter(data, tx, ty, seed) {
  const rand = mulberry32(0x9E3779B9 ^ (seed * 2654435761));
  const ox = tx * TILE, oy = ty * TILE;
  const p = {
    rand,
    set(x, y, r, g, b, a) {
      if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
      const i = ((oy + y) * ATLAS_W + ox + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = (a === undefined ? 255 : a);
    },
    fill(r, g, b, a) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) p.set(x, y, r, g, b, a);
    },
    /* fill each pixel with a random pick from shade list */
    noiseFill(shades) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const c = shades[(rand() * shades.length) | 0];
        p.set(x, y, c[0], c[1], c[2], c.length > 3 ? c[3] : 255);
      }
    },
    /* clustered noise: pick shade by smoothed random field (chunkier look) */
    clusterFill(shades, cell) {
      const gs = Math.ceil(TILE / cell) + 1;
      const grid = [];
      for (let i = 0; i < gs * gs; i++) grid.push(rand());
      const val = (x, y) => {
        const gx = x / cell, gy = y / cell;
        const ix = Math.floor(gx), iy = Math.floor(gy);
        const fx = gx - ix, fy = gy - iy;
        const a = grid[iy * gs + ix], b2 = grid[iy * gs + ix + 1];
        const c = grid[(iy + 1) * gs + ix], d = grid[(iy + 1) * gs + ix + 1];
        return a + (b2 - a) * fx + (c - a) * fy + (a - b2 - c + d) * fx * fy;
      };
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        let v = val(x, y) + (rand() - 0.5) * 0.25;
        v = Math.max(0, Math.min(0.999, v));
        const s = shades[(v * shades.length) | 0];
        p.set(x, y, s[0], s[1], s[2], s.length > 3 ? s[3] : 255);
      }
    },
    rect(x0, y0, w, h, c) {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++)
        p.set(x, y, c[0], c[1], c[2], c.length > 3 ? c[3] : 255);
    },
    px(x, y, c) { p.set(x, y, c[0], c[1], c[2], c.length > 3 ? c[3] : 255); }
  };
  return p;
}

function sh(c, f) { return [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)]; }
function jitter(c, rand, amt) {
  const j = (rand() - 0.5) * 2 * amt;
  return [
    clamp(Math.round(c[0] + j), 0, 255),
    clamp(Math.round(c[1] + j), 0, 255),
    clamp(Math.round(c[2] + j), 0, 255)
  ];
}

/* ---------- Tile painters ---------- */

const TILE_PAINTERS = {};

TILE_PAINTERS[T.GRASS_TOP] = p => {
  const g = [107, 169, 65];
  p.clusterFill([sh(g, 0.82), sh(g, 0.9), g, sh(g, 1.08)], 3);
};

TILE_PAINTERS[T.DIRT] = p => {
  const d = [134, 96, 67];
  p.clusterFill([sh(d, 0.8), sh(d, 0.92), d, sh(d, 1.1)], 3);
  for (let i = 0; i < 8; i++) p.px((p.rand() * 16) | 0, (p.rand() * 16) | 0, sh(d, 0.65));
};

TILE_PAINTERS[T.GRASS_SIDE] = p => {
  TILE_PAINTERS[T.DIRT](p);
  const g = [107, 169, 65];
  for (let x = 0; x < 16; x++) {
    const depth = 2 + ((p.rand() * 3) | 0);
    for (let y = 0; y < depth; y++)
      p.px(x, y, jitter(y === depth - 1 ? sh(g, 0.75) : g, p.rand, 14));
  }
};

TILE_PAINTERS[T.STONE] = p => {
  const s = [127, 127, 127];
  p.clusterFill([sh(s, 0.78), sh(s, 0.88), sh(s, 0.97), sh(s, 1.06)], 4);
};

TILE_PAINTERS[T.COBBLE] = p => {
  const s = [122, 122, 122];
  p.fill(70, 70, 70);
  // rounded stones on a dark mortar background
  const cells = [[0,0,5,5],[5,0,6,5],[11,0,5,5],[0,5,6,6],[6,5,5,6],[11,5,5,6],[0,11,5,5],[5,11,6,5],[11,11,5,5]];
  for (const [cx, cy, w, h] of cells) {
    const base = jitter(s, p.rand, 26);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const edge = (x === 0 || y === 0 || x === w - 2 || y === h - 2);
      p.px(cx + x, cy + y, jitter(edge ? sh(base, 0.8) : base, p.rand, 12));
    }
    p.px(cx + 1, cy + 1, sh(base, 1.15));
  }
};

TILE_PAINTERS[T.SAND] = p => {
  const s = [219, 207, 163];
  p.clusterFill([sh(s, 0.9), sh(s, 0.96), s, sh(s, 1.05)], 3);
};

TILE_PAINTERS[T.WATER] = p => {
  const w = [56, 108, 218];
  p.clusterFill(
    [[...sh(w, 0.85), 205], [...sh(w, 0.95), 205], [...w, 205], [...sh(w, 1.12), 205]], 4);
  for (let i = 0; i < 4; i++) {
    const y = (p.rand() * 16) | 0, x = (p.rand() * 12) | 0;
    for (let k = 0; k < 4; k++) p.px(x + k, y, [...sh(w, 1.3), 205]);
  }
};

TILE_PAINTERS[T.LOG_SIDE] = p => {
  const b = [102, 81, 50];
  for (let x = 0; x < 16; x++) {
    const streak = p.rand();
    for (let y = 0; y < 16; y++) {
      let f = 0.85 + 0.3 * streak;
      if (p.rand() < 0.15) f *= 0.8;
      p.px(x, y, jitter(sh(b, f), p.rand, 10));
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = (p.rand() * 16) | 0, y0 = (p.rand() * 8) | 0;
    for (let y = y0; y < y0 + 6; y++) p.px(x, y, sh(b, 0.6));
  }
};

TILE_PAINTERS[T.LOG_TOP] = p => {
  const b = [102, 81, 50], ring = [173, 138, 86];
  p.clusterFill([sh(b, 0.9), b, sh(b, 1.05)], 3);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d < 6.5) {
      const r = Math.floor(d) % 2 === 0 ? ring : sh(ring, 0.82);
      p.px(x, y, jitter(r, p.rand, 12));
    }
  }
};

TILE_PAINTERS[T.LEAVES] = p => {
  const g = [58, 132, 41];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (p.rand() < 0.14) { p.set(x, y, 0, 0, 0, 0); continue; }
    const f = 0.7 + p.rand() * 0.55;
    p.px(x, y, sh(g, f));
  }
};

TILE_PAINTERS[T.PLANKS] = p => {
  const w = [162, 130, 78];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let f = 0.95 + 0.12 * Math.sin(x * 1.7 + (y >> 2) * 5);
    if (y % 4 === 3) f = 0.62;                       // plank separators
    if ((y >> 2) % 2 === 0 ? x === 11 : x === 4) f = 0.68; // vertical seams
    p.px(x, y, jitter(sh(w, f), p.rand, 8));
  }
};

TILE_PAINTERS[T.GLASS] = p => {
  p.fill(0, 0, 0, 0);
  const frame = [210, 230, 235];
  for (let i = 0; i < 16; i++) {
    p.px(i, 0, frame); p.px(i, 15, frame); p.px(0, i, frame); p.px(15, i, frame);
  }
  for (let i = 2; i < 7; i++) p.px(i, 9 - i, [255, 255, 255, 190]);
  for (let i = 4; i < 11; i++) p.px(i, 15 - i + 2, [235, 245, 250, 120]);
};

TILE_PAINTERS[T.BRICK] = p => {
  const br = [150, 68, 56], mortar = [188, 178, 170];
  p.clusterFill([sh(br, 0.85), sh(br, 0.95), br, sh(br, 1.08)], 3);
  for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) p.px(x, y, jitter(mortar, p.rand, 10));
  for (let row = 0; row < 4; row++) {
    const off = row % 2 === 0 ? 0 : 4;
    for (let x = off; x < 16; x += 8)
      for (let y = row * 4 + 1; y < row * 4 + 4; y++) p.px(x, y, jitter(mortar, p.rand, 10));
  }
};

TILE_PAINTERS[T.SNOW] = p => {
  const s = [240, 246, 250];
  p.clusterFill([sh(s, 0.93), sh(s, 0.97), s], 4);
};

TILE_PAINTERS[T.SNOW_SIDE] = p => {
  TILE_PAINTERS[T.DIRT](p);
  const s = [240, 246, 250];
  for (let x = 0; x < 16; x++) {
    const depth = 3 + ((p.rand() * 2) | 0);
    for (let y = 0; y < depth; y++) p.px(x, y, jitter(y === depth - 1 ? sh(s, 0.88) : s, p.rand, 6));
  }
};

TILE_PAINTERS[T.BEDROCK] = p => {
  const s = [90, 90, 90];
  p.clusterFill([[34, 34, 34], sh(s, 0.55), sh(s, 0.85), sh(s, 1.15)], 3);
};

TILE_PAINTERS[T.GRAVEL] = p => {
  const g = [136, 126, 120];
  p.clusterFill([sh(g, 0.7), sh(g, 0.85), g, sh(g, 1.1), [110, 100, 92]], 2);
};

function orePainter(color) {
  return p => {
    TILE_PAINTERS[T.STONE](p);
    const blobs = 4 + ((p.rand() * 3) | 0);
    for (let i = 0; i < blobs; i++) {
      const bx = 1 + ((p.rand() * 12) | 0), by = 1 + ((p.rand() * 12) | 0);
      const w = 2 + ((p.rand() * 2) | 0), h = 2 + ((p.rand() * 2) | 0);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if ((x === 0 || x === w - 1) && (y === 0 || y === h - 1) && p.rand() < 0.5) continue;
        p.px(bx + x, by + y, jitter(color, p.rand, 20));
      }
      p.px(bx, by, sh(color, 1.25));
    }
  };
}
TILE_PAINTERS[T.COAL] = orePainter([46, 46, 46]);
TILE_PAINTERS[T.IRON] = orePainter([216, 171, 133]);
TILE_PAINTERS[T.GOLD] = orePainter([250, 233, 80]);
TILE_PAINTERS[T.DIAMOND] = orePainter([98, 233, 229]);
TILE_PAINTERS[T.LAPIS] = orePainter([38, 84, 200]);

TILE_PAINTERS[T.CACTUS_SIDE] = p => {
  const g = [64, 128, 46];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let f = 1;
    if (x === 0 || x === 15) f = 0.6;
    else if (x % 4 === 1) f = 0.8;
    else if (x % 4 === 3) f = 1.15;
    p.px(x, y, jitter(sh(g, f), p.rand, 8));
  }
  for (let i = 0; i < 5; i++)
    p.px(2 + ((p.rand() * 12) | 0), (p.rand() * 16) | 0, [235, 240, 220]);
};

TILE_PAINTERS[T.CACTUS_TOP] = p => {
  const g = [64, 128, 46];
  p.clusterFill([sh(g, 0.85), g, sh(g, 1.1)], 3);
  p.rect(0, 0, 16, 1, sh(g, 0.6)); p.rect(0, 15, 16, 1, sh(g, 0.6));
  p.rect(0, 0, 1, 16, sh(g, 0.6)); p.rect(15, 0, 1, 16, sh(g, 0.6));
  p.rect(5, 5, 6, 6, sh(g, 1.18));
};

TILE_PAINTERS[T.FLOWER_RED] = p => {
  p.fill(0, 0, 0, 0);
  const stem = [46, 118, 40];
  for (let y = 8; y < 16; y++) p.px(7, y, jitter(stem, p.rand, 10));
  p.px(6, 10, stem); p.px(8, 11, stem);
  const petal = [214, 64, 80];
  const bloom = [[6,3],[8,3],[5,4],[7,4],[9,4],[6,5],[8,5],[5,5],[9,5],[6,6],[8,6],[7,2]];
  for (const [x, y] of bloom) p.px(x, y, jitter(petal, p.rand, 20));
  p.px(7, 5, [255, 220, 90]);
};

TILE_PAINTERS[T.FLOWER_YELLOW] = p => {
  p.fill(0, 0, 0, 0);
  const stem = [46, 118, 40];
  for (let y = 7; y < 16; y++) p.px(8, y, jitter(stem, p.rand, 10));
  p.px(7, 12, stem);
  const y0 = 3;
  const petal = [252, 224, 68];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    if ((x === 0 || x === 3) && (y === 0 || y === 3)) continue;
    p.px(6 + x, y0 + y, jitter(petal, p.rand, 16));
  }
  p.px(7, y0 + 1, [222, 160, 20]); p.px(8, y0 + 2, [222, 160, 20]);
};

TILE_PAINTERS[T.TALL_GRASS] = p => {
  p.fill(0, 0, 0, 0);
  const g = [88, 160, 58];
  for (let b = 0; b < 7; b++) {
    let x = 2 + ((p.rand() * 12) | 0);
    const h = 6 + ((p.rand() * 9) | 0);
    for (let y = 15; y > 15 - h; y--) {
      p.px(x, y, jitter(sh(g, 0.75 + p.rand() * 0.5), p.rand, 12));
      if (p.rand() < 0.3) x += p.rand() < 0.5 ? -1 : 1;
      x = clamp(x, 0, 15);
    }
  }
};

TILE_PAINTERS[T.SANDSTONE_SIDE] = p => {
  const s = [216, 202, 155];
  p.clusterFill([sh(s, 0.92), sh(s, 0.97), s, sh(s, 1.04)], 5);
  p.rect(0, 0, 16, 1, sh(s, 1.08));
  p.rect(0, 15, 16, 1, sh(s, 0.82));
  for (let y = 5; y < 12; y += 3)
    for (let x = 0; x < 16; x++) if (p.rand() < 0.7) p.px(x, y, sh(s, 0.86));
};

TILE_PAINTERS[T.SANDSTONE_TOP] = p => {
  const s = [216, 202, 155];
  p.clusterFill([sh(s, 0.94), s, sh(s, 1.05)], 4);
};

TILE_PAINTERS[T.ICE] = p => {
  const c = [148, 188, 240];
  p.clusterFill([sh(c, 0.92), c, sh(c, 1.08), [222, 238, 252]], 4);
  for (let i = 0; i < 3; i++) {
    let x = (p.rand() * 16) | 0, y = (p.rand() * 16) | 0;
    for (let k = 0; k < 6; k++) {
      p.px(x, y, [235, 245, 255]);
      x += p.rand() < 0.6 ? 1 : 0; y += p.rand() < 0.6 ? 1 : -1;
    }
  }
};

TILE_PAINTERS[T.PUMPKIN_SIDE] = p => {
  const o = [199, 118, 24];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let f = 1;
    if (x % 5 === 0) f = 0.78;
    else if (x % 5 === 2) f = 1.12;
    if (y === 0 || y === 15) f *= 0.85;
    p.px(x, y, jitter(sh(o, f), p.rand, 10));
  }
};

TILE_PAINTERS[T.PUMPKIN_FACE] = p => {
  TILE_PAINTERS[T.PUMPKIN_SIDE](p);
  const dark = [255, 214, 96];
  // glowing carved face
  const eyes = [[3,5],[4,5],[3,6],[4,6],[11,5],[12,5],[11,6],[12,6],[7,7],[8,7]];
  for (const [x, y] of eyes) p.px(x, y, dark);
  for (let x = 4; x < 12; x++) p.px(x, 11, dark);
  p.px(5, 10, dark); p.px(10, 10, dark); p.px(3, 12, dark); p.px(12, 12, dark);
};

TILE_PAINTERS[T.PUMPKIN_TOP] = p => {
  const o = [199, 118, 24];
  p.clusterFill([sh(o, 0.88), o, sh(o, 1.08)], 3);
  p.rect(6, 6, 3, 3, [86, 110, 34]);
  p.px(7, 7, [110, 140, 44]);
};

/* tiny 3x5 pixel letters for the TNT label */
const FONT_TNT = {
  T: ['111', '010', '010', '010', '010'],
  N: ['101', '111', '111', '101', '101']
};
TILE_PAINTERS[T.TNT_SIDE] = p => {
  const r = [200, 58, 42];
  p.clusterFill([sh(r, 0.85), sh(r, 0.95), r], 3);
  p.rect(0, 5, 16, 6, [228, 218, 200]);
  p.rect(0, 5, 16, 1, [200, 190, 172]);
  p.rect(0, 10, 16, 1, [200, 190, 172]);
  const word = ['T', 'N', 'T'];
  for (let i = 0; i < 3; i++) {
    const glyph = FONT_TNT[word[i]];
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++)
      if (glyph[gy][gx] === '1') p.px(3 + i * 4 + gx, 6 + gy, [30, 26, 24]);
  }
};

TILE_PAINTERS[T.TNT_TOP] = p => {
  const r = [200, 58, 42], t = [228, 218, 200];
  p.clusterFill([sh(r, 0.9), r], 3);
  p.rect(3, 3, 10, 10, t);
  p.rect(6, 6, 4, 4, [90, 70, 60]);
  p.px(7, 7, [40, 34, 30]); p.px(8, 8, [40, 34, 30]);
};

TILE_PAINTERS[T.BOOKSHELF] = p => {
  TILE_PAINTERS[T.PLANKS](p);
  const spines = [[176,60,52],[62,96,180],[70,140,66],[188,150,50],[130,70,150],[190,190,186]];
  for (let shelf = 0; shelf < 2; shelf++) {
    const y0 = 2 + shelf * 7;
    p.rect(1, y0 - 1, 14, 7, [58, 42, 26]);
    let x = 2;
    while (x < 14) {
      const w = 1 + ((p.rand() * 2) | 0);
      const c = spines[(p.rand() * spines.length) | 0];
      for (let y = y0; y < y0 + 5; y++) for (let k = 0; k < w && x + k < 14; k++)
        p.px(x + k, y, jitter(c, p.rand, 14));
      p.px(x, y0 + 1, sh(c, 1.25));
      x += w;
    }
  }
};

TILE_PAINTERS[T.OBSIDIAN] = p => {
  const o = [24, 18, 38];
  p.clusterFill([[12, 8, 20], sh(o, 0.9), o, [48, 34, 78]], 3);
  for (let i = 0; i < 4; i++)
    p.px((p.rand() * 16) | 0, (p.rand() * 16) | 0, [96, 70, 140]);
};

TILE_PAINTERS[T.GLOWSTONE] = p => {
  const g = [248, 212, 100];
  p.clusterFill([[196, 150, 62], sh(g, 0.85), g, [255, 238, 160]], 2);
};

function crackPainter(stage) {
  return p => {
    p.fill(0, 0, 0, 0);
    const cracks = 2 + stage * 2;
    for (let c = 0; c < cracks; c++) {
      let x = 8, y = 8;
      const len = 4 + stage * 3;
      const dx = p.rand() < 0.5 ? -1 : 1, dy = p.rand() < 0.5 ? -1 : 1;
      for (let k = 0; k < len; k++) {
        p.set(x, y, 20, 16, 12, 165);
        if (p.rand() < 0.6) x += dx; else y += dy;
        if (p.rand() < 0.25) y += p.rand() < 0.5 ? 1 : -1;
        if (x < 0 || y < 0 || x > 15 || y > 15) break;
      }
    }
  };
}
TILE_PAINTERS[T.CRACK1] = crackPainter(1);
TILE_PAINTERS[T.CRACK2] = crackPainter(2);
TILE_PAINTERS[T.CRACK3] = crackPainter(3);
TILE_PAINTERS[T.CRACK4] = crackPainter(4);

TILE_PAINTERS[T.BIRCH_SIDE] = p => {
  const w = [222, 220, 210];
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++)
    p.px(x, y, jitter(sh(w, 0.92 + p.rand() * 0.12), p.rand, 8));
  for (let i = 0; i < 7; i++) {
    const x = (p.rand() * 15) | 0, y = (p.rand() * 16) | 0;
    p.px(x, y, [42, 40, 36]); p.px(x + 1, y, [58, 54, 48]);
  }
};

TILE_PAINTERS[T.BIRCH_TOP] = p => {
  const b = [222, 220, 210], ring = [196, 176, 130];
  p.clusterFill([sh(b, 0.92), b], 3);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d < 6) p.px(x, y, jitter(Math.floor(d) % 2 === 0 ? ring : sh(ring, 0.85), p.rand, 10));
  }
};

TILE_PAINTERS[T.MOSSY] = p => {
  TILE_PAINTERS[T.COBBLE](p);
  const m = [92, 138, 62];
  for (let i = 0; i < 26; i++) {
    const x = (p.rand() * 16) | 0, y = (p.rand() * 16) | 0;
    p.px(x, y, jitter(m, p.rand, 16));
    if (p.rand() < 0.5) p.px(x + 1, y, jitter(sh(m, 0.85), p.rand, 12));
  }
};

function woolPainter(color) {
  return p => {
    p.clusterFill([sh(color, 0.88), sh(color, 0.96), color, sh(color, 1.06)], 2);
    for (let i = 0; i < 6; i++) {
      const x = (p.rand() * 14) | 0, y = (p.rand() * 16) | 0;
      p.px(x, y, sh(color, 0.8)); p.px(x + 1, y, sh(color, 0.8));
    }
  };
}
TILE_PAINTERS[T.WOOL_WHITE] = woolPainter([232, 232, 228]);
TILE_PAINTERS[T.WOOL_RED] = woolPainter([186, 52, 46]);
TILE_PAINTERS[T.WOOL_BLUE] = woolPainter([64, 82, 178]);

/* ---------- Atlas build ---------- */

function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W; canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(ATLAS_W, ATLAS_H);

  for (const key of Object.keys(TILE_PAINTERS)) {
    const idx = +key;
    const tx = idx % ATLAS_COLS, ty = (idx / ATLAS_COLS) | 0;
    TILE_PAINTERS[idx](makePainter(img.data, tx, ty, idx + 1));
  }
  ctx.putImageData(img, 0, 0);

  /* average color per block (for particles), from its side tile */
  const avg = [];
  for (const bl of BLOCKS) {
    if (!bl || !bl.tiles) { avg[bl ? bl.id : 0] = [255, 255, 255]; continue; }
    const tidx = bl.tiles[2];
    const tx = (tidx % ATLAS_COLS) * TILE, ty = ((tidx / ATLAS_COLS) | 0) * TILE;
    let r = 0, g = 0, b2 = 0, n = 0;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const i = ((ty + y) * ATLAS_W + tx + x) * 4;
      if (img.data[i + 3] < 40) continue;
      r += img.data[i]; g += img.data[i + 1]; b2 += img.data[i + 2]; n++;
    }
    n = n || 1;
    avg[bl.id] = [r / n | 0, g / n | 0, b2 / n | 0];
  }

  return { canvas, avgColor: avg };
}

/* uv rect for a tile with half-texel inset (prevents bleeding) */
function uvRect(tile) {
  const tx = tile % ATLAS_COLS, ty = (tile / ATLAS_COLS) | 0;
  const e = 0.5;
  return [
    (tx * TILE + e) / ATLAS_W, (ty * TILE + e) / ATLAS_H,
    (tx * TILE + TILE - e) / ATLAS_W, (ty * TILE + TILE - e) / ATLAS_H
  ];
}
