/* MiniCraft 3D — world.js
 * Infinite chunked voxel world: biomes, mountains, caves, ores, trees,
 * flowers, frozen lakes — plus block edits, raycasting and persistence.
 */
'use strict';

const CHUNK = 16;
const WORLD_H = 96;
const SEA = 32;

const BIOME = { PLAINS: 0, FOREST: 1, DESERT: 2, SNOW: 3, MOUNTAIN: 4 };

function chunkKey(cx, cz) { return cx + ',' + cz; }

class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.noise = makeNoise(this.seed);
    this.noiseB = makeNoise((this.seed ^ 0x5f356495) >>> 0);
    this.chunks = new Map();
    this.edits = new Map();       // "x,y,z" -> block id
    this.colCache = new Map();
  }

  /* ---------- terrain shape / biomes ---------- */

  terrainAt(x, z) {
    const key = x + ',' + z;
    let t = this.colCache.get(key);
    if (t) return t;

    const n = this.noise, nb = this.noiseB;
    const temp = nb.fbm2(x * 0.0035 + 500, z * 0.0035 + 500, 2);
    const moist = nb.fbm2(x * 0.004 - 733, z * 0.004 + 91, 2);

    const base = 30 + (n.fbm2(x * 0.012, z * 0.012, 4) - 0.5) * 24;
    const mRaw = n.fbm2(x * 0.0045 + 250, z * 0.0045 - 311, 3);
    const mount = Math.pow(Math.max(0, mRaw - 0.52) / 0.48, 1.6) * 50;
    let h = Math.floor(base + mount);
    h = clamp(h, 5, WORLD_H - 12);

    let biome;
    if (h > 58) biome = BIOME.MOUNTAIN;
    else if (temp < 0.38) biome = BIOME.SNOW;
    else if (temp > 0.62 && moist < 0.45) biome = BIOME.DESERT;
    else if (moist > 0.54) biome = BIOME.FOREST;
    else biome = BIOME.PLAINS;

    t = { h, biome };
    if (this.colCache.size > 40000) this.colCache.clear();
    this.colCache.set(key, t);
    return t;
  }

  /* deterministic decoration decisions per column */
  treeAt(x, z) {
    const t = this.terrainAt(x, z);
    if (t.h <= SEA) return null;
    const r = this.noise.hash2(x * 3 + 11, z * 3 - 7);
    switch (t.biome) {
      case BIOME.FOREST:
        if (r < 0.022) return { type: 'oak', h: t.h };
        if (r < 0.030) return { type: 'birch', h: t.h };
        break;
      case BIOME.PLAINS:
        if (r < 0.004) return { type: 'oak', h: t.h };
        break;
      case BIOME.SNOW:
        if (r < 0.012) return { type: 'pine', h: t.h };
        break;
      case BIOME.DESERT:
        if (r < 0.008) return { type: 'cactus', h: t.h };
        break;
    }
    return null;
  }

  /* ---------- chunk generation ---------- */

  genChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    if (this.chunks.has(key)) return this.chunks.get(key);

    const blocks = new Uint8Array(CHUNK * CHUNK * WORLD_H);
    const n = this.noise;
    const idx = (lx, y, lz) => (y * CHUNK + lz) * CHUNK + lx;

    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const wx = cx * CHUNK + lx, wz = cz * CHUNK + lz;
        const t = this.terrainAt(wx, wz);
        const h = t.h, biome = t.biome;

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0 || (y === 1 && n.hash3(wx, y, wz) < 0.5)) {
            id = B.BEDROCK;
          } else if (y === h) {
            if (biome === BIOME.DESERT) id = B.SAND;
            else if (biome === BIOME.MOUNTAIN) id = h > 66 ? B.SNOW_BLOCK : B.STONE;
            else if (biome === BIOME.SNOW) id = h <= SEA ? B.DIRT : B.SNOWY_GRASS;
            else if (h <= SEA + 1) id = B.SAND;
            else id = B.GRASS;
          } else if (y > h - 4) {
            if (biome === BIOME.DESERT) id = B.SAND;
            else if (biome === BIOME.MOUNTAIN) id = B.STONE;
            else id = B.DIRT;
          } else if (biome === BIOME.DESERT && y > h - 8) {
            id = B.SANDSTONE;
          } else {
            id = B.STONE;
            // ores by depth
            const r = n.hash3(wx, y, wz);
            if (y < 46 && r < 0.010) id = B.COAL_ORE;
            else if (y < 34 && r > 0.990 && r < 0.997) id = B.IRON_ORE;
            else if (y < 20 && r > 0.9970 && r < 0.9985) id = B.GOLD_ORE;
            else if (y < 24 && r > 0.9985 && r < 0.9993) id = B.LAPIS_ORE;
            else if (y < 14 && r > 0.9993) id = B.DIAMOND_ORE;
            else if (r > 0.97 && r < 0.976) id = B.GRAVEL;
            else if (r > 0.976 && r < 0.980) id = B.DIRT;
          }
          blocks[idx(lx, y, lz)] = id;
        }

        // caves (leave a crust near the surface so lakes don't drain)
        for (let y = 3; y < h - 2; y++) {
          const c = n.value3(wx * 0.075, y * 0.11, wz * 0.075);
          if (c > 0.74) blocks[idx(lx, y, lz)] = B.AIR;
        }

        // water / ice
        if (h < SEA) {
          for (let y = h + 1; y <= SEA; y++) {
            blocks[idx(lx, y, lz)] =
              (y === SEA && biome === BIOME.SNOW) ? B.ICE : B.WATER;
          }
        }

        // surface decorations (single-column)
        if (h > SEA && h + 1 < WORLD_H) {
          const top = blocks[idx(lx, h, lz)];
          const r = n.hash2(wx * 7 - 13, wz * 7 + 17);
          if (top === B.GRASS) {
            if (r < 0.05) blocks[idx(lx, h + 1, lz)] = B.TALL_GRASS;
            else if (r < 0.062) blocks[idx(lx, h + 1, lz)] = B.FLOWER_YELLOW;
            else if (r < 0.072) blocks[idx(lx, h + 1, lz)] = B.FLOWER_RED;
            else if (r > 0.9985 && biome === BIOME.PLAINS) blocks[idx(lx, h + 1, lz)] = B.PUMPKIN;
          }
        }
      }
    }

    // trees — scan a border margin so canopies spill across chunk edges
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (let wz = z0 - 3; wz < z0 + CHUNK + 3; wz++) {
      for (let wx = x0 - 3; wx < x0 + CHUNK + 3; wx++) {
        const tree = this.treeAt(wx, wz);
        if (tree) this.stampTree(blocks, cx, cz, wx, wz, tree);
      }
    }

    const chunk = {
      cx, cz, blocks,
      tops: new Uint8Array(CHUNK * CHUNK),
      dirty: true,
      glOpaque: null, glCutout: null, glWater: null
    };
    this.chunks.set(key, chunk);

    // apply saved edits that fall inside this chunk
    for (const [k, id] of this.edits) {
      const [ex, ey, ez] = k.split(',').map(Number);
      if ((ex >> 4) === cx && (ez >> 4) === cz && ey >= 0 && ey < WORLD_H) {
        blocks[idx(ex & 15, ey, ez & 15)] = id;
      }
    }

    this.recomputeTops(chunk);

    // neighbours may have culled faces against "not generated yet" — refresh
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nc = this.chunks.get(chunkKey(cx + dx, cz + dz));
      if (nc) nc.dirty = true;
    }
    return chunk;
  }

  stampTree(blocks, cx, cz, wx, wz, tree) {
    const n = this.noise;
    const setL = (x, y, z, id, soft) => {
      const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
      if (lx < 0 || lz < 0 || lx >= CHUNK || lz >= CHUNK || y < 0 || y >= WORLD_H) return;
      const i = (y * CHUNK + lz) * CHUNK + lx;
      const cur = blocks[i];
      if (soft && cur !== B.AIR) return;                 // leaves only fill air
      if (!soft && cur !== B.AIR && cur !== B.LEAVES &&
          BLOCKS[cur] && BLOCKS[cur].cross === false && cur !== B.TALL_GRASS) {
        if (cur !== B.GRASS || y !== tree.h) return;     // trunk may replace ground top? no
      }
      blocks[i] = id;
    };
    const h = tree.h;

    if (tree.type === 'cactus') {
      const ch = 2 + ((n.hash2(wx, wz) * 2) | 0);
      for (let y = 1; y <= ch; y++) setL(wx, h + y, wz, B.CACTUS, true);
      return;
    }

    const trunkH = tree.type === 'pine'
      ? 6 + ((n.hash2(wx + 3, wz) * 3) | 0)
      : 4 + ((n.hash2(wx + 3, wz) * 3) | 0);
    const logId = tree.type === 'birch' ? B.BIRCH_LOG : B.LOG;

    if (tree.type === 'pine') {
      // conical canopy
      for (let layer = 0; layer < 4; layer++) {
        const y = h + trunkH - layer;
        const rad = layer === 0 ? 0 : Math.min(2, ((layer + 1) / 2) | 0);
        for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) === rad && Math.abs(dz) === rad && rad > 1) continue;
          setL(wx + dx, y, wz + dz, B.LEAVES, true);
        }
      }
      setL(wx, h + trunkH + 1, wz, B.LEAVES, true);
    } else {
      // round oak/birch canopy
      for (let dy = trunkH - 2; dy <= trunkH + 1; dy++) {
        const rad = dy >= trunkH ? 1 : 2;
        for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) === rad && Math.abs(dz) === rad &&
              n.hash3(wx + dx, h + dy, wz + dz) < 0.6) continue;
          setL(wx + dx, h + dy, wz + dz, B.LEAVES, true);
        }
      }
    }
    for (let y = 1; y <= trunkH; y++) setL(wx, h + y, wz, logId, false);
  }

  recomputeTops(chunk) {
    for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
      let top = 0;
      for (let y = WORLD_H - 1; y >= 0; y--) {
        const id = chunk.blocks[(y * CHUNK + lz) * CHUNK + lx];
        const d = BLOCKS[id];
        if (id !== B.AIR && d && (d.opaque || d.cutout) && !d.cross) { top = y; break; }
      }
      chunk.tops[lz * CHUNK + lx] = top;
    }
  }

  recomputeTopColumn(chunk, lx, lz) {
    let top = 0;
    for (let y = WORLD_H - 1; y >= 0; y--) {
      const id = chunk.blocks[(y * CHUNK + lz) * CHUNK + lx];
      const d = BLOCKS[id];
      if (id !== B.AIR && d && (d.opaque || d.cutout) && !d.cross) { top = y; break; }
    }
    chunk.tops[lz * CHUNK + lx] = top;
  }

  /* ---------- block access ---------- */

  getBlock(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= WORLD_H) return B.AIR;
    const cx = x >> 4, cz = z >> 4;
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return B.STONE; // ungenerated: treat as solid to cull border faces
    return chunk.blocks[(y * CHUNK + (z & 15)) * CHUNK + (x & 15)];
  }

  /* sky exposure factor for the cell at (x,y,z) — 1 in open air, dark deep down */
  skyAt(x, y, z) {
    const chunk = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!chunk) return 1;
    const top = chunk.tops[(z & 15) * CHUNK + (x & 15)];
    const d = top - y;
    if (d <= 0) return 1;
    return Math.max(0.28, 1 - d * 0.09);
  }

  setBlock(x, y, z, id, silentEdit) {
    if (y < 1 || y >= WORLD_H) return false;
    const cx = x >> 4, cz = z >> 4;
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return false;
    const lx = x & 15, lz = z & 15;
    chunk.blocks[(y * CHUNK + lz) * CHUNK + lx] = id;
    this.recomputeTopColumn(chunk, lx, lz);
    if (!silentEdit) this.edits.set(x + ',' + y + ',' + z, id);
    chunk.dirty = true;
    // border edits affect neighbour meshes (incl. AO diagonals)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      if ((lx === 0 && dx === -1) || (lx === 15 && dx === 1) ||
          (lz === 0 && dz === -1) || (lz === 15 && dz === 1) ||
          (dx === 0 && dz === 0)) {
        const nc = this.chunks.get(chunkKey(cx + dx, cz + dz));
        if (nc) nc.dirty = true;
      }
    }
    return true;
  }

  isSolid(x, y, z) {
    const d = BLOCKS[this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))];
    return d ? d.solid : false;
  }

  isWater(x, y, z) {
    return this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === B.WATER;
  }

  /* ---------- raycast (Amanatides & Woo voxel traversal) ---------- */

  raycast(px, py, pz, dx, dy, dz, maxDist) {
    let x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? (x + 1 - px) : (px - x)) * tDeltaX : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? (y + 1 - py) : (py - y)) * tDeltaY : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? (z + 1 - pz) : (pz - z)) * tDeltaZ : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;

    for (let i = 0; i < 256; i++) {
      const id = this.getBlock(x, y, z);
      const d = BLOCKS[id];
      if (id !== B.AIR && d && !d.liquid) {
        return { x, y, z, id, nx, ny, nz, dist: t };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDist) return null;
    }
    return null;
  }

  /* find a safe spawn point near origin: spiral outwards until dry land */
  findSpawn() {
    for (let ring = 0; ring < 48; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const x = dx * 8, z = dz * 8;
          const t = this.terrainAt(x, z);
          if (t.h <= SEA + 1 || t.h >= 58) continue;
          // keep clear of tree canopies
          let clear = true;
          for (let tz = -2; tz <= 2 && clear; tz++) {
            for (let tx = -2; tx <= 2; tx++) {
              if (this.treeAt(x + tx, z + tz)) { clear = false; break; }
            }
          }
          if (clear) return { x: x + 0.5, y: t.h + 2.2, z: z + 0.5 };
        }
      }
    }
    return { x: 0.5, y: 70, z: 0.5 };
  }

  /* ---------- persistence ---------- */

  storageKey() { return 'mc3d.world.' + this.seed; }

  save(player, timeOfDay) {
    try {
      const data = {
        seed: this.seed,
        time: timeOfDay,
        player,
        edits: Array.from(this.edits.entries()),
        savedAt: Date.now()
      };
      localStorage.setItem(this.storageKey(), JSON.stringify(data));
      localStorage.setItem('mc3d.lastSeed', String(this.seed));
      return true;
    } catch (e) {
      return false;
    }
  }

  static load(seed) {
    try {
      const raw = localStorage.getItem('mc3d.world.' + seed);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }

  applySave(data) {
    if (data && Array.isArray(data.edits)) {
      for (const [k, id] of data.edits) this.edits.set(k, id);
    }
  }
}
