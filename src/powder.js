// Pulverschicht: Im Tiefschnee liegt um den Fahrer eine feine Schneeschicht (bis ca. 30 cm) über dem festen Gelände.
// Die Skier und der Körper schneiden eine echte Rinne hinein (Höhenverschiebung im Vertex-Shader aus der Spurtextur),
// der unberührte Schnee steht als Wall daneben und davor. So steht der Fahrer in einer Spur, statt im Boden zu verschwinden.
import * as THREE from 'three';
import * as C from './course.js';
import { makeSnowMaterial } from './snow.js';

const LAYER_MAX = 0.3;     // Schichtdicke bei vollem Pulver (m)
const HELI_T = 100;        // Kachelgröße des Heli-Bergs (heliworld.js T)
// Die Schicht liegt mit ihrem Grund knapp unter dem Boden. Wo sie dünn ist (Rand, wenig Pulver), deckt der Boden sie also
// ganz zu, statt dass zwei gleich hohe Flächen um den Vorrang flackern (das gab dunkle Strichel-Linien als Quadrat um den
// Fahrer). Sichtbar wird sie erst, wo der Pulver höher steht; dort schneiden sich die Flächen schräg, ohne Kante.
export const PATCH_SINK = 0.07;

export class PowderPatch {
  constructor(scene, cell = 0.5, n = 37) {
    this.cell = cell;
    this.world = null;   // für das Gitter der Endlos-Stücke (world.usE, world.rowsE)
    this.grid = 1.6;     // Gitterweite der Heli-Kacheln (Q.grid)
    this.n = n;
    this.cx = NaN; this.cz = NaN;
    const cnt = n * n;
    this.pos = new Float32Array(cnt * 3);
    this.nor = new Float32Array(cnt * 3);
    this.aP = new Float32Array(cnt);
    this.aU = new Float32Array(cnt);
    this.aW = new Float32Array(cnt);
    this.aA = new Float32Array(cnt).fill(1);
    this.aL = new Float32Array(cnt);
    const idx = new Uint16Array((n - 1) * (n - 1) * 6);
    let k = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aPiste', new THREE.BufferAttribute(this.aP, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aU', new THREE.BufferAttribute(this.aU, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aPow', new THREE.BufferAttribute(this.aW, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAO', new THREE.BufferAttribute(this.aA, 1));
    g.setAttribute('aLayer', new THREE.BufferAttribute(this.aL, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, makeSnowMaterial({ patch: true }));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Nach einem Moduswechsel oder neuem Berg: Höhen neu rechnen. */
  reset() { this.cx = NaN; this.mesh.visible = false; }

  /** Schalter des Materials wie beim Gelände darunter (Heli-Schatten, Niedrig), sonst sieht man das Quadrat. */
  syncDefines(low) {
    const d = this.mesh.material.defines;
    let ch = false;
    for (const [k, on] of [['HELISUN', !!C.cfg.heli], ['LOWQ', !!low]]) if (!!d[k] !== on) { if (on) d[k] = 1; else delete d[k]; ch = true; }
    if (ch) this.mesh.material.needsUpdate = true;
  }

  /**
   * Gelände-Gitter wie beim echten Boden-Mesh: Knotenwerte (Höhe, Normale, Schatten, Pulver, Schattierung) genau mit den
   * Formeln der Kacheln (Heli: heliworld.buildTile) bzw. Endlos-Stücke (world.finishJob). Zwischen den Knoten wird wie im
   * Mesh über dieselben zwei Dreiecke interpoliert. So liegt die Schicht am Rand exakt auf dem Boden und sieht gleich aus.
   */
  sampler() {
    const cache = new Map();
    if (C.cfg.heli) {
      const HB = C.HB, n = Math.round(HELI_T / this.grid) + 1, st = HELI_T / (n - 1);
      const node = (i, j) => {
        const key = i * 1e6 + j;
        let v = cache.get(key);
        if (v) return v;
        const x = i * st, d = j * st, h = HB.heightDU(d, x);
        const hx = (HB.heightDU(d, x + st) - HB.heightDU(d, x - st)) / (2 * st), hd = (HB.heightDU(d + st, x) - HB.heightDU(d - st, x)) / (2 * st);
        const inv = 1 / Math.sqrt(hx * hx + 1 + hd * hd), sf = HB.surf(x, d);
        v = { h, nx: -hx * inv, ny: inv, nz: hd * inv, p: HB.sunAt(x, d), u: x, w: sf.pow, a: C.clamp(1 - HB.curvAt(x, d) * 70, 0.72, 1.1) * (1 - 0.42 * sf.forest) };
        cache.set(key, v);
        return v;
      };
      return (x, z) => {
        const d = -z, fi = x / st, fj = d / st, i = Math.floor(fi), j = Math.floor(fj);
        return tri(node(i, j), node(i + 1, j), node(i, j + 1), node(i + 1, j + 1), fi - i, fj - j);
      };
    }
    if (!C.cfg.endless) {
      // Rennstrecke: dasselbe Gitter wie world.makeStrip (Spalten world.us um die Mittellinie, Reihen alle 1,5 m ab MESH_D0)
      const us = this.world && this.world.us; if (!us) return null;
      const cols = us.length, ST = 1.5, D0 = C.MESH_D0, nrm = new THREE.Vector3();
      const node = (r, c) => {
        const key = r * 1e4 + c; let v = cache.get(key); if (v) return v;
        const d = D0 + r * ST, x = C.centerX(d) + us[c], z = -d;
        C.terrainNormal(x, z, nrm);
        v = { h: C.height(x, z), nx: nrm.x, ny: nrm.y, nz: nrm.z, p: 1 - C.smoothstep(-1.5, 2.5, Math.abs(us[c]) - C.halfWidth(d)), u: us[c], w: C.surfaceAt(x, z).pow, a: 1 };
        cache.set(key, v); return v;
      };
      return (x, z) => {
        const d = -z, fr = (d - D0) / ST, r = Math.floor(fr), v = fr - r, d0 = D0 + r * ST;
        const xl = x - (C.centerX(d0) + (C.centerX(d0 + ST) - C.centerX(d0)) * v);
        let c = 0;
        while (c < cols - 2 && us[c + 1] <= xl) c++;
        const u = C.clamp((xl - us[c]) / (us[c + 1] - us[c]), 0, 1);
        return tri(node(r, c), node(r, c + 1), node(r + 1, c), node(r + 1, c + 1), u, v);
      };
    }
    const w = this.world, us = w && w.usE;
    if (!us) return null;
    const cols = us.length, dstep = C.CHUNK / w.rowsE;
    const rowCache = new Map();
    const row = (r) => {   // Höhen einer Gitterzeile (wie job.H): Spalten relativ zur Mittellinie dieser Zeile
      let R = rowCache.get(r);
      if (R) return R;
      const d = r * dstep, hub = C.centerX(d);
      R = { d, hub, X: new Float64Array(cols), H: new Float64Array(cols).fill(NaN) };
      for (let c = 0; c < cols; c++) R.X[c] = hub + us[c];
      rowCache.set(r, R);
      return R;
    };
    const H = (R, c) => (Number.isNaN(R.H[c]) ? (R.H[c] = C.height(R.X[c], -R.d)) : R.H[c]);
    const node = (r, c) => {
      const key = r * 1e4 + c;
      let v = cache.get(key);
      if (v) return v;
      const R = row(r), A = row(r - 1), B = row(r + 1), c0 = Math.max(0, c - 1), c1 = Math.min(cols - 1, c + 1);
      const h = H(R, c), hx = (H(R, c1) - H(R, c0)) / (R.X[c1] - R.X[c0]), hd = (H(B, c) - H(A, c)) / (2 * dstep);
      const inv = 1 / Math.sqrt(hx * hx + 1 + hd * hd), sf = C.surfaceAt(R.X[c], -R.d);
      const du = Math.max(0.5, Math.abs(us[c1] - us[c0]) / 2);
      const lx = (H(R, c1) + H(R, c0) - 2 * h) / (du * du), lz = (H(B, c) + H(A, c) - 2 * h) / (dstep * dstep);
      const cav = C.clamp(1 - 5.5 * (lx * (du > 3 ? 0.35 : 1) + lz), 0.58, 1.14);
      v = { h, nx: -hx * inv, ny: inv, nz: hd * inv, p: sf.groom, u: sf.u, w: sf.pow, a: cav * (1 - 0.2 * sf.forest) };
      cache.set(key, v);
      return v;
    };
    return (x, z) => {
      const d = -z, fr = d / dstep, r = Math.floor(fr), v = fr - r;
      const R0 = row(r), R1 = row(r + 1), xl = x - (R0.hub + (R1.hub - R0.hub) * v);
      let c = 0;
      while (c < cols - 2 && us[c + 1] <= xl) c++;
      const u = C.clamp((xl - us[c]) / (us[c + 1] - us[c]), 0, 1);
      return tri(node(r, c), node(r, c + 1), node(r + 1, c), node(r + 1, c + 1), u, v);
    };
  }

  update(px, pz, active) {
    const m = this.mesh;
    if (!active) { m.visible = false; return; }
    const cell = this.cell, n = this.n, half = (n - 1) / 2;
    const cx = Math.round(px / cell) * cell, cz = Math.round(pz / cell) * cell;
    if (cx === this.cx && cz === this.cz && m.visible) return;
    const at = this.sampler();
    if (!at) { m.visible = false; return; }
    this.cx = cx; this.cz = cz;
    m.visible = true;
    const pos = this.pos, nor = this.nor;
    for (let j = 0; j < n; j++) {
      const z = cz + (j - half) * cell;
      for (let i = 0; i < n; i++) {
        const k = j * n + i, x = cx + (i - half) * cell, s = at(x, z);
        pos[k * 3] = x; pos[k * 3 + 1] = s.h - PATCH_SINK; pos[k * 3 + 2] = z;
        nor[k * 3] = s.nx; nor[k * 3 + 1] = s.ny; nor[k * 3 + 2] = s.nz;
        this.aP[k] = s.p; this.aU[k] = s.u; this.aW[k] = s.w; this.aA[k] = s.a;
        // Rand blendet auf 0: die Schicht geht nahtlos ins Gelände über
        const e = Math.min(i, j, n - 1 - i, n - 1 - j) / 5;
        const edge = e >= 1 ? 1 : e * e * (3 - 2 * e);
        const wob = 0.85 + 0.15 * Math.sin(x * 0.9 + z * 0.7);
        // erst ab deutlichem Pulveranteil eine Schicht, sonst sieht man die Patch-Kante im präparierten Schnee
        const pk = Math.min(1, Math.max(0, (s.w - 0.18) / 0.4));
        this.aL[k] = LAYER_MAX * (pk * pk * (3 - 2 * pk)) * edge * wob;
      }
    }
    const a = this.geo.attributes;
    for (const q of ['position', 'normal', 'aPow', 'aLayer', 'aPiste', 'aU', 'aAO']) a[q].needsUpdate = true;
  }
}

/** Wert im Gitterviereck wie im Mesh: Dreiecke (a, b, c) und (b, d, c), Diagonale von b nach c. */
function tri(A, B, Cc, D, u, v) {
  let wa, wb, wc, wd;
  if (u + v <= 1) { wa = 1 - u - v; wb = u; wc = v; wd = 0; } else { wa = 0; wb = 1 - v; wc = 1 - u; wd = u + v - 1; }
  const o = {};
  for (const k of ['h', 'nx', 'ny', 'nz', 'p', 'u', 'w', 'a']) o[k] = A[k] * wa + B[k] * wb + Cc[k] * wc + D[k] * wd;
  const l = Math.hypot(o.nx, o.ny, o.nz) || 1;
  o.nx /= l; o.ny /= l; o.nz /= l;
  return o;
}
