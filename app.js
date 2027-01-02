{
  const $ = (s, r = document) => r.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const pic = (id, alt) => `<img src="img/${id}.webp" alt="${esc(alt)}" loading="lazy" decoding="async" width="960" height="720">`;
  const root = document.documentElement, home = $('#home-view'), proj = $('#project-view'), index = $('#index-view');
  // the model that stands for a design in the grid, where it is not its first one
  const COVER = { fingers: 2 }, face = p => p.models[COVER[p.models[0][0]] === 2 ? 1 : 0];
  // a picture of the same live view, shown until the model itself has been drawn and where 3D is not available
  const poster = (id, alt) => ['night', 'day'].map(m => `<img class="${m}" src="tile/${id}-${m}.webp" alt="${esc(alt)}" loading="lazy" decoding="async" width="960" height="720">`).join('');
  const watch = fn => window.ResizeObserver ? new ResizeObserver(fn) : { observe() { addEventListener('resize', fn); }, disconnect() { removeEventListener('resize', fn); } };
  // the small studies open as pages too, without a calculator
  const SMALLP = SMALL.map(s => ({ id: s[0].replace('_', '-'), t: s[1], d: s[2], lead: s[3], models: [[s[0], s[1], s[4]]] })), ALL = [...P, ...SMALLP];

  // theme
  const dark = () => Viewer.isDark();
  const label = () => { $('#theme span').textContent = dark() ? 'White' : 'Dark'; };
  try { const t = localStorage.getItem('theme'); if (t === 'dark' || t === 'light') root.dataset.theme = t; } catch (e) { }
  $('#theme').addEventListener('click', () => { root.dataset.theme = dark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { } });
  const coarse = matchMedia('(hover:none), (pointer:coarse)'), light = coarse.matches; root.classList.toggle('touch', light);
  const themeWatch = new MutationObserver(() => { label(); grid.theme(); }); themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] }); label();

  // home: two columns of live models, then the small studies in one row
  const ORDER = ['fingers', 'reach', 'vehicle', 'cell', 'claro', 'dehydrator', 'ring', 'tips', 'camarm', 'armrest', 'crank', 'cam2', 'fourbar', 'quick', 'tower', 'door', 'cam', 'beam'], tiles = [];
  const tile = p => { const [id, , cam] = face(p); tiles.push({ id, cam, p }); return `<article class="tile" data-tile="${tiles.length - 1}"><a class="pane" href="#${p.id}" aria-label="${esc(p.t)}">${poster(id, p.t)}<canvas aria-hidden="true"></canvas></a><div class="name2"><h3><a href="#${p.id}">${esc(p.t)}</a></h3><p>${esc(p.s || p.lead)}</p></div></article>`; };
  $('#reel').innerHTML = ORDER.map(m => tile(P.find(p => p.models[0][0] === m))).join('');
  $('#small').innerHTML = SMALLP.map(tile).join('');
  // index: every design at once, as small still pictures
  $('#icons').innerHTML = tiles.map(({ id, p }) => `<li><a href="#${p.id}"><span class="pane">${poster(id, '')}</span>${esc(p.t)}</a></li>`).join('');
  $('#roll').innerHTML = P.filter(p => p.d).sort((a, b) => a.m[0] - b.m[0] || a.m[1] - b.m[1]).map(p => `<dt>${esc(p.d)}</dt><dd><a href="#${p.id}">${esc(p.t)}</a></dd>`).join('');

  const still = matchMedia('(prefers-reduced-motion:reduce)');
  // view: null = not tried yet, false = this device cannot show 3D
  let view = null, cur = null, tab = 0, val = {}, spin = 0, run = 0, job = 0, failed = null;
  const is3d = () => view !== false && !!$('#stage canvas');
  async function viewer() {
    if (view !== null) return view;
    if (!Viewer.usable()) return view = false;
    await Viewer.library(); // a failed download throws, so it can be tried again
    if (view === null) { try { view = Viewer.make(); } catch (e) { view = false; } }
    return view;
  }
  async function put(stage, id, cam, name, again, post) {
    const my = ++job; failed = null; play(false);
    stage.innerHTML = (post ? poster(post, name) : pic(id, name)) + '<span class="wait" role="status">Loading the 3D model</span>'; stage.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
    const w = $('.wait', stage);
    for (let turn = 0; turn < 2; turn++) {
      try {
        const v = await viewer(); if (my !== job) return false;
        if (!v) { w.textContent = 'This device or browser cannot show 3D, so this is a picture. The rest of the page still works.'; return false; }
        const ok = await v.show(id, cam, n => { w.textContent = 'Loading the 3D model, ' + (n / 1024 | 0) + ' KB'; }); if (!ok || my !== job) return false;
        v.canvas.setAttribute('aria-label', name + ', 3D model. Drag or use the arrow keys to turn it, plus and minus to zoom.'); v.touched = false; v.spread = 0;
        stage.innerHTML = `<span class="hint">Drag to turn</span><span class="pad"><button type="button" data-zoom="0.8" aria-label="Zoom out">−</button><button type="button" data-zoom="1.25" aria-label="Zoom in">+</button></span>`;
        v.ontouch = () => { const h = $('.hint', stage); h && h.remove(); };
        frame(stage); v.attach(stage); stage.prepend(v.canvas); return true;
      } catch (e) { if (my !== job) return false; if (!turn) { w.textContent = 'Slow connection, trying again'; await new Promise(r => setTimeout(r, 900)); if (my !== job) return false; } }
    }
    w.innerHTML = 'The 3D model did not load. Check your connection. <button type="button">Try again</button>'; failed = again; $('button', w).addEventListener('click', again); return false;
  }
  addEventListener('online', () => { const g = failed; failed = null; g && g(); });
    const frame = () => { view.shift = 0; view.lift = 0; };
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  // opening: the live rover turns slowly. On computers scrolling takes it apart and puts it back together; on touch screens
  // it does that once by itself, and never draws while the page is being scrolled. It always starts and ends whole.
  let moved = -1e4, finger = false; addEventListener('scroll', () => { moved = performance.now(); }, { passive: true });
  addEventListener('touchstart', () => { finger = true; }, { passive: true }); for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { finger = e.touches.length > 0; moved = performance.now(); }, { passive: true });
  const TURN = .009; // degrees per millisecond
  function opening() {
    const sec = $('#hero'), st = $('#hero-stage'); cancelAnimationFrame(spin); if (still.matches) return; if (!light) { if (scrollY < 60) sec.classList.add('live'); if (!sec.classList.contains('live')) return; }
    let q = 0, free = 0, last = 0, ex = -1, clock = 0, at = -1, skip = true, shown = [];
    const say = (k, v) => { v = Math.round(v * 200) / 200; if (shown[k] !== v) { shown[k] = v; sec.style.setProperty('--' + k, v); } };
    const step = t => {
      if (home.hidden || view === false || !$('#hero-stage canvas')) return; spin = requestAnimationFrame(step); const gap = t - last, dt = Math.min(gap, 50); last = t; if (document.hidden) return;
      const r = sec.getBoundingClientRect(); if (r.bottom < (light ? innerHeight * .45 : 40)) return; if (light && (finger || t - moved < 350)) { skip = true; return; } if (skip) skip = false; else view.tick(gap); let e, a;
      if (light) { if (view.touched) return; clock += dt; const c = clock / 1000; if (c > 15) return; e = ease((c - 2.6) / 2) * (1 - ease((c - 7.4) / 2)); a = 360 * ease(c / 15); say('n', ease((c - 2.3) / .8) * (1 - ease((c - 13) / 1))); say('a', ease((c - 3.6) / .8) * (1 - ease((c - 7) / .6))); say('b', ease((c - 9) / .8) * (1 - ease((c - 12.6) / .6))); }
      else {
        const want = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))); q += (want - q) * Math.min(1, dt / 110); if (Math.abs(want - q) < .0004) q = want; if (!view.touched) free += dt * TURN;
        e = ease((q - .1) / .34) * (1 - ease((q - .56) / .34)); a = free + 80 * ease((q - .08) / .84); say('n', ease((q - .03) / .12)); say('a', ease((q - .14) / .1) * (1 - ease((q - .52) / .08))); say('b', ease((q - .66) / .12));
      }
      e = +e.toFixed(4); if (e !== ex) { ex = e; view.explode(e); } if (Math.abs(a - at) > .005) { at = a; view.table = a % 360; view.draw(); }
    }; spin = requestAnimationFrame(step); st.onclick = () => { if (light && clock > 15000) { clock = 0; view.touched = false; } };
  }
  const hero = () => put($('#hero-stage'), 'vehicle', { ...P[0].models[0][2], zoom: 1 }, 'Four-wheel sensing vehicle', hero, 'vehicle').then(ok => ok && opening());

  // the grid: one hidden 3D view draws every model and copies it to that tile's own canvas. Nothing is drawn while nothing moves.
  const grid = (() => {
    let g = null, busy = null, raf = 0, last = 0, size = [0, 0]; const live = new Set(), queue = new Set(), KEEP = light ? 3 : 30;
    const els = [...document.querySelectorAll('[data-tile]')]; els.forEach((el, i) => Object.assign(tiles[i], { el, c: $('canvas', el), pane: $('.pane', el), a: 0, va: 0, e: 0, ve: 0, t: -1, goal: 0 }));
    const fit = () => { const w = els[0].clientWidth, d = Math.min(devicePixelRatio || 1, 2), W = Math.round(Math.min(w * d, 1600)); size = [W, Math.round(W * .75)]; };
    async function ready(t) { // build one model at a time
      if (g === false) return false; while (busy) await busy; if (g && g.has(t.id) && t.m) return true;
      let done; busy = new Promise(r => { done = r; });
      try { if (!g) { if (!Viewer.usable()) { g = false; return false; } await Viewer.library(); g = Viewer.make({ grid: true, keep: KEEP }); g.ondrop = id => tiles.forEach(q => { if (q.id === id) q.m = null; }); } t.m = await g.build(t.id, t.cam); return true; } catch (e) { return false; } finally { busy = null; done(); }
    }
    function paint(t) { if (!t.m || home.hidden) return; if (!size[0]) fit(); if (g.frame(t.m, t.a, t.e, size[0], size[1], t.c, live.has(t))) t.el.classList.add('on'); }
    function step(now) {
      const dt = Math.max(0, Math.min(now - last, 40)) / 1000; g.tick(now - last); last = now;
      for (const t of live) {
        if (t.t >= 0) { t.t += dt; if (t.t > 2.7) t.out = 0; t.goal = Math.min(t.end, t.goal + 88 * dt); if (t.goal >= t.end && t.t > 2.7) t.t = -1; }
        // both values follow their target like a damped spring, so leaving early or coming back never jerks
        for (let n = 0; n < 2; n++) { const h = dt / 2; t.ve += (36 * (t.out - t.e) - 12 * t.ve) * h; t.e += t.ve * h; t.va += (30 * (t.goal - t.a) - 11 * t.va) * h; t.a += t.va * h; } t.e = Math.max(0, Math.min(1, t.e));
        if (t.t < 0 && Math.abs(t.goal - t.a) < .05 && t.e < .0008 && Math.abs(t.va) < .5) { t.a = t.goal = t.va = t.ve = t.e = 0; live.delete(t); t.el.classList.remove('run'); }
        paint(t);
      }
      raf = live.size && !home.hidden ? requestAnimationFrame(step) : 0;
    }
    async function play(t) {
      if (still.matches || t.want) return; t.want = true; t.el.classList.add('wait'); const ok = await ready(t); t.el.classList.remove('wait'); const go = t.want; t.want = false; if (!ok || !go || home.hidden) return ok;
      t.a %= 360; t.goal = t.a; t.end = 360; t.out = 1; t.t = 0; live.add(t); t.el.classList.add('run'); if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } return true;
    }
    function leave(t) { t.want = false; if (t.t < 0) return; t.t = -1; t.out = 0; t.goal = t.end = t.a > 50 ? 360 : 0; }
    // computers: models near the screen are built one after another while nothing else is happening. Phones only fetch the file, once the page is at rest
    const idle = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 500 }) : setTimeout(r, 60)); let pumping = false;
    const save = navigator.connection && navigator.connection.saveData;
    async function pump() { if (pumping) return; pumping = true; while (queue.size) { await idle(); if (performance.now() - moved < (light ? 400 : 120) || home.hidden || document.hidden) { await new Promise(r => setTimeout(r, 250)); if (home.hidden) break; continue; } const t = queue.values().next().value; if (!t) break; queue.delete(t); if (light) Viewer.warm(t.id); else if (await ready(t)) paint(t); } pumping = false; }
    const seen = window.IntersectionObserver ? new IntersectionObserver(l => { for (const e of l) { const t = tiles[+e.target.dataset.tile]; if (e.isIntersecting && !t.m) queue.add(t); else if (!e.isIntersecting) queue.delete(t); } if (!save) pump(); }, { rootMargin: light ? '0px' : '500px 0px' }) : null;
    els.forEach((el, i) => { const t = tiles[i]; seen && seen.observe(el);
      el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') play(t); }); el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leave(t); });
      el.addEventListener('focusin', () => { if (el.querySelector(':focus-visible') && !light) play(t); }); el.addEventListener('focusout', () => { if (!light) leave(t); });
      let kind = ''; t.pane.addEventListener('pointerdown', e => { kind = e.pointerType; });
      // a tap plays the model; its name below opens the page. Where 3D cannot run, the tap opens the page too
      t.pane.addEventListener('click', e => { if (kind !== 'touch' || still.matches || g === false || e.detail === 0) return; e.preventDefault(); e.stopPropagation(); for (const o of live) if (o !== t) leave(o); play(t).then(ok => { if (ok === false) location.hash = t.p.id; }); });
    });
    watch(() => { const o = size[0]; fit(); if (size[0] !== o && o) tiles.forEach(t => { if (t.m && !live.has(t)) paint(t); }); }).observe(els[0]);
    const again = () => { let i = 0; tiles.forEach(t => { if (!t.m && !live.has(t)) t.el.classList.remove('on'); }); const next = () => { while (i < tiles.length && !(tiles[i].m && !live.has(tiles[i]))) i++; if (i < tiles.length) { paint(tiles[i++]); requestAnimationFrame(next); } }; next(); };
    const mq = matchMedia('(prefers-color-scheme:dark)'); mq.addEventListener && mq.addEventListener('change', again);
    return { theme: again, stop() { live.forEach(t => { t.a = t.e = t.va = t.ve = t.goal = 0; t.t = -1; t.el.classList.remove('run'); }); live.clear(); raf = 0; }, start() { tiles.forEach(t => { if (t.m) paint(t); }); pump(); }, tiles };
  })();
  // on computers each design turns into place when it opens; it is never cut unless the visitor moves the slider
  let sweep = 0; const settle = () => { cancelAnimationFrame(sweep); sweep = 0; };
  function reveal() {
    if (still.matches || light || !is3d()) return; let t0 = 0, az = -50; const p = cur, k = tab, step = t => { t0 = t0 || t; const q = Math.min(1, (t - t0) / 1100); if (cur !== p || tab !== k || !is3d() || view.touched) { sweep = 0; return; } const a = -50 * (1 - ease(q)); view.turn(az - a); az = a; sweep = q < 1 ? requestAnimationFrame(step) : 0; };
    view.turn(50); sweep = requestAnimationFrame(step);
  }
  // project
  const defaults = p => p.calc ? Object.fromEntries(p.calc.in.map(i => [i[0], i[5]])) : {};
  function words(p) {
    const c = p.calc || { in: [] }, r = p.calc ? p.calc.run(defaults(p), 0) : null;
    const all = [p.lead, ...(p.how || []), ...(p.gives || []), ...(p.facts || []).map(q => q.join(' ')), c.h, c.note, ...c.in.map(q => q[1] + ' (' + q[6] + ') 1 ' + q[6]), ...(r ? r.out.map(q => q.join(' ')).concat(r.plot.x[2], r.plot.y[2]) : [])].join(' ');
    const hit = WORDS.filter(q => q[0].test(all)); return hit.length ? `<section><h2>Words on this page</h2><dl class="words">${hit.map(q => `<div><dt>${esc(q[1])}</dt><dd>${esc(q[2])}</dd></div>`).join('')}</dl></section>` : '';
  }
  function open(p, keep) {
    cur = p; tab = COVER[p.models[0][0]] === 2 ? 1 : 0; const start = tab; val = defaults(p); if (keep) for (const c of (p.calc || { in: [] }).in) { const x = keep[c[0]]; if (typeof x === 'number' && x >= c[2] && x <= c[3]) val[c[0]] = x; }
    const L = p.calc ? P : SMALLP, i = L.indexOf(p), a = L[(i + L.length - 1) % L.length], b = L[(i + 1) % L.length], e = PLAIN[p.id], c = p.calc;
    proj.innerHTML = `<div class="top"><h1 tabindex="-1">${esc(p.t)}</h1><div><p>${esc(p.lead)}</p>${p.d ? `<p class="date">${esc(p.d)}</p>` : ''}</div></div>
      <div class="stage big" id="stage"></div>
      <div class="tools">${p.models.length > 1 ? `<div class="tabs" role="group" aria-label="Versions">${p.models.map((m, k) => `<button type="button" data-tab="${k}" aria-pressed="${k === start}">${esc(m[1])}</button>`).join('')}</div>` : ''}
        <button type="button" class="go2" id="play" hidden>Play</button>
        <label id="xl" hidden>Take apart <input type="range" id="explode" min="0" max="1" step=".01" value="0"></label>
        <label id="cl" hidden>See inside <input type="range" id="cut" min="0" max=".98" step=".01" value="0"></label>
        <button type="button" class="reset" id="reset" hidden>Reset view</button></div>
      <ul class="key" id="key"></ul>
      ${e ? `<div class="plain"><div><h3>In plain words</h3><p>${esc(e.what)}</p></div><div><h3>Try this</h3><p>${esc(e.go)}</p></div></div>` : ''}
      ${c ? `<section class="lab"><div><h2>${esc(c.h)}</h2>${c.in.map(q => `<div class="ctl"><label for="in-${q[0]}">${esc(q[1])}</label><output id="o-${q[0]}" for="in-${q[0]}"></output><input type="range" id="in-${q[0]}" data-k="${q[0]}" min="${q[2]}" max="${q[3]}" step="${q[4]}" value="${val[q[0]]}"></div>`).join('')}
        <button type="button" class="go2" id="undo">Reset sliders</button><p class="say" id="say"></p><dl class="out" id="out"></dl></div><div class="plot"><svg id="plot" role="img" aria-label="${esc(c.h)}, chart"></svg><p class="note">${esc(c.note)}</p></div></section>
      <div class="body"><div><h2>How it works</h2>${p.how.map(t => `<p>${esc(t)}</p>`).join('')}<h2>Where it can improve</h2>${p.gives.map(t => `<p>${esc(t)}</p>`).join('')}${p.by ? `<p class="note">${esc(p.by)}</p>` : ''}</div>
        <div><h2>Measured</h2><table class="facts"><tbody>${p.facts.map(q => `<tr><td>${esc(q[0])}</td><td>${esc(q[1])}</td></tr>`).join('')}</tbody></table>${p.bars ? `<h2>${esc(p.bars.h)}</h2>${barList(p.bars.d)}` : ''}</div></div>${words(p)}` : ''}
      <nav class="next" aria-label="More work"><a class="big" href="#${b.id}"><span class="pane">${poster(face(b)[0], '')}</span><b>Next: ${esc(b.t)}</b></a><a href="#${a.id}">Previous: ${esc(a.t)}</a><a class="back" href="#${c ? 'work' : 'studies'}">All ${c ? 'work' : 'small studies'}</a></nav>`;
    calc(); model(start); plotSize.disconnect(); if (c) plotSize.observe($('#plot'));
  }
  const barList = d => { const m = Math.max(...d.map(q => q[1])); return `<table class="facts"><tbody>${d.map(q => `<tr><td style="width:6em">${esc(q[0])}</td><td style="width:100%;vertical-align:middle"><i style="display:block;height:8px;background:var(--ink);width:${q[1] / m * 100}%"></i></td><td>${f(q[1], q[1] > 20 ? 0 : 2)}</td></tr>`).join('')}</tbody></table>`; };
  async function model(k) {
    tab = k; const p = cur, m = p.models[k], st = $('#stage'); $('#explode').value = 0; $('#cut').value = 0; $('#key').innerHTML = ''; sweep = 0;
    for (const id of ['#play', '#xl', '#cl', '#reset']) $(id).hidden = true;
    proj.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab == k)); calc();
    if (!await put(st, m[0], m[2], m[1] === p.t ? p.t : p.t + ', ' + m[1], () => cur === p && model(tab)) || cur !== p) return;
    $('#xl').hidden = !view.parts.some(q => q.x && q.x.some(Boolean)); $('#cl').hidden = $('#reset').hidden = false; $('#play').hidden = !p.drive || (p.id === 'door' && k > 0);
    const seen = {}; view.parts.forEach(q => { if (!seen[q.n] || q.c === 'p') seen[q.n] = q.c; });
    $('#key').innerHTML = Object.keys(seen).length > 1 ? Object.entries(seen).map(([n, q]) => `<li><i style="background:${Viewer.pal[q]}"></i>${esc(n)}</li>`).join('') : '';
    calc(); reveal();
  }
  function calc() {
    const p = cur; if (!p || !p.calc) return; const r = p.calc.run(val, tab);
    for (const c of p.calc.in) { const n = (String(c[4]).split('.')[1] || '').length, t = f(val[c[0]], n) + (c[6] ? (c[6] === '°' ? '' : ' ') + c[6] : ''); $('#o-' + c[0]).textContent = t; $('#in-' + c[0]).setAttribute('aria-valuetext', t); }
    $('#out').innerHTML = r.out.map(o => `<div><dt>${esc(o[0])}</dt><dd>${esc(o[1])}</dd></div>`).join('');
    $('#say').textContent = PLAIN[p.id].say(val, r.out.map(o => parseFloat(String(o[1]).replace(/,/g, ''))), r.out, tab); plot(r.plot);
    if (view && is3d() && view.parts.length && r.act) r.act(view, tab);
  }
  function plot(q) {
    const s = $('#plot'), W = s.clientWidth, H = s.clientHeight; if (!W) return;
    const L = 40, R = 14, Tp = 30, B = 42, X = v => L + (v - q.x[0]) / (q.x[1] - q.x[0]) * (W - L - R), Y = v => H - B - (v - q.y[0]) / (q.y[1] - q.y[0]) * (H - Tp - B);
    const ticks = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b), k = 10 ** Math.floor(Math.log10((hi - lo) / 4)), st = [1, 2, 5, 10].map(m => m * k).find(m => (hi - lo) / m <= 5), o = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) o.push(+v.toPrecision(6)); return o; };
    const deg = /degrees/.test(q.x[2]) && Math.abs(q.x[1]) === 360, xt = deg ? [0, 90, 180, 270, 360] : ticks(...q.x), used = [];
    const names = q.lines.filter(l => l.n).map(l => { // label at the last visible point, nudged apart
      let e = l.d.filter(d => d[1] <= q.y[1] && d[1] >= q.y[0]).pop() || l.d[0]; const b = l.d[l.d.length - 1];
      if (b[1] > q.y[1] && l.d.length === 2) e = [l.d[0][0] + (q.y[1] - l.d[0][1]) / (b[1] - l.d[0][1]) * (b[0] - l.d[0][0]), q.y[1]];
      let x = X(e[0]) - 6, y = Y(e[1]) - 8; while (used.some(u => Math.abs(u[1] - y) < 16 && Math.abs(u[0] - x) < 130)) y += 16; used.push([x, y]); return `<text class="t" x="${x}" y="${y}" text-anchor="end">${esc(l.n)}</text>`; });
    s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    s.innerHTML = `<defs><clipPath id="pc"><rect x="${L}" y="${Tp - 2}" width="${W - L - R + 2}" height="${H - Tp - B + 4}"/></clipPath></defs>`
      + ticks(q.y[0], q.y[1]).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')
      + xt.map(v => `<text x="${X(v)}" y="${H - B + 20}" text-anchor="middle">${v}</text>`).join('')
      + `<text x="0" y="14">${esc(q.y[2])}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${esc(q.x[2])}</text>`
      + `<g clip-path="url(#pc)">` + q.lines.map(l => `<polyline fill="none" stroke="${l.c ? 'var(--hot)' : 'var(--ink)'}" stroke-width="${l.c ? 2.5 : 1.5}" ${l.dash ? 'stroke-dasharray="4 5"' : ''} points="${l.d.map(d => X(d[0]).toFixed(1) + ',' + Y(d[1]).toFixed(1)).join(' ')}"/>`).join('')
      + (q.v != null ? `<line x1="${X(q.v)}" x2="${X(q.v)}" y1="${Tp}" y2="${H - B}" stroke="var(--soft)"/>` : '') + '</g>'
      + (q.at ? `<circle cx="${X(q.at[0])}" cy="${Y(Math.min(q.at[1], q.y[1]))}" r="6" fill="var(--hot)" stroke="var(--plane)" stroke-width="2"/>` : '') + names.join('') + (q.tags || []).map(t => `<text class="t" x="${X(t[0])}" y="${Y(t[1])}" text-anchor="middle">${esc(t[2])}</text>`).join('');
  }
  const plotSize = watch(() => calc());

  // play: sweeps the driving angle, all the way round or back and forth
  function play(on) {
    cancelAnimationFrame(run); run = 0; const b = $('#play'); if (b) b.textContent = on ? 'Pause' : 'Play'; if (!on || !cur || !cur.drive) return;
    const p = cur, c = p.calc.in.find(q => q[0] === p.drive), full = c[3] - c[2] >= 360; let last = null, way = val[c[0]] >= c[3] ? -1 : 1, x = val[c[0]];
    const step = t => {
      if (cur !== p || !is3d()) return play(false);
      const dt = last === null ? 0 : Math.min(t - last, 60); last = t; x += way * dt * (full ? .09 : (c[3] - c[2]) / 3000);
      if (full) { if (x > c[3]) x -= 360; } else if (x >= c[3]) { x = c[3]; way = -1; } else if (x <= c[2]) { x = c[2]; way = 1; }
      val[c[0]] = Math.min(c[3], Math.max(c[2], Math.round(x / c[4]) * c[4])); $('#in-' + c[0]).value = val[c[0]]; calc(); run = requestAnimationFrame(step);
    }; run = requestAnimationFrame(step);
  }
  proj.addEventListener('input', e => {
    if (e.target.id === 'cut' || e.target.id === 'explode') settle();
    const t = e.target; if (t.dataset.k) { if (cur && t.dataset.k === cur.drive) play(false); val[t.dataset.k] = +t.value; calc(); }
    else if (is3d() && t.id === 'explode') view.explode(+t.value); else if (is3d() && t.id === 'cut') view.cut(+t.value);
  });
  addEventListener('click', e => {
    const el = e.target.closest ? e.target : null; if (!el) return;
    const b = el.closest('button'), a = el.closest('a[href^="#"]');
    if (a) { // links to a part of the home page only scroll. They leave no mark in the address, so the site never reopens at the bottom
      const to = a.getAttribute('href').slice(1); if (PLACES.includes(to)) { e.preventDefault(); if (home.hidden) { place = to; location.hash = 'home'; } else go(to); return; }
      if (a.getAttribute('href') === location.hash) { e.preventDefault(); route(); } return; }
    if (!b) return;
    if (b.dataset.zoom && view) view.zoom(+b.dataset.zoom);
    else if (b.dataset.tab) { if (+b.dataset.tab !== tab || !is3d()) model(+b.dataset.tab); }
    else if (b.id === 'play') play(!run);
    else if (b.id === 'undo') { play(false); val = defaults(cur); for (const k in val) $('#in-' + k).value = val[k]; calc(); }
    else if (b.id === 'reset' && is3d()) { settle(); $('#explode').value = $('#cut').value = 0; view.explode(0); view.cut(0); view.reset(); }
  });

  // address: #index, #work, #vehicle and so on. Back returns to the same place in the list.
  let first = true, homeY = 0, keep = null, place = ''; const PLACES = ['home', 'work', 'studies', 'credits', 'contact'];
  const go = id => { const el = id !== 'home' && document.getElementById(id); el ? el.scrollIntoView() : scrollTo(0, 0); };
  try { history.scrollRestoration = 'manual'; } catch (e) { }
  // the page that hosts this site puts back the last scroll position a moment after loading. A portfolio should open at its
  // opening, so one sudden jump in the first seconds is undone, unless the visitor has already touched the page
  function fromTop() {
    let y = 0, on = true; const off = () => { on = false; removeEventListener('scroll', jump); for (const n of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'click']) removeEventListener(n, off, true); };
    const jump = () => { if (!on || cur) return off(); if (scrollY - y > 300) scrollTo({ top: 0, left: 0, behavior: 'instant' }); y = scrollY; };
    addEventListener('scroll', jump, { passive: true }); for (const n of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'click']) addEventListener(n, off, { capture: true, passive: true });
    scrollTo(0, 0); const end = () => setTimeout(off, 4000); document.readyState === 'complete' ? end() : addEventListener('load', end, { once: true });
  }
  function route() {
    let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch (e) { } h = h.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const p = ALL.find(q => q.id === h); const list = h === 'index', away = home.hidden; root.classList.toggle('at-home', !p && !list); index.hidden = !list; $('header a[href="#index"]').toggleAttribute('aria-current', list); const to = place; place = ''; play(false);
    if (p) {
      if (p === cur) return scrollTo(0, 0);
      if (!home.hidden && !first) homeY = scrollY; grid.stop();
      home.hidden = true; proj.hidden = false; open(p, keep && keep.id === p.id ? keep.val : null); keep = null; scrollTo(0, 0); document.title = p.t + ', Ian Hernández';
      if (!first) $('h1', proj).focus({ preventScroll: true });
    } else if (list) {
      if (!away && !first) homeY = scrollY; grid.stop(); job++; cur = null; plotSize.disconnect(); proj.innerHTML = '';
      home.hidden = proj.hidden = true; scrollTo(0, 0); document.title = 'Index, Ian Hernández'; if (!first) $('h1', index).focus({ preventScroll: true });
    } else {
      const was = away || first; cur = null; plotSize.disconnect(); proj.innerHTML = ''; home.hidden = false; proj.hidden = true; document.title = 'Ian Hernández, CAD portfolio';
      if (first) { if (h && h !== 'home') location.replace('#home'); fromTop(); } else if (to) go(to); else if (was) scrollTo(0, homeY);
      if (was) { hero(); if (!first) grid.start(); }
    } first = false;
  }
  addEventListener('hashchange', route);
  route();
}
