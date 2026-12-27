// Schneestaub (Gischt an den Kanten) und schwebende Eiskristalle in der Luft.
import * as THREE from 'three';
import { snowUniforms } from './snow.js';

/** Vorgerechnete Schneewolken: drei Wolken und ein Brocken in einem Bild (R Deckkraft, G Helligkeit). Je Bildpunkt genügt so ein Blick in die Textur. */
let musterT = null;
function muster() {
  if (musterT) return musterT;
  const n = 128, d = new Uint8Array(n * n * 4 * 2), sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const netz = (f) => { const r = new Float32Array((f + 1) * (f + 1)).map(Math.random), h = (p, q) => r[q * (f + 1) + p]; return (x, y) => { x *= f; y *= f; const i = Math.min(f - 1, Math.floor(x)), j = Math.min(f - 1, Math.floor(y)); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; }; };
  for (let k = 0; k < 4; k++) {
    const o = [netz(4), netz(8), netz(18)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n, v = (y + 0.5) / n, f = o[0](u, v) * 0.55 + o[1](u, v) * 0.3 + o[2](u, v) * 0.15, l = Math.hypot(u - 0.5, v - 0.5), rand = sst(0.5, 0.4, l), q = ((y + (k >> 1) * n) * n * 2 + x + (k & 1) * n) * 2;
      d[q] = 255 * Math.min(1, k === 3 ? sst(0.46, 0.34, l + (f - 0.5) * 0.3) : sst(0.5, 0.08, l + (f - 0.5) * 0.45) * (0.75 + 0.6 * f) * rand);
      d[q + 1] = 255 * Math.min(1, Math.max(0, 0.58 + (f - 0.5) * 1.7));
    }
  }
  const t = musterT = new THREE.DataTexture(d, n * 2, n * 2, THREE.RGFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export class Spray {
  constructor(scene, max = 9000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.data = new Float32Array(max * 3); // Größe, Alpha, Wachstum
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.alp = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);   // Luftwiderstand je Teilchen: Brocken fliegen weit, Staub bleibt hängen
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uFocus: { value: new THREE.Vector3() }, uSunDir: snowUniforms.uSunDir, uMuster: { value: muster() } },
      vertexShader: `attribute vec3 aData; varying float vA; varying vec4 vK; varying vec3 vL; uniform vec3 uSunDir; uniform float uScale; uniform vec3 uFocus;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = -mv.z;
          // Wolken nahe an der Kamera werden durchsichtig, damit der Fahrer bei Stürzen sichtbar bleibt
          vA = aData.y * mix(0.3, 1.0, smoothstep(2.0, 8.0, dist));
          // große Wolken werden nahe am Fahrer durchsichtig: die Figur bleibt auch bei Sturz und im Pulver sichtbar
          vA *= mix(1.0, mix(0.55, 1.0, smoothstep(1.5, 5.5, length(position - uFocus))), max(aData.z, 0.0));
#ifdef TIEF
          float s = fract(float(gl_VertexID) * 0.618034), w = s * 6.2832, k = aData.z < -0.5 ? 3.0 : floor(s * 2.999); vec3 sv = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
          vK = vec4(cos(w) * 0.5, sin(w) * 0.5, 0.25 + 0.5 * mod(k, 2.0), 0.25 + 0.5 * floor(k * 0.5)); vL = vec3(sv.x * 1.5, -sv.y * 1.5, 0.98 + 0.05 * pow(max(dot(normalize(mv.xyz), sv), 0.0), 3.0));
#endif
          gl_PointSize = aData.x * uScale / max(0.1, dist); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec4 vK; varying vec3 vL; uniform sampler2D uMuster;
        void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q);
#ifdef TIEF
          // Tiefschnee: Wolken mit Struktur, zur Sonne hin hell; Brocken als kleine feste Klumpen
          if (d > 0.48) discard;
          vec2 f = texture2D(uMuster, vK.zw + vec2(q.x * vK.x - q.y * vK.y, q.x * vK.y + q.y * vK.x)).rg; float al = f.r * vA; if (al < 0.008) discard;
          gl_FragColor = vec4(mix(vec3(0.57, 0.70, 0.92), vec3(1.0), clamp(f.g + dot(q, vL.xy), 0.0, 1.0)) * vL.z, al); return;
#endif
          float a = smoothstep(0.5, 0.05, d) * vA; if (a < 0.004) discard;
          vec3 col = mix(vec3(0.78, 0.86, 1.0), vec3(1.0), smoothstep(0.25, -0.35, q.y) * 0.8 + 0.2);
          gl_FragColor = vec4(col * 0.98, a); }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  /** grav: Fallbeschleunigung, alpha: Deckkraft, grow: wie stark die Wolke aufquillt, drag: Luftwiderstand (1/s) */
  emit(x, y, z, vx, vy, vz, size, life, grav = 5.5, alpha = 0.55, grow = 2.2, drag = 2.2) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size0[i] = size;
    this.grav[i] = grav; this.alp[i] = alpha; this.grow[i] = grow; this.drag[i] = drag;
  }

  update(dt) {
    const { pos, vel, life, maxLife, data, size0, grav, alp, grow } = this, dr = this.drag;
    const drag0 = Math.exp(-dt * 2.2);
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (data[i * 3 + 1] !== 0) { data[i * 3] = 0; data[i * 3 + 1] = 0; } continue; }
      life[i] -= dt;
      const j = i * 3;
      const drag = dr[i] === 2.2 ? drag0 : Math.exp(-dt * dr[i]);
      vel[j] *= drag; vel[j + 1] = vel[j + 1] * drag - grav[i] * dt; vel[j + 2] *= drag;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      const t = Math.max(0, life[i] / maxLife[i]);
      data[j] = size0[i] * (1 + (1 - t) * grow[i]);
      data[j + 1] = (grow[i] < 0 ? Math.min(1, t * 4) : t * t) * alp[i] * Math.min(1, (1 - t) * 12);
      data[j + 2] = grow[i] > 2.3 ? 1 : grow[i] < 0 ? -1 : 0;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aData.needsUpdate = true;
  }

  /** Struktur und Licht in den Wolken an oder aus (Tiefschnee, tiefschnee.js). */
  setTief(on) { const d = this.mat.defines; if (!!d.TIEF === on) return; if (on) d.TIEF = 1; else delete d.TIEF; this.mat.needsUpdate = true; }
  setFocus(p) { this.mat.uniforms.uFocus.value.copy(p); }

  resize(h, fov) {
    this.mat.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }
}

export class DiamondDust {
  constructor(scene, count = 2800) {   // gezeichnet werden 1400, auf Ultra alle (setDrawRange in main.js)
    const p = new Float32Array(count * 3), r = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random();
      r[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(r, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 } },
      vertexShader: `attribute float aRnd; uniform float uTime; uniform vec3 uCam; uniform float uScale; varying float vA;
        void main(){
          vec3 box = vec3(60., 26., 60.);
          vec3 w = position * box + vec3(uTime*1.3 + sin(uTime*0.7 + aRnd*40.)*0.6, -uTime*(0.5 + aRnd*0.6), uTime*0.4);
          w = mod(w - uCam, box) - box*0.5 + uCam;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          float dist = -mv.z;
          float tw = pow(0.5 + 0.5*sin(uTime*(3. + aRnd*9.) + aRnd*100.), 6.0);
          vA = (0.18 + 0.82*tw) * smoothstep(30., 18., dist) * smoothstep(0.6, 3.0, dist);
          gl_PointSize = (0.035 + 0.05*aRnd) * uScale / max(0.3, dist);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA; if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.6, 1.65, 1.8), a); }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }
  update(time, cam) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uCam.value.copy(cam.position);
  }
  resize(h, fov) {
    this.mat.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }
}

/** Schneefall (Rennserie: Sturm, Nebel, Fackellauf): Flocken in einem Würfel um die Kamera, fallen schräg mit dem Wind,
 * taumeln leicht. Stärke 0 bis 1 regelt, wie viele gezeichnet werden; die Menge folgt zusätzlich der Grafikstufe. */
export class SnowFall {
  constructor(scene, count = 9000) {
    this.count = count;
    const p = new Float32Array(count * 3), r = new Float32Array(count);
    for (let i = 0; i < count; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); r[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(r, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 }, uWind: { value: 2.2 }, uSize: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute float aRnd; uniform float uTime; uniform vec3 uCam; uniform float uScale; uniform float uWind; uniform float uSize; varying float vA;
        void main(){
          vec3 box = vec3(56., 34., 56.);
          float fall = 1.3 + aRnd * 1.1;
          vec3 w = position * box + vec3(uTime * uWind * (0.7 + aRnd * 0.6) + sin(uTime * 1.3 + aRnd * 60.) * 0.5, -uTime * fall, uTime * 0.6 + cos(uTime * 1.1 + aRnd * 40.) * 0.4);
          w = mod(w - uCam, box) - box * 0.5 + uCam;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          float dist = -mv.z;
          vA = smoothstep(27., 14., dist) * smoothstep(1.2, 3.0, dist);   // ganz nah keine riesigen Flecken vor der Linse
          gl_PointSize = (0.05 + 0.06 * aRnd) * uSize * uScale / max(0.3, dist);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; uniform vec3 uLight;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, d) * vA * 0.85; if (a < 0.01) discard;
          gl_FragColor = vec4(uLight, a); }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
    scene.add(this.points);
  }
  /** k: Stärke 0 bis 1 (mal Grafikstufe), light: Farbe der Flocken (Nacht dunkler, bei Fackeln wärmer) */
  set(k, light, wind = 2.2, size = 1) {
    this.mat.uniforms.uWind.value = wind; this.mat.uniforms.uSize.value = size;
    const n = Math.round(this.count * Math.min(1, k));
    this.points.visible = n > 0;
    this.points.geometry.setDrawRange(0, n);
    if (light) this.mat.uniforms.uLight.value.setRGB(...light);
  }
  update(time, cam) { if (!this.points.visible) return; this.mat.uniforms.uTime.value = time; this.mat.uniforms.uCam.value.copy(cam.position); }
  resize(h, fov) { this.mat.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }
}
