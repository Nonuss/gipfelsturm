// Schnee: Material mit Glitzern, Pistenraupen-Rillen und Skispuren aus einem mitwandernden Render-Target.
import * as THREE from 'three';

export const snowUniforms = {
  uTrack: { value: null },
  uTrackCenter: { value: new THREE.Vector2() },
  uTrackSize: { value: 96 },
  uTrackRes: { value: 2048 },
  uPatchCell: { value: 0.5 },   // Gitterweite der Pulverschicht (powder.js)
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uClip: { value: new THREE.Vector3(0, 0, 1e9) },   // Heli-Berg: Kacheln nur innerhalb dieses Kreises (x, z, Radius)
  // Rennserie bei Nacht: Lichtinseln von Flutlicht oder Fackeln (x, z, Radius, Stärke), die 24 nächsten an der Kamera
  uLamps: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
  uLampN: { value: 0 },
  uLampCol: { value: new THREE.Color(1, 0.9, 0.75) },
  uNah: { value: null }, uNahB: { value: new THREE.Vector4(0, 0, 44, 1 / 2048) }, uNahP: { value: new THREE.Vector3(0, 0, 17) },   // feine Spurenkarte (tiefschnee.js)
};

// Tiefschnee (tiefschnee.js): Höhe der Spur in m. Kanäle: R Rinne, G Aufwurf (Anteil der Schichtdicke), B aufgewühlt, A gepresst
const NAH = /* glsl */ `
uniform sampler2D uNah; uniform vec4 uNahB; uniform vec3 uNahP;   // Mitte, Breite, Bildpunkt / Fahrer, Reichweite
float dick(float w){ float k = clamp((w - 0.18) / 0.4, 0.0, 1.0); return 0.3 * k * k * (3.0 - 2.0 * k) + 0.02; }
float nahF(vec2 w){ return smoothstep(uNahP.z, uNahP.z - 2.0, length(w - uNahP.xy)); }
vec4 nahS(vec2 w){ float f = nahF(w); return f > 0.0 ? texture2D(uNah, (w - uNahB.xy) / uNahB.z + 0.5) * f : vec4(0.0); }
float nahH(vec4 s, float D){ return (s.g * exp(-s.r * D * 26.0) - s.r) * D; }
`;
const FRAG_HEAD = /* glsl */ `
uniform sampler2D uTrack;
uniform vec2 uTrackCenter;
uniform float uTrackSize;
uniform float uTrackRes;
uniform vec3 uSunDir;
uniform vec3 uClip;
uniform vec4 uLamps[24];
uniform float uLampN;
uniform vec3 uLampCol;
varying float vSunF;
varying vec3 vSnowPos;
varying float vPiste;
varying float vU;
varying float vPow;
varying float vAO;
float snowGlint;
float snowTrack;
#ifdef TIEF
float dAO = 1.0, dStrahl = 1.0, dRinne = 0.0, dGrat = 0.0;
vec3 dGlitz = vec3(0.0);
${NAH}
#endif

float sHash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 sHash32(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
float sNoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(sHash12(i), sHash12(i+vec2(1,0)), f.x), mix(sHash12(i+vec2(0,1)), sHash12(i+vec2(1,1)), f.x), f.y);
}
float snowH(vec2 p, float nearF){
  float h = sNoise(p*0.9)*0.6 + sNoise(p*3.1)*0.25;
  h += sNoise(p*17.0)*0.07*nearF;
  return h;
}
float sastrugi(vec2 q){
  float n = sNoise(q) * 0.7 + sNoise(q * 2.3 + 5.1) * 0.3;
  return (1.0 - abs(2.0 * n - 1.0)) * (0.6 + 0.4 * sNoise(q * 0.31 + 2.0));
}
#ifdef TIEF
float nahG(vec2 w, float D){ return nahH(nahS(w), D); }
vec3 kristalle(vec2 w, vec3 N, vec3 V, float dist, float dichte){   // einzelne Kristalle, ihre Größe wächst mit der Entfernung
  vec3 H = normalize(V + uSunDir), s = vec3(0.0); float l = log2(max(dist, 1.0) * 0.55), a = floor(l), m = l - a;
  for (int i = 0; i < 2; i++) { float c = 0.0065 * exp2(a + float(i)); vec2 p = w / c, z = mod(floor(p), 4096.0); vec3 r = sHash32(z); vec2 o = fract(p) - 0.25 - 0.5 * r.xy;
    vec3 k = normalize(N + (sHash32(z + 17.3) - 0.5) * vec3(1.5, 0.5, 1.5)); float g = smoothstep(0.988, 0.9995, dot(k, H)) * step(r.z, dichte) * smoothstep(0.3, 0.08, length(o)); s += g * mix(vec3(1.0, 0.86, 0.7), vec3(0.75, 0.88, 1.0), sHash12(z + 5.1)) * (i == 0 ? 1.0 - m : m); }
  return s; }
#endif
float glintLayer(vec2 p, float scale, vec3 V, vec3 L){
  vec2 g = p*scale; vec2 id = floor(g); vec2 f = fract(g)-0.5;
  vec3 r = sHash32(id);
  vec2 off = (r.xy-0.5)*0.55;
  float dotMask = smoothstep(0.24, 0.06, length(f-off));
  vec3 rn = normalize(r*2.0-1.0 + vec3(0., 0.9, 0.));
  vec3 Hh = normalize(V+L);
  return dotMask * pow(max(dot(rn, Hh), 0.), 70.0);
}
`;

const FRAG_NORMAL = /* glsl */ `
#ifdef HELISUN
if (distance(vSnowPos.xz, uClip.xy) > uClip.z) discard;
#endif
{
  vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  vec3 toCam = cameraPosition - vSnowPos;
  float camDist = length(toCam);
  vec3 Vw = toCam / camDist;
  vec2 p = vSnowPos.xz;
  float rockF = smoothstep(0.72, 0.5, Nw.y);
  // Fels ist nie eine geschlossene Fläche: in Rinnen und auf Absätzen bleibt Schnee liegen
  rockF *= 0.3 + 0.7 * smoothstep(0.32, 0.62, sNoise(p * 0.085 + vec2(vSnowPos.y * 0.04, 0.0)) * 0.7 + sNoise(p * 0.31) * 0.3);
  // Wie viele Meter Boden deckt ein Bildpunkt ab? Details, die kleiner als ein paar Pixel wären, werden ausgeblendet –
  // sonst flimmern sie in der Ferne und das Bild wirkt pixelig (besonders bei niedriger Auflösung am Handy).
  float pxw = max(length(fwidth(p)), 1e-4);
#ifdef LOWQ
  // Niedrig: eine günstige Oktave Schneestruktur (nur nah und im Pulver), damit Tiefschnee nicht flach-weiß wirkt
  float fL = (1.0 - smoothstep(25.0, 140.0, camDist)) * (1.0 - smoothstep(0.08, 0.3, pxw));
  float l0 = sNoise(p*0.9), lx = sNoise((p+vec2(0.12,0.))*0.9), lz = sNoise((p+vec2(0.,0.12))*0.9);
  vec2 grad = vec2(lx-l0, lz-l0)/0.12 * 0.07 * fL * (1.0 - rockF) * (0.4 + 0.6*vPow);
#else
  float fNear = 1.0 - smoothstep(6.0, 40.0, camDist);
  float fMid = 1.0 - smoothstep(80.0, 320.0, camDist);
  float e = 0.05 + camDist*0.004;
  float h0 = snowH(p, fNear), hx = snowH(p+vec2(e,0.), fNear), hz = snowH(p+vec2(0.,e), fNear);
  float rough = mix(1.0, 0.35, vPiste) * (1.0 - rockF) * (1.0 - 0.6*vPow);
  vec2 grad = vec2(hx-h0, hz-h0)/e * 0.11 * fMid * rough * (1.0 - smoothstep(0.06, 0.3, pxw));
#ifdef ULTRA
  {
    // Ultra: vom Wind geformte Gangeln (Sastrugi) im unberührten Pulver, schräg zur Falllinie, mit scharfem Grat
    vec2 wq = vec2(p.x * 0.82 + p.y * 0.57, p.y * 0.82 - p.x * 0.57) * vec2(0.22, 0.9);
    float fR = (1.0 - smoothstep(25.0, 150.0, camDist)) * (1.0 - smoothstep(0.05, 0.22, pxw)) * vPow * (1.0 - rockF) * (1.0 - vPiste);
    float eR = 0.06 + camDist * 0.002;
    float r0 = sastrugi(wq), rx = sastrugi(wq + vec2(0.82, -0.57) * vec2(0.22, 0.9) * eR), rz = sastrugi(wq + vec2(0.57, 0.82) * vec2(0.22, 0.9) * eR);
    grad += vec2(rx - r0, rz - r0) / eR * 0.13 * fR;
    // feine Körnung ganz nah am Fahrer
    float fG = (1.0 - smoothstep(3.0, 14.0, camDist)) * (1.0 - smoothstep(0.004, 0.012, pxw)) * (1.0 - rockF);
    grad += (vec2(sNoise(p * 61.0), sNoise(p * 61.0 + 17.3)) - 0.5) * 0.12 * fG;
  }
#endif
#endif

  vec2 tuv = (p - uTrackCenter)/uTrackSize + 0.5;
  vec4 tr = vec4(0.);
  vec2 tgrad = vec2(0.);
  if (tuv.x > 0.003 && tuv.y > 0.003 && tuv.x < 0.997 && tuv.y < 0.997) {
    float tx = 2.0/uTrackRes;
    tr = texture2D(uTrack, tuv);
    tgrad.x = texture2D(uTrack, tuv+vec2(tx,0.)).r - texture2D(uTrack, tuv-vec2(tx,0.)).r;
    tgrad.y = texture2D(uTrack, tuv+vec2(0.,tx)).r - texture2D(uTrack, tuv-vec2(0.,tx)).r;
    vec2 b = min(tuv, 1.0-tuv);
    float fade = smoothstep(0.0, 0.06, min(b.x, b.y));
    tr *= fade; tgrad *= fade;
  }

#ifdef TIEF
  vec2 dGrad = vec2(0.0);
  {
    float D = dick(vPow), pul = smoothstep(0.15, 0.5, vPow); vec4 s = nahS(p);
    float nf = nahF(p);
    float ers = nf * mix(0.25, 1.0, pul);   // auf fester Piste bleibt die bisherige Spur, im Pulver ersetzt die feine Karte sie ganz
    tr = mix(tr, vec4(s.r * mix(0.9, 0.12, pul), s.b * mix(0.6, 0.15, pul), 0.0, 0.0), ers); tgrad *= 1.0 - ers;
    if (nf > 0.0 && rockF < 0.95) {
      float R = 0.11, R2 = 0.28, h0 = nahH(s, D);
      vec4 r1 = vec4(0.0), r2 = vec4(nahG(p + vec2(R2, 0.0), D), nahG(p - vec2(R2, 0.0), D), nahG(p + vec2(0.0, R2), D), nahG(p - vec2(0.0, R2), D));
      if (dot(abs(r2), vec4(1.0)) + abs(h0) > 0.0002) r1 = vec4(nahG(p + vec2(R, R), D), nahG(p + vec2(-R, R), D), nahG(p + vec2(R, -R), D), nahG(p - vec2(R, R), D));   // sonst keine Spur in der Nähe
      float hm = dot(r1, vec4(0.25)), hm2 = dot(r2, vec4(0.25)), wild = clamp(s.b, 0.0, 1.0);
      if (dot(abs(r1) + abs(r2), vec4(1.0)) + abs(h0) > 0.0005) {
        float t = max(uNahB.z * uNahB.w * 1.15, camDist * 0.0012);
        dGrad = vec2(nahG(p + vec2(t, 0.0), D) - nahG(p - vec2(t, 0.0), D), nahG(p + vec2(0.0, t), D) - nahG(p - vec2(0.0, t), D)) / (2.0 * t);
        dAO = 1.0 / (1.0 + max(0.0, (hm - h0) * 5.5 + (hm2 - h0) * 2.6)); dGrat = clamp((h0 - hm) * 9.0, 0.0, 1.0); dRinne = clamp(s.r * D * 5.0, 0.0, 1.0);
        // kurzer Sonnenstrahl über die Spurenkarte: Rinnen werfen echte Schatten in sich
        vec2 sd = uSunDir.xz; float steig = uSunDir.y + dot(Nw.xz, sd) / max(Nw.y, 0.3), z = 0.8 + 0.4 * sHash12(gl_FragCoord.xy);
        if (camDist < 45.0) for (int i = 1; i <= 6; i++) { float q = 0.035 * float(i) * z, hs = nahG(p + sd * q, D) - h0 - steig * q; dStrahl = min(dStrahl, 1.0 - smoothstep(0.0, 0.012 + 0.12 * q, hs)); }
        // aufgewühlter Schnee: Brocken und Krümel
        if (wild > 0.02) { vec2 q = p * 24.0; float a = sNoise(q), b = sNoise(q + vec2(0.3, 0.0)), c = sNoise(q + vec2(0.0, 0.3)); vec2 q2 = p * 60.0; float a2 = sNoise(q2), b2 = sNoise(q2 + vec2(0.3, 0.0)), c2 = sNoise(q2 + vec2(0.0, 0.3));
          dGrad += (vec2(b - a, c - a) * 1.3 + vec2(b2 - a2, c2 - a2) * 0.9 * fNear) * wild * (0.35 + 0.65 * pul) * (1.0 - smoothstep(18.0, 40.0, camDist)); }
      }
      // Windwellen und Körnung im unberührten Pulver
      if (camDist < 60.0) { vec2 q = p * vec2(1.7, 0.8); float a = sNoise(q), b = sNoise(q + vec2(0.2, 0.0)), c = sNoise(q + vec2(0.0, 0.2)); dGrad += vec2(b - a, c - a) * 0.16 * pul * (1.0 - smoothstep(25.0, 60.0, camDist)) * nf; }
      if (camDist < 22.0) { vec3 r = sHash32(floor(p * 95.0)) - 0.5; dGrad += r.xy * 0.14 * (1.0 - smoothstep(8.0, 22.0, camDist)) * (0.4 + 0.6 * wild) * (1.0 - vPiste * (1.0 - wild)); }
      dGrad *= 1.0 - rockF;
    }
  }
#endif
  // Pistenraupen-Rillen (Cord)
  float ph = vU * (6.2832/0.11);
  float cord = vPiste * (1.0 - smoothstep(0.25, 1.0, fwidth(ph))) * (1.0 - tr.g) * (1.0 - tr.r);
  cord *= 1.0 - rockF;
  grad.x += -sin(ph) * 0.22 * cord;
  // Fels an Klippen: grobe, geschichtete Struktur
  float strata = sNoise(vec2(p.x*0.22, vSnowPos.y*1.7)) * 0.6 + sNoise(vec2(p.x*1.3, vSnowPos.y*4.0 + p.y*0.6)) * 0.4;
  grad += vec2(sNoise(p*2.1 + 7.0) - 0.5, strata - 0.5) * 1.6 * rockF * (1.0 - smoothstep(0.12, 0.6, pxw));
  grad += tgrad * 1.9;
#ifdef TIEF
  grad += dGrad;
#endif

  Nw = normalize(Nw - vec3(grad.x, 0., grad.y));
  normal = normalize((viewMatrix * vec4(Nw, 0.)).xyz);

  // Farbe: zusammengedrückter Schnee in Spuren ist dunkler und blauer
  diffuseColor.rgb *= 0.955 + 0.045*sNoise(p*0.045);
  // Pisten besser erkennbar: präparierte Fläche leicht kühler/matter, am Rand ein weicher dunklerer Saum (aufgeworfener Schnee)
  float edgeBand = smoothstep(0.12, 0.45, vPiste) * (1.0 - smoothstep(0.55, 0.9, vPiste));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.91, 0.93, 0.97), vPiste*0.8);
  diffuseColor.rgb *= 1.0 - 0.07 * edgeBand * (1.0 - rockF);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.86, 0.96), tr.r*0.8);
#ifdef ULTRA
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.88, 0.91, 0.97), tr.r);   // Ultra: gepresste Spur etwas dunkler (Himmelslicht hellt sie sonst auf)
#endif
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.90, 0.93, 0.98), tr.g*0.7);
  diffuseColor.rgb *= 1.0 - 0.05*cord*(0.5+0.5*cos(ph));
  // Geländeform und Waldboden als Schattierung (vom Gelände-Mesh vorberechnet): hält Wege und Sprünge auch ohne Schatten lesbar
  diffuseColor.rgb *= min(vAO, 1.04) * mix(vec3(0.80, 0.88, 1.0), vec3(1.0), smoothstep(0.6, 1.0, vAO));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.975, 0.985, 1.02), vPow * 0.7);

#ifdef LOWQ
  snowGlint = 0.0;
#else
#ifdef TIEF
  float g3 = glintLayer(p, 2.6, Vw, uSunDir) * (1.0 - smoothstep(50.0, 190.0, camDist)) * smoothstep(8.0, 40.0, camDist) * 0.7 * smoothstep(0.14, 0.07, pxw);
  snowGlint = g3 * 0.5 * (1.0 - tr.r*0.8) * (1.0 - rockF) * (1.0 + 0.9*vPow);
  if (camDist < 75.0) { dGlitz = kristalle(p, normalize(Nw + vec3(0.0, 0.6, 0.0)), Vw, camDist, mix(0.3, 0.75, vPow)) * (0.35 + 0.65 * vPow) * (1.0 - rockF) * (1.0 - smoothstep(35.0, 75.0, camDist)); }
#else
  float g1 = glintLayer(p, 30.0, Vw, uSunDir) * (1.0 - smoothstep(3.0, 20.0, camDist)) * smoothstep(0.012, 0.006, pxw);
  float g2 = glintLayer(p, 9.0, Vw, uSunDir) * (1.0 - smoothstep(12.0, 70.0, camDist)) * smoothstep(1.5, 8.0, camDist) * smoothstep(0.04, 0.02, pxw);
  float g3 = glintLayer(p, 2.6, Vw, uSunDir) * (1.0 - smoothstep(50.0, 190.0, camDist)) * smoothstep(8.0, 40.0, camDist) * 0.7 * smoothstep(0.14, 0.07, pxw);
  snowGlint = (g1 + g2 + g3) * (1.0 - tr.r*0.8) * (1.0 - rockF) * (1.0 + 0.9*vPow);
#endif
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.21, 0.24) * (0.55 + 0.9*strata), rockF);
  snowTrack = max(tr.r, tr.g * 0.6);
}
`;

const FRAG_LIGHT = /* glsl */ `
if (uLampN > 0.5) {
  // Lichtinseln: weicher Kegel um jede Lampe, zur Mitte heller; leicht von der Oberflächenneigung abhängig
  vec3 ls = vec3(0.);
  for (int i = 0; i < 24; i++) {
    if (float(i) >= uLampN) break;
    vec4 L = uLamps[i];
    vec2 dd = vSnowPos.xz - L.xy;
    float q = dot(dd, dd) / (L.z * L.z);
    ls += uLampCol * L.w * exp(-q * 2.4);
  }
  reflectedLight.directDiffuse += diffuseColor.rgb * ls;
}
#ifdef ULTRA
reflectedLight.indirectSpecular *= 0.22;   // Ultra mit Himmelslicht: rauer Schnee spiegelt den Himmel kaum
reflectedLight.indirectDiffuse *= 1.0 - 0.42 * snowTrack;   // Spurwände: verdichteter Schnee im Eigenschatten
#endif
#ifdef TIEF
reflectedLight.directDiffuse *= dStrahl; reflectedLight.directSpecular *= dStrahl;
{ vec3 dA = pow(vec3(dAO), vec3(1.25, 0.92, 0.62)); reflectedLight.indirectDiffuse *= dA; reflectedLight.indirectSpecular *= dA; }
#endif
reflectedLight.directDiffuse *= vSunF;
reflectedLight.directSpecular *= vSunF;
reflectedLight.directSpecular += snowGlint * reflectedLight.directDiffuse * 22.0;
{
  // weiches Streulicht an flachen Blickwinkeln
  vec3 Vv = normalize(vViewPosition);
  float fr = pow(1.0 - max(dot(normal, Vv), 0.0), 4.0);
  reflectedLight.indirectDiffuse += vec3(0.55, 0.68, 0.9) * fr * 0.10;
}
#if defined(TIEF) && NUM_DIR_LIGHTS > 0
{
  // Licht, das durch den Schnee kommt: bläulich aus den Rinnen, hell an dünnen Graten im Gegenlicht. Folgt der Sonnenstärke.
  vec3 S = directionalLights[0].color * RECIPROCAL_PI * vSunF, V = normalize(cameraPosition - vSnowPos);
  float hell = clamp(dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(S, vec3(0.333)), 1e-3), 0.0, 1.0), gegen = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 3.0), pu = smoothstep(0.15, 0.5, vPow);
#ifdef HELISUN
  float blau = 0.65;
#else
  float blau = 1.0;
#endif
  reflectedLight.indirectDiffuse += blau * S * vec3(0.05, 0.16, 0.29) * (1.0 - hell) * dRinne * dAO;
  reflectedLight.indirectDiffuse += S * vec3(0.62, 0.86, 1.0) * gegen * (0.05 + 0.9 * dGrat) * (0.25 + 0.75 * pu) * (0.35 + 0.65 * dStrahl) * (1.0 - 0.6 * hell);
  reflectedLight.directSpecular += dGlitz * S * 11.0 * smoothstep(0.05, 0.4, hell);
}
#endif
`;

export function makeSnowMaterial(opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  if (opts.patch) mat.defines = opts.fein ? { PATCH: 1, FEIN: 1, TIEF: 1 } : { PATCH: 1 };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, snowUniforms, opts.fein || {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
#ifdef FEIN
// Tiefschnee: feines Gitter, Geländewerte aus dem umlaufenden Speicher (tiefschnee.js)
uniform sampler2D uG0, uG1; uniform vec4 uGM; uniform vec2 uGF;
${NAH}
float aPiste, aU, aPow, aAO, fLayer; vec3 fPos;
vec4 gHol(sampler2D t, vec2 i){ return texelFetch(t, ivec2(mod(i + uGM.zw + 128.0, 64.0)), 0); }
vec4 gMix(sampler2D t, vec2 i, vec2 f){ return mix(mix(gHol(t, i), gHol(t, i + vec2(1.0, 0.0)), f.x), mix(gHol(t, i + vec2(0.0, 1.0)), gHol(t, i + vec2(1.0, 1.0)), f.x), f.y); }
#else
attribute float aPiste;
attribute float aU;
attribute float aPow;
attribute float aAO;
#endif
#if defined(PATCH) && !defined(FEIN)
attribute float aLayer;
uniform sampler2D uTrack;
uniform vec2 uTrackCenter;
uniform float uTrackSize;
uniform float uPatchCell;
#endif
varying vec3 vSnowPos;
varying float vPiste;
varying float vU;
varying float vPow;
varying float vAO;
varying float vSunF;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
#ifdef FEIN
{
  vec2 lo = position.xz * uGF.x, gi = floor(lo * 2.0 + 0.0001), gf = max(lo * 2.0 - gi, 0.0); vec4 g0 = gMix(uG0, gi, gf), g1 = gMix(uG1, gi, gf);
  aPiste = g1.x; aU = g1.y; aPow = g1.z; aAO = g1.w; objectNormal = normalize(vec3(g0.z, sqrt(max(0.05, 1.0 - g0.z * g0.z - g0.w * g0.w)), g0.w));
  float rand = max(abs(lo.x), abs(lo.y)); fLayer = g0.y * smoothstep(uGF.y - 0.1, uGF.y - 3.0, rand);
  vec2 w = uGM.xy + lo; vec4 s = nahS(w); fPos = vec3(w.x, g0.x + fLayer * (1.0 - s.r + s.g * exp(-s.r * fLayer * 26.0)), w.y);
}
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef FEIN
transformed = fPos;
#endif
#if defined(PATCH) && !defined(FEIN)
{
  // Pulverschicht: wo Spuren liegen, ist der Schnee weggeschoben (Rinne), sonst steht er bis zu 30 cm hoch
  // über die Gitterweite gemittelt: schmale Skirillen fallen sonst zwischen die Eckpunkte, die Rinne wirkt abgehackt
  vec2 tuvP = (position.xz - uTrackCenter) / uTrackSize + 0.5;
  float tq = uPatchCell * 0.5 / uTrackSize;
  float trD = texture2D(uTrack, tuvP).r * 0.28
    + (texture2D(uTrack, tuvP + vec2(tq, 0.)).r + texture2D(uTrack, tuvP - vec2(tq, 0.)).r + texture2D(uTrack, tuvP + vec2(0., tq)).r + texture2D(uTrack, tuvP - vec2(0., tq)).r) * 0.13
    + (texture2D(uTrack, tuvP + vec2(tq, tq)).r + texture2D(uTrack, tuvP - vec2(tq, tq)).r + texture2D(uTrack, tuvP + vec2(tq, -tq)).r + texture2D(uTrack, tuvP - vec2(tq, -tq)).r) * 0.05;
  trD = min(1.0, trD * 1.6);
  transformed.y += aLayer * (1.0 - smoothstep(0.08, 0.5, trD));
}
#endif
vSnowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vPiste = aPiste;
vSunF = 1.0;
#ifdef HELISUN
vSunF = aPiste;   // Heli-Berg: keine Pisten, der Kanal trägt den vorab berechneten Gelände-Schatten
vPiste = 0.0;
#endif
vU = aU;
vPow = aPow;
vAO = aAO;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT);
  };
  mat.customProgramCacheKey = () => 'snow-v6-' + (opts.patch ? 'patch' : 'main') + (opts.fein ? 'F' : '') + (mat.defines && mat.defines.TIEF ? 'T' : '') + (mat.defines && mat.defines.LOWQ ? 'low' : 'hi') + (mat.defines && mat.defines.HELISUN ? 'sun' : '') + (mat.defines && mat.defines.ULTRA ? 'U' : '');
  return mat;
}

// ---------------------------------------------------------------- Spuren-Textur
const AA_MARGIN = 0.07;   // m, etwa 1,5 Bildpunkte der Spurtextur
export class SnowTracks {
  constructor(renderer, size = 96, res = 2048) {
    this.renderer = renderer;
    this.size = size;
    this.res = res;
    const opts = {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    };
    this.a = new THREE.WebGLRenderTarget(res, res, opts);
    this.b = new THREE.WebGLRenderTarget(res, res, opts);
    this.center = new THREE.Vector2(0, 0);
    this.cam = new THREE.Camera();
    this.needClear = true;

    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tPrev: { value: null }, uOffset: { value: new THREE.Vector2() }, uKeep: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tPrev; uniform vec2 uOffset; uniform float uKeep; varying vec2 vUv;
        void main(){ vec2 uv = vUv + uOffset;
          vec4 c = (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) ? vec4(0.) : texture2D(tPrev, uv);
          gl_FragColor = c * uKeep; }`,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this.copyScene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
    quad.frustumCulled = false;
    this.copyScene.add(quad);

    this.maxQuads = 160;
    this.pos = new Float32Array(this.maxQuads * 6 * 3);
    this.val = new Float32Array(this.maxQuads * 6 * 2);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aVal', new THREE.BufferAttribute(this.val, 2).setUsage(THREE.DynamicDrawUsage));
    this.count = 0;
    this.stampMat = new THREE.ShaderMaterial({
      uniforms: { uCenter: { value: new THREE.Vector2() }, uSize: { value: size } },
      vertexShader: `attribute vec2 aVal; uniform vec2 uCenter; uniform float uSize; varying vec2 vVal; varying float vEdge;
        void main(){ vVal = aVal; vEdge = position.z; gl_Position = vec4((position.xy - uCenter)/uSize*2.0, 0., 1.); }`,
      fragmentShader: `varying vec2 vVal; varying float vEdge;
        void main(){ float s = smoothstep(1.0, 0.35, abs(vEdge)); gl_FragColor = vec4(vVal*s, 0., 1.); }`,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.stampScene = new THREE.Scene();
    const m = new THREE.Mesh(this.geo, this.stampMat);
    m.frustumCulled = false;
    this.stampScene.add(m);
    snowUniforms.uTrackSize.value = size;
    snowUniforms.uTrackRes.value = res;
  }

  /** Viereck in Weltkoordinaten (x,z), e0..e3 = Randkoordinate für weichen Rand, r = Rillentiefe, g = abgeschabt. */
  quad(x0, z0, e0, x1, z1, e1, x2, z2, e2, x3, z3, e3, r, g) {
    if (this.count >= this.maxQuads) return;
    // Rillen mit weichem Rand: quer etwas verbreitert, damit der Übergang über mehrere Bildpunkte der Spurtextur geht.
    // Sonst wird eine schräg verlaufende Spur treppig (Sägezahn an den Rändern).
    if (e0 === -1 && e1 === 1 && e2 === 1 && e3 === -1) {
      const m = AA_MARGIN;
      let ax = x1 - x0, az = z1 - z0, l = Math.hypot(ax, az) || 1; ax *= m / l; az *= m / l;
      x0 -= ax; z0 -= az; x1 += ax; z1 += az;
      let bx = x2 - x3, bz = z2 - z3; l = Math.hypot(bx, bz) || 1; bx *= m / l; bz *= m / l;
      x3 -= bx; z3 -= bz; x2 += bx; z2 += bz;
    }
    const p = this.pos, v = this.val;
    let i = this.count * 18, j = this.count * 12;
    const put = (x, z, e) => { p[i++] = x; p[i++] = z; p[i++] = e; v[j++] = r; v[j++] = g; };
    put(x0, z0, e0); put(x1, z1, e1); put(x2, z2, e2);
    put(x0, z0, e0); put(x2, z2, e2); put(x3, z3, e3);
    this.count++;
  }

  /** Runder Abdruck (z. B. Sturz, Landung). */
  blob(x, z, rad, r, g) {
    this.quad(x - rad, z - rad, 0.6, x + rad, z - rad, 0.6, x + rad, z + rad, 0.6, x - rad, z + rad, 0.6, r, g);
  }

  clear() { this.needClear = true; }

  update(px, pz) {
    const r = this.renderer;
    const texel = this.size / this.res;
    const nx = Math.round(px / texel) * texel, nz = Math.round(pz / texel) * texel;
    this.copyMat.uniforms.tPrev.value = this.a.texture;
    this.copyMat.uniforms.uOffset.value.set((nx - this.center.x) / this.size, (nz - this.center.y) / this.size);
    this.copyMat.uniforms.uKeep.value = this.needClear ? 0 : 1;
    this.needClear = false;
    this.center.set(nx, nz);
    const prevRT = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.b);
    r.render(this.copyScene, this.cam);
    if (this.count > 0) {
      this.stampMat.uniforms.uCenter.value.set(nx, nz);
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aVal.needsUpdate = true;
      this.geo.setDrawRange(0, this.count * 6);
      r.render(this.stampScene, this.cam);
      this.count = 0;
    }
    r.setRenderTarget(prevRT);
    r.autoClear = prevAuto;
    const t = this.a; this.a = this.b; this.b = t;
    snowUniforms.uTrack.value = this.a.texture;
    snowUniforms.uTrackCenter.value.set(nx, nz);
  }
}
