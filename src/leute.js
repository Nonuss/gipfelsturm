// Menschen am Berg: Figuren aus Microsoft Rocketbox (MIT, siehe public/models/menschen/LIZENZ.txt), hier für den Winter
// umgezogen. Gesicht und Haar bleiben aus dem Bild der Vorlage, alles andere wird zu Skijacke, Skihose und Handschuhen:
// die Haut wird unter dem Stoff nach außen geschoben, Schnitt, Steppung und Falten rechnet der Shader. Dazu kommen Helm
// oder Haube, Brille, Kragen, Skischuhe, Ski und Stöcke.
// Blick nach +z, Füße bei y = 0. Wer steht oder am Lift hängt, hat zwei Haltungen (A und B), der Shader
// blendet dazwischen. Die anderen Skifahrer (bots.js) bekommen ihre Knochen in jedem Bild neu.
import * as THREE from 'three';
import { mulberry32 } from './mathutil.js';

const PARENT = { Hips: null, Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck' };
for (const s of ['L', 'R']) Object.assign(PARENT, { [`UpperArm${s}`]: 'Chest', [`ForeArm${s}`]: `UpperArm${s}`, [`Hand${s}`]: `ForeArm${s}`, [`Thigh${s}`]: 'Hips', [`Shin${s}`]: `Thigh${s}`, [`Foot${s}`]: `Shin${s}` });
export const BONES = Object.keys(PARENT);
const BI = Object.fromEntries(BONES.map((n, i) => [n, i]));
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };   // sRGB-Bytes, der Shader rechnet um

// ------------------------------------------------------------------ Laden
let loading = null;
export function ladeLeute(klein) {
  const dir = 'models/menschen/';
  return loading ||= Promise.all([
    fetch(dir + 'figuren.json').then((r) => r.json()), fetch(dir + 'figuren.bin').then((r) => r.arrayBuffer()),
    new THREE.TextureLoader().loadAsync(`${dir}${klein ? 'bogen_klein' : 'bogen'}.webp`),
  ]).then(([j, bin, map]) => {
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const order = j.bones.map((n) => BI[n]);
    const figs = j.figs.filter((f) => !f.name.startsWith('Construction')).map((f) => {
      const J = Object.fromEntries(Object.entries(f.joint).map(([k, v]) => [k, V3(v)])), lod = {};
      for (const [k, r] of Object.entries(f.lod)) {
        let o = f.off + r.off;
        const take = (T, n) => { const a = new T(bin, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; };
        const p16 = take(Int16Array, r.n * 3), uv = take(Uint16Array, r.n * 2), nr = take(Int8Array, r.n * 4), si = take(Uint8Array, r.n * 4), sw = take(Uint8Array, r.n * 4), idx = take(Uint16Array, r.i);
        lod[k] = umziehen(r.n, p16, uv, nr, si.map((v) => order[v]), sw, idx, J, f.name.startsWith('Female'));
      }
      return { name: f.name, kind: f.kind, frau: f.name.startsWith('Female'), kid: f.kind === 'kind', nah: lod.nah, fern: lod.fern, J };
    });
    return { figs, map };
  }).catch((e) => { console.warn('Menschen nicht geladen:', e.message || e); return null; });
}

// Wie weit der Stoff vor der Haut liegt (m)
const DICK = { Hips: 0.026, Spine: 0.028, Chest: 0.028, Neck: 0.012, Head: 0, UpperArm: 0.024, ForeArm: 0.022, Hand: 0.01, Thigh: 0.026, Shin: 0.03, Foot: 0 };
const dick = BONES.map((n) => DICK[n.replace(/[LR]$/, '')] ?? 0);
const kopfMitte = (J) => new THREE.Vector3(0, J.Head.y + 0.112, J.Head.z + 0.012);

/** Aus der Sommerfigur wird die Winterfigur: Radhelme weg, Stoff aufgepolstert, Füße in den Schuh, Haare unter den Helm. */
function umziehen(n, p16, uv, nr, si, sw, idx, J, frau) {
  const p = new Float32Array(n * 3), nn = new Int8Array(n * 4), kern = new Uint8Array(n * 4), sum = new Map(), dom = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const k = p16[i * 3] + ',' + p16[i * 3 + 1] + ',' + p16[i * 3 + 2]; let s = sum.get(k); if (!s) sum.set(k, s = [0, 0, 0]);
    for (let a = 0; a < 3; a++) s[a] += nr[i * 4 + a];
    let b = 0; for (let a = 1; a < 4; a++) if (sw[i * 4 + a] > sw[i * 4 + b]) b = a;
    dom[i] = si[i * 4 + b];
  }
  const K = kopfMitte(J), faust = Math.min(J.HandL.y, J.HandR.y) - 0.09;
  for (let i = 0; i < n; i++) {
    let x = p16[i * 3] / 16000, y = p16[i * 3 + 1] / 16000, z = p16[i * 3 + 2] / 16000;
    const s = sum.get(p16[i * 3] + ',' + p16[i * 3 + 1] + ',' + p16[i * 3 + 2]), l = Math.hypot(...s) || 1, name = BONES[dom[i]], kopf = name === 'Head';
    let d = 0; for (let a = 0; a < 4; a++) d += sw[i * 4 + a] / 255 * dick[si[i * 4 + a]];
    const N = kopf ? [nr[i * 4], nr[i * 4 + 1], nr[i * 4 + 2]] : [s[0] / l * 127, s[1] / l * 127, s[2] / l * 127];
    if (!N[0] && !N[1] && !N[2]) N[1] = 127;
    if (!kopf) { x += s[0] / l * d; y += s[1] / l * d; z += s[2] / l * d; }
    else {   // Haare und Schädel unter Helm oder Haube halten
      const ex = (x - K.x) / 0.084, ey = (y - K.y) / 0.118, ez = (z - K.z) / 0.108, e = Math.hypot(ex, ey, ez);
      if (e > 1 && ((y > K.y + 0.052) || (y > K.y - (frau ? 0.04 : 0.1) && z < K.z - 0.02))) { x = K.x + (x - K.x) / e; y = K.y + (y - K.y) / e; z = K.z + (z - K.z) / e; }
    }
    if (kopf && !frau && y <= K.y + 0.05 && z < K.z + 0.02) { const h = Math.hypot((x - K.x) / 0.08, (z - K.z) / 0.098); if (h > 1) { x = K.x + (x - K.x) / h; z = K.z + (z - K.z) / h; } }   // Haar hinter den Ohren anlegen
    if (name.startsWith('Foot')) { const F = J[name]; x = F.x + (x - F.x) * 0.5; y = F.y + (y - F.y) * 0.4; z = F.z + (z - F.z) * 0.4; }
    if (name.startsWith('Shin') && y < 0.42) {   // Hosenbein fällt weit über den Skischuh
      const F = J['Foot' + name.slice(-1)], cz = F.z + 0.018, ex = (x - F.x) / 0.096, ez = (z - cz) / 0.126, e = Math.hypot(ex, ez) || 1, t = 1 - THREE.MathUtils.smoothstep(y, 0.33, 0.42);
      if (e < 1) { x += (F.x + (x - F.x) / e - x) * t; z += (cz + (z - cz) / e - z) * t; }
    }
    if (name.startsWith('Hand') && y < faust) {   // Finger zur Faust
      const t = Math.min(2.7, (faust - y) / 0.032), r = 0.03, sg = Math.sign(x);
      x -= sg * r * (1 - Math.cos(t)); y = faust - r * Math.sin(t);
    }
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    for (let a = 0; a < 3; a++) nn[i * 4 + a] = N[a];
    kern[i * 4] = kopf ? 255 : 0;
    kern[i * 4 + 1] = name.startsWith('Hand') ? 255 : name.startsWith('Fore') ? 160 : /Arm/.test(name) ? 100 : 0;
  }
  const I = [];
  for (let t = 0; t < idx.length; t += 3) { const f = Math.max(nr[idx[t] * 4 + 3], nr[idx[t + 1] * 4 + 3], nr[idx[t + 2] * 4 + 3]); if (f < 3) I.push(idx[t], idx[t + 1], idx[t + 2]); }
  // nur noch benutzte Punkte behalten
  const neu = new Int32Array(n).fill(-1), alt = []; for (const i of I) if (neu[i] < 0) { neu[i] = alt.length; alt.push(i); }
  const m = alt.length, pick = (A, T, w) => { const o = new T(m * w); for (let i = 0; i < m; i++) for (let a = 0; a < w; a++) o[i * w + a] = A[alt[i] * w + a]; return o; };
  return { n: m, p: pick(p, Float32Array, 3), uv: pick(uv, Uint16Array, 2), nr: pick(nn, Int8Array, 4), kern: pick(kern, Uint8Array, 4), si: pick(si, Uint8Array, 4), sw: pick(sw, Uint8Array, 4), idx: Uint32Array.from(I, (i) => neu[i]) };
}

// ------------------------------------------------------------------ Ausrüstung (Teilekennung: 1 eigene Farbe, 2 Jackenfarbe, 3 Glas, 4 Farbe von Helm und Haube)
class Teile {
  constructor() { this.p = []; this.fb = []; this.k = []; this.b = []; this.i = []; }
  pt(x, y, z, c, teil, bone) { this.p.push(x, y, z); this.fb.push(c[0], c[1], c[2], 255); this.k.push(0, 0, teil * 32, 0); this.b.push(bone); return this.p.length / 3 - 1; }
  /** Netz aus Reihen gleich vieler Punkte; ring: letzte Spalte schließt an die erste an. */
  netz(R, ring) { for (let j = 0; j < R.length - 1; j++) { const a = R[j], b = R[j + 1], w = a.length; for (let i = 0; i < (ring ? w : w - 1); i++) { const q = (i + 1) % w; this.i.push(a[i], b[i], a[q], a[q], b[i], b[q]); } } }
  box(cx, cy, cz, sx, sy, sz, c, teil, bone) {
    const F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [nx, ny, nz] of F) {
      const u = nx ? [0, 1, 0] : [1, 0, 0], v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.pt(cx + (nx + u[0] * a + v[0] * b) * sx / 2, cy + (ny + u[1] * a + v[1] * b) * sy / 2, cz + (nz + u[2] * a + v[2] * b) * sz / 2, c, teil, bone));
      this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  fertig() {
    const n = this.p.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setIndex(this.i); g.computeVertexNormals();
    const N = g.attributes.normal.array, nr = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) nr[i * 4 + a] = N[i * 3 + a] * 127;
    return { n, p: Float32Array.from(this.p), nr, fb: Uint8Array.from(this.fb), kern: Uint8Array.from(this.k), bone: this.b, idx: this.i };
  }
}
const W = [255, 255, 255], SCHWARZ = [30, 32, 36], GRAU = [150, 156, 162];
/** Ringe um eine senkrechte Achse: [y, Mitte z, Halbmesser x, Halbmesser z, Farbe, Teil] */
function ringe(T, L, x0, seg, bone, ecke = 1, oben = bone) {
  const R = L.map(([y, cz, rx, rz, c, teil]) => { const r = []; for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, s = Math.sin(a), k = Math.cos(a), e = (v) => Math.sign(v) * Math.abs(v) ** ecke; r.push(T.pt(x0 + e(s) * rx, y, cz + e(k) * rz, c, teil, y > 0.18 && y < 0.5 ? oben : bone)); } return r; });
  T.netz(R, true);
}
/** Schale um den Kopf: rand(θ) = Höhe der Unterkante über der Kopfmitte, θ = 0 vorn. */
function schale(T, K, rx, ry, rz, nu, nv, rand, col, teil, oben = 0) {
  const R = [];
  for (let j = 0; j <= nv + 1; j++) {
    const r = [];
    for (let i = 0; i < nu; i++) {
      const th = i / nu * Math.PI * 2, pe = Math.acos(THREE.MathUtils.clamp(rand(th) / ry, -1, 1)), p0 = oben ? Math.acos(THREE.MathUtils.clamp((rand(th) + oben) / ry, -1, 1)) : 0.001;
      const t = Math.min(1, j / nv), ph = p0 + (pe - p0) * t, k = j > nv ? 0.88 : 1;
      r.push(T.pt(K.x + Math.sin(ph) * Math.sin(th) * rx * k, K.y + Math.cos(ph) * ry, K.z + Math.sin(ph) * Math.cos(th) * rz * k, j > nv ? SCHWARZ : typeof col === 'function' ? col(ph, th) : col, j > nv ? 1 : teil, BI.Head));
    }
    R.push(r);
  }
  T.netz(R, true);
}
const glatt = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** o: { kopf: 'helm' | 'haube' | 'bommel', brille: 'auf' | 'hoch' | '', schuhe, ski: [Farbe, Farbe], stock: 'LR' | 'L' | 'R' | '', schuh: Farbe } */
function ausruesten(J, o, low) {
  const T = new Teile(), K = kopfMitte(J), nu = low ? 12 : 28, nv = low ? 4 : 10;
  // Kragen
  const N = J.Neck, H = J.Head, kz = (N.z + H.z) / 2 + 0.008;
  ringe(T, [[N.y - 0.045, N.z + 0.004, 0.115, 0.1, W, 2], [N.y + 0.0, kz, 0.092, 0.088, W, 2], [H.y - 0.035, kz + 0.004, 0.084, 0.086, W, 2], [H.y - 0.022, kz + 0.004, 0.078, 0.08, W, 2], [H.y - 0.05, kz + 0.004, 0.07, 0.072, [120, 120, 120], 2]], 0, low ? 8 : 18, BI.Neck);
  if (o.kapuze) {   // Kapuze liegt weich im Nacken
    const R = []; for (let j = 0; j <= 22; j++) { const u = (j / 22 * 2 - 1) * 2.15, h = Math.max(0, Math.cos(u * 0.72)), r = 0.014 + 0.036 * h * h, z = []; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, q = 1 + 0.07 * Math.sin(u * 6 + a * 2), nach = Math.sin(a) * r * q; const e = 0.108 + Math.cos(a) * r * q; z.push(T.pt(Math.sin(u) * e, N.y + 0.004 - 0.03 * h + nach * 1.45, N.z - 0.012 - Math.cos(u) * e * 0.98, Math.cos(a) < -0.45 ? [120, 120, 120] : W, 2, BI.Chest)); } R.push(z); } T.netz(R, true);
  }
  if (o.kopf === 'helm') {
    const rand = (th) => { const f = Math.cos(th); return f > 0.45 ? 0.05 + 0.012 * glatt(0.45, 1, f) : THREE.MathUtils.lerp(-0.055, 0.05, glatt(-0.05, 0.45, f)) - 0.012 * glatt(0.2, 1, -f); };
    schale(T, K, 0.104, 0.138, 0.128, nu, nv, rand, (ph, th) => { const x = Math.sin(ph) * Math.sin(th), z = Math.cos(th); return !low && ph > 0.35 && ph < 0.95 && Math.abs(Math.abs(x) - 0.3) < 0.09 && Math.abs(z) > 0.35 ? [70, 72, 78] : W; }, 4);
    for (const s of low ? [] : [-1, 1]) {   // Ohrpolster
      const R = []; for (let j = 0; j < 4; j++) { const r = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, q = [1, 1, 0.8, 0.05][j]; r.push(T.pt(K.x + s * (0.078 + [0, 0.018, 0.024, 0.026][j]), K.y - 0.052 + Math.cos(a) * 0.04 * q, K.z - 0.002 + Math.sin(a) * 0.034 * q * s, SCHWARZ, 1, BI.Head)); } R.push(r); } T.netz(R, true);
    }
  } else if (o.kopf !== 'frei') {   // frei: kein Helm und keine Haube (Gipfelsturm: Kopfteil aus dem Shop sitzt darauf)
    const rand = (th) => { const f = Math.cos(th); return THREE.MathUtils.lerp(-0.03, 0.058, glatt(-0.3, 0.7, f)); };
    schale(T, K, 0.092, 0.136, 0.117, nu, nv, rand, (ph) => (Math.floor(Math.cos(ph) * 9 + 9) % 3 ? W : [205, 205, 205]), 4);
    schale(T, K, 0.099, 0.14, 0.124, nu, 3, rand, [225, 225, 225], 4, 0.04);
    if (o.kopf === 'bommel') { const R = [], c = [K.x, K.y + 0.158, K.z - 0.01], a = low ? 3 : 7, b = low ? 6 : 12; for (let j = 0; j <= a; j++) { const r = []; for (let i = 0; i < b; i++) { const ph = j / a * Math.PI, th = i / b * 6.283, q = 0.036 * (1 + (low ? 0 : 0.12 * Math.sin(i * 5.1 + j * 7.7))); r.push(T.pt(c[0] + Math.sin(ph) * Math.sin(th) * q, c[1] + Math.cos(ph) * q, c[2] + Math.sin(ph) * Math.cos(th) * q, W, 4, BI.Head)); } R.push(r); } T.netz(R, true); }
  }
  if (o.brille && !(low && o.brille === 'hoch')) {
    const hoch = o.brille === 'hoch', aus = o.kopf === 'helm' ? 1 : 0.94, w = low ? 5 : 15, c = Math.cos(hoch ? -0.72 : 0), s = Math.sin(hoch ? -0.72 : 0);
    const P = (th, y, r, col, teil) => { const rx = (hoch ? 0.105 : 0.093) * r, rz = (hoch ? 0.131 * aus : 0.121) * r, py = y, pz = Math.cos(th) * rz; return T.pt(K.x + Math.sin(th) * rx, K.y + py * c - pz * s, K.z + py * s + pz * c, col, teil, BI.Head); };
    const Y = [[-0.034, 0.99, SCHWARZ, 1], [-0.033, 1.09, SCHWARZ, 1], [-0.026, 1.11, W, 3], [0.01, 1.14, W, 3], [0.045, 1.1, W, 3], [0.053, 1.08, SCHWARZ, 1], [0.054, 0.98, SCHWARZ, 1]], R = [];
    for (const [y, r, col, teil] of Y) { const z = []; for (let i = 0; i <= w; i++) { const t = i / w * 2 - 1, nase = y < 0 ? 0.02 * Math.exp(-((t / 0.2) ** 2)) : 0, e = Math.abs(t) > 0.93; z.push(P(-t * 1.22, y * (1 - 0.35 * t ** 6) + nase + 0.012, r, e ? SCHWARZ : col, e ? 1 : teil)); } R.push(z); }
    T.netz(R, false);
    const B = [[-0.006, 1], [0.026, 1]].map(([y, r]) => { const z = [], m = low ? 6 : 16; for (let i = 0; i <= m; i++) { const th = 1.15 + (Math.PI * 2 - 2.3) * i / m, back = -Math.cos(th); z.push(T.pt(K.x + Math.sin(th) * (o.kopf === 'helm' ? 0.107 : 0.102) * r, K.y + y + 0.02 + (hoch ? 0.05 * (1 - glatt(-0.3, 0.8, back)) : 0), K.z + Math.cos(th) * (o.kopf === 'helm' ? 0.131 : 0.127) * r, [44, 47, 54], 1, BI.Head)); } return z; });
    T.netz(B, false);
  }
  if (o.schuhe) for (const s of ['L', 'R']) {
    const F = J['Foot' + s], b = BI['Foot' + s], x = F.x, z = F.z + 0.045, c = o.schuh || SCHWARZ, d = SCHWARZ;
    ringe(T, [[0.0, z, 0.0, 0.0, d, 1], [0.0, z, 0.048, 0.15, d, 1], [0.022, z, 0.05, 0.152, d, 1], [0.024, z, 0.053, 0.155, c, 1], [0.07, z, 0.055, 0.15, c, 1], [0.115, z - 0.015, 0.052, 0.122, c, 1], [0.15, z - 0.04, 0.052, 0.09, c, 1], [0.21, z - 0.05, 0.057, 0.078, c, 1], [0.3, z - 0.028, 0.063, 0.082, c, 1], [0.315, z - 0.026, 0.056, 0.074, d, 1], [0.3, z - 0.026, 0, 0, d, 1]], x, low ? 8 : 16, b, 0.85, BI['Shin' + s]);
    if (!low) for (const [y, zz, w] of [[0.1, 0.085, 0.07], [0.135, 0.05, 0.07], [0.215, 0.028, 0.08], [0.265, 0.045, 0.08]]) T.box(x, y, z + zz, w, 0.013, 0.02, GRAU, 1, y > 0.18 ? BI['Shin' + s] : b);
    if (o.ski) {
      const n = low ? 6 : 14, R = [], [ca, cb] = o.ski;
      for (let i = 0; i <= n; i++) {
        const t = i / n, zz = -0.74 + 1.68 * t, e = Math.abs(t - 0.46) / 0.54, w = (0.037 + 0.017 * Math.min(1, e * 1.25) ** 2) * (t > 0.93 ? Math.sqrt(Math.max(0.03, 1 - ((t - 0.93) / 0.075) ** 2)) : 1), y = -0.03 + (t > 0.84 ? 0.075 * ((t - 0.84) / 0.16) ** 2 : 0) + (t < 0.05 ? 0.012 * (1 - t / 0.05) : 0), h = 0.006 + 0.012 * Math.sin(Math.PI * Math.min(1, Math.max(0.05, t)));
        const cc = Math.floor(t * 7) % 3 === 1 ? cb : ca;
        R.push([T.pt(x - w, y, F.z + zz, SCHWARZ, 1, b), T.pt(x - w, y + h, F.z + zz, cc, 1, b), T.pt(x + w, y + h, F.z + zz, cc, 1, b), T.pt(x + w, y, F.z + zz, SCHWARZ, 1, b)]);
      }
      T.netz(R.map((r) => r.slice().reverse()), true);
      T.box(x, 0.004, z + 0.15, 0.06, 0.04, 0.06, SCHWARZ, 1, b); T.box(x, 0.01, z - 0.17, 0.055, 0.06, 0.07, SCHWARZ, 1, b);
    }
  }
  for (const s of ['L', 'R']) if (o.stock && o.stock.includes(s)) {
    const Hd = J['Hand' + s], b = BI['Hand' + s], x = Hd.x * 0.93, y = Hd.y - 0.1, z = Hd.z + 0.01, R = [];
    const L = [[0.085, 0.004, SCHWARZ], [0.083, 0.017, SCHWARZ], [-0.05, 0.014, SCHWARZ], [-0.055, 0.0075, o.ski ? o.ski[0] : GRAU], [-0.6, 0.0072, GRAU], [-0.98, 0.0055, o.ski ? o.ski[0] : GRAU], [-0.985, 0.04, SCHWARZ], [-0.995, 0.04, SCHWARZ], [-0.996, 0.005, GRAU], [-1.06, 0.003, GRAU]], m = low ? 4 : 7;
    for (const [dz, r, c] of L) { const q = []; for (let i = 0; i < m; i++) { const a = i / m * 6.283; q.push(T.pt(x + Math.cos(a) * r, y + Math.sin(a) * r, z + dz, c, 1, b)); } R.push(q); }
    T.netz(R, true);
  }
  return T.fertig();
}

// ------------------------------------------------------------------ Haltungen (x links, y oben, z vorn; hand und foot sind Ziele)
const stand = (o) => ({ hips: [0, 0.935, 0], rot: { ...o.rot }, foot: { L: [0.14, 0.085, 0.03], R: [-0.13, 0.085, -0.03] }, hand: o.hand || {} });
const haengen = { UpperArmL: [0.08, 0, 0.14], UpperArmR: [0.08, 0, -0.14], ForeArmL: [-0.25, 0, 0], ForeArmR: [-0.25, 0, 0] };
const skis = (o) => ({ hips: [0, 0.9, -0.04], rot: { Hips: [0.1, 0, 0], ...o.rot }, foot: { L: [0.12, 0.085, 0.02], R: [-0.12, 0.085, -0.02] }, hand: { L: [0.31, 1.03, 0.3], R: [-0.31, 1.03, 0.3], ...o.hand } });
const zieh = (s, w) => ({ hips: [0, 0.9, -0.05], rot: { Hips: [-0.04, 0, 0], Spine: [0.08, 0, 0], Neck: [0.02, w * 0.5, 0], Head: [0.02, w * 0.3, 0] }, foot: { L: [0.1, 0.085, 0.03], R: [-0.1, 0.085, 0] },
  hand: s === 'M' ? { L: [0.05, 1.22, 0.24], R: [-0.05, 1.08, 0.25] } : s === 'L' ? { L: [0.25, 1.28, 0.14], R: [-0.27, 1.0, 0.25] } : { R: [-0.25, 1.28, 0.14], L: [0.27, 1.0, 0.25] } });
export const POSES = {
  stehen: [stand({ rot: { Neck: [0, 0.4, 0], ...haengen } }), stand({ rot: { Neck: [0.05, -0.3, 0], Spine: [0, -0.08, 0.02], ...haengen } })],
  huefte: [stand({ hand: { L: [0.24, 1.02, 0.06], R: [-0.24, 1.02, 0.06] }, rot: { Neck: [0, -0.3, 0] } }), stand({ hand: { L: [0.24, 1.02, 0.06], R: [-0.24, 1.02, 0.06] }, rot: { Neck: [0.05, 0.4, 0], Spine: [0, 0.06, 0] } })],
  reden: [stand({ hand: { L: [0.28, 1.12, 0.32], R: [-0.26, 1.02, 0.24] }, rot: { Neck: [0, 0.25, 0] } }), stand({ hand: { L: [0.2, 1.24, 0.36], R: [-0.3, 1.08, 0.3] }, rot: { Neck: [0.06, 0.1, 0], Spine: [0.04, 0.08, 0] } })],
  glas: [stand({ hand: { R: [-0.15, 1.14, 0.3] }, rot: { Neck: [0, 0.3, 0], ...haengen } }), stand({ hand: { R: [-0.07, 1.4, 0.24] }, rot: { Neck: [-0.12, 0, 0], ...haengen } })],
  foto: [stand({ hand: { L: [0.09, 1.5, 0.38], R: [-0.09, 1.5, 0.38] }, rot: { Neck: [0.05, 0, 0] } }), stand({ hand: { L: [0.09, 1.53, 0.38], R: [-0.09, 1.53, 0.38] }, rot: { Spine: [0, 0.05, 0] } })],
  jubeln: [stand({ hand: { L: [0.32, 1.84, 0.1], R: [-0.32, 1.88, 0.1] }, rot: { Neck: [-0.05, 0.1, 0] } }), stand({ hand: { L: [0.44, 1.68, 0.2], R: [-0.46, 1.7, 0.2] }, rot: { Neck: [0, -0.1, 0], Spine: [0.05, 0, 0] } })],
  zeigen: [stand({ hand: { R: [-0.35, 1.42, 0.5] }, rot: { Neck: [0, -0.3, 0], ...haengen } }), stand({ hand: { R: [-0.3, 1.2, 0.35] }, rot: { Neck: [0, 0.5, 0], ...haengen } })],
  skistand: [skis({ rot: { Neck: [0, 0.35, 0] } }), skis({ rot: { Neck: [0.05, -0.4, 0], Spine: [0.03, -0.08, 0] } })],
  buegelL: [zieh('L', 0.4), zieh('L', 1)], buegelR: [zieh('R', -0.4), zieh('R', -1)], teller: [zieh('M', 0.3), zieh('M', -0.6)],
};
const q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), eul = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1), mT = new THREE.Matrix4();
const aim = (out, base, rest, dir) => { v3.copy(rest).applyQuaternion(base).normalize(); return out.setFromUnitVectors(v3, v1.copy(dir).normalize()).multiply(base); };
/** Matrizen je Knochen für eine Haltung; J: Gelenke der Figur. */
function posieren(pose, J) {
  const Q = {}, P = {}, leg = J.ThighL.distanceTo(J.ShinL) + J.ShinL.distanceTo(J.FootL), sole = J.FootL.y - 0.085;
  const hips = V3(pose.hips); hips.y = Math.min(hips.y, 0.085 + sole + leg * 0.995 + J.Hips.y - J.ThighL.y); hips.z += J.FootL.z;
  for (const n of BONES) {
    const p = PARENT[n], e = pose.rot?.[n]; Q[n] = p ? Q[p].clone() : new THREE.Quaternion(); if (e) Q[n].multiply(q1.setFromEuler(eul.set(e[0], e[1], e[2], 'YXZ')));
    P[n] = p ? v2.subVectors(J[n], J[p]).applyQuaternion(Q[p]).add(P[p]).clone() : hips;
  }
  const ik = (a, b, c, target, pole, flat) => {
    const l1 = J[a].distanceTo(J[b]), l2 = J[b].distanceTo(J[c]), d = target.clone().sub(P[a]), L = Math.min(Math.max(d.length(), 0.12), (l1 + l2) * 0.999); d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), po = pole.addScaledVector(d, -pole.dot(d)).normalize();
    const mid = P[a].clone().addScaledVector(d, x).addScaledVector(po, h), end = P[a].clone().addScaledVector(d, L);
    aim(Q[a], Q[PARENT[a]].clone(), v2.subVectors(J[b], J[a]).clone(), mid.clone().sub(P[a])); P[b] = mid;
    aim(Q[b], Q[a].clone(), v2.subVectors(J[c], J[b]).clone(), end.clone().sub(mid)); P[c] = end; Q[c] = flat ? new THREE.Quaternion() : Q[b].clone();
  };
  for (const [s, x] of [['L', 1], ['R', -1]]) {
    const h = pose.hand?.[s], f = pose.foot?.[s];
    if (h) ik(`UpperArm${s}`, `ForeArm${s}`, `Hand${s}`, V3(h).setZ(h[2] + J.Chest.z * 0.5), new THREE.Vector3(x * 0.9, -0.6, -0.6));
    if (f) ik(`Thigh${s}`, `Shin${s}`, `Foot${s}`, new THREE.Vector3(f[0], f[1] + sole, f[2] + J.FootL.z), new THREE.Vector3(x * (pose.kneeOut ?? 0.08), 0.25, 1), true);
  }
  return BONES.map((n) => new THREE.Matrix4().compose(P[n], Q[n], ONE).multiply(mT.makeTranslation(-J[n].x, -J[n].y, -J[n].z)));
}

// ------------------------------------------------------------------ Mensch als Zahlenfelder
/** Körper und Ausrüstung in einem Satz Felder; ohne Haltung (pose = null) im Stand mit Knochengewichten. */
function mensch(fig, o, pose, low) {
  const q = low ? fig.fern : fig.nah, a = ausruesten(fig.J, o, low), n = q.n + a.n, sy = 1.59 / fig.J.Head.y;
  const m = { n, a: new Float32Array(n * 3), b: new Float32Array(n * 3), nr: new Int8Array(n * 4), uv: new Uint16Array(n * 2), ruhe: new Int16Array(n * 4), kern: new Uint8Array(n * 4), fb: new Uint8Array(n * 4), si: new Uint8Array(n * 4), sw: new Uint8Array(n * 4), idx: new Uint32Array(q.idx.length + a.idx.length) };
  m.uv.set(q.uv); m.kern.set(q.kern); m.kern.set(a.kern, q.n * 4); m.fb.set(a.fb, q.n * 4); m.si.set(q.si); m.sw.set(q.sw);
  m.idx.set(q.idx); for (let i = 0; i < a.idx.length; i++) m.idx[q.idx.length + i] = a.idx[i] + q.n;
  const M = pose && pose.map((h) => posieren(h, fig.J).map((x) => x.elements));
  for (let i = 0; i < n; i++) {
    const body = i < q.n, S = body ? q : a, k = body ? i : i - q.n, x = S.p[k * 3], y = S.p[k * 3 + 1], z = S.p[k * 3 + 2], nx = S.nr[k * 4], ny = S.nr[k * 4 + 1], nz = S.nr[k * 4 + 2];
    if (!body) { m.si[i * 4] = a.bone[k]; m.sw[i * 4] = 255; }
    const zr = z - fig.J.Chest.z;
    m.ruhe[i * 4] = x * 16000; m.ruhe[i * 4 + 1] = y * sy * 16000; m.ruhe[i * 4 + 2] = zr * 16000;
    if (!M) { m.a.set([x, y, z], i * 3); m.nr.set([nx, ny, nz, 0], i * 4); continue; }
    for (let h = 0; h < 2; h++) {
      let X = 0, Y = 0, Z = 0, NX = 0, NY = 0, NZ = 0, sum = 0;
      for (let j = 0; j < 4; j++) { const w = m.sw[i * 4 + j]; if (!w) continue; sum += w; const e = M[h][m.si[i * 4 + j]]; X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); if (!h) { NX += w * (e[0] * nx + e[4] * ny + e[8] * nz); NY += w * (e[1] * nx + e[5] * ny + e[9] * nz); NZ += w * (e[2] * nx + e[6] * ny + e[10] * nz); } }
      const T = h ? m.b : m.a; T[i * 3] = X / sum; T[i * 3 + 1] = Y / sum; T[i * 3 + 2] = Z / sum;
      if (!h) { const l = 127 / (Math.hypot(NX, NY, NZ) || 1); m.nr[i * 4] = NX * l; m.nr[i * 4 + 1] = NY * l; m.nr[i * 4 + 2] = NZ * l; }
    }
  }
  return m;
}

const JACKE = ['#b3261e', '#1f5fa8', '#e2a11b', '#2f7d57', '#e9ecef', '#20262f', '#5b3f86', '#0f7f8c', '#d9622b', '#8c2f4f', '#39434f', '#a9c25a'];
const HOSE = ['#1d2127', '#2a3038', '#39414b', '#1c2c44', '#4a4238', '#c9ced3', '#5a1f22'];
const HELM = ['#f2f4f6', '#17191d', '#2b3642', '#a3231d', '#24538c', '#d8dcdf'];
const SKI = [['#d8322a', '#f4f4f4'], ['#1b1d22', '#e5b52c'], ['#2c6fbb', '#eef3f7'], ['#f1f1ee', '#1c1e22'], ['#2f8a63', '#e9ecee'], ['#e5722a', '#22262c']];
const SCHUH = ['#f0f1f2', '#24272c', '#b52a22', '#2b5f9e'];
const waehle = (r, a) => a[Math.floor(r() * a.length)];
/** Aussehen eines Menschen aus einer Zahl: Figur, Farben, Kopfbedeckung. o.ski: auf Ski, o.kind: nur Kinder, o.wart: Liftwart. */
function wer(parts, seed, o = {}) {
  const r = mulberry32(seed * 7919 + 13), L = parts.figs.filter((f) => f.kid === !!o.kind), fig = L[Math.floor(r() * L.length)], ja = waehle(r, JACKE);
  let ac = waehle(r, JACKE); if (ac === ja) ac = '#f1f3f5';
  const kopf = o.wart ? 'haube' : o.ski || o.schuhe ? (o.kind || r() < 0.86 ? 'helm' : 'bommel') : r() < 0.5 ? 'bommel' : 'haube';
  return {
    fig, scale: o.kind ? 0.68 + r() * 0.12 : fig.frau ? 0.98 + r() * 0.03 : 0.98 + r() * 0.04,
    cJ: [...rgb(o.wart ? '#e8641b' : ja), o.wart ? 250 : Math.floor(r() * 3) * 100 + 20], cH: [...rgb(o.wart ? '#1d2127' : waehle(r, HOSE)), 255], cA: [...rgb(kopf === 'helm' ? waehle(r, HELM) : ac), 255],
    aus: { kopf, brille: o.wart ? '' : o.brille ?? (kopf === 'helm' ? (r() < 0.5 ? 'hoch' : 'auf') : ''), schuhe: true, schuh: rgb(o.ski || o.schuhe ? waehle(r, SCHUH) : '#2a2622'), ski: o.ski ? waehle(r, SKI).map(rgb) : null, stock: o.stock || '' },
  };
}

const ATTR = [['position', 'a', 3, Float32Array, false], ['posB', 'b', 3, Float32Array, false], ['normal', 'nr', 4, Int8Array, true], ['uv', 'uv', 2, Uint16Array, true], ['ruhe', 'ruhe', 4, Int16Array, true], ['kern', 'kern', 4, Uint8Array, true], ['fb', 'fb', 4, Uint8Array, true], ['cJ', 'cJ', 4, Uint8Array, true], ['cH', 'cH', 4, Uint8Array, true], ['cA', 'cA', 4, Uint8Array, true]];
const faerben = (m, w) => { for (const k of ['cJ', 'cH', 'cA']) { m[k] = new Uint8Array(m.n * 4); for (let i = 0; i < m.n; i++) m[k].set(w[k], i * 4); } return m; };
function geo(m, anim) {
  const g = new THREE.BufferGeometry(); for (const [name, k, w, , norm] of ATTR) g.setAttribute(name, new THREE.BufferAttribute(m[k], w, norm));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1)); if (anim) g.setAttribute('anim', new THREE.BufferAttribute(anim, 2)); g.computeBoundingSphere(); return g;
}

// ------------------------------------------------------------------ Material
export const LEUTE_U = { uT: { value: 0 } }, EGO = { uEgo: { value: 0 } };   // uEgo: vom Fahrer nur die Handschuhe zeigen
const VERT = /* glsl */ `
attribute vec4 ruhe; attribute vec4 kern; attribute vec4 fb; attribute vec4 cJ; attribute vec4 cH; attribute vec4 cA;
varying vec3 vRuhe; varying vec3 vKern; varying vec3 vFb; varying vec4 vJ; varying vec3 vH; varying vec3 vA;`;
const BLEND = /* glsl */ `
float mk = anim.x > 0.0 ? smoothstep(-0.35, 0.6, sin(uT * anim.x * 2.0 + anim.y) + 0.25 * sin(uT * anim.x * 5.3 + anim.y * 2.0)) : anim.y;
vec3 transformed = mix(position, posB, mk);`;
const FRAG = /* glsl */ `
varying vec3 vRuhe; varying vec3 vKern; varying vec3 vFb; varying vec4 vJ; varying vec3 vH; varying vec3 vA;
uniform float uWeit;   // weite Jacke des Fahrers
float lh(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float ln3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(lh(i), lh(i+vec3(1,0,0)), f.x), mix(lh(i+vec3(0,1,0)), lh(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(lh(i+vec3(0,0,1)), lh(i+vec3(1,0,1)), f.x), mix(lh(i+vec3(0,1,1)), lh(i+vec3(1,1,1)), f.x), f.y), f.z); }
vec3 lbump(vec3 sp, vec3 N, float h, float fd){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec2 dh = vec2(dFdx(h), dFdy(h)); vec3 r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); vec3 q = abs(det) * N - g; float l = length(q); return l > 1e-12 && l < 1e6 ? q / l : N; }
vec3 lstoff(vec3 c){ c = pow(clamp(c, 0.0, 1.0), vec3(2.2)); return mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.74) * 0.9; }
vec3 lsrgb(vec3 c){ return pow(clamp(c, 0.0, 1.0), vec3(2.2)); }   // Kantenglättung liefert am Rand leicht negative Werte`;
const FARBE = /* glsl */ `#include <color_fragment>
float lRau = 0.62, lH = 0.0, lTeil = floor(vKern.z * 255.0 / 32.0 + 0.5), lNah = 1.0 - smoothstep(7.0, 22.0, length(vViewPosition));
if (lTeil > 0.5) {
  diffuseColor.a = 1.0;
  vec3 f = lstoff(vFb) / 0.9;
  if (lTeil < 1.5) { diffuseColor.rgb = f; lRau = 0.42; }
  else if (lTeil < 2.5) { diffuseColor.rgb = f * lstoff(uWeit > 0.5 ? vA : vJ.rgb); }   // Kapuze des Fahrers in der Farbe der Schulterpasse
  else if (lTeil < 3.5) { diffuseColor.rgb = mix(vec3(0.34, 0.13, 0.04), vec3(0.03, 0.06, 0.11), smoothstep(-0.03, 0.05, vRuhe.y - 1.715)); lRau = 0.09; }
  else { diffuseColor.rgb = f * lstoff(vA); lRau = 0.4; }
} else if (vKern.x < 0.5) {
  float saum = vKern.z * 255.0;
  if (vRuhe.y < 0.15 && saum < 5.0) discard;   // darunter steckt das Bein im Schuh
  diffuseColor.a = 1.0;
  vec3 r = vRuhe, ja = lstoff(vJ.rgb), ho = lstoff(vH);
  float arm = smoothstep(0.1, 0.3, vKern.y), hand = smoothstep(0.72, 0.78, vKern.y);
  float jacke = saum > 12.0 ? 1.0 : saum > 5.0 ? 0.0 : max(arm, smoothstep(uWeit > 0.5 ? 0.8 : 0.855, uWeit > 0.5 ? 0.804 : 0.859, r.y)), stil = vJ.a * 255.0;
  float falt = ln3(r * vec3(17.0, 9.0, 17.0)) * 0.6 + ln3(r * vec3(38.0, 21.0, 38.0)) * 0.3;
  vec3 c = ja;
  if (stil < 90.0) {   // Daunenjacke: Steppnähte ringsum
    float s = abs(sin(r.y * 3.14159 / 0.072)); lH = 0.011 * pow(max(s, 1e-4), 0.55) + falt * 0.004; c *= mix(0.6, 1.0, smoothstep(0.0, 0.3, s));
  } else {
    lH = falt * 0.011;
    if (stil < 190.0) c = mix(c, lstoff(vA), smoothstep(1.298, 1.302, r.y + 0.05 * arm));   // Schulterpasse
    else if (stil > 240.0) c = mix(c, vec3(0.72, 0.74, 0.72), step(abs(r.y - 1.18), 0.022) + step(abs(r.y - 1.02), 0.022));   // Warnstreifen
    c *= 1.0 - 0.45 * (1.0 - smoothstep(0.002, 0.005, abs(r.y - 1.3 + 0.05 * arm)));
    c *= 1.0 - 0.6 * step(abs(r.x - 0.1), 0.003) * step(1.16, r.y) * step(r.y, 1.28) * step(0.0, r.z);   // Brusttasche
  }
  c *= 1.0 - 0.75 * step(abs(r.x), 0.005) * step(0.0, r.z) * (1.0 - arm);   // Reißverschluss
  c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.012, abs(r.y - 0.8))) * step(12.0, saum);
  vec3 h = ho * (1.0 - 0.3 * step(abs(r.z), 0.004)); float knie = falt * 0.013;
  h = mix(vec3(0.02), h, smoothstep(0.075, 0.08, r.y));
  if (saum > 5.0 && saum < 12.0) h = ho;
  diffuseColor.rgb = mix(h, c, jacke); lH = mix(knie, lH, jacke); lRau = mix(0.75, 0.6, jacke);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.024, 0.028), hand); lRau = mix(lRau, 0.7, hand);
  diffuseColor.rgb *= 0.86 + 0.24 * falt;
} else { diffuseColor.rgb *= 1.0; lRau = 0.55; }
#ifndef TIEFE
  if (lTeil < 0.5 && vKern.x >= 0.5) diffuseColor.a = texture2D(map, vMapUv).a;
#endif`;

// Bewegte Skifahrer: je Mensch eine Zeile Knochenlagen in einer Zahlentextur, so hat jeder seine eigene Haltung
const KNOCHEN_KOPF = /* glsl */ `
attribute vec4 knI; attribute vec4 knW; attribute float zeile; uniform sampler2D uKn;
vec4 kn0, kn1, kn2;
void knochen(){ kn0 = kn1 = kn2 = vec4(0.0); int z = int(zeile + 0.5); float s = 0.0;
  for (int i = 0; i < 4; i++) { float w = knW[i]; if (w <= 0.0) continue; int b = int(knI[i] + 0.5) * 3; s += w; kn0 += w * texelFetch(uKn, ivec2(b, z), 0); kn1 += w * texelFetch(uKn, ivec2(b + 1, z), 0); kn2 += w * texelFetch(uKn, ivec2(b + 2, z), 0); }
  s = 1.0 / max(s, 1e-4); kn0 *= s; kn1 *= s; kn2 *= s; }`;
const KNOCHEN_ORT = 'vec4 knP = vec4(position, 1.0); vec3 transformed = vec3(dot(kn0, knP), dot(kn1, knP), dot(kn2, knP));';

/** art: 'gruppe' (feste Leute, zwei Haltungen), 'einzeln' (Fahrer mit Knochen), 'bots' (andere Skifahrer, Knochen aus uKn) */
export function leuteMaterial(parts, art, uKn, ego = EGO) {
  const m = new THREE.MeshStandardMaterial({ map: parts.map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.6 }), blend = art === 'gruppe', bots = art === 'bots';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, LEUTE_U, ego, { uWeit: { value: art === 'einzeln' ? 1 : 0 } }); if (bots) sh.uniforms.uKn = uKn;
    if (art === 'einzeln') sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'if (uEgo > 0.5 && vKern.y < 0.75) discard;\n#include <map_fragment>').replace('#include <common>', '#include <common>\nuniform float uEgo;');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT + (blend ? '\nattribute vec3 posB; attribute vec2 anim; uniform float uT;' : bots ? KNOCHEN_KOPF : ''))
      .replace('#include <beginnormal_vertex>', bots ? 'knochen();\nvec3 objectNormal = vec3(dot(kn0.xyz, normal), dot(kn1.xyz, normal), dot(kn2.xyz, normal));' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', (blend ? BLEND : bots ? KNOCHEN_ORT : '#include <begin_vertex>') + '\nvRuhe = ruhe.xyz * (32767.0 / 16000.0); vKern = kern.xyz; vFb = fb.rgb; vJ = cJ; vH = cH.rgb; vA = cA.rgb;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FRAG).replace('#include <color_fragment>', FARBE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lRau;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 0.0, 1.0);\nif (lNah > 0.0 && lTeil < 0.5) normal = lbump(-vViewPosition, normal, lH * lNah, faceDirection);');
  };
  m.customProgramCacheKey = () => 'leute-' + art;
  return m;
}
function tiefenMaterial(uKn) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  d.onBeforeCompile = (sh) => { if (uKn) { sh.uniforms.uKn = uKn; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + KNOCHEN_KOPF).replace('#include <begin_vertex>', 'knochen(); ' + KNOCHEN_ORT); return; }
    Object.assign(sh.uniforms, LEUTE_U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 posB; attribute vec2 anim; uniform float uT;').replace('#include <begin_vertex>', BLEND); };
  if (uKn) d.customProgramCacheKey = () => 'leute-tiefe-bots';
  return d;
}

// ------------------------------------------------------------------ Verwaltung
/** Alle Menschen außer dem Fahrer: stehende Gruppen, Liftgäste, andere Skifahrer. */
export class Leute {
  constructor(parts, scene) {
    this.parts = parts; this.scene = scene; this.mat = leuteMaterial(parts, 'gruppe'); this.tiefe = tiefenMaterial();
    this.gruppen = []; this.sorten = []; this.fein = 26; this.weit = 260;
  }
  /** Feste Gruppe: L = [{ x, y, z, rot, seed, pose, ...Wünsche }] */
  gruppe(L) {
    const mitte = new THREE.Vector3(); for (const g of L) mitte.add(v1.set(g.x, g.y, g.z)); mitte.divideScalar(L.length);
    const machen = (low) => {
      const M = L.map((g) => { const w = wer(this.parts, g.seed, g); return [g, w, faerben(mensch(w.fig, w.aus, POSES[g.pose], low), w)]; });
      const n = M.reduce((s, q) => s + q[2].n, 0), S = { n, idx: new Uint32Array(M.reduce((s, q) => s + q[2].idx.length, 0)) }, anim = new Float32Array(n * 2);
      for (const [, k, w, T] of ATTR) S[k] = new T(n * w);
      let v = 0, ix = 0;
      for (const [g, w, m] of M) {
        const c = Math.cos(g.rot), s = Math.sin(g.rot), k = w.scale, hub = g.ski ? 0.032 * k : 0, r = mulberry32(g.seed * 131 + 7), fr = 0.25 + r() * 0.5, ph = r() * 6.28;
        const [hx, hz] = g.hang || [0, 0];
        for (let i = 0; i < m.n; i++) {
          const am = 1 - THREE.MathUtils.smoothstep(m.a[i * 3 + 1], 0.12, 0.75);
          for (const A of [m.a, m.b]) { const x = A[i * 3], z = A[i * 3 + 2]; A[i * 3] = g.x + (x * c + z * s) * k; A[i * 3 + 2] = g.z + (-x * s + z * c) * k; A[i * 3 + 1] = g.y + hub + A[i * 3 + 1] * k + am * (hx * (A[i * 3] - g.x) + hz * (A[i * 3 + 2] - g.z)); }
          const x = m.nr[i * 4], z = m.nr[i * 4 + 2]; m.nr[i * 4] = x * c + z * s; m.nr[i * 4 + 2] = -x * s + z * c;
          anim[(v + i) * 2] = fr; anim[(v + i) * 2 + 1] = ph;
        }
        for (const [, q, b] of ATTR) S[q].set(m[q], v * b);
        for (let i = 0; i < m.idx.length; i++) S.idx[ix + i] = m.idx[i] + v;
        v += m.n; ix += m.idx.length;
      }
      const me = new THREE.Mesh(geo(S, anim), this.mat); me.customDepthMaterial = this.tiefe; me.castShadow = me.receiveShadow = true; me.matrixAutoUpdate = false; me.visible = false; this.scene.add(me); return me;
    };
    const g = { mitte, nah: null, fern: null, machen, an: true }; this.gruppen.push(g); return g;
  }
  /** Eine Sorte bewegter Menschen (gleiches Aussehen, viele Stellen). */
  sorte(seed, pose, wunsch, max) {
    const w = wer(this.parts, seed, wunsch), mk = (low) => {
      const g = geo(faerben(mensch(w.fig, w.aus, POSES[pose], low), w)); g.setAttribute('anim', new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2));
      const im = new THREE.InstancedMesh(g, this.mat, max); im.customDepthMaterial = this.tiefe; im.frustumCulled = false; im.castShadow = !low; im.receiveShadow = true; im.count = 0; this.scene.add(im); return im;
    };
    const s = { nah: mk(false), fern: mk(true), scale: w.scale, hub: wunsch.ski ? 0.032 * w.scale : 0 }; this.sorten.push(s); return s;
  }
  /** Bewegte Menschen für dieses Bild neu verteilen: erst leeren(), dann stelle() je Mensch, am Ende fertig(). */
  leeren(cam) { this.cam = cam; for (const s of this.sorten) s.nah.count = s.fern.count = 0; }
  stelle(s, M, fr, ph) {
    const e = M.elements, d = Math.hypot(e[12] - this.cam.x, e[13] - this.cam.y, e[14] - this.cam.z); if (d > this.weit * 2.4) return;
    const im = d < this.fein ? s.nah : s.fern, i = im.count++; im.setMatrixAt(i, M); im.geometry.attributes.anim.setXY(i, fr, ph);
  }
  fertig() { for (const s of this.sorten) for (const im of [s.nah, s.fern]) { im.visible = im.count > 0; if (im.count) { im.instanceMatrix.needsUpdate = true; im.geometry.attributes.anim.needsUpdate = true; } } }
  /** Reichweite der feinen Figuren nach Grafikstufe */
  stufe(Q) { this.fein = Q.premium ? 90 : Q.ultra ? 45 : Q.tier === 'high' ? 28 : Q.tier === 'mid' ? 16 : 7; this.weit = Q.premium ? 700 : Q.lowq ? 130 : 280; }
  update(time, cam) {
    LEUTE_U.uT.value = time;
    let gebaut = false;
    for (const g of this.gruppen) g.weg = g.an ? g.mitte.distanceTo(cam) : 1e9;
    this.gruppen.sort((a, b) => a.weg - b.weg);
    for (const g of this.gruppen) {
      const d = g.weg, was = d < this.fein + 9 ? 'nah' : d < this.weit ? 'fern' : '';
      if (was && !g[was] && !gebaut) { g[was] = g.machen(was === 'fern'); gebaut = true; }   // höchstens eine Gruppe je Bild bauen
      const zeig = was && !g[was] ? (was === 'nah' ? 'fern' : 'nah') : was;
      if (g.nah) g.nah.visible = zeig === 'nah'; if (g.fern) g.fern.visible = zeig === 'fern';
    }
  }
}

// ------------------------------------------------------------------ Andere Skifahrer mit eigenen Knochen
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _hin = new THREE.Vector3(), _mid = new THREE.Vector3(), _pol = new THREE.Vector3(), _ziel = new THREE.Vector3(), _bm = new THREE.Matrix4(), _r = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
/** Rechnet aus einer Haltung (bots.js) die Knochenlagen einer Figur. */
class Skelett {
  constructor(J) { this.J = J; this.Q = Object.fromEntries(BONES.map((n) => [n, new THREE.Quaternion()])); this.P = Object.fromEntries(BONES.map((n) => [n, new THREE.Vector3()])); this.arm = J.UpperArmL.distanceTo(J.ForeArmL) + J.ForeArmL.distanceTo(J.HandL); this.bein = J.ThighL.distanceTo(J.ShinL) + J.ShinL.distanceTo(J.FootL); }
  ik(a, b, c, ziel, pol) {
    const { Q, P, J } = this, l1 = J[a].distanceTo(J[b]), l2 = J[b].distanceTo(J[c]);
    _hin.copy(ziel).sub(P[a]); const L = Math.min(Math.max(_hin.length(), 0.14), (l1 + l2) * 0.999); _hin.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); pol.addScaledVector(_hin, -pol.dot(_hin)).normalize();
    _mid.copy(P[a]).addScaledVector(_hin, x).addScaledVector(pol, h); P[c].copy(P[a]).addScaledVector(_hin, L);
    aim(Q[a], Q[PARENT[a]], _r.subVectors(J[b], J[a]), v2.subVectors(_mid, P[a])); P[b].copy(_mid);
    aim(Q[b], Q[a], _r.subVectors(J[c], J[b]), v2.subVectors(P[c], _mid));
  }
  stelle(H, out, o) {
    const { J, P, Q } = this, dreh = (n, i) => Q[n].multiply(_q.setFromEuler(_e.set(H[i], H[i + 1], H[i + 2], 'YXZ')));
    P.Hips.set(H[0], H[1] + J.Hips.y - J.ThighL.y, H[2] + J.FootL.z); dreh('Hips', 3, Q.Hips.identity());
    // Ski liegen auf dem Schnee: reicht das Bein nicht, sinkt die Hüfte
    for (const [s, i] of [['L', 18], ['R', 21]]) {
      Q['Foot' + s].setFromEuler(_e.set(H[i + 6], H[i + 7], H[i + 8], 'YXZ')); const f = P['Foot' + s]; f.set(0, J['Foot' + s].y, 0).applyQuaternion(Q['Foot' + s]); f.x += H[i]; f.y += H[i + 1] + Math.abs(Math.sin(H[i + 8])) * 0.045; f.z += H[i + 2] + J.FootL.z;
    }
    for (let k = 0; k < 2; k++) for (const s of ['L', 'R']) { _mid.subVectors(J['Thigh' + s], J.Hips).applyQuaternion(Q.Hips).add(P.Hips).sub(P['Foot' + s]); const l = _mid.length(), z = this.bein * 0.985; if (l > z) P.Hips.addScaledVector(_mid, z / l - 1); }
    for (const [n, i] of [['Spine', 6], ['Chest', 9], ['Neck', 12], ['Head', 15]]) { const p = PARENT[n]; Q[n].copy(Q[p]); P[n].subVectors(J[n], J[p]).applyQuaternion(Q[p]).add(P[p]); dreh(n, i); }
    for (const [s, x, h, f, k] of [['L', 1, 30, 18, 36], ['R', -1, 33, 21, 37]]) {
      P['UpperArm' + s].subVectors(J['UpperArm' + s], J.Chest).applyQuaternion(Q.Chest).add(P.Chest); P['Thigh' + s].subVectors(J['Thigh' + s], J.Hips).applyQuaternion(Q.Hips).add(P.Hips);
      _ziel.set(H[h], H[h + 1] + 0.16, H[h + 2] + 0.02).applyQuaternion(Q.Chest).add(P.Chest);
      this.ik('UpperArm' + s, 'ForeArm' + s, 'Hand' + s, _ziel, _pol.set(x * 0.8, -0.7, -0.55).applyQuaternion(Q.Chest));
      // Der Stock zeigt nach hinten unten, beim Einsatz nach vorn; die Spitze bleibt auf dem Schnee, nie darunter
      const e = H[x > 0 ? 38 : 39], tief = Math.max(0.02, Math.min(0.98, P['Hand' + s].y / 1.06)), ab = Math.min(tief, 0.62 + 0.38 * Math.abs(e)), waag = Math.sqrt(1 - ab * ab);
      _z.set(-x * 0.16 * waag, ab, waag * (e > 0 ? 1 - 1.7 * e : 1)).normalize(); _y.subVectors(P['ForeArm' + s], P['Hand' + s]); _y.addScaledVector(_z, -_y.dot(_z)).normalize(); _x.crossVectors(_y, _z);
      Q['Hand' + s].setFromRotationMatrix(_bm.makeBasis(_x, _y, _z));
      _ziel.copy(P['Foot' + s]); this.ik('Thigh' + s, 'Shin' + s, 'Foot' + s, _ziel, _pol.set(H[k], 0.25, 1));
    }
    for (let i = 0; i < BONES.length; i++) {
      const n = BONES[i], e = _bm.compose(P[n], Q[n], ONE).elements, j = J[n], b = o + i * 12;
      for (let r = 0; r < 3; r++) { out[b + r * 4] = e[r]; out[b + r * 4 + 1] = e[4 + r]; out[b + r * 4 + 2] = e[8 + r]; out[b + r * 4 + 3] = e[12 + r] - e[r] * j.x - e[4 + r] * j.y - e[8 + r] * j.z; }
    }
  }
}
/** Zeichnet die Skifahrer aus bots.js. Je Aussehen (Figur, Helm, Ski) ein Netz, Farben und Haltung je Mensch. */
export class Knochenleute {
  constructor(parts, scene, leute, bots, arten) {
    this.L = leute; this.bots = bots; this.br = BONES.length * 3; this.daten = new Float32Array(this.br * 4 * bots.length);
    this.tex = new THREE.DataTexture(this.daten, this.br, bots.length, THREE.RGBAFormat, THREE.FloatType); const uKn = { value: this.tex };
    this.mat = leuteMaterial(parts, 'bots', uKn); this.tiefe = tiefenMaterial(uKn); this.sorten = [];
    const gleich = new Map();
    bots.forEach((b, i) => {
      const g = b.kind ? 'k' + i % 2 : 'e' + i % arten, seed = b.kind ? 940 + i % 2 * 7 : 900 + (i % arten) * 5, farbe = wer(parts, 2000 + i * 3, { ski: true, kind: b.kind });
      let s = gleich.get(g);
      if (!s) {
        const w = wer(parts, seed, { ski: true, stock: 'LR', brille: 'auf', kind: b.kind }); s = { w, sk: new Skelett(w.fig.J), leute: [] }; gleich.set(g, s); this.sorten.push(s);
      }
      b.scale = b.kind ? s.w.scale : s.w.scale * (0.96 + (i * 7 % 10) * 0.008); b.zeile = i; b.sorte = s; b.f = farbe; s.leute.push(b);
    });
    for (const s of this.sorten) {
      const max = s.leute.length, mk = (low) => {
        const m = mensch(s.w.fig, s.w.aus, null, low); for (const k of ['cJ', 'cH', 'cA']) m[k] = new Uint8Array(4);
        const g = geo(m); g.deleteAttribute('posB'); g.setAttribute('knI', new THREE.BufferAttribute(m.si, 4)); g.setAttribute('knW', new THREE.BufferAttribute(m.sw, 4, true));
        for (const k of ['cJ', 'cH', 'cA']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true)); g.setAttribute('zeile', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
        const im = new THREE.InstancedMesh(g, this.mat, max); im.customDepthMaterial = this.tiefe; im.frustumCulled = false; im.castShadow = !low; im.receiveShadow = true; im.count = 0; im.visible = false; scene.add(im); return im;
      };
      s.nah = mk(false); s.fern = mk(true);
    }
    this.bild = 0;
  }
  /** Alle sichtbaren Fahrer für dieses Bild: M(bot, Matrix) liefert die Lage im Gelände. */
  zeichne(cam, lage) {
    const fein = this.L.fein, weit = this.L.weit * 2.4; this.bild++; for (const s of this.sorten) s.nah.count = s.fern.count = 0;
    for (const b of this.bots) {
      if (!b.an) continue; const d = Math.hypot(b.x - cam.x, b.y - cam.y, b.d + cam.z); if (d > weit) continue;
      const s = b.sorte, im = d < fein * 1.3 ? s.nah : s.fern, i = im.count++, g = im.geometry.attributes;
      if (d < 70 || (this.bild + b.zeile) % 3 === 0 || !b.gezeigt) { s.sk.stelle(b.P, this.daten, b.zeile * this.br * 4); b.gezeigt = true; }
      lage(b, _bm); im.setMatrixAt(i, _bm); g.zeile.setX(i, b.zeile); g.cJ.array.set(b.f.cJ, i * 4); g.cH.array.set(b.f.cH, i * 4); g.cA.array.set(b.f.cA, i * 4);
    }
    this.tex.needsUpdate = true;
    for (const s of this.sorten) for (const im of [s.nah, s.fern]) { im.visible = im.count > 0; if (im.count) { im.instanceMatrix.needsUpdate = true; for (const k of ['zeile', 'cJ', 'cH', 'cA']) im.geometry.attributes[k].needsUpdate = true; } }
  }
}

// ------------------------------------------------------------------ Der Fahrer selbst
const pB = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), sDump = new THREE.Vector3();
const OBEN = new THREE.Vector3(0, 1, 0);
/** Der Fahrer als realistischer Mensch: folgt der Haltung des alten Knochenmodells (skier.js) in dessen Körperachsen. */
/** Weite Freeski-Kleidung für den Fahrer: Stoff lockerer, Jacke hängt über die Hose, Hosenbeine fallen in Falten über den
 *  Schuh. Kennung kern.z: 10 Hosenbein, 14 Jackensaum (der Shader färbt danach). */
function weit(m, nk, J) {
  const sy = 1.59 / J.Head.y, dom = (i) => { let b = 0; for (let a = 1; a < 4; a++) if (m.sw[i * 4 + a] > m.sw[i * 4 + b]) b = a; return BONES[m.si[i * 4 + b]]; };
  const rumpf = [], S = (a, b, x) => glatt(a, b, x);
  for (let i = 0; i < nk; i++) {
    if (m.kern[i * 4] || m.kern[i * 4 + 1] > 200) continue;
    const n = dom(i), x = m.a[i * 3], y = m.a[i * 3 + 1], z = m.a[i * 3 + 2], bein = /Thigh|Shin/.test(n), innen = bein && m.nr[i * 4] * Math.sign(x) < 0;
    let d = n.startsWith('Fore') ? 0.013 : n.startsWith('Upper') ? 0.015 : n.startsWith('Thigh') ? 0.017 : n.startsWith('Shin') ? 0.02 : n === 'Neck' ? 0.002 : 0.013;
    if (/Thigh|Shin/.test(n)) d += 0.013 * S(0.66, 0.53, y);   // am Knie so weit wie das Hosenbein darunter
    if (innen) d *= 0.35;
    if (n.startsWith('Shin') && y < 0.47) {   // steckt unter dem weiten Hosenbein
      const F = J['Foot' + n.slice(-1)], t = 0.72 + 0.28 * S(0.36, 0.47, y); m.a[i * 3] = F.x + (x - F.x) * t; m.a[i * 3 + 2] = F.z + 0.012 + (z - F.z - 0.012) * t; continue;
    }
    for (let a = 0; a < 3; a++) m.a[i * 3 + a] += m.nr[i * 4 + a] / 127 * d;
    if (/Hips|Spine|Chest|Thigh/.test(n) && y > 0.7 && y < 1.15) rumpf.push([m.a[i * 3], m.a[i * 3 + 1], m.a[i * 3 + 2]]);
  }
  const neu = { a: [], kern: [], si: [], sw: [], idx: [] }, start = m.n;
  const rohr = (zeilen, spalten, punkt, gewicht, kenn) => {
    const o = start + neu.a.length / 3;
    for (let j = 0; j <= zeilen; j++) for (let i = 0; i < spalten; i++) {
      const p = punkt(j / zeilen, i / spalten * Math.PI * 2), g = gewicht(p, j / zeilen); neu.a.push(...p); neu.kern.push(0, 0, kenn, 0);
      for (let a = 0; a < 4; a++) { neu.si.push(g[a] ? BI[g[a][0]] : 0); neu.sw.push(g[a] ? Math.round(g[a][1] * 255) : 0); }
    }
    for (let j = 0; j < zeilen; j++) for (let i = 0; i < spalten; i++) { const q = (i + 1) % spalten, a = o + j * spalten, b = a + spalten; neu.idx.push(a + i, b + i, a + q, a + q, b + i, b + q); }
  };
  // Hosenbeine
  for (const s of ['L', 'R']) {
    const F = J['Foot' + s], kn = J['Shin' + s], sg = Math.sign(F.x);
    rohr(26, 36, (t, w) => {
      const vorn = Math.cos(w), seit = Math.sin(w), saum = 0.082 + 0.042 * Math.max(0, vorn), y = THREE.MathUtils.lerp(0.56, saum, t), q = S(0, 0.8, t);
      const falten = 0.05 * S(0.35, 0.8, t) * Math.sin(y * 105 + 1.7 * Math.sin(w * 2 + sg) + sg) + 0.035 * S(0.1, 0.5, t) * Math.sin(w * 5 + sg * 2 + y * 14);
      const rx = THREE.MathUtils.lerp(0.068, 0.094, q) + 0.008 * t, rz = THREE.MathUtils.lerp(0.076, 0.132, S(0, 0.68, t)) + 0.012 * t, k = t > 0.985 ? 0.955 : 1 + falten;
      return [THREE.MathUtils.lerp(F.x, kn.x, S(0.25, 0.5, y)) + seit * rx * k, y, THREE.MathUtils.lerp(F.z - 0.012 + 0.018 * S(0.2, 0.08, y), kn.z, S(0.3, 0.52, y)) + vorn * rz * k];
    }, (p) => { const f = 0.5 * S(0.26, 0.09, p[1]) || 0; return [['Shin' + s, 1 - f], ['Foot' + s, f]]; }, 10);
  }
  // Jackensaum: folgt dem Umriss der Hüfte und steht unten ab
  const zc = rumpf.reduce((a, p) => a + p[2], 0) / rumpf.length, NW = 48, NY = 9, Rr = [];
  for (let j = 0; j <= NY; j++) {
    const y = THREE.MathUtils.lerp(1.0, 0.765, j / NY), r = new Float32Array(NW);
    for (const p of rumpf) if (Math.abs(p[1] - y) < 0.035) { const w = Math.atan2(p[0], p[2] - zc), l = Math.hypot(p[0], p[2] - zc), c = Math.round((w / (Math.PI * 2) + 1) * NW) % NW; for (let e = -1; e <= 1; e++) { const q = (c + e + NW) % NW; r[q] = Math.max(r[q], l); } }
    for (let e = 0; e < 3; e++) { const a = r.slice(); for (let i = 0; i < NW; i++) r[i] = Math.max(a[i], (a[(i + 1) % NW] + a[i] * 2 + a[(i + NW - 1) % NW]) / 4); }
    const g = r.slice(); for (let e = 0; e < 3; e++) { const a = g.slice(); for (let i = 0; i < NW; i++) g[i] = (a[(i + 1) % NW] + a[i] * 2 + a[(i + NW - 1) % NW]) / 4; }
    Rr.push(g);
  }
  rohr(NY + 1, NW, (t, w) => {
    const j = Math.min(NY, Math.round(t * (NY + 1))), letzte = Math.round(t * (NY + 1)) > NY, i = Math.round(w / (Math.PI * 2) * NW) % NW, u = j / NY, hinten = Math.max(0, -Math.cos(w));
    const r = Math.max(Rr[j][i], j ? Rr[j - 1][i] * 0.97 : 0) + THREE.MathUtils.lerp(-0.006, 0.02, S(0, 0.5, u)) + 0.006 * u * Math.sin(w * 7 + 1) - (letzte ? 0.014 : 0);
    return [Math.sin(w) * r, THREE.MathUtils.lerp(1.0, 0.765, u) - 0.02 * hinten * u + (letzte ? 0.004 : 0), zc + Math.cos(w) * r];
  }, (p) => { const o = 0.4 * S(0.9, 1.0, p[1]), b = 0.42 * S(0.95, 0.8, p[1]) * S(0.02, 0.12, Math.abs(p[0])); return [['Hips', 1 - o - b], ['Spine', o], [p[0] > 0 ? 'ThighL' : 'ThighR', b]]; }, 14);
  // zusammenfügen, Normalen der neuen Teile aus den Flächen
  const k = neu.a.length / 3, N = new Float32Array(k * 3), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), P = (i) => new THREE.Vector3(neu.a[i * 3], neu.a[i * 3 + 1], neu.a[i * 3 + 2]);
  for (let t = 0; t < neu.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((q) => neu.idx[t + q] - start), A = P(a); e1.subVectors(P(b), A); e2.subVectors(P(c), A); e1.cross(e2); for (const q of [a, b, c]) { N[q * 3] += e1.x; N[q * 3 + 1] += e1.y; N[q * 3 + 2] += e1.z; } }
  const an = (alt, n, w, T) => { const r = new T((start + k) * w); r.set(alt); r.set(n, start * w); return r; }, nr = [], ruhe = [];
  for (let i = 0; i < k; i++) { const l = 127 / (Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1); nr.push(N[i * 3] * l, N[i * 3 + 1] * l, N[i * 3 + 2] * l, 0); ruhe.push(neu.a[i * 3] * 16000, neu.a[i * 3 + 1] * sy * 16000, (neu.a[i * 3 + 2] - J.Chest.z) * 16000, 0); }
  const leer = (w) => new Array(k * w).fill(0);
  return { n: start + k, a: an(m.a, neu.a, 3, Float32Array), b: an(m.b, leer(3), 3, Float32Array), nr: an(m.nr, nr, 4, Int8Array), uv: an(m.uv, leer(2), 2, Uint16Array), ruhe: an(m.ruhe, ruhe, 4, Int16Array), kern: an(m.kern, neu.kern, 4, Uint8Array),
    fb: an(m.fb, leer(4), 4, Uint8Array), si: an(m.si, neu.si, 4, Uint8Array), sw: an(m.sw, neu.sw, 4, Uint8Array), idx: Uint32Array.from([...m.idx, ...neu.idx]) };
}

// Maße des alten Gipfelsturm-Körpers (tools/blender_skier.py, Ruhehaltung, Blick nach -z): Hüfte 1,0 m (halbe Breite 0,21,
// halbe Tiefe 0,16), Brust 1,33 m (0,23 / 0,17). Kopfteile aus gear.js sitzen über einem Helm mit Mitte bei 1,755 m.
const ALT = { hy: 1.0, hx: 0.21, hz: 0.16, cy: 1.33, cx: 0.23, cz: 0.17, ky: 1.755, kr: 0.135 };
const HELD_U = (o) => ({ cJ: [...rgb(o.jacket), 120], cH: [...rgb(o.pants), 255], cA: [...rgb(o.accent), 255] });

/** Der Fahrer als realistischer Mensch (Gipfelsturm): folgt der Haltung des Knochenmodells aus skier.js in dessen Körperachsen.
 *  Weite Freeski-Kleidung mit Kapuze, Helm und Brille; trägt er ein Kopfteil aus dem Shop, sitzt es statt des Helms auf dem Kopf.
 *  Ausrüstung aus gear.js (Gürtel, Startnummer, Rucksack, Kopfteile) wird über adapter() vom alten auf diesen Körper umgerechnet. */
export class Held {
  constructor(parts) {
    const fig = parts.figs.find((f) => f.name === 'Male_Adult_02') || parts.figs[0]; this.fig = fig; this.J = fig.J;
    this.farben = HELD_U({ jacket: '#b8281c', accent: '#eef1f3', pants: '#1b232b' });
    this.egoU = { uEgo: { value: 0 } };
    this.mat = leuteMaterial(parts, 'einzeln', undefined, this.egoU); this.mat.transparent = true;
    this.geos = {};
    this.mesh = new THREE.SkinnedMesh(this.geoFor('helm'), this.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.renderOrder = 10;
    this.kopf = 'helm';
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.mesh.add(b); return b; });
    this.mesh.bind(new THREE.Skeleton(this.bones, BONES.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    // In der Ego-Sicht sind nur die Handschuhe da: ein dunkles Polster füllt die Stulpe, sonst schaut man hinein
    const aG = new THREE.SphereGeometry(0.05, 20, 14).scale(1, 0.75, 1), aM = new THREE.MeshStandardMaterial({ color: '#23262c', roughness: 0.85 });
    this.aermel = Object.fromEntries(['L', 'R'].map((a) => { const m = new THREE.Mesh(aG, aM); m.visible = false; m.frustumCulled = false; m.renderOrder = 10; this.mesh.add(m); return [a, m]; }));
    this.Q = Object.fromEntries(BONES.map((n) => [n, new THREE.Quaternion()])); this.P = Object.fromEntries(BONES.map((n) => [n, new THREE.Vector3()]));
    this.t = Array.from({ length: 6 }, () => new THREE.Vector3()); this.q = Array.from({ length: 3 }, () => new THREE.Quaternion());
  }
  /** Netz mit Helm ('helm') oder ohne ('frei'), einmal gebaut und gemerkt. Misst dabei den Rumpf für die Ausrüstung. */
  geoFor(kopf) {
    if (this.geos[kopf]) return this.geos[kopf];
    const fig = this.fig, aus = kopf === 'helm' ? { kopf: 'helm', brille: 'auf', kapuze: true } : { kopf: 'frei', brille: '', kapuze: true };
    const m = faerben(weit(mensch(fig, aus, null, false), fig.nah.n, fig.J), this.farben), g = geo(m); g.deleteAttribute('posB');
    g.setAttribute('skinIndex', new THREE.BufferAttribute(m.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(m.sw, 4, true));
    if (!this.rumpf) this.rumpf = messeRumpf(m, fig.nah.n, fig.J);
    return (this.geos[kopf] = g);
  }
  /** Mit Helm oder frei (für Kopfteile aus dem Shop). */
  setKopf(frei) {
    const k = frei ? 'frei' : 'helm'; if (k === this.kopf) return;
    this.kopf = k; this.mesh.geometry = this.geoFor(k); this.faerben();
  }
  /** Farben: Jacke, Akzent (Schulterpasse, Kapuze, Helm), Hose. */
  anziehen(jacket, accent, pants) { this.farben = HELD_U({ jacket, accent, pants }); this.faerben(); }
  faerben() {
    for (const k of ['cJ', 'cH', 'cA']) { const a = this.mesh.geometry.attributes[k], c = this.farben[k]; for (let i = 0; i < a.count; i++) a.array.set(c, i * 4); a.needsUpdate = true; }
  }
  /** Gruppe am Knochen ('Hips', 'Chest', 'Head'), in der Teile in den Maßen des alten Körpers richtig sitzen. */
  adapter(bone) {
    const g = new THREE.Group(), R = this.rumpf, J = this.J; g.matrixAutoUpdate = false;
    const umkehr = new THREE.Matrix4().makeRotationY(Math.PI);   // alter Körper blickt nach -z, dieser nach +z
    if (bone === 'Head') {
      // Kopf der Figur (vermessen): Scheitel 1,81 m, Stirn bei 1,72 bis 1,75 m mit rund 9,5 cm halber Breite, Mitte 2,5 cm vor dem Kopfgelenk.
      // Der alte Helmkopf hatte 13,5 cm Halbmesser um 1,755 m; so sitzen Mütze, Krone und Zylinder auf dem Haar statt darüber.
      const s = 0.71;
      g.matrix.makeTranslation(0, J.Head.y + 0.073, J.Head.z + 0.017).multiply(umkehr).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(0, -ALT.ky, 0));
    } else {
      const sy = (R.cy - R.hy) / (ALT.cy - ALT.hy), sx = (R.hx + R.cx) / (ALT.hx + ALT.cx), sz = (R.hz + R.cz) / (ALT.hz + ALT.cz);
      g.matrix.makeTranslation(0, R.hy, R.z).multiply(umkehr).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)).multiply(new THREE.Matrix4().makeTranslation(0, -ALT.hy, 0));
    }
    this.bones[BI[bone]].add(g);
    return g;
  }
  /** Feinsitz einzelner Kopfteile auf dem echten Gesicht (in den alten Maßen): Stirnband auf die Stirn, Karottennase auf die Nase. */
  passe(grp, kind) {
    if (kind === 'headband') { grp.position.y = 0.07; for (const o of grp.children) { o.rotation.x -= 0.14; o.scale.x *= 0.84; o.scale.y *= 0.9; o.scale.z *= 0.8; } }   // vorne tiefer, hinten höher, wie ein echtes Stirnband
    if (kind === 'tophat') for (const o of grp.children) if (o.geometry && o.geometry.type === 'ConeGeometry') o.position.y += 0.045;
  }
  /** Startnummer unter die Kapuze, mit etwas Abstand zur weiten Jacke. */
  passeKoerper(items, kind) {
    if (kind === 'racer') for (const o of items.ch.children) { o.position.y -= 0.045; o.position.z *= 1.1; }
  }
  ego(on) { this.egoU.uEgo.value = on ? 1 : 0; for (const a in this.aermel) this.aermel[a].visible = !!on; }
  ik(a, b, c, ziel, pole) {
    const { Q, P, J } = this, [d, mid, end, r] = this.t, l1 = J[a].distanceTo(J[b]), l2 = J[b].distanceTo(J[c]);
    d.copy(ziel).sub(P[a]); const L = Math.min(Math.max(d.length(), 0.12), (l1 + l2) * 0.999); d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); pole.addScaledVector(d, -pole.dot(d)).normalize();
    mid.copy(P[a]).addScaledVector(d, x).addScaledVector(pole, h); end.copy(P[a]).addScaledVector(d, L);
    aim(Q[a], Q[PARENT[a]], r.subVectors(J[b], J[a]), v2.subVectors(mid, P[a])); P[b].copy(mid);
    aim(Q[b], Q[a], r.subVectors(J[c], J[b]), v2.subVectors(end, mid)); P[c].copy(end); Q[c].copy(Q[b]);
  }
  folge(sk) {
    const { Q, P, J } = this, [qp, qc, qh] = this.q, pt = this.t[4], pole = this.t[5];
    sk.bones[0].matrix.decompose(v1, qp, sDump); sk.bones[1].matrix.decompose(v1, qc, sDump); sk.bones[2].matrix.decompose(v1, qh, sDump);
    P.Hips.set(0, 0.985, 0.0).applyMatrix4(sk.bones[0].matrix); Q.Hips.copy(qp).multiply(pB);
    Q.Spine.copy(qp).slerp(qc, 0.5).multiply(pB); Q.Chest.copy(qc).multiply(pB); Q.Neck.copy(qc).slerp(qh, 0.5).multiply(pB); Q.Head.copy(qh).multiply(pB);
    for (const n of ['Spine', 'Chest', 'Neck', 'Head', 'UpperArmL', 'UpperArmR', 'ThighL', 'ThighR']) P[n].subVectors(J[n], J[PARENT[n]]).applyQuaternion(Q[PARENT[n]]).add(P[PARENT[n]]);
    for (const k of sk.sides) {
      const s = k.side < 0 ? 'L' : 'R';
      this.ik(`UpperArm${s}`, `ForeArm${s}`, `Hand${s}`, k.hand, pole.set(k.side * 0.62, -0.62, 0.42));
      if (k.pole.visible) k.pole.position.add(P['Hand' + s]).sub(k.hand);   // der Stock bleibt in der Hand, auch wenn der Arm nicht so weit reicht
      const ae = this.aermel[s]; if (ae.visible) { pt.subVectors(P['ForeArm' + s], P['Hand' + s]).normalize(); ae.quaternion.setFromUnitVectors(OBEN, pt); ae.position.copy(P['Hand' + s]).addScaledVector(pt, 0.025); }
      const boot = k.foot.children[0];
      pt.set(0, J.FootL.y, 0.002).applyMatrix4(boot.matrix).applyMatrix4(k.foot.matrix);
      this.ik(`Thigh${s}`, `Shin${s}`, `Foot${s}`, pt, pole.set(k.side * 0.12, 0.25, -1)); Q['Foot' + s].copy(k.foot.quaternion).multiply(pB);
    }
    for (let i = 0; i < BONES.length; i++) { const n = BONES[i], b = this.bones[i]; b.matrix.compose(P[n], Q[n], ONE).multiply(mT.makeTranslation(-J[n].x, -J[n].y, -J[n].z)); b.matrixWorldNeedsUpdate = true; }
  }
}

/** Rumpf der Figur in Ruhehaltung: Höhe, halbe Breite und Tiefe an Hüfte und Brust, Mitte in z (nur Rumpfpunkte, ohne Arme). */
function messeRumpf(m, nk, J) {
  const R = { hy: J.Hips.y + 0.07, cy: J.Chest.y + 0.16 }, top = (y) => {
    let x = 0, z0 = 1, z1 = -1;
    for (let i = 0; i < nk; i++) {
      if (m.kern[i * 4] || m.kern[i * 4 + 1] > 0) continue;
      const yy = m.a[i * 3 + 1]; if (Math.abs(yy - y) > 0.025) continue;
      let b = 0; for (let a = 1; a < 4; a++) if (m.sw[i * 4 + a] > m.sw[i * 4 + b]) b = a;
      if (!/Hips|Spine|Chest/.test(BONES[m.si[i * 4 + b]])) continue;
      x = Math.max(x, Math.abs(m.a[i * 3])); z0 = Math.min(z0, m.a[i * 3 + 2]); z1 = Math.max(z1, m.a[i * 3 + 2]);
    }
    return [x, (z1 - z0) / 2, (z1 + z0) / 2];
  };
  [R.hx, R.hz, R.z] = top(R.hy); [R.cx, R.cz] = top(R.cy);
  return R;
}
