/* Diggerbolt — 3D mine diorama under the 2D interface (three.js r128). Own low-poly models built in code.
   A slightly tilted orthographic camera keeps the front of the mine 1:1 with the 2D layout (buttons/text stay 2D on top). */
(function () {
  'use strict';
  const T = window.THREE; if (!T) { window.Mine3D = null; return; }
  const A = 20 * Math.PI / 180, SA = Math.sin(A), CA = Math.cos(A);
  const wy = (sy, z) => (z * SA - sy) / CA; // screen y (content px) at depth z -> world y
  let R = null, scene, cam, sun, hemi, root, mine, W = 0, H = 0, Q = 2, gfx = 'auto', built = '', canvasEl = null;
  const store = { get(k, d) { try { const v = localStorage.getItem('diggerbolt_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('diggerbolt_' + k, JSON.stringify(v)); } catch (e) {} } };
  function guessQ() { const hc = navigator.hardwareConcurrency || 4, dm = navigator.deviceMemory || 4, mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); if (hc <= 4 || dm <= 2) return 0; if (mob && (hc <= 6 || dm <= 4)) return 1; return 2; }
  const G = { box: new T.BoxGeometry(1, 1, 1), cyl: new T.CylinderGeometry(1, 1, 1, 12), cone: new T.ConeGeometry(1, 1, 10), sph: new T.SphereGeometry(1, 14, 10), ico: new T.IcosahedronGeometry(1, 0), oct: new T.OctahedronGeometry(1, 0), hemi: new T.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tor: new T.TorusGeometry(1, 0.12, 6, 16) };
  let grad = null; function gradTex() { if (grad) return grad; grad = new T.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, T.RGBAFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true; return grad; }
  const tm = {}; const toon = (c) => tm[c] || (tm[c] = new T.MeshToonMaterial({ color: c, gradientMap: gradTex() }));
  const lm = {}; const lam = (c) => lm[c] || (lm[c] = new T.MeshLambertMaterial({ color: c }));
  const bm = {}; const glow = (c) => bm[c] || (bm[c] = new T.MeshBasicMaterial({ color: c }));
  const INK = new T.MeshBasicMaterial({ color: 0x1a1a2a, side: T.BackSide });
  const C = (h) => new T.Color(h).getHex();
  function P(grp, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz, outline) {
    const mm = typeof mat === 'number' ? toon(mat) : mat; const o = new T.Mesh(geo, mm);
    o.position.set(x, y, z); o.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz); o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = Q > 0; o.receiveShadow = true; grp.add(o);
    if (outline && Q >= 1) { const h = new T.Mesh(geo, INK); h.scale.setScalar(1.07); o.add(h); }
    return o;
  }
  function init(canvas) {
    gfx = store.get('gfx', 'auto'); Q = gfx === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(gfx));
    try { R = new T.WebGLRenderer({ canvas, antialias: Q >= 1, alpha: true }); } catch (e) { R = null; return false; }
    if (!R.getContext()) { R = null; return false; }
    canvasEl = canvas; R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene(); cam = new T.OrthographicCamera(0, 100, 0, -100, 1, 40000);
    hemi = new T.HemisphereLight(0xffffff, 0x5a4a3a, 0.75); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff3dd, 0.55); scene.add(sun, sun.target);
    root = new T.Group(); scene.add(root);
    return true;
  }
  function setQ(v) { gfx = v; store.set('gfx', v); Q = v === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(v)); built = ''; fpsM.done = false; fpsM.n = 0; fpsM.sum = 0; }
  // rock texture per zone (same look as the old 2D pattern)
  const rockTex = {};
  function rockMat(z, ZONES, mulberry) {
    if (rockTex[z]) return rockTex[z];
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const b = c.getContext('2d'); const Z = ZONES[z], r = mulberry(z * 77 + 3);
    const gr = b.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, Z.rock[0]); gr.addColorStop(1, Z.rock[1]); b.fillStyle = gr; b.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 40; i++) { b.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.12})`; b.beginPath(); b.ellipse(r() * 256, r() * 128, 6 + r() * 16, 4 + r() * 8, r() * 3, 0, Math.PI * 2); b.fill(); }
    for (let i = 0; i < 26; i++) { b.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`; b.beginPath(); b.arc(r() * 256, r() * 128, 1 + r() * 3, 0, Math.PI * 2); b.fill(); }
    const tx = new T.CanvasTexture(c); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(3, 1);
    return (rockTex[z] = new T.MeshLambertMaterial({ map: tx }));
  }
  // ---------- robot ----------
  function makeRobot(c1, c2, head, acc) {
    const g = new T.Group(), body = new T.Group(); g.add(body); const a = { g, body };
    // treads
    for (const z of [-0.2, 0.2]) { P(body, G.box, 0x3a3a4a, 0, 0.09, z, 0.56, 0.16, 0.12, 0, 0, 0, true); for (let i = 0; i < 4; i++) P(body, G.cyl, 0x8a8a9a, -0.2 + i * 0.13, 0.09, z + Math.sign(z) * 0.065, 0.055, 0.02, 0.055, Math.PI / 2); }
    P(body, G.box, C(c1), 0, 0.36, 0, 0.5, 0.36, 0.42, 0, 0, 0, true);
    P(body, G.box, C(c2), 0, 0.2, 0, 0.52, 0.05, 0.44);
    a.lamp = P(body, G.sph, glow(0x7aff8a), -0.05, 0.38, 0.215, 0.045, 0.045, 0.02);
    const hd = new T.Group(); hd.position.y = 0.55; body.add(hd); a.head = hd;
    const hc = C(c1);
    if (head === 'round') P(hd, G.sph, hc, 0, 0.18, 0, 0.21, 0.2, 0.2, 0, 0, 0, true);
    else if (head === 'dome') { P(hd, G.cyl, hc, 0, 0.08, 0, 0.21, 0.16, 0.2, 0, 0, 0, true); P(hd, G.hemi, hc, 0, 0.16, 0, 0.21, 0.18, 0.2, 0, 0, 0, true); }
    else if (head === 'tall') P(hd, G.box, hc, 0, 0.21, 0, 0.32, 0.4, 0.3, 0, 0, 0, true);
    else P(hd, G.box, hc, 0, 0.17, 0, 0.4, 0.32, 0.32, 0, 0, 0, true);
    P(hd, G.box, 0x1a2a3a, 0.02, 0.18, head === 'round' ? 0.17 : 0.16, 0.28, 0.15, 0.04);
    a.eyes = [-0.06, 0.08].map(x => P(hd, G.sph, glow(0x7af0ff), x, 0.18, 0.185, 0.035, 0.05, 0.02));
    for (const x of [-0.14, 0.16]) P(hd, G.sph, glow(0xff9aaa), x, 0.08, 0.17, 0.035, 0.022, 0.01);
    const top = head === 'tall' ? 0.42 : head === 'round' ? 0.38 : head === 'dome' ? 0.34 : 0.33;
    if (acc === 'antenna') { P(hd, G.cyl, 0x2a2a3a, 0, top + 0.07, 0, 0.012, 0.14); a.ant = P(hd, G.sph, glow(0xff5a5a), 0, top + 0.16, 0, 0.04); }
    else if (acc === 'ears') { for (const s of [-1, 1]) P(hd, G.cone, C(c2), s * 0.13, top + 0.06, 0, 0.06, 0.16, 0.05, 0, 0, -s * 0.4, true); }
    else if (acc === 'horns') { for (const s of [-1, 1]) P(hd, G.cone, 0xfff6d0, s * 0.12, top + 0.07, 0, 0.04, 0.18, 0.04, 0, 0, -s * 0.5, true); }
    else if (acc === 'hat') { P(hd, G.cyl, C(c2), 0, top + 0.02, 0, 0.2, 0.03, 0.18, 0, 0, 0, true); P(hd, G.cyl, C(c2), 0, top + 0.1, 0, 0.12, 0.14, 0.11, 0, 0, 0, true); }
    else if (acc === 'prop') { P(hd, G.cyl, 0x2a2a3a, 0, top + 0.05, 0, 0.012, 0.1); const pr = new T.Group(); pr.position.y = top + 0.1; hd.add(pr); a.prop = pr; P(pr, G.box, C(c2), 0, 0, 0, 0.4, 0.015, 0.06); }
    else if (acc === 'crown') { P(hd, G.cyl, 0xffd24a, 0, top + 0.03, 0, 0.14, 0.06); for (let i = 0; i < 5; i++) { const an = i / 5 * Math.PI * 2; P(hd, G.cone, 0xffd24a, Math.cos(an) * 0.12, top + 0.1, Math.sin(an) * 0.12, 0.035, 0.1); } }
    // drill arm pointing +x
    const arm = new T.Group(); arm.position.set(0.25, 0.32, 0.05); body.add(arm); a.arm = arm;
    P(arm, G.box, 0x8a98b0, 0.06, 0, 0, 0.14, 0.09, 0.09, 0, 0, 0, true);
    const dr = new T.Group(); dr.position.x = 0.13; arm.add(dr); a.drill = dr;
    P(dr, G.cone, 0xe8c040, 0.13, 0, 0, 0.09, 0.26, 0.09, 0, 0, -Math.PI / 2, true);
    return a;
  }
  // ---------- build the whole mine for a layout ----------
  let RB = {}, cartAnchors = [], surfaceObj = {};
  function build(o) {
    const { lay, n, NF, ZONES, ORES, mulberry, planet, w, h, dpr, zoneRobot, narrow } = o;
    W = w; H = h;
    R.setPixelRatio([1, Math.min(dpr, 1.5), Math.min(dpr, 2)][Q]); R.setSize(W, H, false);
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; const D = 15000; cam.position.set(0, D * SA, D * CA); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    canvasEl.style.background = `linear-gradient(${planet.sky[0]}, ${planet.sky[1]} ${Math.round(lay.top + lay.surf)}px, #1a1208 ${Math.round(lay.top + lay.surf) + 2}px)`;
    if (mine) { root.remove(mine); }
    mine = new T.Group(); root.add(mine); RB = {}; cartAnchors = [];
    const { cx, colW, fh, top, surf } = lay;
    const Dt = fh * 0.55, FR = 26; // tunnel depth, front rock thickness
    const fy = (i) => top + surf + i * fh; // content y (scroll 0)
    const box = (mat, x0, x1, sy0, sy1, z0, z1, sh) => { // box by screen-rect at depth range [z1..z0] (z negative into the screen)
      const zc = (z0 + z1) / 2, d = Math.abs(z0 - z1); const ym = wy((sy0 + sy1) / 2, 0), hh = (sy1 - sy0) / CA;
      const b = new T.Mesh(G.box, mat); b.position.set((x0 + x1) / 2, ym, zc); b.scale.set(x1 - x0, hh, d); b.receiveShadow = true; b.castShadow = !!sh && Q > 0; mine.add(b); return b;
    };
    const L = -400, Rr = W + 400;
    const last = Math.min(n, NF - 1);
    for (let i = 0; i <= last; i++) {
      const z = Math.floor(i / 5), y0 = fy(i), ty = y0 + fh * 0.18, th = fh * 0.64, rm = rockMat(z, ZONES, mulberry);
      const tx0 = cx + 8, tx1 = cx + colW - 54;
      if (i >= n) { box(rm, L, Rr, y0, y0 + fh, 0, -FR); continue; } // locked floor: solid rock
      box(rm, L, Rr, y0, ty, 0, -Dt - 20); box(rm, L, Rr, ty + th, y0 + fh, 0, -FR);
      box(rm, L, tx0, ty, ty + th, 0, -Dt - 20); box(rm, tx1, Rr, ty, ty + th, 0, -Dt - 20);
      const dark = C(ZONES[z].dark);
      box(lam(new T.Color(ZONES[z].dark).lerp(new T.Color(ZONES[z].rock[1]), 0.45).getHex()), tx0, tx1, ty, ty + th, -Dt, -Dt - 20); // back wall
      // tunnel floor (planks) and a ceiling lamp
      const fl = box(lam(new T.Color(ZONES[z].dark).lerp(new T.Color(0x8a6a4a), 0.45).getHex()), tx0, tx1, ty + th - 4, ty + th + 2, -FR + 1, -Dt);
      for (let k = 0; k < 3; k++) { const lx = tx0 + (k + 0.5) * (tx1 - tx0) / 3; const lamp = new T.Mesh(G.sph, glow(0xffe8a0)); lamp.position.set(lx, wy(ty + 6, 0), -Dt * 0.5); lamp.scale.set(5, 4, 5); mine.add(lamp); }
      // support beams
      for (const bx of [tx0 + 4, tx0 + (tx1 - tx0) * 0.62]) box(lam(0x8a5a33), bx, bx + 8, ty, ty + th, -Dt * 0.05, -Dt * 0.05 - 8, true);
      box(lam(0x8a5a33), tx0, tx1, ty, ty + 7, -Dt * 0.05, -Dt * 0.05 - 8, true);
      // the rock face with ore crystals
      const faceX = cx + colW * (narrow ? 0.31 : 0.36), ore = C(ORES[i][1]);
      box(lam(C(ZONES[z].rock[1])), faceX, faceX + 26, ty + 4, ty + th - 4, -Dt * 0.1, -Dt, true);
      const r = mulberry(i * 13 + 5), oreM = new T.MeshLambertMaterial({ color: ore, emissive: ore, emissiveIntensity: 0.5 });
      for (let k = 0; k < (Q ? 9 : 5); k++) { const ox = faceX + 2 + r() * 10, oy = ty + 10 + r() * (th - 20), oz = -Dt * (0.15 + r() * 0.7), s = 5 + r() * 7; const m = new T.Mesh(G.oct, oreM); m.position.set(ox, wy(oy, 0), oz); m.scale.set(s, s * 1.3, s); m.rotation.set(r() * 3, r() * 3, 0); m.castShadow = Q > 0; mine.add(m); }
      // ore cart with a little pile
      const px = cx + 18, py = ty + th - 6, cz = -Dt * 0.55;
      const cart = new T.Group(); cart.position.set(px + 19, wy(py, 0), cz); mine.add(cart);
      P(cart, G.box, 0x6a6a7a, 0, 9, 0, 38, 16, 26, 0, 0, 0, true); for (const k of [-1, 1]) for (const zz of [-1, 1]) P(cart, G.cyl, 0x2a2a3a, k * 12, 2, zz * 13, 4, 2, 4, Math.PI / 2);
      for (let k = 0; k < 5; k++) P(cart, G.ico, ore, -12 + k * 6, 19 + (k % 2) * 3, (k % 3 - 1) * 5, 5);
      // robot (rebuilt when the zone's best robot changes)
      const rb = zoneRobot(z), c = rb ? rb.c : ZONES[z].bot, a = makeRobot(c[0], c[1], rb ? rb.head : 'box', rb ? rb.acc : 'antenna');
      a.g.scale.setScalar(th * 1.0); a.base = { faceX, ty, th, z: -Dt * 0.45 }; mine.add(a.g); RB[i] = a;
    }
    // solid rock below everything + under the surface
    const yEnd = fy(last + 1);
    box(lam(0x1a1208), L, Rr, yEnd, yEnd + 6000, 0, -FR);
    // ---------- surface ----------
    const gy = top + surf - 10; // ground line (content px)
    const grass = C(planet.grass[0]), grass2 = C(planet.grass[1]);
    box(lam(grass2), L, Rr, gy, fy(0), 0, -900);
    box(lam(grass), L, Rr, gy - 4, gy, 0, -900);
    const hill = (x, s, zz) => { const m = new T.Mesh(G.sph, lam(grass)); m.position.set(x, wy(gy, 0), zz); m.scale.set(s, s * 0.45, s * 0.5); mine.add(m); };
    hill(W * 0.25, W * 0.4, -700); hill(W * 0.8, W * 0.35, -650);
    // house
    const hx = cx + colW * 0.12 + 35, hz = -60, hs = Math.min(70, colW * 0.13);
    const house = new T.Group(); house.position.set(hx, wy(gy, 0), hz); mine.add(house);
    P(house, G.box, 0xe8eef8, 0, hs * 0.36, 0, hs, hs * 0.72, hs * 0.8, 0, 0, 0, true);
    P(house, G.cone, 0xff6a4a, 0, hs * 0.92, 0, hs * 0.78, hs * 0.42, hs * 0.66, 0, Math.PI / 4, 0, true);
    P(house, G.box, 0x8a5a2a, hs * 0.2, hs * 0.22, hs * 0.41, hs * 0.24, hs * 0.44, 2); P(house, G.box, glow(0x9fd8ff), -hs * 0.22, hs * 0.42, hs * 0.41, hs * 0.24, hs * 0.2, 2);
    // headframe tower with spinning wheel
    const ex = cx + colW - 45, tz = -30;
    const tower = new T.Group(); tower.position.set(ex, wy(gy, 0), tz); mine.add(tower);
    for (const s of [-1, 1]) P(tower, G.box, 0x6a6a7a, s * 16, 36, 0, 5, 74, 5, 0, 0, s * 0.18, true);
    P(tower, G.box, 0x6a6a7a, 0, 38, 0, 36, 4, 4, 0, 0, 0, true);
    const wheel = new T.Group(); wheel.position.y = 76; tower.add(wheel); P(wheel, G.tor, 0xffd24a, 0, 0, 0, 10, 10, 10, 0, 0, 0, true); for (let i = 0; i < 4; i++) P(wheel, G.box, 0x2a2a3a, 0, 0, 0, 20, 1.5, 1.5, 0, 0, i * Math.PI / 4);
    surfaceObj = { wheel, gy };
    // truck
    const truck = new T.Group(); mine.add(truck); surfaceObj.truck = truck;
    P(truck, G.box, 0xffb030, -8, 10, 0, 34, 16, 22, 0, 0, 0, true); P(truck, G.box, 0x4a9aff, 17, 13, 0, 16, 22, 22, 0, 0, 0, true); P(truck, G.box, glow(0xbfe8ff), 25.5, 16, 0, 1, 8, 16);
    P(truck, G.hemi, 0x8a6a4a, -8, 18, 0, 9, 7, 8); for (const x of [-16, 16]) for (const zz of [-11, 11]) P(truck, G.cyl, 0x2a2a3a, x, 4, zz, 6, 3, 6, Math.PI / 2);
    // rocket
    const rocket = new T.Group(); mine.add(rocket); surfaceObj.rocket = rocket; surfaceObj.rx = cx + colW * 0.62;
    P(rocket, G.cyl, 0xe8eef8, 0, 22, 0, 10, 28, 10, 0, 0, 0, true); P(rocket, G.cone, 0xff6a4a, 0, 44, 0, 10, 16, 10, 0, 0, 0, true);
    for (let i = 0; i < 3; i++) P(rocket, G.box, 0xff6a4a, Math.cos(i * 2.1) * 10, 10, Math.sin(i * 2.1) * 10, 3, 14, 8, 0, -i * 2.1, 0);
    P(rocket, G.sph, glow(0x5ab0ff), 0, 28, 9.5, 4.5, 4.5, 1.5); surfaceObj.flame = P(rocket, G.cone, glow(0xffb030), 0, 2, 0, 6, 12, 6, Math.PI, 0, 0);
    // sun & clouds
    const sunM = new T.Mesh(G.sph, glow(0xfff0a0)); sunM.position.set(cx + colW * 0.85, wy(top + surf * 0.25, -1200), -1200); sunM.scale.setScalar(surf * 0.18); mine.add(sunM);
    surfaceObj.clouds = [];
    for (const [fx, fyy, s] of [[0.15, 0.2, 1], [0.5, 0.12, 0.8]]) { const cl = new T.Group(); for (const [ox, rr] of [[0, 18], [20, 22], [42, 16]]) { const m = new T.Mesh(G.sph, lam(0xffffff)); m.position.set(ox, 0, 0); m.scale.set(rr, rr * 0.8, rr * 0.6); cl.add(m); } cl.scale.setScalar(s); cl.userData = { fx, y: wy(top + surf * fyy, -1100) }; cl.position.z = -1100; mine.add(cl); surfaceObj.clouds.push(cl); }
    // light: covers the screen area
    hemi.intensity = 0.62; sun.intensity = 0.55; sun.castShadow = Q > 0;
    const ms = [512, 1024, 2048][Q]; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const span = Math.max(W, H) * 0.8;
    sun.position.set(W * 0.3, wy(-H * 0.6, 900) , 900); sun.target.position.set(W * 0.5, wy(H * 0.5, -200), -200);
    const sc = sun.shadow.camera; sc.left = -span * 1.3; sc.right = span * 1.3; sc.top = span * 1.3; sc.bottom = -span * 1.3; sc.near = 1; sc.far = span * 8; sc.updateProjectionMatrix(); sun.shadow.bias = -0.0008;
  }
  const fpsM = { n: 0, sum: 0, last: 0, done: false };
  function autoTune() {
    if (gfx !== 'auto' || fpsM.done) return; const now = performance.now();
    if (fpsM.last) { const dt = now - fpsM.last; if (dt < 250) { fpsM.sum += dt; fpsM.n++; } }
    fpsM.last = now;
    if (fpsM.n >= 150) { const avg = fpsM.sum / fpsM.n; if (avg > 22 && Q > 0) { Q--; built = ''; fpsM.n = 0; fpsM.sum = 0; } else fpsM.done = true; }
  }
  function frame(o) {
    if (!R) return false;
    autoTune();
    const rbKey = []; for (let z = 0; z < 6; z++) { const r = o.zoneRobot(z); rbKey.push(r ? r.id : -1); }
    const key = [o.w, o.h, o.lay.fh, o.lay.colW, o.n, o.planetIdx, rbKey.join('.'), Q].join(':');
    if (key !== built) { built = key; build(o); }
    mine.position.y = o.scroll / CA;
    const t = o.t, { lay } = o;
    for (const k in RB) {
      const i = +k, a = RB[k], b = a.base, ph = t + i * 0.7, cyc = (ph * 0.5) % 1, dig = cyc < 0.75;
      const rx = b.faceX - b.th * 0.42 - (dig ? 0 : Math.sin((cyc - 0.75) / 0.25 * Math.PI) * 14);
      const bob = dig ? Math.sin(ph * 20) * 1.5 : Math.sin(ph * 3) * 2;
      a.g.position.set(rx - b.th * 0.12, wy(b.ty + b.th - 6 - bob, 0), b.z);
      a.drill.rotation.x = dig ? ph * 25 : 0; a.arm.rotation.z = dig ? Math.sin(ph * 25) * 0.06 : 0;
      const blink = ((ph * 0.37 + i * 0.31 * 7) % 4) < 0.12; for (const e of a.eyes) e.scale.y = blink ? 0.008 : 0.05;
      if (a.ant) a.ant.visible = Math.sin(ph * 6) > -0.3; if (a.prop) a.prop.rotation.y = ph * 12;
      a.lamp.material = glow(Math.floor(ph * 4) % 2 ? 0x7aff8a : 0x3ac84a);
    }
    const so = surfaceObj, gy = so.gy;
    if (so.wheel) so.wheel.rotation.z = t * 2;
    if (so.truck) { const tk = (t * 0.12) % 1, tx = lay.cx + lay.colW * (0.3 + 0.35 * (tk < 0.5 ? tk * 2 : 2 - tk * 2)); so.truck.position.set(tx, wy(gy, 0), -20); so.truck.rotation.y = tk >= 0.5 ? Math.PI : 0; }
    if (so.rocket) { const up = o.canPrestige ? Math.sin(t * 3) * 3 : 0; so.rocket.position.set(so.rx, wy(gy - up, 0), -40); so.flame.visible = o.canPrestige; so.flame.scale.y = 10 + Math.random() * 6; }
    if (so.clouds) for (const c of so.clouds) c.position.set(lay.cx + lay.colW * c.userData.fx + Math.sin(t * 0.1 + c.userData.fx * 9) * 20, c.userData.y, -1100);
    R.render(scene, cam);
    return true;
  }
  window.Mine3D = { init, frame, setQ, get q() { return Q; }, get gfx() { return gfx; }, get ok() { return !!R; } };
})();
