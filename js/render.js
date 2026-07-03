/* MiniCraft 3D — render.js
 * Raw WebGL1 renderer: chunk meshing with per-vertex ambient occlusion,
 * sky-depth lighting, cutout & water passes, clouds, stars, sun/moon,
 * block-crack overlay, selection wireframe and point-sprite particles.
 */
'use strict';

const FACE_DIRS = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]
];
const FACE_SHADE = [0.80, 0.80, 1.00, 0.55, 0.68, 0.68];

/* corners per face, wound CCW as seen from outside */
const FACE_CORNERS = [
  [[1,0,0],[1,1,0],[1,1,1],[1,0,1]],   // +X
  [[0,0,1],[0,1,1],[0,1,0],[0,0,0]],   // -X
  [[0,1,1],[1,1,1],[1,1,0],[0,1,0]],   // +Y
  [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],   // -Y
  [[0,0,1],[1,0,1],[1,1,1],[0,1,1]],   // +Z
  [[1,0,0],[0,0,0],[0,1,0],[1,1,0]]    // -Z
];

/* uv for a corner of face dir: keeps side textures upright & unmirrored */
function faceUV(dir, c) {
  switch (dir) {
    case 0: return [1 - c[2], 1 - c[1]]; // +X
    case 1: return [c[2], 1 - c[1]];     // -X
    case 2: return [c[0], c[2]];         // top
    case 3: return [c[0], 1 - c[2]];     // bottom
    case 4: return [c[0], 1 - c[1]];     // +Z
    case 5: return [1 - c[0], 1 - c[1]]; // -Z
  }
}

/* tangent axes for AO sampling, per face */
const FACE_TANGENTS = [
  [[0, 0, 1], [0, 1, 0]],
  [[0, 0, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, 1]],
  [[1, 0, 0], [0, 0, 1]],
  [[1, 0, 0], [0, 1, 0]],
  [[1, 0, 0], [0, 1, 0]]
];

const VS_MAIN = `
attribute vec3 aPos;
attribute vec2 aUV;
attribute float aLight;
uniform mat4 uMVP;
uniform vec3 uCam;
uniform float uFogNear, uFogFar;
varying vec2 vUV;
varying float vLight;
varying float vFog;
void main() {
  gl_Position = uMVP * vec4(aPos, 1.0);
  vUV = aUV;
  vLight = aLight;
  float d = distance(aPos.xz, uCam.xz); // cylindrical fog, Minecraft-style
  vFog = clamp((d - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
}`;

const FS_MAIN = `
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uFogColor;
uniform float uDay;
uniform float uAlphaCut;
uniform float uAlphaMul;
varying vec2 vUV;
varying float vLight;
varying float vFog;
void main() {
  vec4 c = texture2D(uTex, vUV);
  if (c.a < uAlphaCut) discard;
  float lit = vLight > 1.05 ? 1.0 : vLight * (0.22 + 0.78 * uDay);
  vec3 col = c.rgb * lit;
  col = mix(col, uFogColor, vFog);
  gl_FragColor = vec4(col, c.a * uAlphaMul);
}`;

const VS_COLOR = `
attribute vec3 aPos;
uniform mat4 uMVP;
uniform vec3 uOff;
uniform vec3 uScale;
uniform vec3 uCam;
uniform float uFogNear, uFogFar;
varying float vFog;
void main() {
  vec3 p = aPos * uScale + uOff;
  gl_Position = uMVP * vec4(p, 1.0);
  float d = distance(p.xz, uCam.xz);
  vFog = clamp((d - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
}`;

const FS_COLOR = `
precision mediump float;
uniform vec4 uColor;
uniform vec3 uFogColor;
varying float vFog;
void main() {
  vec3 col = mix(uColor.rgb, uFogColor, vFog);
  gl_FragColor = vec4(col, uColor.a * (1.0 - vFog * 0.7));
}`;

const VS_POINT = `
attribute vec3 aPos;
attribute vec3 aCol;
attribute float aSize;
uniform mat4 uMVP;
uniform float uPointScale;
uniform float uAttenuate;
varying vec3 vCol;
void main() {
  gl_Position = uMVP * vec4(aPos, 1.0);
  float att = aSize * uPointScale / max(gl_Position.w, 0.001);
  gl_PointSize = mix(aSize, att, uAttenuate);
  vCol = aCol;
}`;

const FS_POINT = `
precision mediump float;
uniform float uAlpha;
uniform float uRound;
varying vec3 vCol;
void main() {
  if (uRound > 0.5) {
    vec2 d = gl_PointCoord - vec2(0.5);
    if (dot(d, d) > 0.25) discard;
  }
  gl_FragColor = vec4(vCol, uAlpha);
}`;

class Renderer {
  constructor(canvas, atlasCanvas) {
    const gl = canvas.getContext('webgl', {
      antialias: false, alpha: false, depth: true,
      powerPreference: 'high-performance'
    });
    if (!gl) throw new Error('WebGL is not supported');
    this.gl = gl;
    this.canvas = canvas;

    this.progMain = this.makeProgram(VS_MAIN, FS_MAIN);
    this.progColor = this.makeProgram(VS_COLOR, FS_COLOR);
    this.progPoint = this.makeProgram(VS_POINT, FS_POINT);

    // texture atlas
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.initSelectionBox();
    this.initCrackCube();
    this.initStars();
    this.initSunMoon();
    this.initParticleBuffer();

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.viewRot = new Float32Array(16);
    this.mvp = new Float32Array(16);
    this.mvpSky = new Float32Array(16);
  }

  makeProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
    }
    const u = {}, a = {};
    const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) {
      const info = gl.getActiveAttrib(p, i);
      a[info.name] = gl.getAttribLocation(p, info.name);
    }
    return { p, u, a };
  }

  resize(dpr) {
    const c = this.canvas;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w; c.height = h;
    }
    this.gl.viewport(0, 0, c.width, c.height);
  }

  /* ---------- chunk meshing ---------- */

  meshChunk(world, chunk) {
    const passes = {
      opaque: { v: [], i: [], n: 0 },
      cutout: { v: [], i: [], n: 0 },
      water: { v: [], i: [], n: 0 }
    };
    const bx = chunk.cx * CHUNK, bz = chunk.cz * CHUNK;

    const aoSolid = (x, y, z) => {
      const d = BLOCKS[world.getBlock(x, y, z)];
      return d && d.opaque ? 1 : 0;
    };

    const emitQuad = (pass, corners, uvr, uvs, lights) => {
      if (pass.n > 64000) return;
      const base = pass.n;
      for (let k = 0; k < 4; k++) {
        const c = corners[k];
        pass.v.push(c[0], c[1], c[2],
          uvr[0] + (uvr[2] - uvr[0]) * uvs[k][0],
          uvr[1] + (uvr[3] - uvr[1]) * uvs[k][1],
          lights[k]);
      }
      // flip diagonal for smoother AO interpolation
      if (lights[0] + lights[2] >= lights[1] + lights[3]) {
        pass.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      } else {
        pass.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
      }
      pass.n += 4;
    };

    for (let y = 0; y < WORLD_H; y++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        for (let lx = 0; lx < CHUNK; lx++) {
          const id = chunk.blocks[(y * CHUNK + lz) * CHUNK + lx];
          if (id === B.AIR) continue;
          const def = BLOCKS[id];
          const wx = bx + lx, wz = bz + lz;

          if (def.cross) {
            const uvr = uvRect(def.tiles[2]);
            const sky = world.skyAt(wx, y, wz);
            const l = 1.0 * sky;
            const a = 0.15, b2 = 0.85;
            const q1 = [
              [wx + a, y, wz + a], [wx + b2, y, wz + b2],
              [wx + b2, y + 1, wz + b2], [wx + a, y + 1, wz + a]
            ];
            const q2 = [
              [wx + a, y, wz + b2], [wx + b2, y, wz + a],
              [wx + b2, y + 1, wz + a], [wx + a, y + 1, wz + b2]
            ];
            const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
            emitQuad(passes.cutout, q1, uvr, uvs, [l, l, l, l]);
            emitQuad(passes.cutout, q2, uvr, uvs, [l, l, l, l]);
            continue;
          }

          for (let dir = 0; dir < 6; dir++) {
            const [dx, dy, dz] = FACE_DIRS[dir];
            const nx = wx + dx, ny = y + dy, nz = wz + dz;
            const nb = world.getBlock(nx, ny, nz);
            const nbDef = BLOCKS[nb];

            if (def.liquid) {
              // water surface & sides only against air / see-through blocks
              if (nb === id) continue;
              if (nbDef && nbDef.opaque) continue;
            } else {
              if (nbDef && nbDef.opaque) continue;
              if (nb === id && (id === B.GLASS || id === B.ICE)) continue;
              if (nb === id && def.liquid) continue;
            }

            const tile = dir === 2 ? def.tiles[0] : dir === 3 ? def.tiles[1] : def.tiles[2];
            const uvr = uvRect(tile);
            const sky = world.skyAt(nx, ny, nz);
            const shade = FACE_SHADE[dir];
            const surface = def.liquid && world.getBlock(wx, y + 1, wz) !== id;

            const corners = [];
            const uvs = [];
            const lights = [];
            const [t1, t2] = FACE_TANGENTS[dir];

            for (let k = 0; k < 4; k++) {
              const c = FACE_CORNERS[dir][k];
              let cy = y + c[1];
              if (def.liquid && surface && c[1] === 1) cy = y + 0.86;
              corners.push([wx + c[0], cy, wz + c[2]]);
              uvs.push(faceUV(dir, c));

              if (def.light) { lights.push(1.3); continue; }
              if (def.liquid || def.cross) { lights.push(shade * sky); continue; }

              // ambient occlusion at this corner
              const s1x = c[0] * 2 - 1, s1y = c[1] * 2 - 1, s1z = c[2] * 2 - 1;
              const t1s = t1[0] * s1x + t1[1] * s1y + t1[2] * s1z;
              const t2s = t2[0] * s1x + t2[1] * s1y + t2[2] * s1z;
              const sA = aoSolid(nx + t1[0] * t1s, ny + t1[1] * t1s, nz + t1[2] * t1s);
              const sB = aoSolid(nx + t2[0] * t2s, ny + t2[1] * t2s, nz + t2[2] * t2s);
              const sC = aoSolid(
                nx + t1[0] * t1s + t2[0] * t2s,
                ny + t1[1] * t1s + t2[1] * t2s,
                nz + t1[2] * t1s + t2[2] * t2s);
              const ao = (sA && sB) ? 0 : 3 - (sA + sB + sC);
              lights.push(shade * (0.55 + 0.15 * ao) * sky);
            }

            const pass = def.liquid ? passes.water : (def.cutout ? passes.cutout : passes.opaque);
            emitQuad(pass, corners, uvr, uvs, lights);
          }
        }
      }
    }

    this.uploadPass(chunk, 'glOpaque', passes.opaque);
    this.uploadPass(chunk, 'glCutout', passes.cutout);
    this.uploadPass(chunk, 'glWater', passes.water);
    chunk.dirty = false;
  }

  uploadPass(chunk, slot, pass) {
    const gl = this.gl;
    if (chunk[slot]) {
      gl.deleteBuffer(chunk[slot].vbo);
      gl.deleteBuffer(chunk[slot].ibo);
      chunk[slot] = null;
    }
    if (pass.i.length === 0) return;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pass.v), gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(pass.i), gl.STATIC_DRAW);
    chunk[slot] = { vbo, ibo, count: pass.i.length };
  }

  freeChunk(chunk) {
    const gl = this.gl;
    for (const slot of ['glOpaque', 'glCutout', 'glWater']) {
      if (chunk[slot]) {
        gl.deleteBuffer(chunk[slot].vbo);
        gl.deleteBuffer(chunk[slot].ibo);
        chunk[slot] = null;
      }
    }
  }

  /* ---------- static geometry ---------- */

  initSelectionBox() {
    const gl = this.gl;
    const e = 0.002;
    const a = -e, b = 1 + e;
    const pts = [];
    const edges = [
      [[a,a,a],[b,a,a]], [[a,b,a],[b,b,a]], [[a,a,b],[b,a,b]], [[a,b,b],[b,b,b]],
      [[a,a,a],[a,b,a]], [[b,a,a],[b,b,a]], [[a,a,b],[a,b,b]], [[b,a,b],[b,b,b]],
      [[a,a,a],[a,a,b]], [[b,a,a],[b,a,b]], [[a,b,a],[a,b,b]], [[b,b,a],[b,b,b]]
    ];
    for (const [p1, p2] of edges) pts.push(...p1, ...p2);
    this.selBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.selBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    this.selCount = pts.length / 3;
  }

  initCrackCube() {
    const gl = this.gl;
    this.crackVbo = gl.createBuffer();
    this.crackIbo = gl.createBuffer();
    this.crackCount = 0;
  }

  updateCrackCube(x, y, z, stage) {
    const gl = this.gl;
    const tile = [T.CRACK1, T.CRACK2, T.CRACK3, T.CRACK4][clamp(stage, 0, 3)];
    const uvr = uvRect(tile);
    const v = [], idx = [];
    const e = 0.003;
    let n = 0;
    for (let dir = 0; dir < 6; dir++) {
      const [dx, dy, dz] = FACE_DIRS[dir];
      for (let k = 0; k < 4; k++) {
        const c = FACE_CORNERS[dir][k];
        const uv = faceUV(dir, c);
        v.push(
          x + c[0] + (c[0] * 2 - 1) * e * Math.abs(dx || 1),
          y + c[1] + (c[1] * 2 - 1) * e,
          z + c[2] + (c[2] * 2 - 1) * e,
          uvr[0] + (uvr[2] - uvr[0]) * uv[0],
          uvr[1] + (uvr[3] - uvr[1]) * uv[1],
          1.3);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      n += 4;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.crackVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.crackIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.DYNAMIC_DRAW);
    this.crackCount = idx.length;
  }

  initStars() {
    const gl = this.gl;
    const rng = mulberry32(1234567);
    const pts = [];
    for (let i = 0; i < 350; i++) {
      let x = rng() * 2 - 1, y = rng(), z = rng() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      const R = 380;
      pts.push(x / l * R, y / l * R, z / l * R,
        1, 1, 0.92 + rng() * 0.08,
        1 + rng() * 1.6);
    }
    this.starBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    this.starCount = 350;
  }

  initSunMoon() {
    const gl = this.gl;
    this.sunBuf = gl.createBuffer();
    this.sunData = new Float32Array(14); // 2 points: sun + moon
  }

  initParticleBuffer() {
    const gl = this.gl;
    this.partBuf = gl.createBuffer();
    this.partMax = 512;
    this.partData = new Float32Array(this.partMax * 7);
  }

  buildClouds(seed) {
    const gl = this.gl;
    const n = makeNoise(seed ^ 0xC10);
    const v = [], idx = [];
    let cnt = 0;
    const CS = 14, GRID = 26, Y = 99;
    for (let gz = 0; gz < GRID; gz++) for (let gx = 0; gx < GRID; gx++) {
      if (n.fbm2(gx * 0.35, gz * 0.35, 2) < 0.55) continue;
      const x0 = (gx - GRID / 2) * CS, z0 = (gz - GRID / 2) * CS;
      v.push(x0, Y, z0, x0 + CS, Y, z0, x0 + CS, Y, z0 + CS, x0, Y, z0 + CS);
      idx.push(cnt, cnt + 1, cnt + 2, cnt, cnt + 2, cnt + 3);
      cnt += 4;
    }
    this.cloudVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    this.cloudIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cloudIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.cloudCount = idx.length;
    this.cloudSpan = GRID * CS;
  }

  /* ---------- frame ---------- */

  bindMainAttribs(prog) {
    const gl = this.gl;
    gl.enableVertexAttribArray(prog.a.aPos);
    gl.enableVertexAttribArray(prog.a.aUV);
    gl.enableVertexAttribArray(prog.a.aLight);
    gl.vertexAttribPointer(prog.a.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(prog.a.aUV, 2, gl.FLOAT, false, 24, 12);
    gl.vertexAttribPointer(prog.a.aLight, 1, gl.FLOAT, false, 24, 20);
  }

  drawChunkPass(chunks, slot) {
    const gl = this.gl;
    const prog = this.progMain;
    for (const ch of chunks) {
      const m = ch[slot];
      if (!m) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
      this.bindMainAttribs(prog);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  drawFrame(o) {
    const gl = this.gl;
    const c = this.canvas;
    const aspect = c.width / Math.max(1, c.height);

    mat4Perspective(this.proj, o.fov, aspect, 0.1, 500);
    mat4View(this.view, o.camX, o.camY, o.camZ, o.yaw, o.pitch);
    mat4Mul(this.mvp, this.proj, this.view);
    mat4View(this.viewRot, 0, 0, 0, o.yaw, o.pitch);
    mat4Mul(this.mvpSky, this.proj, this.viewRot);

    gl.clearColor(o.sky[0], o.sky[1], o.sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    /* --- sky objects (no translation) --- */
    const pp = this.progPoint;
    gl.useProgram(pp.p);
    gl.uniformMatrix4fv(pp.u.uMVP, false, this.mvpSky);
    gl.uniform1f(pp.u.uPointScale, c.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    if (o.starAlpha > 0.02) {
      gl.uniform1f(pp.u.uAttenuate, 0);
      gl.uniform1f(pp.u.uRound, 0);
      gl.uniform1f(pp.u.uAlpha, o.starAlpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
      gl.enableVertexAttribArray(pp.a.aPos);
      gl.enableVertexAttribArray(pp.a.aCol);
      gl.enableVertexAttribArray(pp.a.aSize);
      gl.vertexAttribPointer(pp.a.aPos, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(pp.a.aCol, 3, gl.FLOAT, false, 28, 12);
      gl.vertexAttribPointer(pp.a.aSize, 1, gl.FLOAT, false, 28, 24);
      gl.drawArrays(gl.POINTS, 0, this.starCount);
    }

    // sun & moon
    const sd = this.sunData;
    sd.set([o.sunDir[0] * 300, o.sunDir[1] * 300, o.sunDir[2] * 300,
      1.0, 0.95, 0.75, 46], 0);
    sd.set([-o.sunDir[0] * 300, -o.sunDir[1] * 300, -o.sunDir[2] * 300,
      0.92, 0.94, 1.0, 30], 7);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sunBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sd, gl.DYNAMIC_DRAW);
    gl.uniform1f(pp.u.uAttenuate, 0);
    gl.uniform1f(pp.u.uRound, 1);
    gl.uniform1f(pp.u.uAlpha, 0.95);
    gl.enableVertexAttribArray(pp.a.aPos);
    gl.enableVertexAttribArray(pp.a.aCol);
    gl.enableVertexAttribArray(pp.a.aSize);
    gl.vertexAttribPointer(pp.a.aPos, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(pp.a.aCol, 3, gl.FLOAT, false, 28, 12);
    gl.vertexAttribPointer(pp.a.aSize, 1, gl.FLOAT, false, 28, 24);
    gl.drawArrays(gl.POINTS, 0, 2);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    /* --- opaque terrain --- */
    const pm = this.progMain;
    gl.useProgram(pm.p);
    gl.uniformMatrix4fv(pm.u.uMVP, false, this.mvp);
    gl.uniform3f(pm.u.uCam, o.camX, o.camY, o.camZ);
    gl.uniform1f(pm.u.uFogNear, o.fogNear);
    gl.uniform1f(pm.u.uFogFar, o.fogFar);
    gl.uniform3fv(pm.u.uFogColor, o.sky);
    gl.uniform1f(pm.u.uDay, o.dayLight);
    gl.uniform1f(pm.u.uAlphaCut, 0.0);
    gl.uniform1f(pm.u.uAlphaMul, 1.0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(pm.u.uTex, 0);

    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.drawChunkPass(o.chunks, 'glOpaque');

    /* --- cutout (leaves, glass, plants) --- */
    gl.disable(gl.CULL_FACE);
    gl.uniform1f(pm.u.uAlphaCut, 0.5);
    this.drawChunkPass(o.chunks, 'glCutout');
    gl.uniform1f(pm.u.uAlphaCut, 0.0);

    /* --- crack overlay --- */
    if (o.crack && this.crackCount) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -2);
      gl.uniform1f(pm.u.uAlphaCut, 0.1);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crackVbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.crackIbo);
      this.bindMainAttribs(pm);
      gl.drawElements(gl.TRIANGLES, this.crackCount, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(pm.u.uAlphaCut, 0.0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
    }

    /* --- clouds --- */
    if (this.cloudCount) {
      const pc = this.progColor;
      gl.useProgram(pc.p);
      gl.uniformMatrix4fv(pc.u.uMVP, false, this.mvp);
      gl.uniform3f(pc.u.uCam, o.camX, o.camY, o.camZ);
      gl.uniform1f(pc.u.uFogNear, o.fogFar * 1.4);
      gl.uniform1f(pc.u.uFogFar, o.fogFar * 3.2);
      gl.uniform3fv(pc.u.uFogColor, o.sky);
      const span = this.cloudSpan;
      const offX = ((o.cloudOffset + o.camX) % span + span) % span - span / 2;
      gl.uniform3f(pc.u.uOff, o.camX - offX, 0, o.camZ - (((o.camZ % span) + span) % span - span / 2));
      gl.uniform3f(pc.u.uScale, 1, 1, 1);
      const cl = 0.75 + 0.25 * o.dayLight;
      gl.uniform4f(pc.u.uColor, cl, cl, cl, 0.5);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudVbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cloudIbo);
      gl.enableVertexAttribArray(pc.a.aPos);
      gl.vertexAttribPointer(pc.a.aPos, 3, gl.FLOAT, false, 12, 0);
      gl.drawElements(gl.TRIANGLES, this.cloudCount, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    /* --- water --- */
    gl.useProgram(pm.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(pm.u.uAlphaMul, 0.82);
    this.drawChunkPass(o.chunks, 'glWater');
    gl.uniform1f(pm.u.uAlphaMul, 1.0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    /* --- selection wireframe --- */
    if (o.selection) {
      const pc = this.progColor;
      gl.useProgram(pc.p);
      gl.uniformMatrix4fv(pc.u.uMVP, false, this.mvp);
      gl.uniform3f(pc.u.uCam, o.camX, o.camY, o.camZ);
      gl.uniform1f(pc.u.uFogNear, 900);
      gl.uniform1f(pc.u.uFogFar, 1000);
      gl.uniform3fv(pc.u.uFogColor, o.sky);
      gl.uniform3f(pc.u.uOff, o.selection.x, o.selection.y, o.selection.z);
      gl.uniform3f(pc.u.uScale, 1, 1, 1);
      gl.uniform4f(pc.u.uColor, 0.05, 0.05, 0.05, 0.85);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.selBuf);
      gl.enableVertexAttribArray(pc.a.aPos);
      gl.vertexAttribPointer(pc.a.aPos, 3, gl.FLOAT, false, 12, 0);
      gl.drawArrays(gl.LINES, 0, this.selCount);
    }

    /* --- particles --- */
    if (o.particles && o.particles.length) {
      const pp2 = this.progPoint;
      gl.useProgram(pp2.p);
      gl.uniformMatrix4fv(pp2.u.uMVP, false, this.mvp);
      // world-units → pixels: h / (2*tan(fov/2)), then divided by w in shader
      gl.uniform1f(pp2.u.uPointScale, c.height / (2 * Math.tan(o.fov / 2)));
      gl.uniform1f(pp2.u.uAttenuate, 1);
      gl.uniform1f(pp2.u.uRound, 0);
      gl.uniform1f(pp2.u.uAlpha, 1.0);
      const n = Math.min(o.particles.length, this.partMax);
      for (let i = 0; i < n; i++) {
        const pt = o.particles[i];
        const off = i * 7;
        this.partData[off] = pt.x; this.partData[off + 1] = pt.y; this.partData[off + 2] = pt.z;
        this.partData[off + 3] = pt.r; this.partData[off + 4] = pt.g; this.partData[off + 5] = pt.b;
        this.partData[off + 6] = pt.size;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.partData.subarray(0, n * 7), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(pp2.a.aPos);
      gl.enableVertexAttribArray(pp2.a.aCol);
      gl.enableVertexAttribArray(pp2.a.aSize);
      gl.vertexAttribPointer(pp2.a.aPos, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(pp2.a.aCol, 3, gl.FLOAT, false, 28, 12);
      gl.vertexAttribPointer(pp2.a.aSize, 1, gl.FLOAT, false, 28, 24);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.depthMask(true);
    }

    gl.enable(gl.CULL_FACE);
  }
}
