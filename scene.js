/* Kanji Dōjō : fond qui simule une année (4 saisons × aube / jour / crépuscule / nuit).
   Ciel dégradé, soleil et lune qui se déplacent, étoiles, nuages, montagnes, et des effets propres à chaque saison :
   pétales de sakura (printemps), lucioles et poussières de lumière (été), feuilles d'érable (automne), neige (hiver).
   Réglages : localStorage kd_season (auto|spring|summer|autumn|winter) et kd_tod (auto|dawn|day|dusk|night), kd_fx = 0 pour couper. */
(function () {
  'use strict';
  var tries = 0;
  (function wait() {                               // l'élément #animebg peut arriver après le chargement (page Histoire)
    var el = document.getElementById('animebg');
    if (el) { init(el); return; }
    if (++tries < 80) setTimeout(wait, 100);
  })();
  function init(host) {
  if (host.getAttribute('data-scene')) return;
  host.setAttribute('data-scene', '1');
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  var cv = document.createElement('canvas');
  cv.id = 'kdScene'; cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none';
  host.insertBefore(cv, host.firstChild);
  var ctx = cv.getContext('2d');
  var W = 0, H = 0, DPR = 1;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function isLite() { return document.documentElement.classList.contains('lite') || ls('kd_fx') === '0'; }

  /* palettes : [haut, milieu, bas] ; le bas reste clair pour garder les textes lisibles */
  var P = {
    spring: { n: ['#2c2a55', '#5a4f86', '#bba4c6'], d: ['#f0b7c6', '#f7cdc3', '#f2dcc6'], j: ['#d3e4f3', '#f3d8e0', '#ecd3cc'], c: ['#b48db9', '#e9a9ac', '#efc8b9'] },
    summer: { n: ['#1f2a4d', '#404c7e', '#aab0ca'], d: ['#f0a68e', '#f6c7a0', '#f3dfb8'], j: ['#9fd0ee', '#cfe6ee', '#f0e0c8'], c: ['#8a5f9e', '#e98f6f', '#f3c08f'] },
    autumn: { n: ['#2a2342', '#5b3f62', '#c0a1a8'], d: ['#d6987a', '#eab08a', '#f0cfa8'], j: ['#dcc3a9', '#eccaa8', '#ecd0bc'], c: ['#7d4a6a', '#d9785a', '#eeb27e'] },
    winter: { n: ['#1d2342', '#3b4572', '#a4aed1'], d: ['#b3a5c9', '#e2b7bd', '#efd6cf'], j: ['#c4d3e6', '#dfe6ef', '#eae4e8'], c: ['#6c5d8e', '#c58d9c', '#e6bfb5'] }
  };
  var NW = { n: 1, d: 0.3, j: 0, c: 0.3 };
  var KEYS = [[0, 'n'], [5, 'n'], [6.5, 'd'], [8.5, 'j'], [16.5, 'j'], [18.5, 'c'], [20.5, 'n'], [24, 'n']];
  var TOD = { dawn: 6.5, day: 12.5, dusk: 18.5, night: 23 };

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function rgb(a, al) { return (al == null ? 'rgb(' : 'rgba(') + Math.round(a[0]) + ',' + Math.round(a[1]) + ',' + Math.round(a[2]) + (al == null ? ')' : ',' + al + ')'); }

  /* horloge : par défaut une journée dure DAY_S secondes et une année YEAR_S secondes, pour tout voir pendant une séance.
     Réglable : kd_clock = real pour suivre la vraie date et la vraie heure. */
  var SE = ['spring', 'summer', 'autumn', 'winter'], DAY_S = 1200, YEAR_S = 2400;
  /* départ : printemps, début de matinée, à l'ouverture de l'appli (gardé pour la session) */
  var ORIG = (function () { try { var v = +sessionStorage.getItem('kd_t0'); if (v) return v; v = Date.now(); sessionStorage.setItem('kd_t0', v); return v; } catch (e) { return Date.now(); } })();
  function el() { return (Date.now() - ORIG) / 1000; }
  function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function season() {                                  // { a, b, k } : saison courante, suivante, et part de fondu (0..1)
    var s = ls('kd_season');
    if (s && P[s]) return { a: s, b: s, k: 0 };
    var pos;
    if (ls('kd_clock') === 'real') { var d = new Date(), m = d.getMonth(); pos = ((m + 10) % 12) / 3 + (d.getDate() / 31) / 3; }
    else pos = (el() / YEAR_S * 4) % 4;
    var i = Math.floor(pos) % 4;
    return { a: SE[i], b: SE[(i + 1) % 4], k: smooth(0.6, 1, pos - Math.floor(pos)) };
  }
  function hourNow() {
    var t = ls('kd_tod');
    if (t && TOD[t] != null) return TOD[t];
    if (ls('kd_clock') === 'real') { var d = new Date(); return d.getHours() + d.getMinutes() / 60; }
    return (7 + (el() / DAY_S) * 24) % 24;
  }
  function sky(S, h) {
    var A = sky1(S.a, h);
    if (S.k <= 0.001) return A;
    var B = sky1(S.b, h);
    return { c: [0, 1, 2].map(function (j) { return mix(A.c[j], B.c[j], S.k); }), night: A.night };
  }
  function sky1(se, h) {
    var p = P[se], i, k0, k1, t = 0, a = 'n', b = 'n';
    for (i = 0; i < KEYS.length - 1; i++) { if (h >= KEYS[i][0] && h <= KEYS[i + 1][0]) { k0 = KEYS[i][0]; k1 = KEYS[i + 1][0]; a = KEYS[i][1]; b = KEYS[i + 1][1]; t = (h - k0) / (k1 - k0); break; } }
    var cols = [0, 1, 2].map(function (j) { return mix(hex(p[a][j]), hex(p[b][j]), t); });
    return { c: cols, night: NW[a] + (NW[b] - NW[a]) * t };
  }

  /* ---------- éléments ---------- */
  var stars = [], clouds = [], parts = [], mtn = null, mtnCv = null, mtnKey = '', T0 = Date.now();
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seed() {
    stars = []; clouds = []; parts = [];
    var i, n = W < 700 ? 55 : 95;
    for (i = 0; i < n; i++) stars.push({ x: Math.random(), y: Math.random() * 0.55, r: rnd(0.4, 1.4), ph: rnd(0, 6.28), sp: rnd(0.6, 2) });
    for (i = 0; i < 5; i++) clouds.push({ x: Math.random(), y: rnd(0.06, 0.38), w: rnd(0.16, 0.34), sp: rnd(0.004, 0.012), a: rnd(0.55, 0.9) });
    var pc = isLite() ? 10 : (W < 700 ? 22 : 38);
    for (i = 0; i < pc; i++) parts.push({ x: Math.random(), y: Math.random(), s: rnd(3.5, 9), ph: rnd(0, 6.28), rot: rnd(0, 6.28), vr: rnd(-1.2, 1.2), k: Math.floor(Math.random() * 4) });
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1); if (isLite()) DPR = 1;
    W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    mtnKey = ''; seed();
  }

  function buildMountains(S, se) {
    var oc = mtnCv || (mtnCv = document.createElement('canvas'));
    if (oc.width !== Math.round(W * DPR) || oc.height !== Math.round(H * DPR)) { oc.width = Math.round(W * DPR); oc.height = Math.round(H * DPR); }
    var g = oc.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    var far = mix(S.c[1], [70, 56, 112], 0.45 + 0.25 * S.night), near = mix(S.c[2], [96, 62, 92], 0.5 + 0.2 * S.night);
    if (se === 'winter') { far = mix(far, [235, 240, 250], 0.35); }
    var cx = W * (W < 700 ? 0.72 : 0.8), base = H;
    function path(fn, col, al) {
      g.beginPath(); g.moveTo(0, base);
      for (var x = 0; x <= W; x += 5) g.lineTo(x, base - fn(x));
      g.lineTo(W, base); g.closePath(); g.fillStyle = rgb(col, al); g.fill();
    }
    path(function (x) {
      var f = Math.max(0, 1 - Math.abs(x - cx) / (W * 0.3)); f = Math.pow(f, 1.25);
      return H * 0.1 + H * 0.19 * f + Math.sin(x * 0.006) * H * 0.012;
    }, far, 0.3);
    if (se === 'winter' || se === 'spring') {         // sommet enneigé
      g.save(); g.beginPath(); g.rect(0, 0, W, base - H * 0.255); g.clip();
      path(function (x) { var f = Math.max(0, 1 - Math.abs(x - cx) / (W * 0.3)); f = Math.pow(f, 1.25); return H * 0.1 + H * 0.19 * f + Math.sin(x * 0.006) * H * 0.012; }, [255, 255, 255], 0.35);
      g.restore();
    }
    path(function (x) { return H * 0.05 + Math.sin(x * 0.011 + 1) * H * 0.022 + Math.sin(x * 0.027) * H * 0.01; }, near, 0.38);
    return oc;
  }

  /* ---------- dessin ---------- */
  function drawLeaf(s, col) {
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(0, -s); ctx.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.7, s * 0.6, 0, s * 0.9);
    ctx.bezierCurveTo(-s * 0.7, s * 0.6, -s * 0.9, -s * 0.5, 0, -s); ctx.fill();
    ctx.strokeStyle = 'rgba(120,40,20,.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -s * 0.8); ctx.lineTo(0, s * 1.1); ctx.stroke();
  }
  var LEAF = ['#c7432a', '#df7a2e', '#e8a93a', '#a9472b'];

  var last = 0;
  function frame(now) {
    if (!now) now = performance.now();
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    var SS = season(), se = SS.k < 0.5 ? SS.a : SS.b, h = hourNow(), S = sky(SS, h), t = (Date.now() - T0) / 1000, i, p, nf = S.night;
    host.style.setProperty('background', 'linear-gradient(180deg,' + rgb(S.c[0]) + ' 0%,' + rgb(S.c[1]) + ' 52%,' + rgb(S.c[2]) + ' 100%)', 'important');
    ctx.clearRect(0, 0, W, H);

    /* étoiles */
    if (nf > 0.25) for (i = 0; i < stars.length; i++) {
      var st = stars[i], a = (nf - 0.25) / 0.75 * (0.45 + 0.55 * Math.sin(t * st.sp + st.ph) * 0.5 + 0.275);
      ctx.fillStyle = 'rgba(255,250,235,' + Math.max(0, Math.min(1, a)) + ')'; ctx.beginPath(); ctx.arc(st.x * W, st.y * H, st.r, 0, 6.283); ctx.fill();
    }
    /* soleil / lune */
    var sx, sy, tt;
    if (h >= 5.5 && h <= 19.5) {
      tt = (h - 5.5) / 14; sx = W * (0.12 + 0.76 * tt); sy = H * (0.5 - 0.4 * Math.sin(Math.PI * tt));
      var sunA = nf > 0.6 ? 0 : 1 - nf, warm = h < 8 || h > 17 ? [255, 190, 130] : [255, 244, 200];
      var gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.22); gr.addColorStop(0, rgb(warm, 0.85 * sunA)); gr.addColorStop(0.18, rgb(warm, 0.35 * sunA)); gr.addColorStop(1, rgb(warm, 0));
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgb([255, 252, 235], 0.95 * sunA); ctx.beginPath(); ctx.arc(sx, sy, Math.min(W, H) * 0.035, 0, 6.283); ctx.fill();
    }
    if (nf > 0.3) {
      tt = (h >= 18 ? h - 18 : h + 6) / 12.5; tt = Math.max(0, Math.min(1, tt));
      sx = W * (0.14 + 0.72 * tt); sy = H * (0.46 - 0.34 * Math.sin(Math.PI * tt));
      var mA = Math.min(1, (nf - 0.3) / 0.5), mg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.16);
      mg.addColorStop(0, 'rgba(235,235,255,' + 0.5 * mA + ')'); mg.addColorStop(1, 'rgba(235,235,255,0)'); ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
      var mr = Math.min(W, H) * 0.03; ctx.fillStyle = 'rgba(250,248,235,' + 0.95 * mA + ')'; ctx.beginPath(); ctx.arc(sx, sy, mr, 0, 6.283); ctx.fill();
      ctx.fillStyle = rgb(S.c[0], 0.55 * mA); ctx.beginPath(); ctx.arc(sx + mr * 0.45, sy - mr * 0.15, mr * 0.85, 0, 6.283); ctx.fill();   // croissant
    }
    /* nuages */
    var cc = nf > 0.5 ? mix(S.c[1], [255, 255, 255], 0.25) : [255, 255, 255], cs = se === 'summer' ? 1.15 : se === 'winter' ? 0.85 : 1;
    for (i = 0; i < clouds.length; i++) {
      var c = clouds[i]; c.x += c.sp * dt * (reduce ? 0 : 1); if (c.x > 1.3) c.x = -0.3;
      var cw = c.w * W * cs, cx2 = c.x * W, cy = c.y * H, al = c.a * (nf > 0.5 ? 0.28 : se === 'winter' ? 0.45 : 0.55);
      ctx.fillStyle = rgb(cc, al);
      [[0, 0, 0.28], [0.22, -0.05, 0.22], [-0.22, 0.02, 0.2], [0.42, 0.04, 0.16], [-0.42, 0.05, 0.14]].forEach(function (b) {
        ctx.beginPath(); ctx.ellipse(cx2 + b[0] * cw, cy + b[1] * cw, b[2] * cw, b[2] * cw * 0.55, 0, 0, 6.283); ctx.fill();
      });
    }
    /* montagnes (mises en cache) */
    var key = SS.a + SS.b + Math.round(SS.k * 12) + '|' + Math.round(nf * 20) + '|' + W + 'x' + H;
    if (key !== mtnKey) { mtn = buildMountains(S, se); mtnKey = key; }
    ctx.drawImage(mtn, 0, 0, W, H);

    /* particules : celles de la saison courante, qui se fondent dans celles de la suivante */
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      var vx, vy, mv = reduce ? 0 : 1;
      if (se === 'spring') { vx = 14 + Math.sin(t * 0.9 + p.ph) * 26; vy = 20 + p.s * 2.5; }
      else if (se === 'autumn') { vx = 10 + Math.sin(t * 0.7 + p.ph) * 34; vy = 26 + p.s * 2.2; }
      else if (se === 'winter') { vx = Math.sin(t * 0.6 + p.ph) * 14; vy = 16 + p.s * 3.2; }
      else { vx = Math.sin(t * 0.5 + p.ph) * 14; vy = Math.cos(t * 0.4 + p.ph) * 10 - 2; }
      p.x += vx * dt * mv / W; p.y += vy * dt * mv / H; p.rot += p.vr * dt * mv;
      if (p.y > 1.04) { p.y = -0.04; p.x = Math.random(); } else if (p.y < -0.06) p.y = 1.02;
      if (p.x > 1.04) p.x = -0.04; else if (p.x < -0.04) p.x = 1.04;
      if (SS.k < 0.999) drawPart(SS.a, p, 1 - SS.k, t, nf);
      if (SS.k > 0.001) drawPart(SS.b, p, SS.k, t, nf);
    }
  }
  function drawPart(se, p, al, t, nf) {
    ctx.save(); ctx.globalAlpha = al; ctx.translate(p.x * W, p.y * H); ctx.rotate(p.rot);
    if (se === 'spring') {
      ctx.fillStyle = nf > 0.5 ? 'rgba(245,215,232,.7)' : (p.k % 2 ? 'rgba(250,196,214,.9)' : 'rgba(255,222,232,.92)');
      ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(-p.s * 0.2, -p.s * 0.1, p.s * 0.4, p.s * 0.2, 0, 0, 6.283); ctx.fill();
    } else if (se === 'autumn') {
      ctx.globalAlpha = al * (nf > 0.5 ? 0.7 : 0.95); drawLeaf(p.s * 0.95, LEAF[p.k]);
    } else if (se === 'winter') {
      ctx.rotate(-p.rot); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.beginPath(); ctx.arc(0, 0, p.s * 0.38, 0, 6.283); ctx.fill();
      if (nf < 0.5) { ctx.strokeStyle = 'rgba(140,160,190,.35)'; ctx.lineWidth = 0.7; ctx.stroke(); }
    } else {
      ctx.rotate(-p.rot);
      if (nf > 0.45) {                                // lucioles
        var pu = 0.5 + 0.5 * Math.sin(t * 1.6 + p.ph * 3), r = p.s * 0.3;
        var fg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 5); fg.addColorStop(0, 'rgba(225,255,140,' + 0.8 * pu + ')'); fg.addColorStop(1, 'rgba(225,255,140,0)');
        ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, r * 5, 0, 6.283); ctx.fill();
      } else {                                        // poussières de lumière
        ctx.fillStyle = 'rgba(255,250,225,' + (0.25 + 0.3 * Math.sin(t + p.ph)) + ')'; ctx.beginPath(); ctx.arc(0, 0, p.s * 0.3, 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ---------- boucle ---------- */
  var raf = 0, FPS = 30, lastDraw = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - lastDraw < 1000 / FPS) return;
    lastDraw = now; frame(now);
  }
  function start() {
    cancelAnimationFrame(raf);
    if (document.hidden) return;
    if (reduce || isLite()) { frame(); if (!reduce) { FPS = 12; raf = requestAnimationFrame(loop); } return; }
    FPS = 30; raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) cancelAnimationFrame(raf); else start(); });
  window.addEventListener('resize', function () { resize(); frame(); });
  resize(); frame(); start();
  window.kdScene = { refresh: function () { mtnKey = ''; seed(); frame(); start(); }, season: season, hour: hourNow };
  }
})();
