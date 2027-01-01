// Real-time viewer: one instance for the opening and the design pages, one that draws every model of the work grid.
// Model files hold one part per line: quantised positions, normals, triangles and sharp edges.
const Viewer = (() => {
  let T = window.THREE, lib = null; const cache = {};
  // one palette for both themes: dark graphite bodies, ivory accents, the key part in cobalt, and near-black for bought parts
  const pal = { a: '#3d4147', b: '#dcd7ca', h: '#0c45c4', k: '#1d1e21', p: '#183070', t: '#a9adb3', cut: '#0c45c4', edge: '#07080a' }, shine = { a: [.55, .46], b: [0, .5], h: [0, .46], k: [.3, .42], p: [0, .4], t: [.8, .34] };
  // the largest body of a design is always the graphite one, so some designs trade classes a and b
  const SWAP = ['cam', 'cam2', 'camarm', 'crank', 'crank2', 'door', 'door1', 'quick', 'reach'];
  const tone = (id, r) => SWAP.includes(id) ? { a: 'b', b: 'a' }[r.c] || r.c : id === 'vehicle' ? { Lid: 'a', Hub: 'b' }[r.n] || r.c : id === 'claro' ? (/^xArm/.test(r.n) ? 'b' : r.c === 'b' ? 'k' : r.c)
    : id === 'cell' ? (/arm/.test(r.n) ? 'b' : { a: 'k', b: 'a' }[r.c] || r.c) : r.c;
  // how far each part moves when a design comes apart, in mm, for models whose file does not say. By part number
  const up = (...z) => z.map(q => [0, 0, q]), along = (...x) => x.map(q => [q, 0, 0]);
  const APART = { cam: [[0, 95, 0], [0, -45, 0], [0, -45, 95]], cam2: [[0, -30, -60], [0, -30, 70], [0, 75, 0]], crank: up(-75, -10, 190, 120, -75, 55), crank2: up(-45, 60, -4, 100, 25, -45), door: up(-320, 0, 330, 620), door1: up(-34, 26, 56, 0),
    fingers: along(-42, -14, 14, 42), fourbar: up(22, -62, 74, 22), quick: up(-4, 26, 50, 8, -38), tips: along(-15, 15), tips1: along(-15, 15), tower: along(-20, 0, 20),
    claro: r => { const c = [0, 1, 2].map(i => r.o[i] + r.s[i] * 32767), n = r.n, out = (q, lim, d) => Math.abs(q) > lim ? Math.sign(q) * d : 0; return /frame/.test(n) ? [out(c[0], 400, 210), out(c[1], 600, 210), c[2] > 700 ? 240 : 0] : /plank/.test(n) ? [0, 0, c[2] > -200 ? 90 : 20] : /xArm/.test(n) ? [0, 0, 420] : [0, 0, 250]; },
    cell: r => { const c = (r.o[0] + r.s[0] * 32767) / 1838, side = Math.round(c) * 620, n = r.n; return /Drawer/.test(n) ? [side, -760, -60] : /Caster/.test(n) ? [side, 0, -420] : /frame/.test(n) ? [side, 0, 260] : /Acrylic/.test(n) ? [side, 0, 520] : /arm/.test(n) ? [side, 0, 1120] : /bench/.test(n) ? [side, 0, 0] : [side, 0, 820]; } };
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; };
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;

  // 3D library: tried twice, in case the connection drops
  const script = u => new Promise((ok, no) => { const s = document.createElement('script'), t = setTimeout(() => no(new Error('slow ' + u)), 40000); s.src = u; s.onload = () => { clearTimeout(t); window.THREE ? ok() : no(new Error('empty ' + u)); }; s.onerror = () => { clearTimeout(t); s.remove(); no(new Error('blocked ' + u)); }; document.head.append(s); });
  function library() {
    if (window.THREE) { T = window.THREE; return Promise.resolve(); }
    if (!lib) { lib = script('lib/three.min.js').catch(() => script('lib/three.min.js?again')).then(() => { T = window.THREE; }); lib.catch(() => { lib = null; }); }
    return lib;
  }
  function usable() { try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return false; const x = g.getExtension('WEBGL_lose_context'); x && x.loseContext(); return true; } catch (e) { return false; } }

  // one download per model, however often it is asked for; a stalled download is given up after 25 s without data
  function load(id, onp) {
    let c = cache[id]; if (c) { onp && c.on.add(onp); return c.job; }
    c = cache[id] = { on: new Set(onp ? [onp] : []) };
    c.job = (warmed[id] ? warmed[id].then(t => JSON.parse(t)) : Promise.reject()).catch(() => fetchModel(id, n => c.on.forEach(q => q(n)))).then(m => { delete warmed[id]; return m; }).then(m => { m.forEach((r, i) => { r.c = tone(id, r); const q = APART[id]; if (q) r.x = typeof q === 'function' ? q(r) : q[i]; }); return m; }); c.job.then(() => c.on.clear(), () => { delete cache[id]; }); return c.job;
  }
  // fetch the file ahead of time without reading it yet, so a phone does no work until the model is asked for
  const warmed = {}; function warm(id) { if (cache[id] || warmed[id]) return; warmed[id] = fetch('m/' + id + '.json').then(r => { if (!r.ok) throw 0; return r.text(); }); warmed[id].catch(() => { delete warmed[id]; }); }
  async function fetchModel(id, onp) {
    const stop = window.AbortController ? new AbortController() : null; let bell; const wait = p => Promise.race([p, new Promise((_, no) => { clearTimeout(bell); bell = setTimeout(() => { no(new Error('stalled')); stop && stop.abort(); }, 25000); })]);
    try {
      const r = await wait(fetch('m/' + id + '.json', stop ? { signal: stop.signal } : {})); if (!r.ok) throw new Error('model ' + id + ' ' + r.status);
      if (!r.body || !r.body.getReader) return JSON.parse(await wait(r.text()));
      const rd = r.body.getReader(), dec = new TextDecoder(); let n = 0, txt = '';
      for (;;) { const { done, value } = await wait(rd.read()); if (done) break; txt += dec.decode(value, { stream: true }); n += value.length; onp(n); }
      return JSON.parse(txt + dec.decode());
    } finally { clearTimeout(bell); }
  }

  function make(opt = {}) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img'); canvas.tabIndex = 0;
    // soft shadows: sharp where the part touches the floor, wider the further it is from it
    const ch = T.ShaderChunk; if (!ch.soft) { ch.soft = 1; const k = ch.shadowmap_pars_fragment, a = k.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = k.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'); if (a > 0 && b > a) ch.shadowmap_pars_fragment = k.slice(0, a) + `#if defined( SHADOWMAP_TYPE_PCF )
vec2 tx=vec2(1.)/shadowMapSize;float g0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),bs=0.,bn=0.;
for(int i=0;i<12;i++){float f=sqrt((float(i)+.5)/12.),g=g0+float(i)*2.39996;float z=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+tx*shadowRadius*f*vec2(cos(g),sin(g))));if(z<shadowCoord.z){bs+=z;bn+=1.;}}
if(bn>0.){float w=clamp((shadowCoord.z-bs/bn)*26.,.06,1.)*shadowRadius;shadow=0.;for(int i=0;i<28;i++){float f=sqrt((float(i)+.5)/28.),g=g0+float(i)*2.39996;shadow+=texture2DCompare(shadowMap,shadowCoord.xy+tx*w*f*vec2(cos(g),sin(g)),shadowCoord.z);}shadow/=28.;}
` + k.slice(b); }
    const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    gl.localClippingEnabled = true; gl.outputEncoding = T.sRGBEncoding; gl.toneMapping = T.ACESFilmicToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.shadowMap.autoUpdate = false;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 1, 1e5); cam.up.set(0, 0, 1);
    // studio: long soft boxes for the metal to reflect, one key light that casts the shadow
    (() => {
      const st = new T.Scene(), box = (c, k, x, y, z, w, h, d) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); st.add(m); };
      const room = new T.Mesh(new T.BoxGeometry(40, 40, 24), new T.MeshBasicMaterial({ color: '#5a5d61', side: T.BackSide })); st.add(room);
      box('#ffffff', 5, 0, 0, 11, 16, 5, .2); box('#ffffff', 6, -17, 6, 3, .2, 12, 9); box('#ffffff', 3.2, 17, -5, 4, .2, 5, 13); box('#ffffff', 3, 5, 17, 3, 14, .2, 4); box('#ffffff', 2.4, -4, -17, 5, 9, .2, 5); box('#1c1d1f', 1, 0, 0, -11.5, 38, 38, .2);
      const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(st, .03).texture; pm.dispose();
    })();
    // the same plain studio as the pictures: neutral light, with a stronger edge light in the dark theme
    const sun = new T.SpotLight('#ffffff', 1, 0, .5, .75, 0); sun.castShadow = true; { const n = matchMedia('(pointer:coarse)').matches ? 1024 : 2048; sun.shadow.mapSize.set(n, n); sun.shadow.radius = n / 48; }
    const rim = new T.DirectionalLight('#ffffff', 1), fill = new T.DirectionalLight('#ffffff', 1); scene.add(sun, sun.target, rim, rim.target, fill, fill.target); const root = new T.Group(); scene.add(root); // the turntable: what it carries turns, the lights stay
    const floor = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ depthWrite: false })); floor.receiveShadow = true; scene.add(floor);
    // section hatching as on an engineering drawing, leaning the other way on every second part
    const hatch = [1, -1].map(q => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = pal.cut; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#062466'; x.lineWidth = 9; for (const o of [-64, 0, 64]) { x.beginPath(); q > 0 ? (x.moveTo(o - 8, 72), x.lineTo(o + 72, -8)) : (x.moveTo(o - 8, -8), x.lineTo(o + 72, 72)); x.stroke(); } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; });
    const plane = new T.Plane(new T.Vector3(0, -1, 0), 1e9);
    let parts = [], box = new T.Box3(), v = {}, home = {}, token = 0, host, queued = false, lost = false, ro, now = null; const stock = new Map(), room = opt.keep || 1;

    const S = {
      canvas, get parts() { return parts; },
      attach(el) {
        host = el; el.append(canvas); ro && ro.disconnect(); if (window.ResizeObserver) { ro = new ResizeObserver(() => size()); ro.observe(el); } size();
      },
      // models already built stay ready, up to the number this viewer may keep
      async build(id, view, onp) {
        if (stock.has(id)) return stock.get(id); const rec = await load(id, onp); if (stock.has(id)) return stock.get(id);
        const m = { id, parts: rec.map(build), box: new T.Box3(), home: { az: -40, el: 24, zoom: 1, ...view }, fitKey: '', back: 1 }; m.parts.forEach(p => { root.remove(p.g); p.cap && root.remove(p.cap); m.box.union(p.box); }); paintParts(m.parts);
        stock.set(id, m); for (const [k, o] of stock) { if (stock.size <= room) break; if (o !== m && o !== now) drop(k, o); } return m;
      },
      has: id => stock.has(id),
      use(m) {
        if (now === m) return; if (now) { now.fitKey = fitKey; now.back = back; for (const p of now.parts) { root.remove(p.g); p.cap && root.remove(p.cap); } }
        now = m; parts = m.parts; box = m.box; home = m.home; fitKey = m.fitKey; back = m.back; for (const p of parts) { root.add(p.g); p.cap && root.add(p.cap); }
        const C = box.getCenter(new T.Vector3()), R = box.getSize(new T.Vector3()).length() / 2, az = (home.az + 48) * Math.PI / 180;
        const at = (l, a, r, h) => { l.target.position.copy(C); l.position.set(C.x + Math.cos(az + a) * R * r, C.y + Math.sin(az + a) * R * r, C.z + R * h); };
        at(sun, .35, 2.2, 5.2); at(rim, 2.5, 3, 1.5); at(fill, -1.1, 3, 1); sun.angle = .62; const q = sun.shadow.camera; q.near = R * 1.5; q.far = R * 10; q.fov = sun.angle * 360 / Math.PI; q.aspect = 1; q.updateProjectionMatrix(); sun.shadow.bias = -.0004; sun.shadow.normalBias = R * .003;
        floor.scale.set(R * 9, R * 9, 1); floor.position.set(C.x, C.y, 0); hatch.forEach(t => t.repeat.setScalar(R * 6 / (R * .055))); low = NaN; plane.constant = 1e9; gl.shadowMap.needsUpdate = true;
      },
      async show(id, view, onp) {
        const my = ++token, had = stock.get(id); if (had) drop(id, had); const m = await S.build(id, view, onp); if (my !== token) return false;
        S.use(m); plane.constant = 1e9; S.spread = S.sliced = S.table = 0; fitKey = ''; posed = false; S.reset(); theme(); fresh(); return true;
      },
      // one frame of a model from the grid, drawn here and copied to that tile's own canvas. turn in degrees, k = how far apart
      frame(m, turn, k, W, H, out, moving) {
        if (lost) return false; const q0 = S.q; if (!moving) S.q = 1; /* at rest always at full quality */ W = Math.round(W * S.q); H = Math.round(H * S.q); S.use(m); if (W !== S.w || H !== S.h) { S.w = W; S.h = H; gl.setPixelRatio(1); gl.setSize(W, H, false); cam.aspect = W / H; }
        host = { clientWidth: W, clientHeight: H }; if (k !== S.spread) gl.shadowMap.needsUpdate = true; for (const p of parts) { p.off.fromArray(p.x || [0, 0, 0]).multiplyScalar(k); place(p); } S.spread = k; S.table = turn; v = { ...home }; paint();
        const c = out.getContext('2d'); if (out.width !== W || out.height !== H) { out.width = W; out.height = H; } c.clearRect(0, 0, W, H); c.drawImage(canvas, 0, 0, W, H); S.q = q0; return true;
      },
      get at() { return v; },
      // while something moves, each frame's time is reported here; a device that cannot keep up gets fewer pixels, then no contact shading
      q: 1, tick(ms) { slow = ms > 34 ? slow + 1 : Math.max(0, slow - 1); if (slow > 18 && S.q > .5) { slow = 0; S.q = Math.max(.5, S.q * .75); if (!opt.grid) size(); } },
      reset() { v = { ...home, cx: 0, cy: 0 }; draw(); },
      turn(d) { v.az += d; draw(); },
      explode(k) { for (const p of parts) { p.off.fromArray(p.x || [0, 0, 0]).multiplyScalar(k); place(p); } S.spread = k; fresh(); },
      cut(k) { // 0 = whole part, 1 = fully removed, along the axis named in the view
        const ax = (home.cut || 'y').toLowerCase(), i = 'xyz'.indexOf(ax), t = home.az * Math.PI / 180, to = [Math.cos(t), Math.sin(t), 1][i], n = [0, 0, 0]; n[i] = to > 0 ? -1 : 1; // the side nearest the viewer goes, so the cut face shows
        plane.normal.fromArray(n); const a = box.min.getComponent(i), b = box.max.getComponent(i), s = n[i];
        plane.constant = k <= .001 ? 1e9 : s > 0 ? -(a + (b - a) * k) : (b - (b - a) * k);
        const on = k > .001, L = box.getSize(new T.Vector3()).length() * 3;
        for (const p of parts) { for (const q of p.caps) q.visible = on; if (p.cap && on) { plane.coplanarPoint(p.cap.position); const c = box.getCenter(new T.Vector3()); plane.projectPoint(c, p.cap.position); p.cap.scale.set(L, L, 1); p.cap.lookAt(p.cap.position.clone().add(plane.normal)); } } S.sliced = k; parts.forEach(tint); fresh();
      },
      pose(list) { // [name, p0x, p0y, turn, p1x, p1y, z] : rotate about p0 then carry p0 to p1
        for (const [n, x0, y0, a, x1, y1, z] of list) for (const p of parts) if (p.n === n) {
          p.m.makeTranslation(x1, y1, z || 0).multiply(new T.Matrix4().makeRotationZ(a)).multiply(new T.Matrix4().makeTranslation(-x0, -y0, 0)); place(p);
        } if (!posed) { posed = true; fitKey = ''; } fresh();
      },
      spin(n, y, z, a) { // rotate about an axis parallel to y through (0, y, z)
        for (const p of parts) if (p.n === n) { p.m.makeTranslation(0, 0, z).multiply(new T.Matrix4().makeRotationY(a)).multiply(new T.Matrix4().makeTranslation(0, 0, -z)); place(p); } fresh();
      },
      bend(f) { // f(part index) = scale on stored unit displacement
        parts.forEach((p, i) => { if (!p.d) return; const k = f(i) * p.dk / 32767, a = p.mesh.geometry.attributes.position; for (let j = 0; j < a.array.length; j++) a.array[j] = p.rest[j] + p.d[j] * k; a.needsUpdate = true; p.mesh.geometry.computeBoundingSphere(); }); fresh();
      },
      draw, theme
    };

    const quad = new T.PlaneGeometry(1, 1);
    function build(r, idx) {
      const q = new Uint16Array(bytes(r.p)), pos = new Float32Array(q.length), nn = new Int8Array(bytes(r.nn)), nor = new Float32Array(nn.length);
      for (let i = 0; i < q.length; i++) { pos[i] = r.o[i % 3] + q[i] * r.s[i % 3]; nor[i] = nn[i] / 127; }
      const I = r.w === 2 ? Uint16Array : Uint32Array, geo = new T.BufferGeometry(), at = new T.BufferAttribute(pos, 3);
      geo.setAttribute('position', at); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setIndex(new T.BufferAttribute(new I(bytes(r.i)), 1)); geo.computeBoundingBox();
      const eg = new T.BufferGeometry(); eg.setAttribute('position', at); eg.setIndex(new T.BufferAttribute(new I(bytes(r.e)), 1));
      const mat = new T[r.c === 'h' ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ ...(r.c === 'h' ? { clearcoat: .3, clearcoatRoughness: .3 } : {}), metalness: shine[r.c][0], roughness: shine[r.c][1], envMapIntensity: .9, side: T.FrontSide, clippingPlanes: [plane], clipShadows: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      // inside faces, only seen through a cut, get one flat tone so the section reads as solid
      const back = new T.Mesh(geo, new T.MeshBasicMaterial({ toneMapped: false, side: T.BackSide, clippingPlanes: [plane], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      const mesh = new T.Mesh(geo, mat), line = new T.LineSegments(eg, new T.LineBasicMaterial({ clippingPlanes: [plane], transparent: true, opacity: .16 }));
      mesh.castShadow = mesh.receiveShadow = true; line.layers.set(1); back.layers.set(1); mesh.frustumCulled = line.frustumCulled = back.frustumCulled = false;
      const g = new T.Group(); g.matrixAutoUpdate = false; g.add(mesh, line, back); root.add(g);
      const caps = []; let cap = null;
      if (r.k) { // stencil cap: count back faces up and front faces down, then fill where the count is not zero
        for (const [side, op] of [[T.BackSide, T.IncrementWrapStencilOp], [T.FrontSide, T.DecrementWrapStencilOp]]) {
          const q = new T.Mesh(geo, new T.MeshBasicMaterial({ side, depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: T.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [plane] }));
          q.layers.set(1); q.frustumCulled = false; q.renderOrder = -900 + idx * 2; q.visible = false; g.add(q); caps.push(q);
        }
        cap = new T.Mesh(quad, new T.MeshBasicMaterial({ toneMapped: false, map: hatch[idx % 2], side: T.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.ReplaceStencilOp, stencilZFail: T.ReplaceStencilOp, stencilZPass: T.ReplaceStencilOp }));
        cap.layers.set(1); cap.renderOrder = -899 + idx * 2; cap.visible = false; cap.frustumCulled = false; cap.onAfterRender = q => q.clearStencil(); root.add(cap); caps.push(cap);
      }
      return { caps, cap, back, n: r.n, c: r.c, x: r.x, g, mesh, line, box: geo.boundingBox.clone(), m: new T.Matrix4(), off: new T.Vector3(), d: r.d && new Int16Array(bytes(r.d)), dk: r.dk, rest: r.d && pos.slice() };
    }
    function drop(k, m) { if (now === m) { for (const p of m.parts) { root.remove(p.g); p.cap && root.remove(p.cap); } now = null; parts = []; } for (const p of m.parts) { p.back.material.dispose(); p.caps.forEach(q => q.material.dispose()); p.mesh.geometry.dispose(); p.line.geometry.dispose(); p.mesh.material.dispose(); p.line.material.dispose(); } stock.delete(k); S.ondrop && S.ondrop(k); }
    function place(p) { p.g.matrix.makeTranslation(p.off.x, p.off.y, p.off.z).multiply(p.m); p.g.matrixWorldNeedsUpdate = true; }
    function tint(p) { p.back.material.color.set(S.sliced > .001 ? pal.cut : pal.edge).convertSRGBToLinear().multiplyScalar(p.cap ? .5 : .8); }
    function paintParts(list) { const d = isDark(); for (const p of list) { p.mesh.material.color.set(pal[p.c]).convertSRGBToLinear(); tint(p); p.line.material.color.set(pal.edge); p.mesh.material.envMapIntensity = d ? .64 : .7; } }
    function theme() {
      const d = isDark(); paintParts(parts); for (const m of stock.values()) paintParts(m.parts);
      sun.color.set('#ffffff'); sun.intensity = d ? 1.5 : 1.25; rim.color.set(d ? '#dfe9ff' : '#ffffff'); rim.intensity = d ? 1 : .12; fill.color.set('#ffffff'); fill.intensity = d ? .25 : .12;
      gl.toneMappingExposure = d ? .95 : 1.05; if (!opt.grid) draw();
    }
    function fresh() { gl.shadowMap.needsUpdate = true; draw(); }
    function size() {
      if (!host) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
      gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * S.q); gl.setSize(w, h, false); cam.aspect = w / h; draw(true);
    }
    function draw(now) { if (now === true) return paint(); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } }
    let spin = 0;
    function aim(v, spread, back, full) {
      const c = box.getCenter(new T.Vector3()), d = box.getSize(new T.Vector3()), a = v.az * Math.PI / 180, e = v.el * Math.PI / 180;
      const dir = new T.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
      const right = new T.Vector3(-Math.sin(a), Math.cos(a), 0), up = dir.clone().cross(right);
      // fit the box as seen from this angle in its home position, so turning does not pump the zoom
      const R = d.length() / 2, ext = (q) => (Math.abs(q.x) * d.x + Math.abs(q.y) * d.y + Math.abs(q.z) * d.z) / 2;
      const e0 = Math.min(1, spread), k = Math.tan(cam.fov * Math.PI / 360), q = flat ? { rest: 1, apart: 1, mid: c.clone() } : reachOf(), near = Math.abs(((v.az - home.az) % 360 + 540) % 360 - 180), w = full ? 1 : Math.max(e0, ease(near / 50)), grow = 1 + w * (q.rest + (q.apart - q.rest) * e0 - 1);
      c.lerp(q.mid, e0);
      const fit = home.fixed ? R : Math.max(ext(up), ext(right) / cam.aspect) * .55 + R * .5 / Math.max(1, Math.min(cam.aspect, 1.5));
      const D = (fit / k * 1.12 + R * .6) * grow * back / v.zoom;
      cam.position.copy(c).addScaledVector(dir, D); cam.up.set(0, 0, 1); if (Math.abs(v.el) > 88) cam.up.set(-Math.cos(a), -Math.sin(a), 0);
      if (home.up) cam.up.copy(up);
      // on the turntable the camera stays and the model turns under it
      if (spin && !flat) { const C = box.getCenter(new T.Vector3()), M = new T.Matrix4().makeTranslation(C.x, C.y, 0).multiply(new T.Matrix4().makeRotationZ(-spin)).multiply(new T.Matrix4().makeTranslation(-C.x, -C.y, 0)); cam.position.applyMatrix4(M); c.applyMatrix4(M); }
      cam.lookAt(c); cam.near = Math.max(D - R * 4, D / 100); cam.far = D + R * 6; cam.updateProjectionMatrix();
      const W = host.clientWidth, H = host.clientHeight, sx = S.shift || 0, sy = S.lift || 0; if (sx || sy) cam.setViewOffset(W, H, -sx * W, -sy * H, W, H); else cam.clearViewOffset();
    }
    // step back until the whole model is inside the frame, from every angle it is first shown at
    let slow = 0, flat = false, fitKey = '', back = 1, posed = false, low = NaN; const ease = t => t >= 1 ? 1 : t * t * (3 - 2 * t);
    // how much further the camera must stand so that the model stays in the frame all the way round, whole and apart
    function reachOf() {
      const key = Math.round(cam.aspect * 50); if (!now) return { rest: 1, apart: 1, mid: box.getCenter(new T.Vector3()) }; if (now.reach && now.reach.key === key) return now.reach;
      const ex = new T.Box3(), q = now.reach = { key, rest: 1, apart: 1, mid: box.getCenter(new T.Vector3()) }, corner = (b, i) => new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      const sets = [0, 1].map(e => parts.flatMap(p => Array.from({ length: 8 }, (_, i) => { const a = corner(p.box, i); if (e && p.x) a.add(new T.Vector3().fromArray(p.x)); if (e) ex.expandByPoint(a); return a; })));
      const mid = ex.getCenter(new T.Vector3()); for (const e of [0, 1]) for (let t = 0; t < 360; t += 30) for (let k = 0; k < 60; k++) {
        now.reach = { key, rest: q.rest, apart: q.apart, mid }; aim({ ...home, az: home.az + t + .01 }, e, back, true); cam.updateMatrixWorld(true); const lim = e ? .93 : .95;
        if (sets[e].every(p => { const a = p.clone().project(cam); return Math.abs(a.x) < lim && a.y < lim && a.y > (e ? -.9 : -.86); })) break; if (e) q.apart *= 1.03; else q.rest *= 1.03;
      }
      q.mid = mid; now.reach = q; return q;
    }
    function whole() {
      const key = [host.clientWidth, host.clientHeight, S.shift, S.lift].join(); if (key === fitKey) return; fitKey = key; back = opt.grid ? .45 : 1; scene.updateMatrixWorld(true);
      const pts = [], q = new T.Vector3(); for (const p of parts) { const a = p.mesh.geometry.attributes.position, n = Math.max(1, Math.floor(a.count / 500)); for (let i = 0; i < a.count; i += n) pts.push(new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(p.m)); }
      for (const t of home.turns || [0]) for (let k = 0; k < 40; k++) {
        flat = true; aim({ ...home, az: home.az + t }, 0, back); flat = false; cam.updateMatrixWorld(true);
        if (pts.every(p => { q.copy(p).project(cam); return Math.abs(q.x) < (opt.grid ? .84 : .96) && q.y < (opt.grid ? .84 : .94) && q.y > (opt.grid ? -.76 : -.8); })) break; back *= 1.03;
      }
    }
    // soft darkening where surfaces meet and where the model stands on the floor, worked out from depth and normals
    const shade = (() => {
      if (!gl.capabilities.isWebGL2) return null;
      const near = { minFilter: T.NearestFilter, magFilter: T.NearestFilter }, pre = new T.WebGLRenderTarget(4, 4, near); pre.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
      const ao = new T.WebGLRenderTarget(4, 4, { depthBuffer: false }), mat = new T.MeshNormalMaterial({ clippingPlanes: [plane], side: T.DoubleSide }), vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
      const u = { n: { value: pre.texture }, d: { value: pre.depthTexture }, ip: { value: new T.Matrix4() }, pr: { value: new T.Matrix4() }, r: { value: 1 }, px: { value: new T.Vector2() }, t: { value: ao.texture }, k: { value: 1 } };
      const pos = 'uniform sampler2D n,d;uniform mat4 ip,pr;uniform float r;uniform vec2 px;varying vec2 u;vec3 at(vec2 q){vec4 p=ip*vec4(vec3(q,texture2D(d,q).x)*2.-1.,1.);return p.xyz/p.w;}';
      const A = new T.ShaderMaterial({ uniforms: u, vertexShader: vs, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: pos + `void main(){float z=texture2D(d,u).x;if(z>=1.){gl_FragColor=vec4(0.);return;}vec3 p=at(u),N=normalize(texture2D(n,u).xyz*2.-1.);float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,s=0.;vec2 R=r*vec2(pr[0][0],pr[1][1])*.5/-p.z;
for(int i=0;i<20;i++){float f=(float(i)+.5)/20.,g=a+float(i)*2.39996;vec2 q=u+R*f*vec2(cos(g),sin(g));if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||texture2D(d,q).x>=1.)continue;vec3 w=(at(q)-p)/r;float l=dot(w,w);s+=max(0.,dot(w,N)-.02)/(l+.012)*pow(max(0.,1.-l),2.);}
gl_FragColor=vec4(clamp(s*.11,0.,1.));}` });
      const B = new T.ShaderMaterial({ uniforms: { ...u }, vertexShader: vs, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, fragmentShader: pos + 'uniform sampler2D t;uniform float k;void main(){float z=at(u).z,s=0.,w=0.;for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){vec2 q=u+vec2(float(x),float(y))*px;float g=exp(-abs(at(q).z-z)/r*9.);s+=texture2D(t,q).x*g;w+=g;}gl_FragColor=vec4(0.,0.,0.,k*s/max(w,.001));}' });
      const quadS = new T.Scene(), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new T.Mesh(new T.PlaneGeometry(2, 2), A); sheet.frustumCulled = false; quadS.add(sheet); const sz = new T.Vector2();
      return {
        before(R, strength) {
          gl.getDrawingBufferSize(sz); const f = Math.min(1, 900 / sz.x), W = Math.max(2, Math.round(sz.x * f)), H = Math.max(2, Math.round(sz.y * f)); if (pre.width !== W || pre.height !== H) { pre.setSize(W, H); ao.setSize(W, H); } u.px.value.set(1 / W, 1 / H);
          cam.layers.set(0); scene.overrideMaterial = mat; const env = scene.environment; scene.environment = null; const op = floor.visible; floor.visible = op && floorOn; gl.setRenderTarget(pre); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, cam); floor.visible = op; scene.overrideMaterial = null; scene.environment = env; cam.layers.enable(1);
          u.ip.value.copy(cam.projectionMatrixInverse); u.pr.value.copy(cam.projectionMatrix); u.r.value = R * .16; u.k.value = strength; sheet.material = A; gl.setRenderTarget(ao); gl.render(quadS, eye); gl.setRenderTarget(null);
        },
        after() { sheet.material = B; gl.autoClear = false; gl.render(quadS, eye); gl.autoClear = true; }
      };
    })();
    let floorOn = true;
    function paint() {
      if (!parts.length || !host || lost || !host.clientWidth || !host.clientHeight) return;
      const sp = S.spread || 0, d = isDark(); if (opt.grid && S.wasDark !== d) { S.wasDark = d; theme(); } spin = 0; whole(); reachOf(); spin = (S.table || 0) * Math.PI / 180; const turned = { ...v, az: v.az + (S.table || 0) }; aim(turned, sp, back); { const C = box.getCenter(new T.Vector3()); root.matrixAutoUpdate = false; root.matrix.makeTranslation(C.x, C.y, 0).multiply(new T.Matrix4().makeRotationZ(-spin)).multiply(new T.Matrix4().makeTranslation(-C.x, -C.y, 0)); root.matrixWorldNeedsUpdate = true; if (spin !== S.was) { S.was = spin; gl.shadowMap.needsUpdate = true; } }
      // the floor sinks as the parts spread, so nothing passes through it and the shadow stays
      const R = box.getSize(new T.Vector3()).length() / 2, z = Math.min(...parts.map(p => p.box.min.z + p.off.z)) - R * .004; if (z !== low) { low = z; floor.position.z = z; }
      floor.material.opacity = d ? .62 : .3; floor.visible = !S.bare && v.el > 2 && !(S.sliced > .001 && (home.cut || 'y').toLowerCase() === 'z');
      const ao = shade && S.q > .6; ao && shade.before(R, d ? .8 : .62); gl.render(scene, cam); ao && shade.after();
    }

    // drag to turn, two fingers or ctrl+wheel to zoom, arrow keys as well
    const pts = new Map(); let span = 0, held = false; const touch = () => { S.touched = true; S.ontouch && S.ontouch(); };
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; pts.set(e.pointerId, e); try { canvas.setPointerCapture(e.pointerId); } catch (x) { } if (e.pointerType === 'mouse') touch(); else if (pts.size === 1) held = true; span = 0; });
    canvas.addEventListener('pointermove', e => {
      const o = pts.get(e.pointerId); if (!o) return;
      // a finger must move sideways a little first, so a swipe that scrolls the page never redraws the model
      if (held && pts.size === 1) { if (Math.abs(e.clientX - o.clientX) < 8) return; held = false; pts.set(e.pointerId, e); touch(); return; }
      if (pts.size === 2 && !span) { held = false; touch(); }
      if (pts.size === 1) { v.az -= (e.clientX - o.clientX) * .45; v.el = Math.max(-89, Math.min(89, v.el + (e.clientY - o.clientY) * .4)); }
      pts.set(e.pointerId, e);
      if (pts.size === 2) { const [p, q] = [...pts.values()], s = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (span) v.zoom = Math.max(.5, Math.min(6, v.zoom * s / span)); span = s; }
      draw();
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, e => { pts.delete(e.pointerId); span = 0; });
    canvas.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); v.zoom = Math.max(.5, Math.min(6, v.zoom * Math.exp(-e.deltaY * .004))); draw(); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
      if (k) { v.az += k[0]; v.el = Math.max(-89, Math.min(89, v.el + k[1])); } else if (e.key === '+' || e.key === '=') S.zoom(1.15); else if (e.key === '-' || e.key === '_') S.zoom(1 / 1.15); else return;
      touch(); e.preventDefault(); draw();
    });
    // a phone may drop the 3D context in the background; three.js rebuilds it and we draw again
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; setTimeout(() => size(), 0); });
    S.zoom = f => { v.zoom = Math.max(.5, Math.min(6, v.zoom * f)); draw(); };
    if (!opt.grid) new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = matchMedia('(prefers-color-scheme:dark)'); cam.layers.enable(1); if (opt.grid) return S; mq.addEventListener ? mq.addEventListener('change', theme) : mq.addListener(theme);
    return S;
  }
  return { make, library, usable, load, warm, pal, isDark };
})();
