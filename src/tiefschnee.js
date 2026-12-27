// Tiefschnee: feine Spurenkarte um den Fahrer (Rinne, Aufwurf, aufgewühlter und gepresster Schnee) und eine fein aufgelöste
// Pulverschicht, die sich im Grafikchip nach dieser Karte verformt. Gilt für die Stufen Mittel bis Ultra (Q.tief). Niedrig und
// Sparsam behalten die einfache Schicht aus powder.js. Die Fahrphysik bleibt unberührt.
import * as THREE from 'three';
import * as C from './course.js';
import { snowUniforms, makeSnowMaterial } from './snow.js';
import { PowderPatch, PATCH_SINK } from './powder.js';

const RAND = 4;       // m, so weit darf sich der Fahrer von der Kartenmitte entfernen, bevor sie nachrückt
const F = 12, MAX = 1024;   // Werte je Stempel, höchstens so viele je Bild
const lerp = (a, b, t) => a + (b - a) * t;
/** Schichtdicke in m wie dick() im Schnee-Shader: 2 cm auf fester Piste, gut 30 cm im vollen Pulver. */
export const dick = (pow) => { const k = Math.min(1, Math.max(0, (pow - 0.18) / 0.4)); return 0.3 * k * k * (3 - 2 * k) + 0.02; };

export class NahSpuren {
  constructor(renderer, n = 2048, m = 44) {
    this.r = renderer; this.n = n; this.m = m;
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
    this.a = new THREE.WebGLRenderTarget(n, n, o); this.b = new THREE.WebGLRenderTarget(n, n, o);
    this.x = this.z = 0; this.leer = true; this.zahl = 0; this.letzt = [null, null]; this.cam = new THREE.Camera();
    const g = this.g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ib = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * F), F).setUsage(THREE.DynamicDrawUsage);
    ['aOrt', 'aForm', 'aArt'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4)));
    // aOrt: Spitze und Ende der Auflage. aForm: Tiefe 0 bis 1, halbe Breite, seitlicher Schub, Schichtdicke. aArt: Versatz, Körper (0/1), Pulver
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uB: { value: new THREE.Vector3() } }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec4 aOrt, aForm, aArt; uniform vec3 uB; varying vec2 vL, vW; varying vec4 vF, vA; varying float vLang;
        void main(){ vec2 h = aOrt.xy - uB.xy, t = aOrt.zw - uB.xy, d = h - t; float l = max(length(d), 1e-4); d /= l; vec2 q = vec2(-d.y, d.x);
          float R = aArt.y > 0.5 ? aForm.y * 2.4 : aForm.y + abs(aArt.x) + 0.12 + aForm.w * aForm.x * 1.6 + abs(aForm.z) * 0.3, vor = aArt.y > 0.5 ? R : 0.3;
          vL = vec2(position.x * R, mix(-vor, l + vor, position.y)); vF = aForm; vA = aArt; vLang = l; vec2 w = t + q * vL.x + d * vL.y; vW = aOrt.zw + q * vL.x + d * vL.y;
          gl_Position = vec4(w / uB.z * 2.0, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vL, vW; varying vec4 vF, vA; varying float vLang;
        float h(vec2 p){ vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float r1 = n(vW * 9.0), r2 = n(vW * 31.0), k = (r1 * 0.65 + r2 * 0.35) - 0.5, D = vF.w, d = vF.x * D, pul = vA.z;
          if (vA.y > 0.5) {                                        // Körper oder Landung: Mulde mit Wall
            float l = length(vL - vec2(0.0, vLang * 0.5)) / vF.y + k * 0.5, t = vF.x * (1.0 - smoothstep(0.35, 1.05, l)), w = smoothstep(0.75, 1.15, l) * (1.0 - smoothstep(1.2, 2.2, l));
            gl_FragColor = vec4(t, w * vF.x * 0.4 * (0.5 + r1), max(step(0.01, t) * 0.9, w * r2 * 1.4), 0.4 * step(0.02, t)); return; }
          float ende = (1.0 - smoothstep(vLang - 0.02, vLang + 0.24, vL.y)) * smoothstep(-0.16, 0.0, vL.y);
          float u = vL.x - vA.x, a = abs(u), hb = vF.y + d * 0.16 * k, wand = 0.008 + 0.42 * d;
          float rinne = vF.x * (1.0 - smoothstep(hb, hb + wand, a)) * ende; rinne *= mix(1.0, 0.94 + 0.12 * k, pul);
          float schub = clamp(1.0 + vF.z * sign(u) * 1.6, 0.0, 2.6), m = hb + wand + 0.02 + 0.3 * d + abs(vF.z) * 0.05, b = 0.022 + 0.36 * d + abs(vF.z) * 0.08, am = (a - m) / b;
          float wall = exp(-am * am) * (vF.x * mix(0.3, 0.44, pul) + abs(vF.z) * 0.12) * schub * ende * (0.75 + k);
          float wild = max((1.0 - smoothstep(hb, hb + wand * 1.6, a)) * mix(0.25, 0.75, pul), smoothstep(0.02, 0.14, wall) * (0.45 + r2)) * ende;
          gl_FragColor = vec4(rinne, max(wall, 0.0), wild, (1.0 - smoothstep(hb * 0.8, hb + 0.02, a)) * ende);
        }`,
    });
    this.szene = new THREE.Scene(); const me = new THREE.Mesh(g, this.mat); me.frustumCulled = false; this.szene.add(me);
    this.kMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, uV: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 u; void main(){ u = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform vec2 uV; varying vec2 u; void main(){ vec2 p = u + uV; gl_FragColor = any(lessThan(p, vec2(0.0))) || any(greaterThan(p, vec2(1.0))) ? vec4(0.0) : texture2D(t, p); }',
    });
    this.kopie = new THREE.Scene(); const km = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.kMat); km.frustumCulled = false; this.kopie.add(km);
  }
  #setze(hx, hz, tx, tz, cut, hb, schub, D, versatz, koerper, pul) {
    if (this.zahl >= MAX) return; const o = this.zahl++ * F, a = this.ib.array;
    a[o] = hx; a[o + 1] = hz; a[o + 2] = tx; a[o + 3] = tz; a[o + 4] = cut; a[o + 5] = hb; a[o + 6] = schub; a[o + 7] = D; a[o + 8] = versatz; a[o + 9] = koerper; a[o + 10] = pul; a[o + 11] = 0;
  }
  /** Ski oder Brett liegt von (tx, tz) bis (hx, hz) auf. Zwischen zwei Bildern wird die Lage in feinen Schritten ergänzt. */
  ski(i, hx, hz, tx, tz, { cut, hb, schub = 0, versatz = 0, pow = 0 }) {
    const L = this.letzt[i], D = dick(pow), pul = Math.min(1, Math.max(0, (pow - 0.15) / 0.4)); let n = 1;
    const weg = L ? Math.max(Math.hypot(hx - L.hx, hz - L.hz), Math.hypot(tx - L.tx, tz - L.tz)) : 0;
    if (L && weg < 0.004) return;
    if (L && weg < 4) {
      // quer zur Längsachse fein (sonst entstehen Streifen), längs reicht ein grober Schritt
      const dx = hx - tx, dz = hz - tz, l = Math.hypot(dx, dz) || 1, q1 = Math.abs((hx - L.hx) * dz - (hz - L.hz) * dx) / l, q2 = Math.abs((tx - L.tx) * dz - (tz - L.tz) * dx) / l;
      n = Math.min(24, Math.max(1, Math.ceil(Math.max(q1, q2) / 0.045), Math.ceil(weg / 0.35)));
    }
    for (let k = 1; k <= n; k++) { const t = k / n; if (L && n > 1) this.#setze(lerp(L.hx, hx, t), lerp(L.hz, hz, t), lerp(L.tx, tx, t), lerp(L.tz, tz, t), lerp(L.cut, cut, t), hb, schub, D, versatz, 0, pul); else this.#setze(hx, hz, tx, tz, cut, hb, schub, D, versatz, 0, pul); }
    this.letzt[i] = { hx, hz, tx, tz, cut };
  }
  mulde(x, z, rad, cut, pow) { this.#setze(x, z + 0.001, x, z, cut, rad, 0, dick(pow), 0, 1, Math.min(1, pow * 2)); }
  luft() { this.letzt[0] = this.letzt[1] = null; }
  clear() { this.leer = true; this.zahl = 0; this.luft(); }
  update(px, pz) {
    // Die Karte wandert in Schritten von einigen Metern mit, nicht bei jedem Bild: Umkopieren ist teuer
    const weit = this.leer || Math.max(Math.abs(px - this.x), Math.abs(pz - this.z)) > RAND, tx = this.m / this.n, nx = weit ? Math.round(px / tx) * tx : this.x, nz = weit ? Math.round(pz / tx) * tx : this.z;
    const r = this.r, alt = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
    if (this.leer || nx !== this.x || nz !== this.z) {
      this.kMat.uniforms.t.value = this.a.texture; if (this.leer) this.kMat.uniforms.uV.value.set(9, 9); else this.kMat.uniforms.uV.value.set((nx - this.x) / this.m, (nz - this.z) / this.m);
      this.leer = false; r.setRenderTarget(this.b); r.render(this.kopie, this.cam); [this.a, this.b] = [this.b, this.a]; this.x = nx; this.z = nz;
    }
    if (this.zahl) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, this.zahl * F); this.ib.needsUpdate = true; this.g.instanceCount = this.zahl; this.mat.uniforms.uB.value.set(nx, nz, this.m); r.setRenderTarget(this.a); r.render(this.szene, this.cam); this.zahl = 0; }
    r.setRenderTarget(alt); r.autoClear = ac;
    snowUniforms.uNah.value = this.a.texture; snowUniforms.uNahB.value.set(nx, nz, this.m, 1 / this.n); snowUniforms.uNahP.value.set(px, pz, this.m / 2 - RAND - 0.5);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.g.dispose(); this.mat.dispose(); this.kMat.dispose(); }
}

const GRUND = 0.5, NB = 64;   // Gitterweite und Größe des Speichers mit den Geländewerten (umlaufend beschrieben)
/** Feine Pulverschicht. Höhe, Normale und Pulveranteil kommen wie bisher aus dem Gelände-Gitter, aber in einem umlaufenden
 *  Speicher: Beim Weiterfahren wird nur die neue Reihe gerechnet. Alles Feine macht der Vertex-Shader. */
export class TiefPatch extends PowderPatch {
  constructor(scene, fein = 10, zellen = 400) {
    super({ add() {} }, GRUND, 2); this.geo.dispose(); this.mesh.material.dispose(); this.fein = fein;
    const N = zellen, p = new Float32Array((N + 1) * (N + 1) * 3), ix = new Uint32Array(N * N * 6), h = N / 2; let o = 0;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { p[o++] = i - h; p[o++] = 0; p[o++] = j - h; }
    o = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if ((i + j) & 1) { ix[o++] = a; ix[o++] = c; ix[o++] = b; ix[o++] = b; ix[o++] = c; ix[o++] = d; } else { ix[o++] = a; ix[o++] = c; ix[o++] = d; ix[o++] = a; ix[o++] = d; ix[o++] = b; } }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    // Ohne Normalen schaltet three.js auf flache Dreiecke um. Den echten Wert setzt der Vertex-Shader.
    const nn = new Int8Array((N + 1) * (N + 1) * 4); for (let i = 1; i < nn.length; i += 4) nn[i] = 127; g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nn, 4), 3, 0, true)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const tex = () => { const t = new THREE.DataTexture(new Float32Array(NB * NB * 4), NB, NB, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; return t; };
    this.t0 = tex(); this.t1 = tex(); this.halb = Math.ceil(h / fein) + 2;
    this.u = { uG0: { value: this.t0 }, uG1: { value: this.t1 }, uGM: { value: new THREE.Vector4() }, uGF: { value: new THREE.Vector2(GRUND / fein, h / fein * GRUND) } };
    this.mesh = new THREE.Mesh(g, makeSnowMaterial({ patch: true, fein: this.u })); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false; scene.add(this.mesh);
    this.mesh.renderOrder = -1;   // zuerst zeichnen: der verdeckte Boden darunter wird dann nicht noch einmal beleuchtet
    this.reihe = new Float32Array(NB);
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); this.t0.dispose(); this.t1.dispose(); }
  reset() { this.cx = NaN; if (this.mesh) this.mesh.visible = false; }
  update(px, pz, aktiv) {
    const m = this.mesh; if (!aktiv) { m.visible = false; return; }
    const ix = Math.round(px / GRUND), iz = Math.round(pz / GRUND);
    if (ix === this.cx && iz === this.cz) { m.visible = this.voll; return; }
    const at = this.sampler(); if (!at) { m.visible = false; return; }
    const H = this.halb, neu = !(Math.abs(ix - this.cx) <= 2 * H && Math.abs(iz - this.cz) <= 2 * H), A = this.t0.image.data, B = this.t1.image.data, w = (a) => ((a % NB) + NB) % NB;
    for (let j = iz - H; j <= iz + H; j++) for (let i = ix - H; i <= ix + H; i++) {
      if (!neu && Math.abs(i - this.cx) <= H && Math.abs(j - this.cz) <= H) continue;
      const x = i * GRUND, z = j * GRUND, s = at(x, z), k = (w(j) * NB + w(i)) * 4;
      A[k] = s.h - PATCH_SINK; A[k + 1] = (dick(s.w) - 0.02) * (0.85 + 0.15 * Math.sin(x * 0.9 + z * 0.7)); A[k + 2] = s.nx; A[k + 3] = s.nz; B[k] = s.p; B[k + 1] = s.u; B[k + 2] = s.w; B[k + 3] = s.a;
    }
    this.cx = ix; this.cz = iz; this.t0.needsUpdate = this.t1.needsUpdate = true; this.u.uGM.value.set(ix * GRUND, iz * GRUND, w(ix), w(iz));
    let mx = 0; for (let j = iz - H; j <= iz + H; j += 2) for (let i = ix - H; i <= ix + H; i += 2) mx = Math.max(mx, A[(w(j) * NB + w(i)) * 4 + 1]);
    this.voll = mx > 0.03; m.visible = this.voll;
  }
}
