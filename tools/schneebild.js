// Prüfbilder für den Tiefschnee: im Browser `await import('/tools/schneebild.js')`, dann bereit(), fahr(), nah() usw.
// Alles läuft mit festem Berg und festem Zufall, damit alte und neue Fassung denselben Moment zeigen.
const G = () => window.__game, C = () => G().C;
import { TIERS } from '/src/quality.js';
let stelle = null;
export async function bereit(modus = 1, seed = 4711, abPow = true) {
  localStorage.setItem('gipfelsturm_tutorial_done', '1'); const g = G(); g.paused = true;
  await g.selectMode(modus, true); if (modus === 1) { g.game.forceSeed = seed; g.setKind('endless', seed); } g.startRun(); g.advance(3.3, true);
  let b = null; const c = C(), heli = c.cfg.heli, d0 = heli ? c.HB.dropPoint().d + 60 : 150;
  for (let d = d0; d < d0 + 2300; d += 10) for (let o = -70; o <= 70; o += 5) { let m = 1; for (const k of [0, 25, 50, 75]) for (const q of [-8, 0, 8]) { const x = c.centerX(d + k) + o + q, s = c.surfaceAt(x, -(d + k)), st = (c.height(x, -(d + k)) - c.height(x, -(d + k) - 4)) / 4; m = Math.min(m, (abPow ? s.pow : 1 - s.pow) - (s.forest || 0) - Math.max(0, st - 0.55) * 2); } if (!b || m > b.m) b = { m, d, o }; }
  stelle = b; return b;
}
export const ort = (o) => (stelle = o);
export function blatt(spalten = 2, w = 720, h = 405, zeilen = 2) { document.querySelector('#bg')?.remove(); const c = document.createElement('canvas'); c.id = 'bg'; c.n = 0; c.sp = spalten; c.w = w; c.h = h; c.width = spalten * w; c.height = zeilen * h; c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;object-fit:contain;background:#222'; document.body.append(c); return c; }
export function klebe(c, text) { const x = (c.n % c.sp) * c.w, y = Math.floor(c.n / c.sp) * c.h, s = G().renderer.domElement, k = c.getContext('2d'), r = Math.max(c.w / s.width, c.h / s.height), sw = c.w / r, sh = c.h / r; k.drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, x, y, c.w, c.h); k.fillStyle = '#000'; k.font = '16px sans-serif'; k.fillText(text, x + 8, y + 20); c.n++; }
export function tief(an, stufe = 'high') { const t = TIERS[stufe]; t._t ??= t.tief; t.tief = an ? t._t : null; G().chooseQuality(stufe); }
/** Kurvenfahrt ab der Pulverstelle, an den Zeiten je ein Bild. */
export function fahr(c, zeiten, text = '', { tempo = 14, periode = 2.4, tasten } = {}) {
  const g = G(), k = g.keys, mr = Math.random; let sd = 1; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  g.tracks().clear(); if (C().cfg.endless) g.tp(stelle.d, 0, tempo); else { g.phys.reset(stelle.d, 0); g.phys.vel.set(g.phys.fwd.x, g.phys.fwd.y, g.phys.fwd.z).multiplyScalar(tempo); } const x = C().centerX(stelle.d) + stelle.o; g.phys.pos.x = x; g.phys.pos.y = C().height(x, -stelle.d); let t = 0;
  for (const z of zeiten) { while (t < z - 1e-6) { const p = t % periode; if (tasten) tasten(k, t); else { k.right = p < periode * 0.42; k.left = p >= periode / 2 && p < periode * 0.92; } t += 1 / 60; g.advance(1 / 60, t < z - 1e-6); } if (c) klebe(c, `${text} ${z.toFixed(1)} s, Pulver ${g.phys.pow.toFixed(2)}${g.phys.crashed > 0 ? ', Sturz' : ''}`); }
  k.right = k.left = k.down = k.up = k.space = false; Math.random = mr;
}
/** Freie Kamera relativ zum Fahrer: vorwärts, rechts, hoch über dem Boden; Blickpunkt ebenso. */
export function nah(c, text, [f0, r0, h0], [f1, r1, h1], fov = 45) { const g = G(), p = g.phys.pos, f = g.phys.fwd, r = g.phys.right, at = (a, b, h) => { const x = p.x + f.x * a + r.x * b, z = p.z + f.z * a + r.z * b; return [x, C().height(x, z) + h, z]; }; g.shot(...at(f0, r0, h0), ...at(f1, r1, h1), fov); klebe(c, text); }
/** Rennen der Serie laden, zum Beispiel rennen('fackel'). */
export async function rennen(id, d = 120) { const g = G(); localStorage.setItem('gipfelsturm_tutorial_done', '1'); g.toMenu(); g.paused = true; g.selectCup(id); if (g.menuSel() !== 'cup:' + id) g.selectMode(0); for (let i = 0; i < 100 && (g.switching() || g.builtSel() !== 'cup:' + id); i++) await new Promise((f) => setTimeout(f, 100)); g.startRun(); for (let i = 0; i < 40 && g.game.mode !== 'run'; i++) g.advance(0.25, true); ort({ d, o: 0 }); }
/** Zeit je Bild in ms (Mittelwert der Mitte) für ein stehendes Bild kurz nach einer Kurve im Pulver. */
export function zeit(n = 9) { const g = G(), gl = g.renderer.getContext(), px = new Uint8Array(4), c = g.camera, T = [], p = g.phys.pos; for (let i = 0; i < n + 2; i++) { const t = performance.now(); g.shot(c.position.x, c.position.y, c.position.z, p.x, p.y + 1, p.z, 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 1) T.push(performance.now() - t); } return +T.sort((a, b) => a - b)[n >> 1].toFixed(1); }
