// Umzug der Spielstände: Bis zum 7.12.2026 lief Gipfelsturm unter nonuss.github.io/gipfelsturm. Der Browser hebt den
// Spielstand pro Adresse auf, darum war er auf gipfelsturm.scirostudios.com leer. Beim ersten Besuch hier springt die
// Seite einmal kurz zu nonuss.github.io/gipfelsturm-umzug/; die liest den alten Stand und schickt ihn im Adress-Anhang
// (#umzug=...) zurück. Er wird hier mit dem neuen zusammengeführt, bevor das Spiel startet. Läuft nur einmal je Browser.
(function () {
  var HOST = 'gipfelsturm.scirostudios.com', FLAG = 'gipfelsturm_umzug', START = 300;
  var OLD = 'https://nonuss.github.io/gipfelsturm-umzug/';
  try {
    if (location.hostname !== HOST) return;
    var S = localStorage, h = location.hash;
    if (h.indexOf('#umzug=') === 0 || h === '#umzug-leer') {
      // nur übernehmen, wenn wir den Umzug selbst angestoßen haben (kein fremder Link mit erfundenem Spielstand)
      if (/^try/.test(S.getItem(FLAG) || '') && h !== '#umzug-leer') merge(JSON.parse(decodeURIComponent(escape(atob(h.slice(7))))));
      S.setItem(FLAG, 'done');
      history.replaceState(null, '', location.pathname + location.search);
      return;
    }
    // bis zu drei Anläufe (beim Rückweg kann der Browser noch eine ältere Fassung dieser Seite ohne Umzug zeigen)
    var f = S.getItem(FLAG) || '', n = f === '' ? 0 : /^try/.test(f) ? (parseInt(f.slice(3), 10) || 1) : 9;
    if (n >= 3) return;
    if (navigator.onLine === false) return;
    if (window.matchMedia && matchMedia('(display-mode: standalone)').matches) return;
    S.setItem(FLAG, 'try' + (n + 1));
    location.replace(OLD + '?zurueck=' + encodeURIComponent(location.origin + location.pathname));
  } catch (e) { /* privater Modus oder gesperrter Speicher: ohne Umzug weiter */ }

  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function json(v, d) { try { return JSON.parse(v); } catch (e) { return d; } }
  function merge(o) {
    var S = localStorage, ghosts = {}, k;
    for (k in o) {
      if (!/^(gipfelsturm_|gs_)/.test(k) || k === FLAG || typeof o[k] !== 'string') continue;
      if (k.indexOf('gipfelsturm_ghost_') === 0 && k !== 'gipfelsturm_ghost_') { ghosts[k] = o[k]; continue; }
      var a = o[k], b = S.getItem(k), r = a;
      if (b !== null) {
        if (k === 'gipfelsturm_wallet') r = String(Math.round(num(a) + Math.max(0, num(b) - START)));   // alter Stand plus seither Verdientes
        else if (k === 'gipfelsturm_earned') r = String(Math.round(num(a) + num(b)));
        else if (k === 'gipfelsturm_owned') { var u = json(a, []).concat(json(b, [])); r = JSON.stringify(u.filter(function (x, i) { return u.indexOf(x) === i; })); }
        else if (k === 'gipfelsturm_social') { var sa = json(a, {}), sb = json(b, {}), op = (sa.open || []).concat(sb.open || []); r = JSON.stringify({ open: op.filter(function (x, i) { return op.indexOf(x) === i; }), paid: !!(sa.paid || sb.paid) }); }
        else if (/^gipfelsturm_best_(points|dist)|^gipfelsturm_best_heli|^gipfelsturm_heli_score/.test(k)) r = String(Math.max(num(a), num(b)));
        else if (/^gipfelsturm_best/.test(k)) {
          // Rennzeit: kleiner ist besser, 0 heißt keine; der Geist gehört zur behaltenen Zeit
          var ta = num(a), tb = num(b);
          r = tb > 0 && (ta <= 0 || tb <= ta) ? b : a;
          if (r === b) delete o['gipfelsturm_ghost_' + k.slice('gipfelsturm_best_'.length)];
        } else if (k === 'gipfelsturm_tutorial_done') r = '1';
        else if (k === 'gipfelsturm_equip' || k === 'gipfelsturm_outfit2' || k === 'gipfelsturm_gear') r = a;   // alte Ausrüstung anziehen
        else r = b;   // Einstellungen: was hier schon gewählt wurde, bleibt
      }
      try { S.setItem(k, r); } catch (e) { /* voll */ }
    }
    for (k in ghosts) if (o[k] !== undefined) try { S.setItem(k, ghosts[k]); } catch (e) { /* voll */ }
  }
})();
