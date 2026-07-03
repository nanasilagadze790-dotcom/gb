/* MiniCraft 3D — game.js
 * Player physics, touch + desktop controls, HUD, day/night cycle,
 * chunk streaming, breaking/placing, TNT, sounds, saving.
 */
'use strict';

/* ================= Sound ================= */
const Sound = {
  ctx: null, enabled: true,
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { this.ctx = null; }
  },
  noiseBurst(freq, dur, vol) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filt); filt.connect(g); g.connect(ctx.destination);
    src.start();
  },
  tone(freq, dur, vol, type) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur);
  },
  matOf(id) {
    switch (id) {
      case B.STONE: case B.COBBLE: case B.BRICK: case B.SANDSTONE:
      case B.COAL_ORE: case B.IRON_ORE: case B.GOLD_ORE: case B.DIAMOND_ORE:
      case B.LAPIS_ORE: case B.OBSIDIAN: case B.MOSSY_COBBLE: case B.GLOWSTONE:
        return 'stone';
      case B.LOG: case B.PLANKS: case B.BOOKSHELF: case B.BIRCH_LOG:
      case B.PUMPKIN: case B.JACK:
        return 'wood';
      case B.GLASS: case B.ICE: return 'glass';
      case B.LEAVES: case B.TALL_GRASS: case B.FLOWER_RED: case B.FLOWER_YELLOW:
      case B.CACTUS: case B.WOOL_WHITE: case B.WOOL_RED: case B.WOOL_BLUE:
        return 'grass';
      default: return 'soft';
    }
  },
  dig(id) {
    switch (this.matOf(id)) {
      case 'stone': this.noiseBurst(420, 0.12, 0.5); break;
      case 'wood': this.noiseBurst(750, 0.1, 0.45); break;
      case 'glass': this.noiseBurst(2600, 0.14, 0.4); this.tone(1900, 0.08, 0.12, 'triangle'); break;
      case 'grass': this.noiseBurst(1300, 0.08, 0.3); break;
      default: this.noiseBurst(900, 0.1, 0.4);
    }
  },
  breakDone(id) {
    this.dig(id);
    this.tone(this.matOf(id) === 'stone' ? 160 : 300, 0.09, 0.2, 'triangle');
  },
  place(id) { this.noiseBurst(650, 0.06, 0.3); this.tone(500, 0.05, 0.15, 'triangle'); },
  boom() {
    this.noiseBurst(120, 0.7, 0.9);
    this.tone(60, 0.5, 0.5, 'sawtooth');
  }
};

/* ================= Game ================= */
const DAY_LEN = 600; // seconds per full day

const Game = {
  world: null, renderer: null, atlas: null,
  running: false, paused: false,
  player: null,
  timeOfDay: 0.35,
  particles: [],
  breaking: null,
  hotbar: [B.GRASS, B.DIRT, B.STONE, B.PLANKS, B.LOG, B.GLASS, B.BRICK, B.GLOWSTONE],
  slot: 0,
  settings: { renderDist: 4, sens: 1.0, sound: true, fov: 75 },
  offsets: [],
  lastSave: 0,
  fps: 0, frames: 0, fpsT: 0,
  cloudOffset: 0
};

function $(id) { return document.getElementById(id); }

/* ---------- settings persistence ---------- */
function loadSettings() {
  try {
    const raw = localStorage.getItem('mc3d.settings');
    if (raw) Object.assign(Game.settings, JSON.parse(raw));
  } catch (e) { /* ignore */ }
  Sound.enabled = Game.settings.sound;
}
function saveSettings() {
  try { localStorage.setItem('mc3d.settings', JSON.stringify(Game.settings)); } catch (e) {}
}

function buildOffsets() {
  const R = Game.settings.renderDist;
  const list = [];
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    list.push({ dx, dz, d: dx * dx + dz * dz });
  }
  list.sort((a, b) => a.d - b.d);
  Game.offsets = list;
}

/* ---------- world lifecycle ---------- */

async function startWorld(seed, saveData) {
  const world = new World(seed);
  Game.world = world;
  Game.timeOfDay = 0.35;
  Game.particles = [];
  Game.breaking = null;

  if (saveData) {
    world.applySave(saveData);
    if (typeof saveData.time === 'number') Game.timeOfDay = saveData.time;
    if (Array.isArray(saveData.hotbar)) Game.hotbar = saveData.hotbar;
  }

  Game.renderer.buildClouds(seed);
  buildOffsets();

  const spawn = (saveData && saveData.player) ? saveData.player : null;
  const sp = spawn || world.findSpawn();
  Game.player = {
    x: sp.x, y: sp.y, z: sp.z,
    vx: 0, vy: 0, vz: 0,
    yaw: spawn ? (spawn.yaw || 0) : 0,
    pitch: spawn ? (spawn.pitch || 0) : 0,
    fly: spawn ? !!spawn.fly : false,
    onGround: false, inWater: false
  };

  // initial generation with progress bar
  $('loading').style.display = 'flex';
  const pcx = Math.floor(Game.player.x) >> 4, pcz = Math.floor(Game.player.z) >> 4;
  const total = Game.offsets.length;
  let done = 0;
  for (const o of Game.offsets) {
    world.genChunk(pcx + o.dx, pcz + o.dz);
    done++;
    if (done % 4 === 0) {
      $('loadBar').style.width = (done / total * 55) + '%';
      $('loadText').textContent = 'მიწის გენერაცია… ' + Math.round(done / total * 100) + '%';
      await nextFrame();
    }
  }
  // initial meshing
  done = 0;
  for (const o of Game.offsets) {
    const ch = world.chunks.get(chunkKey(pcx + o.dx, pcz + o.dz));
    if (ch && ch.dirty) Game.renderer.meshChunk(world, ch);
    done++;
    if (done % 2 === 0) {
      $('loadBar').style.width = (55 + done / total * 45) + '%';
      $('loadText').textContent = 'სამყაროს აწყობა… ' + Math.round(done / total * 100) + '%';
      await nextFrame();
    }
  }

  $('loading').style.display = 'none';
  $('hud').style.display = 'block';
  $('menuStart').style.display = 'none';
  $('menuPause').style.display = 'none';
  Game.running = true;
  Game.paused = false;
  updateHotbarUI();
}

function nextFrame() { return new Promise(r => requestAnimationFrame(r)); }

function saveGame() {
  if (!Game.world || !Game.player) return;
  const p = Game.player;
  const ok = Game.world.save(
    { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fly: p.fly },
    Game.timeOfDay);
  const data = Game.world.storageKey();
  try {
    const raw = JSON.parse(localStorage.getItem(data));
    raw.hotbar = Game.hotbar;
    localStorage.setItem(data, JSON.stringify(raw));
  } catch (e) { /* ignore */ }
  return ok;
}

function exitToMenu() {
  saveGame();
  Game.running = false;
  Game.paused = false;
  // free all chunk GL memory
  for (const ch of Game.world.chunks.values()) Game.renderer.freeChunk(ch);
  Game.world = null;
  $('hud').style.display = 'none';
  $('menuPause').style.display = 'none';
  refreshContinueButton();
  $('menuStart').style.display = 'flex';
}

/* ---------- chunk streaming ---------- */

function streamChunks() {
  const world = Game.world;
  const p = Game.player;
  const pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4;
  const R = Game.settings.renderDist;

  let genBudget = 1, meshBudget = 2;
  for (const o of Game.offsets) {
    const cx = pcx + o.dx, cz = pcz + o.dz;
    const key = chunkKey(cx, cz);
    let ch = world.chunks.get(key);
    if (!ch) {
      if (genBudget <= 0) continue;
      ch = world.genChunk(cx, cz);
      genBudget--;
    }
    if (ch.dirty && meshBudget > 0) {
      Game.renderer.meshChunk(world, ch);
      meshBudget--;
    }
    if (genBudget <= 0 && meshBudget <= 0) break;
  }

  // unload far chunks
  if ((Game.frames & 31) === 0) {
    for (const [key, ch] of world.chunks) {
      if (Math.abs(ch.cx - pcx) > R + 2 || Math.abs(ch.cz - pcz) > R + 2) {
        Game.renderer.freeChunk(ch);
        world.chunks.delete(key);
      }
    }
  }
}

function visibleChunks() {
  const world = Game.world;
  const p = Game.player;
  const pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4;
  const R = Game.settings.renderDist;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const list = [];
  for (const o of Game.offsets) {
    const ch = world.chunks.get(chunkKey(pcx + o.dx, pcz + o.dz));
    if (!ch) continue;
    if (o.d > 2) {
      // rough view-direction cull for distant chunks
      const cxw = (ch.cx * 16 + 8) - p.x, czw = (ch.cz * 16 + 8) - p.z;
      if (cxw * fx + czw * fz < -18) continue;
    }
    list.push(ch);
  }
  return list;
}

/* ---------- physics ---------- */

const P_W = 0.30, P_H = 1.8, EYE = 1.62;

function collides(world, x, y, z) {
  const x0 = Math.floor(x - P_W), x1 = Math.floor(x + P_W);
  const y0 = Math.floor(y), y1 = Math.floor(y + P_H);
  const z0 = Math.floor(z - P_W), z1 = Math.floor(z + P_W);
  for (let by = y0; by <= y1; by++)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++) {
        const d = BLOCKS[world.getBlock(bx, by, bz)];
        if (d && d.solid) return true;
      }
  return false;
}

function updatePlayer(dt) {
  const p = Game.player, world = Game.world;
  const inWaterBody = world.isWater(p.x, p.y + 0.5, p.z);
  const inWaterEye = world.isWater(p.x, p.y + EYE, p.z);
  p.inWater = inWaterBody;

  // input direction
  const mx = Input.moveX, mz = Input.moveZ;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  // forward = (-sin yaw, -cos yaw)
  let ax = (-sy * mz + cy * mx);
  let az = (-cy * mz - sy * mx);

  const speed = p.fly ? 9 : (inWaterBody ? 2.6 : 4.4);
  const accel = p.fly ? 40 : (p.onGround ? 60 : 18);

  p.vx += ax * accel * dt;
  p.vz += az * accel * dt;
  const hv = Math.hypot(p.vx, p.vz);
  if (hv > speed) { p.vx *= speed / hv; p.vz *= speed / hv; }
  // friction
  const fr = p.fly ? Math.pow(0.02, dt) : (p.onGround ? Math.pow(0.0005, dt) : Math.pow(0.2, dt));
  if (mx === 0 && mz === 0) { p.vx *= fr; p.vz *= fr; }

  if (p.fly) {
    const vy = (Input.jump ? 1 : 0) + (Input.down ? -1 : 0);
    p.vy = vy * 8;
  } else if (inWaterBody) {
    p.vy -= 10 * dt;
    p.vy *= Math.pow(0.35, dt);
    if (Input.jump) p.vy = Math.min(p.vy + 30 * dt, 3.4);
  } else {
    p.vy -= 26 * dt;
    if (p.vy < -50) p.vy = -50;
    if (Input.jump && p.onGround) {
      p.vy = 8.2;
      p.onGround = false;
    }
  }

  // axis-separated movement
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy), Math.abs(p.vz)) * dt / 0.25));
  const sdt = dt / steps;
  for (let s = 0; s < steps; s++) {
    let nx = p.x + p.vx * sdt;
    if (!collides(world, nx, p.y, p.z)) p.x = nx; else p.vx = 0;
    let nz = p.z + p.vz * sdt;
    if (!collides(world, p.x, p.y, nz)) p.z = nz; else p.vz = 0;
    let ny = p.y + p.vy * sdt;
    if (!collides(world, p.x, ny, p.z)) {
      p.y = ny;
      p.onGround = false;
    } else {
      if (p.vy < 0) p.onGround = true;
      p.vy = 0;
    }
  }

  if (p.y < -12) {
    const sp = world.findSpawn();
    p.x = sp.x; p.y = sp.y; p.z = sp.z; p.vy = 0;
  }

  return inWaterEye;
}

/* ---------- breaking / placing ---------- */

function rayFromCamera() {
  const p = Game.player;
  const cp = Math.cos(p.pitch), spt = Math.sin(p.pitch);
  const dx = -Math.sin(p.yaw) * cp;
  const dy = spt;
  const dz = -Math.cos(p.yaw) * cp;
  return Game.world.raycast(p.x, p.y + EYE, p.z, dx, dy, dz, 6.5);
}

function spawnBlockParticles(x, y, z, id, count) {
  const col = Game.atlas.avgColor[id] || [200, 200, 200];
  for (let i = 0; i < count; i++) {
    Game.particles.push({
      x: x + 0.2 + Math.random() * 0.6,
      y: y + 0.2 + Math.random() * 0.6,
      z: z + 0.2 + Math.random() * 0.6,
      vx: (Math.random() - 0.5) * 3.4,
      vy: Math.random() * 4 + 1,
      vz: (Math.random() - 0.5) * 3.4,
      r: col[0] / 255 * (0.7 + Math.random() * 0.4),
      g: col[1] / 255 * (0.7 + Math.random() * 0.4),
      b: col[2] / 255 * (0.7 + Math.random() * 0.4),
      size: 0.09 + Math.random() * 0.1, // world units
      life: 0.5 + Math.random() * 0.5
    });
  }
}

function explodeTNT(x, y, z) {
  const world = Game.world;
  const R = 3.2;
  for (let by = Math.floor(y - R); by <= Math.floor(y + R); by++)
    for (let bz = Math.floor(z - R); bz <= Math.floor(z + R); bz++)
      for (let bx = Math.floor(x - R); bx <= Math.floor(x + R); bx++) {
        const d = Math.hypot(bx - x, by - y, bz - z);
        if (d > R) continue;
        const id = world.getBlock(bx, by, bz);
        if (id === B.AIR || id === B.BEDROCK || id === B.WATER) continue;
        if (id === B.TNT && (bx !== Math.floor(x) || by !== Math.floor(y) || bz !== Math.floor(z))) {
          world.setBlock(bx, by, bz, B.AIR);
          explodeTNT(bx + 0.5, by + 0.5, bz + 0.5); // chain reaction
          continue;
        }
        world.setBlock(bx, by, bz, B.AIR);
        if (Math.random() < 0.25) spawnBlockParticles(bx, by, bz, id, 2);
      }
  spawnBlockParticles(Math.floor(x), Math.floor(y), Math.floor(z), B.TNT, 20);
  Sound.boom();
  // knockback
  const p = Game.player;
  const dx = p.x - x, dy = (p.y + 1) - y, dz = p.z - z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 7) {
    const k = (7 - dist) * 1.6;
    p.vx += dx / dist * k; p.vy += dy / dist * k * 0.7 + 2; p.vz += dz / dist * k;
  }
}

function updateBreaking(dt) {
  if (!Input.holdBreak) { Game.breaking = null; return; }
  const hit = rayFromCamera();
  if (!hit) { Game.breaking = null; return; }
  const def = BLOCKS[hit.id];
  if (!def || def.hard < 0) { Game.breaking = null; return; }

  const br = Game.breaking;
  if (!br || br.x !== hit.x || br.y !== hit.y || br.z !== hit.z) {
    Game.breaking = { x: hit.x, y: hit.y, z: hit.z, id: hit.id, t: 0, snd: 0 };
    return;
  }
  br.t += dt;
  br.snd += dt;
  if (br.snd > 0.22) { Sound.dig(hit.id); br.snd = 0; }
  if (br.t >= Math.max(0.12, def.hard * 0.55)) {
    if (hit.id === B.TNT) {
      Game.world.setBlock(hit.x, hit.y, hit.z, B.AIR);
      explodeTNT(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      Game.world.setBlock(hit.x, hit.y, hit.z, B.AIR);
      spawnBlockParticles(hit.x, hit.y, hit.z, hit.id, 14);
      Sound.breakDone(hit.id);
    }
    Game.breaking = null;
    if (navigator.vibrate) navigator.vibrate(18);
  }
}

function placeBlock() {
  const hit = rayFromCamera();
  if (!hit) return;
  const id = Game.hotbar[Game.slot];
  if (!id) return;
  const hitDef = BLOCKS[hit.id];

  let tx, ty, tz;
  if (hitDef.cross) {
    // replace plants directly
    tx = hit.x; ty = hit.y; tz = hit.z;
  } else {
    tx = hit.x + hit.nx; ty = hit.y + hit.ny; tz = hit.z + hit.nz;
  }
  const cur = Game.world.getBlock(tx, ty, tz);
  const curDef = BLOCKS[cur];
  if (cur !== B.AIR && cur !== B.WATER && !(curDef && curDef.cross)) return;

  // don't place inside the player
  const p = Game.player;
  const def = BLOCKS[id];
  if (def.solid) {
    if (tx + 1 > p.x - P_W && tx < p.x + P_W &&
        tz + 1 > p.z - P_W && tz < p.z + P_W &&
        ty + 1 > p.y && ty < p.y + P_H) return;
  }
  if (Game.world.setBlock(tx, ty, tz, id)) {
    Sound.place(id);
    if (navigator.vibrate) navigator.vibrate(10);
  }
}

/* ================= Input ================= */

const Input = {
  moveX: 0, moveZ: 0,
  jump: false, down: false,
  holdBreak: false,
  joyTouch: null, lookTouch: null,
  joyCX: 0, joyCY: 0,
  lookMoved: 0, lookStart: 0,
  lastJumpTap: 0,
  keys: {}
};

function setupInput() {
  const canvas = $('gl');

  const touchOpts = { passive: false };

  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    Sound.init();
    if (!Game.running || Game.paused) return;
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.42 && Input.joyTouch === null) {
        Input.joyTouch = t.identifier;
        Input.joyCX = t.clientX; Input.joyCY = t.clientY;
        const base = $('joyBase');
        base.style.display = 'block';
        base.style.left = (t.clientX - 60) + 'px';
        base.style.top = (t.clientY - 60) + 'px';
        moveKnob(0, 0);
      } else if (Input.lookTouch === null) {
        Input.lookTouch = t.identifier;
        Input.lookX = t.clientX; Input.lookY = t.clientY;
        Input.lookMoved = 0;
        Input.lookStart = performance.now();
        Input.breakTimer = setTimeout(() => {
          if (Input.lookTouch !== null && Input.lookMoved < 20) {
            Input.holdBreak = true;
          }
        }, 220);
      }
    }
  }, touchOpts);

  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === Input.joyTouch) {
        let dx = t.clientX - Input.joyCX, dy = t.clientY - Input.joyCY;
        const len = Math.hypot(dx, dy);
        const max = 52;
        if (len > max) { dx *= max / len; dy *= max / len; }
        moveKnob(dx, dy);
        Input.moveX = dx / max;
        Input.moveZ = -dy / max;
      } else if (t.identifier === Input.lookTouch) {
        const dx = t.clientX - Input.lookX, dy = t.clientY - Input.lookY;
        Input.lookX = t.clientX; Input.lookY = t.clientY;
        Input.lookMoved += Math.abs(dx) + Math.abs(dy);
        const p = Game.player;
        if (p) {
          const s = 0.0048 * Game.settings.sens;
          p.yaw -= dx * s;
          p.pitch -= dy * s;
          p.pitch = clamp(p.pitch, -1.55, 1.55);
        }
      }
    }
  }, touchOpts);

  const endTouch = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === Input.joyTouch) {
        Input.joyTouch = null;
        Input.moveX = 0; Input.moveZ = 0;
        $('joyBase').style.display = 'none';
      } else if (t.identifier === Input.lookTouch) {
        clearTimeout(Input.breakTimer);
        const dur = performance.now() - Input.lookStart;
        if (!Input.holdBreak && dur < 260 && Input.lookMoved < 18 && Game.running && !Game.paused) {
          placeBlock();
        }
        Input.lookTouch = null;
        Input.holdBreak = false;
      }
    }
  };
  canvas.addEventListener('touchend', endTouch, touchOpts);
  canvas.addEventListener('touchcancel', endTouch, touchOpts);

  // jump button
  const btnJump = $('btnJump');
  btnJump.addEventListener('touchstart', e => {
    e.preventDefault();
    Sound.init();
    const now = performance.now();
    if (now - Input.lastJumpTap < 280) {
      Game.player.fly = !Game.player.fly;
      Game.player.vy = 0;
      $('btnDown').style.display = Game.player.fly ? 'flex' : 'none';
      btnJump.classList.toggle('flyOn', Game.player.fly);
    }
    Input.lastJumpTap = now;
    Input.jump = true;
  }, touchOpts);
  btnJump.addEventListener('touchend', e => { e.preventDefault(); Input.jump = false; }, touchOpts);
  btnJump.addEventListener('touchcancel', e => { Input.jump = false; }, touchOpts);

  const btnDown = $('btnDown');
  btnDown.addEventListener('touchstart', e => { e.preventDefault(); Input.down = true; }, touchOpts);
  btnDown.addEventListener('touchend', e => { e.preventDefault(); Input.down = false; }, touchOpts);
  btnDown.addEventListener('touchcancel', e => { Input.down = false; }, touchOpts);

  /* ----- desktop fallback (testing on PC) ----- */
  canvas.addEventListener('click', () => {
    if (Game.running && !Game.paused && !('ontouchstart' in window)) {
      canvas.requestPointerLock && canvas.requestPointerLock();
    }
  });
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas && Game.player) {
      const s = 0.0032 * Game.settings.sens;
      Game.player.yaw -= e.movementX * s;
      Game.player.pitch = clamp(Game.player.pitch - e.movementY * s, -1.55, 1.55);
    }
  });
  canvas.addEventListener('mousedown', e => {
    if (document.pointerLockElement !== canvas) return;
    if (e.button === 0) Input.holdBreak = true;
    if (e.button === 2) placeBlock();
  });
  document.addEventListener('mouseup', e => {
    if (e.button === 0) Input.holdBreak = false;
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('keydown', e => {
    Input.keys[e.code] = true;
    if (e.code === 'Space') {
      const now = performance.now();
      if (now - Input.lastJumpTap < 280 && Game.player) {
        Game.player.fly = !Game.player.fly;
        $('btnDown').style.display = Game.player.fly ? 'flex' : 'none';
      }
      Input.lastJumpTap = now;
      e.preventDefault();
    }
    if (e.code.startsWith('Digit')) {
      const n = +e.code.slice(5) - 1;
      if (n >= 0 && n < Game.hotbar.length) { Game.slot = n; updateHotbarUI(); }
    }
    if (e.code === 'Escape' && Game.running) togglePause(true);
    updateKeyMove();
  });
  document.addEventListener('keyup', e => { Input.keys[e.code] = false; updateKeyMove(); });

  function updateKeyMove() {
    const k = Input.keys;
    Input.moveZ = (k['KeyW'] ? 1 : 0) + (k['KeyS'] ? -1 : 0);
    Input.moveX = (k['KeyD'] ? 1 : 0) + (k['KeyA'] ? -1 : 0);
    Input.jump = !!k['Space'];
    Input.down = !!k['ShiftLeft'];
  }

  window.addEventListener('resize', () => {
    Game.renderer && Game.renderer.resize(Math.min(window.devicePixelRatio || 1, 2));
  });
}

function moveKnob(dx, dy) {
  const knob = $('joyKnob');
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}

/* ================= HUD / UI ================= */

function blockIcon(id, size) {
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const def = BLOCKS[id];
  if (!def || !def.tiles) return cv;
  const tile = def.cross ? def.tiles[2] : def.tiles[2];
  const tx = (tile % ATLAS_COLS) * TILE, ty = ((tile / ATLAS_COLS) | 0) * TILE;
  if (def.cross) {
    ctx.drawImage(Game.atlas.canvas, tx, ty, TILE, TILE, 0, 0, size, size);
  } else {
    // fake-3D isometric-ish icon: top + two sides
    const topTile = def.tiles[0];
    const ttx = (topTile % ATLAS_COLS) * TILE, tty = ((topTile / ATLAS_COLS) | 0) * TILE;
    const s = size;
    // side (left, darker)
    ctx.save();
    ctx.transform(1, 0.5, 0, 1, 0, 0);
    ctx.drawImage(Game.atlas.canvas, tx, ty, TILE, TILE, s * 0.04, s * 0.26, s * 0.46, s * 0.5);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.35; ctx.fillStyle = '#000';
    ctx.transform(1, 0.5, 0, 1, 0, 0);
    ctx.fillRect(s * 0.04, s * 0.26, s * 0.46, s * 0.5);
    ctx.restore();
    // side (right)
    ctx.save();
    ctx.transform(1, -0.5, 0, 1, 0, 0);
    ctx.drawImage(Game.atlas.canvas, tx, ty, TILE, TILE, s * 0.5, s * 0.75, s * 0.46, s * 0.5);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.18; ctx.fillStyle = '#000';
    ctx.transform(1, -0.5, 0, 1, 0, 0);
    ctx.fillRect(s * 0.5, s * 0.75, s * 0.46, s * 0.5);
    ctx.restore();
    // top
    ctx.save();
    ctx.translate(s * 0.5, s * 0.02);
    ctx.transform(1, 0.5, -1, 0.5, 0, 0);
    ctx.drawImage(Game.atlas.canvas, ttx, tty, TILE, TILE, -s * 0.23, 0, s * 0.47, s * 0.47);
    ctx.restore();
  }
  return cv;
}

function updateHotbarUI() {
  const bar = $('hotbar');
  bar.innerHTML = '';
  Game.hotbar.forEach((id, i) => {
    const cell = document.createElement('div');
    cell.className = 'slot' + (i === Game.slot ? ' sel' : '');
    cell.appendChild(blockIcon(id, 44));
    cell.addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation();
      if (Game.slot === i) openPalette();
      else { Game.slot = i; updateHotbarUI(); }
    }, { passive: false });
    cell.addEventListener('mousedown', e => {
      e.preventDefault();
      if (Game.slot === i) openPalette();
      else { Game.slot = i; updateHotbarUI(); }
    });
    bar.appendChild(cell);
  });
  const inv = document.createElement('div');
  inv.className = 'slot inv';
  inv.textContent = '⋯';
  inv.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); openPalette(); }, { passive: false });
  inv.addEventListener('mousedown', e => { e.preventDefault(); openPalette(); });
  bar.appendChild(inv);
  $('blockName').textContent = BLOCKS[Game.hotbar[Game.slot]].name;
}

function openPalette() {
  const pal = $('palette');
  const grid = $('paletteGrid');
  grid.innerHTML = '';
  for (const def of BLOCKS) {
    if (!def || !def.place) continue;
    const cell = document.createElement('div');
    cell.className = 'palCell';
    cell.appendChild(blockIcon(def.id, 44));
    const label = document.createElement('span');
    label.textContent = def.name;
    cell.appendChild(label);
    const pick = e => {
      e.preventDefault();
      Game.hotbar[Game.slot] = def.id;
      updateHotbarUI();
      pal.style.display = 'none';
    };
    cell.addEventListener('touchstart', pick, { passive: false });
    cell.addEventListener('mousedown', pick);
    grid.appendChild(cell);
  }
  pal.style.display = 'flex';
}

function togglePause(on) {
  if (!Game.running) return;
  Game.paused = on;
  $('menuPause').style.display = on ? 'flex' : 'none';
  if (on) saveGame();
}

function refreshContinueButton() {
  const last = localStorage.getItem('mc3d.lastSeed');
  const btn = $('btnContinue');
  if (last && localStorage.getItem('mc3d.world.' + last)) {
    btn.style.display = 'block';
    btn.dataset.seed = last;
  } else {
    btn.style.display = 'none';
  }
}

function setupMenus() {
  refreshContinueButton();

  const enterGame = () => {
    // best effort fullscreen + landscape on phones
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
    Sound.init();
  };

  $('btnContinue').addEventListener('click', () => {
    enterGame();
    const seed = +$('btnContinue').dataset.seed;
    const data = World.load(seed);
    $('menuStart').style.display = 'none';
    startWorld(seed, data);
  });

  $('btnNew').addEventListener('click', () => {
    enterGame();
    let seed = $('seedInput').value.trim();
    if (!seed) seed = String((Math.random() * 4294967295) >>> 0);
    let n = 0;
    if (/^\d+$/.test(seed)) n = +seed >>> 0;
    else for (let i = 0; i < seed.length; i++) n = (Math.imul(n, 31) + seed.charCodeAt(i)) >>> 0;
    $('menuStart').style.display = 'none';
    startWorld(n, null);
  });

  $('btnResume').addEventListener('click', () => togglePause(false));
  $('btnSave').addEventListener('click', () => {
    const ok = saveGame();
    $('btnSave').textContent = ok ? '✓ შენახულია' : 'ვერ შეინახა';
    setTimeout(() => { $('btnSave').textContent = 'შენახვა'; }, 1200);
  });
  $('btnExit').addEventListener('click', exitToMenu);
  $('btnPause').addEventListener('click', () => togglePause(true));
  $('btnPause').addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); togglePause(true); }, { passive: false });

  $('paletteClose').addEventListener('click', () => { $('palette').style.display = 'none'; });

  // settings
  const rd = $('rangeDist'), rs = $('rangeSens'), st = $('checkSound');
  rd.value = Game.settings.renderDist;
  rs.value = Game.settings.sens;
  st.checked = Game.settings.sound;
  $('distVal').textContent = rd.value;
  rd.addEventListener('input', () => {
    Game.settings.renderDist = +rd.value;
    $('distVal').textContent = rd.value;
    buildOffsets();
    saveSettings();
  });
  rs.addEventListener('input', () => {
    Game.settings.sens = +rs.value;
    saveSettings();
  });
  st.addEventListener('change', () => {
    Game.settings.sound = st.checked;
    Sound.enabled = st.checked;
    saveSettings();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && Game.running) saveGame();
  });
}

/* ================= sky / time ================= */

const SKY_DAY = [0.45, 0.66, 0.98];
const SKY_NIGHT = [0.015, 0.025, 0.075];
const SKY_SUNSET = [0.92, 0.52, 0.32];
const SKY_WATER = [0.08, 0.22, 0.45];

function skyState() {
  const t = Game.timeOfDay;
  const elev = Math.sin(2 * Math.PI * (t - 0.25));
  const dayLight = clamp(elev * 2.2 + 0.5, 0.06, 1);
  let sky = lerp3(SKY_NIGHT, SKY_DAY, clamp(elev * 2 + 0.5, 0, 1));
  const sunset = clamp(1 - Math.abs(elev) * 3.2, 0, 1) * 0.55;
  sky = lerp3(sky, SKY_SUNSET, sunset);
  const th = 2 * Math.PI * (t - 0.25);
  const sunDir = [Math.cos(th) * 0.85, Math.sin(th), 0.3];
  const starAlpha = clamp(-elev * 2.4, 0, 1) * 0.9;
  return { dayLight, sky, sunDir, starAlpha };
}

/* ================= main loop ================= */

let lastT = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
  lastT = now;

  if (!Game.running || !Game.world) return;

  Game.frames++;
  Game.fpsT += dt;
  if (Game.fpsT >= 0.5) {
    Game.fps = Math.round((Game.frames - (Game.lastFrames || 0)) / Game.fpsT);
    Game.lastFrames = Game.frames;
    Game.fpsT = 0;
    const p = Game.player;
    $('coords').textContent =
      Math.floor(p.x) + ', ' + Math.floor(p.y) + ', ' + Math.floor(p.z) + '  ·  ' + Game.fps + ' fps';
  }

  let underwater = false;
  if (!Game.paused) {
    Game.timeOfDay = (Game.timeOfDay + dt / DAY_LEN) % 1;
    Game.cloudOffset += dt * 1.2;
    underwater = updatePlayer(dt);
    updateBreaking(dt);

    // particles
    for (let i = Game.particles.length - 1; i >= 0; i--) {
      const pt = Game.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { Game.particles.splice(i, 1); continue; }
      pt.vy -= 18 * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
      if (Game.world.isSolid(pt.x, pt.y, pt.z)) { pt.y -= pt.vy * dt; pt.vy *= -0.3; pt.vx *= 0.6; pt.vz *= 0.6; }
    }

    streamChunks();

    if (now - Game.lastSave > 20000) {
      Game.lastSave = now;
      saveGame();
    }
  } else {
    underwater = Game.world.isWater(Game.player.x, Game.player.y + EYE, Game.player.z);
  }

  // selection + crack
  const hit = rayFromCamera();
  let crack = null;
  if (Game.breaking && Game.breaking.t > 0.02) {
    const def = BLOCKS[Game.breaking.id];
    const stage = clamp(Math.floor(Game.breaking.t / Math.max(0.12, def.hard * 0.55) * 4), 0, 3);
    Game.renderer.updateCrackCube(Game.breaking.x, Game.breaking.y, Game.breaking.z, stage);
    crack = Game.breaking;
  }

  const sky = skyState();
  const R = Game.settings.renderDist;
  let fogFar = R * 16 - 2, fogNear = fogFar * 0.55;
  let skyCol = sky.sky;
  if (underwater) {
    skyCol = SKY_WATER.map((v, i) => v * (0.3 + 0.7 * sky.dayLight));
    fogNear = 2; fogFar = 14;
  }
  $('waterOverlay').style.display = underwater ? 'block' : 'none';

  const p = Game.player;
  Game.renderer.drawFrame({
    fov: Game.settings.fov * Math.PI / 180,
    camX: p.x, camY: p.y + EYE, camZ: p.z,
    yaw: p.yaw, pitch: p.pitch,
    sky: skyCol,
    dayLight: sky.dayLight,
    sunDir: sky.sunDir,
    starAlpha: underwater ? 0 : sky.starAlpha,
    fogNear, fogFar,
    chunks: visibleChunks(),
    selection: hit,
    crack,
    particles: Game.particles,
    cloudOffset: Game.cloudOffset
  });
}

/* ================= boot ================= */

window.addEventListener('error', e => {
  const el = $('errBox');
  if (el) {
    el.style.display = 'block';
    el.textContent = 'შეცდომა: ' + (e.message || e.error);
  }
});

function boot() {
  loadSettings();
  Game.atlas = buildAtlas();
  const canvas = $('gl');
  try {
    Game.renderer = new Renderer(canvas, Game.atlas.canvas);
  } catch (err) {
    $('errBox').style.display = 'block';
    $('errBox').textContent = 'WebGL მიუწვდომელია: ' + err.message;
    return;
  }
  Game.renderer.resize(Math.min(window.devicePixelRatio || 1, 2));
  setupInput();
  setupMenus();
  requestAnimationFrame(frame);
}

document.addEventListener('DOMContentLoaded', boot);
