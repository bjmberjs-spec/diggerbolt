/* Diggerbolt — original idle mining game: little robots dig deeper and deeper. All code, art and sound are procedural. */
(() => {
  'use strict';

  // ---------- Platform (CrazyGames SDK v3 only on their domain) ----------
  const Platform = {
    sdk: null, ready: false, loaded: false, sdkMute: false, adMute: false,
    init() {
      if (!/crazygames/.test(location.hostname)) return;
      const s = document.createElement('script'); s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
      s.onload = async () => {
        try {
          await window.CrazyGames.SDK.init(); this.sdk = window.CrazyGames.SDK; this.ready = true;
          if (this.loaded) { try { this.sdk.game.loadingStop(); } catch (e) {} }
          try { const st = this.sdk.game.settings; this.sdkMute = !!(st && st.muteAudio); Sound.apply(); this.sdk.game.addSettingsChangeListener((ns) => { this.sdkMute = !!(ns && ns.muteAudio); Sound.apply(); }); } catch (e) {}
          try { this.sdk.game.gameplayStart(); } catch (e) {}
        } catch (e) {}
      };
      document.head.appendChild(s);
    },
    loadingStop() { this.loaded = true; try { this.ready && this.sdk.game.loadingStop(); } catch (e) {} },
    happytime() { try { this.ready && this.sdk.game.happytime(); } catch (e) {} }
  };
  Platform.init();

  // ---------- Ads: all reward points in one config ----------
  const Ads = window.Ads || { rewarded: () => Promise.resolve(false), interstitial: () => Promise.resolve(), canShow: () => false, cooldownLeft: () => 0, configure() {} };
  Ads.configure({
    noAdsFirstSec: 120, interstitialGapSec: 240,
    placements: {
      boost_x2:    { on: true, cooldownSec: 0, dailyLimit: 24 },   // x2 income for 3 minutes
      offline_x2:  { on: true },                                   // double the welcome-back earnings
      free_coins:  { on: true, cooldownSec: 300, dailyLimit: 12 }, // free coins (90 s of income)
      daily_x2:    { on: true, dailyLimit: 1 },                    // double the daily gift
      between_levels: { on: false }                                 // idle game: no interstitials
    }
  });
  Ads.onPause = () => { Platform.adMute = true; Sound.apply(); };
  Ads.onResume = () => { Platform.adMute = false; Sound.apply(); };
  Ads.onMessage = (m) => toastMsg(m);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('diggerbolt_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('diggerbolt_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- Sound ----------
  const Sound = {
    ctx: null, master: null, muted: store.get('muted', false), last: {}, noiseBuf: null,
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.apply();
      const len = this.ctx.sampleRate * 0.3, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = b;
    },
    apply() { if (this.master) this.master.gain.value = (this.muted || Platform.sdkMute || Platform.adMute) ? 0 : 0.35; },
    toggle() { this.muted = !this.muted; store.set('muted', this.muted); this.apply(); },
    gate(k, ms) { const n = performance.now(); if (this.last[k] && n - this.last[k] < ms) return false; this.last[k] = n; return true; },
    tone(f, d, type = 'sine', v = 0.3, f2 = null, delay = 0) {
      if (!this.ctx) return; const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + d + 0.02);
    },
    noise(d, v = 0.2, freq = 1200, q = 1) {
      if (!this.ctx || !this.noiseBuf) return; const t = this.ctx.currentTime;
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(gn); gn.connect(this.master); s.start(t); s.stop(t + d + 0.02);
    },
    click() { this.tone(660, 0.06, 'triangle', 0.15, 880); },
    tap() { if (this.gate('tap', 40)) { this.noise(0.08, 0.18, 900 + Math.random() * 600, 2); this.tone(300 + Math.random() * 80, 0.06, 'square', 0.05, 200); } },
    coin() { if (this.gate('coin', 60)) { this.tone(1318, 0.07, 'triangle', 0.12); this.tone(1760, 0.1, 'triangle', 0.1, null, 0.05); } },
    up() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.18, null, i * 0.06)); },
    big() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.2, null, i * 0.09)); this.noise(0.4, 0.2, 300, 0.7); },
    deny() { this.tone(200, 0.12, 'square', 0.07, 150); }
  };

  // ---------- Canvas ----------
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

  // ---------- Data: 6 zones x 5 floors ----------
  const ZONES = [
    { name: 'Meadow Mine',   rock: ['#a87a50', '#7a5434'], dark: '#3a2414', bot: ['#ffd24a', '#e0a010'] },
    { name: 'Crystal Caves', rock: ['#7a6aa8', '#4a3a78'], dark: '#1e1440', bot: ['#8ad8ff', '#2f8fe0'] },
    { name: 'Lava Depths',   rock: ['#8a4a3a', '#5a2418'], dark: '#2a0a04', bot: ['#ff8a5a', '#d0401e'] },
    { name: 'Ice Caverns',   rock: ['#8ab8d0', '#5a88a8'], dark: '#1a3a54', bot: ['#e8f4ff', '#8ab0d8'] },
    { name: 'Fossil Layer',  rock: ['#c8a870', '#98784a'], dark: '#4a3414', bot: ['#9de07a', '#4caf3a'] },
    { name: 'Planet Core',   rock: ['#4a3a6a', '#24183e'], dark: '#0a0418', bot: ['#ff9ad8', '#c04aa0'] }
  ];
  const ORES = [
    ['Dirt', '#6a4a2a'], ['Pebbles', '#9a9a9a'], ['Coal', '#2a2a2a'], ['Copper', '#d8803a'], ['Tin', '#c8ccd6'],
    ['Quartz', '#f4f0ff'], ['Amethyst', '#b06aff'], ['Sapphire', '#3a6aff'], ['Emerald', '#2ad06a'], ['Topaz', '#ffc84a'],
    ['Iron', '#8a6a5a'], ['Obsidian', '#2a1a3a'], ['Fire Opal', '#ff6a3a'], ['Magma Stone', '#ff3a1a'], ['Ruby', '#e0204a'],
    ['Ice', '#c8f0ff'], ['Frost Pearl', '#f0f8ff'], ['Silver', '#d8e0ea'], ['Moonstone', '#c8d8ff'], ['Aquamarine', '#4ae0e0'],
    ['Amber', '#ffa020'], ['Fossil', '#f0e0c0'], ['Gold', '#ffd700'], ['Jade', '#3ab87a'], ['Platinum', '#e8eef4'],
    ['Meteorite', '#6a5a7a'], ['Star Gem', '#fff6a0'], ['Plasma', '#ff4ae0'], ['Cosmic Ore', '#7a4aff'], ['Diamond Heart', '#bff6ff']
  ];
  const NFLOORS = ORES.length;
  const zoneOf = (i) => Math.floor(i / 5);
  const base = (i) => Math.pow(3.6, i);                               // coins / s for one robot level on floor i
  const milestones = [10, 25, 50, 100, 150, 200, 300, 400];
  const msMul = (lv) => { let m = 1; for (const s of milestones) if (lv >= s) m *= 2; return m; };
  const floorRate = (i, lv) => lv <= 0 ? 0 : base(i) * lv * msMul(lv);
  const upCost = (i, lv) => base(i) * 9 * Math.pow(1.13, lv - 1);
  const unlockCost = (i) => i === 0 ? 0 : base(i) * 70;
  const nextMilestone = (lv) => milestones.find(s => s > lv) || null;

  // ---------- Save ----------
  const S = {
    coins: store.get('coins', 0), floors: store.get('floors', [1]), lastSeen: store.get('lastSeen', Date.now()),
    boostUntil: store.get('boostUntil', 0), taps: store.get('taps', 0), total: store.get('total', 0), buyMode: store.get('buyMode', 1),
    save() { store.set('coins', this.coins); store.set('floors', this.floors); store.set('lastSeen', Date.now()); store.set('boostUntil', this.boostUntil); store.set('taps', this.taps); store.set('total', this.total); store.set('buyMode', this.buyMode); }
  };
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const daily = store.get('daily', { day: '', claimed: false, doubled: false });
  if (daily.day !== todayStr()) { daily.day = todayStr(); daily.claimed = false; daily.doubled = false; }

  const boostOn = () => Date.now() < S.boostUntil;
  const rawRate = () => S.floors.reduce((a, lv, i) => a + floorRate(i, lv), 0);
  const rate = () => rawRate() * (boostOn() ? 2 : 1);
  const OFFLINE_CAP_H = 4, OFFLINE_SHARE = 0.5;

  // ---------- Number format ----------
  const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  function fmt(n) {
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : String(Math.floor(n));
    let k = 0; while (n >= 1000 && k < SUF.length - 1) { n /= 1000; k++; }
    if (n >= 1000) { // beyond Dc: aa, ab...
      let e = 0; while (n >= 1000) { n /= 1000; e++; }
      return n.toFixed(2) + String.fromCharCode(97 + Math.floor(e / 26)) + String.fromCharCode(97 + e % 26);
    }
    return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + SUF[k];
  }

  // ---------- State ----------
  let t = 0, scroll = 0, scrollV = 0, maxScroll = 0, lay = null, buttons = [], toast = null, welcome = null, parts = [], floats = [];
  let dragging = null, hover = null;
  const shake = [];

  // offline earnings on start
  {
    const away = Math.min(OFFLINE_CAP_H * 3600, Math.max(0, (Date.now() - S.lastSeen) / 1000));
    const earn = rawRate() * away * OFFLINE_SHARE;
    if (away > 60 && earn > 0) welcome = { away, earn, doubled: false };
  }

  // ---------- Layout ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const colW = Math.min(W, 620);
    const top = clamp(H * 0.09, 56, 72), bottom = clamp(H * 0.1, 62, 80);
    const fh = clamp(H * 0.15, 96, 132);
    lay = { colW, cx: (W - colW) / 2, top, bottom, fh, surf: fh * 1.25 };
    bgCache = null;
  }
  const floorY = (i) => lay.top + lay.surf + i * lay.fh - scroll;

  // ---------- Drawing helpers ----------
  function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function txt(s, x, y, size, col = '#fff', align = 'center', stroke = 'rgba(20,20,30,0.85)', weight = 900) {
    g.font = `${weight} ${size}px "Trebuchet MS", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.18); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function rg(x, y, r, c1, c2) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr; }
  function lgV(y0, y1, stops) { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
  function coinIcon(x, y, r) { g.fillStyle = rg(x, y, r, '#fff6a0', '#f2a81a'); g.strokeStyle = '#8a5208'; g.lineWidth = Math.max(1.5, r * 0.16); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke(); g.strokeStyle = 'rgba(138,82,8,0.6)'; g.lineWidth = Math.max(1, r * 0.12); g.beginPath(); g.arc(x, y, r * 0.6, 0, TAU); g.stroke(); }
  function boltIcon(x, y, r, col = '#ffe14a') { g.save(); g.translate(x, y); g.fillStyle = col; g.strokeStyle = '#7a4a06'; g.lineWidth = Math.max(1.5, r * 0.15); g.beginPath(); g.moveTo(r * 0.2, -r); g.lineTo(-r * 0.6, r * 0.15); g.lineTo(-r * 0.05, r * 0.15); g.lineTo(-r * 0.25, r); g.lineTo(r * 0.6, -r * 0.2); g.lineTo(r * 0.05, -r * 0.2); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  function button(id, x, y, w, h, label, o = {}) {
    buttons.push({ id, x, y, w, h });
    const hov = hover && hover.x > x && hover.x < x + w && hover.y > y && hover.y < y + h;
    const c = o.color || ['#ffe36a', '#ffb020'];
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, w, h, h * 0.3); g.fill();
    g.fillStyle = lgV(y, y + h, c); rr(x, y - (hov ? 2 : 0), w, h, h * 0.3); g.fill();
    g.strokeStyle = o.stroke || '#8a5208'; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)'; rr(x + 4, y + 3 - (hov ? 2 : 0), w - 8, h * 0.35, h * 0.2); g.fill();
    if (o.draw) o.draw(x + w / 2, y + h / 2 - (hov ? 2 : 0));
    else txt(label, x + w / 2, y + h / 2 - (hov ? 2 : 0), o.fs || h * 0.4, o.tc || '#fff', 'center', o.ts || 'rgba(100,50,0,0.9)');
  }
  function adButton(id, placement, x, y, w, h, label, fs) {
    if (Ads.canShow(placement)) { button(id, x, y, w, h, label, { color: ['#c9a8ff', '#7a4ee0'], stroke: '#2e1470', ts: 'rgba(40,10,90,0.9)', fs: fs || Math.min(h * 0.4, 20) }); return true; }
    const cd = Ads.cooldownLeft ? Ads.cooldownLeft(placement) : 0;
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.3)'; rr(x, y, w, h, h * 0.3); g.fill(); txt('▶ ' + Math.floor(cd / 60) + ':' + String(cd % 60).padStart(2, '0'), x + w / 2, y + h / 2, Math.min(h * 0.36, 16), '#fff', 'center', null, 800); }
    return false;
  }
  function toastMsg(m) { toast = { m, t: 2.2 }; }
  function part(x, y, o) { if (parts.length > 300) return; const a = rnd(0, TAU), s = (o.sp || 120) * rnd(0.4, 1); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 80), life: o.life || 0.7, max: o.life || 0.7, col: o.col, size: o.size || 4, grav: o.grav == null ? 500 : o.grav, star: o.star, world: o.world }); }
  function floatTxt(x, y, s, col = '#fff', world = true) { floats.push({ x, y, s, col, life: 1.1, world }); }

  // ---------- Robot sprite (100-unit space, origin = centre, treads at y~34) ----------
  function drawRobot(z, digging, ph, seed, lv) {
    const [c1, c2] = ZONES[z].bot;
    const bob = digging ? Math.sin(ph * 20) * 1.5 : Math.sin(ph * 3) * 2;
    g.save(); g.translate(0, bob);
    // treads
    g.fillStyle = '#3a3a4a'; g.strokeStyle = '#111'; g.lineWidth = 3; rr(-30, 24, 52, 14, 7); g.fill(); g.stroke();
    g.fillStyle = '#8a8a9a'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-22 + i * 12 + (ph * 30 % 12) * (digging ? 0.3 : 0), 31, 4, 0, TAU); g.fill(); }
    // body
    g.fillStyle = lgV(-6, 26, [c1, c2]); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3.5; rr(-26, -6, 44, 32, 9); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; rr(-22, -3, 10, 20, 4); g.fill();
    g.fillStyle = '#2a2a3a'; g.beginPath(); g.arc(-4, 12, 5, 0, TAU); g.fill(); g.fillStyle = Math.floor(ph * 4) % 2 ? '#7aff8a' : '#3ac84a'; g.beginPath(); g.arc(-4, 12, 3, 0, TAU); g.fill();
    // head
    g.fillStyle = rg(-4, -22, 22, '#ffffff', '#c8d0dc'); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3.5; rr(-22, -36, 36, 28, 10); g.fill(); g.stroke();
    g.fillStyle = '#1a2a3a'; rr(-17, -30, 26, 15, 6); g.fill();
    const blink = ((ph * 0.37 + seed * 7) % 4) < 0.12;
    g.fillStyle = '#7af0ff'; for (const ex of [-10, 2]) { g.beginPath(); g.ellipse(ex + 2, -22, 3.5, blink ? 0.6 : 4.5, 0, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(255,140,160,0.6)'; g.beginPath(); g.ellipse(-16, -12, 4, 2.5, 0, 0, TAU); g.ellipse(8, -12, 4, 2.5, 0, 0, TAU); g.fill();
    // antenna
    g.strokeStyle = '#2a2a3a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-4, -36); g.lineTo(-6, -46); g.stroke();
    g.fillStyle = Math.sin(ph * 6) > 0 ? '#ff5a5a' : '#ffb0b0'; g.beginPath(); g.arc(-6, -48, 4, 0, TAU); g.fill();
    // drill arm
    g.save(); g.translate(16, 8); g.rotate(digging ? Math.sin(ph * 25) * 0.06 : 0);
    g.fillStyle = '#8a98b0'; g.strokeStyle = '#2a3448'; g.lineWidth = 2.5; rr(0, -5, 14, 10, 3); g.fill(); g.stroke();
    g.fillStyle = lgV(-8, 8, ['#fff6b0', '#c8a020']); g.beginPath(); g.moveTo(12, -9); g.lineTo(34, 0); g.lineTo(12, 9); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(122,74,6,0.7)'; g.lineWidth = 1.5; const sp = digging ? (ph * 40) % 6 : 0;
    for (let k = 0; k < 3; k++) { const x = 15 + k * 6 + sp; if (x < 32) { g.beginPath(); g.moveTo(x, -7 + (x - 12) * 0.4); g.lineTo(x + 3, 7 - (x - 12) * 0.4); g.stroke(); } }
    g.restore();
    // level badge
    if (lv >= 10) { g.fillStyle = '#ffe14a'; g.strokeStyle = '#7a4a06'; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3 : 7; g.lineTo(-30 + Math.cos(a) * r, -30 + Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); }
    g.restore();
  }

  // ---------- Background: surface (cached) ----------
  let bgCache = null;
  function drawSurface(y) {
    const { cx, colW, surf } = lay;
    const sky = lgV(y - surf * 3, y + surf, ['#6ac0ff', '#bfe8ff']); g.fillStyle = sky; g.fillRect(0, y - surf * 4, W, surf * 4 + surf);
    // sun + clouds
    g.fillStyle = 'rgba(255,240,150,0.9)'; g.beginPath(); g.arc(cx + colW * 0.85, y + surf * 0.25, surf * 0.18, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; for (const [fx, fy, s] of [[0.15, 0.2, 1], [0.5, 0.12, 0.8]]) { const x = cx + colW * fx + Math.sin(t * 0.1 + fx * 9) * 20, yy = y + surf * fy; for (const [ox, r] of [[0, 18], [20, 22], [42, 16]]) { g.beginPath(); g.arc(x + ox * s, yy, r * s, 0, TAU); g.fill(); } }
    txt('DIGGERBOLT', cx + colW / 2, y + surf * 0.22, Math.min(colW * 0.11, 52), '#ffd24a', 'center', 'rgba(90,50,0,0.95)');
    // hills + grass
    g.fillStyle = '#7ad05a'; g.beginPath(); g.moveTo(0, y + surf); g.quadraticCurveTo(W * 0.3, y + surf * 0.45, W * 0.6, y + surf * 0.8); g.quadraticCurveTo(W * 0.85, y + surf * 0.55, W, y + surf * 0.7); g.lineTo(W, y + surf); g.closePath(); g.fill();
    g.fillStyle = '#5ab83a'; g.fillRect(0, y + surf - 10, W, 12);
    // base house
    const hx = cx + colW * 0.12, hy = y + surf - 10;
    g.fillStyle = '#e8eef8'; g.strokeStyle = '#2a3448'; g.lineWidth = 3; rr(hx, hy - 50, 70, 50, 6); g.fill(); g.stroke();
    g.fillStyle = '#ff6a4a'; g.beginPath(); g.moveTo(hx - 6, hy - 48); g.lineTo(hx + 35, hy - 76); g.lineTo(hx + 76, hy - 48); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5ab0ff'; rr(hx + 10, hy - 38, 18, 14, 3); g.fill(); g.stroke(); g.fillStyle = '#8a5a2a'; rr(hx + 40, hy - 32, 18, 32, 3); g.fill(); g.stroke();
    boltIcon(hx + 35, hy - 60, 7);
    // mine entrance + elevator tower
    const ex = cx + colW - 70;
    g.fillStyle = '#6a6a7a'; g.strokeStyle = '#2a2a3a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(ex, hy); g.lineTo(ex + 10, hy - 70); g.lineTo(ex + 40, hy - 70); g.lineTo(ex + 50, hy); g.stroke();
    g.beginPath(); g.moveTo(ex + 5, hy - 35); g.lineTo(ex + 45, hy - 35); g.stroke();
    g.fillStyle = '#ffd24a'; g.beginPath(); g.arc(ex + 25, hy - 74, 9, 0, TAU); g.fill(); g.stroke();
    g.save(); g.translate(ex + 25, hy - 74); g.rotate(t * 2); g.strokeStyle = '#2a2a3a'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 8); g.stroke(); } g.restore();
    // truck that comes and goes with the ore
    const tk = (t * 0.12) % 1, tx = cx + colW * (0.3 + 0.35 * (tk < 0.5 ? tk * 2 : 2 - tk * 2));
    g.save(); g.translate(tx, hy - 14); if (tk >= 0.5) g.scale(-1, 1);
    g.fillStyle = '#ffb030'; g.strokeStyle = '#5a3406'; g.lineWidth = 2.5; rr(-26, -12, 34, 16, 4); g.fill(); g.stroke();
    g.fillStyle = '#4a9aff'; rr(8, -18, 18, 22, 4); g.fill(); g.stroke(); g.fillStyle = '#bfe8ff'; rr(12, -15, 10, 8, 2); g.fill();
    g.fillStyle = '#8a6a4a'; g.beginPath(); g.arc(-12, -14, 9, Math.PI, TAU); g.fill();
    for (const wx of [-16, 16]) { g.fillStyle = '#2a2a3a'; g.beginPath(); g.arc(wx, 6, 6, 0, TAU); g.fill(); g.fillStyle = '#c8ccd6'; g.beginPath(); g.arc(wx, 6, 2, 0, TAU); g.fill(); }
    g.restore();
  }
  function rockPattern(z) {
    // cached per zone pattern tile
    rockPattern.c = rockPattern.c || {};
    const key = z + '_' + Math.round(lay.fh);
    if (rockPattern.c[key]) return rockPattern.c[key];
    const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(lay.fh); const b = c.getContext('2d');
    const Z = ZONES[z], r = mulberry(z * 77 + 3);
    const gr = b.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, Z.rock[0]); gr.addColorStop(1, Z.rock[1]); b.fillStyle = gr; b.fillRect(0, 0, 240, c.height);
    for (let i = 0; i < 40; i++) { b.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.12})`; b.beginPath(); b.ellipse(r() * 240, r() * c.height, 6 + r() * 16, 4 + r() * 8, r() * 3, 0, TAU); b.fill(); }
    for (let i = 0; i < 26; i++) { b.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`; b.beginPath(); b.arc(r() * 240, r() * c.height, 1 + r() * 3, 0, TAU); b.fill(); }
    rockPattern.c[key] = b.createPattern(c, 'repeat');
    return rockPattern.c[key];
  }

  // ---------- Render ----------
  function render() {
    buttons = [];
    const { cx, colW, fh, top, bottom } = lay;
    g.fillStyle = '#1a1208'; g.fillRect(0, 0, W, H);
    const n = S.floors.length;
    maxScroll = Math.max(0, lay.surf + (n + 1.6) * fh - (H - top - bottom));
    // surface
    const sy = top - scroll;
    if (sy + lay.surf > 0) drawSurface(sy);
    // floors
    for (let i = 0; i <= Math.min(n, NFLOORS - 1); i++) {
      const y = floorY(i);
      if (y > H || y + fh < top - fh) continue;
      const z = zoneOf(i);
      g.save(); g.translate(0, y);
      g.fillStyle = rockPattern(z); g.fillRect(0, 0, W, fh);
      g.restore();
      // zone sign on the first floor of a zone
      if (i % 5 === 0) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, W, 3); }
      if (i < n) drawFloor(i, y); else drawLocked(i, y);
    }
    // shaft on the right with the lift
    const shx = cx + colW - 46;
    const shTop = floorY(0) - 10, shBot = floorY(Math.min(n, NFLOORS) - 1) + fh * 0.9;
    g.fillStyle = 'rgba(20,14,8,0.65)'; g.fillRect(shx, shTop, 36, shBot - shTop);
    g.strokeStyle = '#6a6a7a'; g.lineWidth = 3; g.beginPath(); g.moveTo(shx + 4, shTop); g.lineTo(shx + 4, shBot); g.moveTo(shx + 32, shTop); g.lineTo(shx + 32, shBot); g.stroke();
    const lk = (t * 0.08) % 2, ly = shTop + (lk < 1 ? lk : 2 - lk) * (shBot - shTop - 30);
    g.strokeStyle = '#aaa'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(shx + 18, shTop); g.lineTo(shx + 18, ly); g.stroke();
    g.fillStyle = '#ffd24a'; g.strokeStyle = '#5a3406'; g.lineWidth = 2.5; rr(shx + 6, ly, 24, 26, 4); g.fill(); g.stroke();
    g.fillStyle = '#8a6a4a'; g.beginPath(); g.arc(shx + 18, ly + 8, 7, Math.PI, TAU); g.fill();
    // particles & floats (world space)
    drawParts();
    // top bar
    drawTop();
    drawBottom();
    if (welcome) drawWelcome();
    if (toast) { g.globalAlpha = clamp(toast.t, 0, 1); g.fillStyle = 'rgba(20,20,30,0.8)'; g.font = '800 17px "Trebuchet MS", system-ui'; const tw = g.measureText(toast.m).width + 40; rr(W / 2 - tw / 2, H * 0.45 - 22, tw, 44, 22); g.fill(); txt(toast.m, W / 2, H * 0.45, 17, '#fff', 'center', null, 800); g.globalAlpha = 1; }
  }
  function drawFloor(i, y) {
    const { cx, colW, fh } = lay;
    const lv = S.floors[i], z = zoneOf(i);
    // tunnel
    const ty = y + fh * 0.18, th = fh * 0.64;
    g.fillStyle = ZONES[z].dark; rr(cx + 8, ty, colW - 62, th, th * 0.25); g.fill();
    g.fillStyle = 'rgba(255,220,150,0.08)'; rr(cx + 8, ty, colW - 62, th * 0.35, th * 0.2); g.fill();
    // ore vein on the rock face (where the robot digs)
    const narrow = colW < 440;
    const faceX = cx + colW * (narrow ? 0.31 : 0.36);
    const ore = ORES[i][1];
    g.fillStyle = ZONES[z].rock[1]; rr(faceX, ty + 4, 26, th - 8, 8); g.fill();
    const r = mulberry(i * 13 + 5);
    for (let k = 0; k < 7; k++) { const ox = faceX + 4 + r() * 22, oy = ty + 8 + r() * (th - 16), s = 3 + r() * 5; g.fillStyle = ore; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ox, oy - s); g.lineTo(ox + s, oy); g.lineTo(ox, oy + s); g.lineTo(ox - s, oy); g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(ox - s * 0.3, oy - s * 0.3, s * 0.25, 0, TAU); g.fill(); }
    // ore pile / cart
    const px = cx + 18, py = ty + th - 6;
    g.fillStyle = '#6a6a7a'; g.strokeStyle = '#2a2a3a'; g.lineWidth = 2; rr(px, py - 18, 38, 16, 3); g.fill(); g.stroke();
    for (let k = 0; k < 5; k++) { g.fillStyle = ore; g.beginPath(); g.arc(px + 7 + k * 6, py - 19 - (k % 2) * 4, 5, 0, TAU); g.fill(); }
    // robot (digs, steps back, digs)
    const ph = t + i * 0.7;
    const cyc = (ph * 0.5) % 1, dig = cyc < 0.75;
    const rx = faceX - th * 0.42 - (dig ? 0 : Math.sin((cyc - 0.75) / 0.25 * Math.PI) * 14);
    g.save(); g.translate(rx, ty + th * 0.5); const s = th / 92; g.scale(s, s); drawRobot(z, dig, ph, i * 0.31, lv); g.restore();
    if (dig && Math.random() < 0.3) part(faceX, ty + th * 0.55 + rnd(-8, 8), { col: Math.random() < 0.5 ? ore : '#ffe14a', sp: 90, size: rnd(2, 4), life: 0.4, up: 60, world: true });
    // info + upgrade
    const ix = cx + colW * (narrow ? 0.37 : 0.43), rateV = floorRate(i, lv) * (boostOn() ? 2 : 1);
    const bw0 = Math.min(colW * 0.24, 128), bx0 = cx + colW - 58 - bw0;
    let nfs = Math.min(18, fh * 0.17); g.font = `900 ${nfs}px "Trebuchet MS", system-ui, sans-serif`; const nw = g.measureText(ORES[i][0]).width; if (nw > bx0 - ix - 6) nfs *= (bx0 - ix - 6) / nw;
    txt(ORES[i][0], ix, ty + th * 0.26, nfs, '#fff', 'left', 'rgba(0,0,0,0.8)');
    txt('Lv ' + lv, ix, ty + th * 0.52, Math.min(14, fh * 0.13), '#ffe14a', 'left', 'rgba(0,0,0,0.8)', 800);
    { let rfs = Math.min(14, fh * 0.13); g.font = `800 ${rfs}px "Trebuchet MS", system-ui, sans-serif`; const rs = '+' + fmt(rateV) + '/s', rw = g.measureText(rs).width; if (rw > bx0 - ix - 6) rfs *= (bx0 - ix - 6) / rw; txt(rs, ix, ty + th * 0.77, rfs, '#bff6ff', 'left', 'rgba(0,0,0,0.8)', 800); }
    const { n: buyN, cost } = buyAmount(i);
    const bw = bw0, bh = Math.min(th * 0.62, 50), bx = bx0, by = ty + (th - bh) / 2;
    const nm = nextMilestone(lv);
    if (nm) {
      g.font = `800 ${Math.min(14, fh * 0.13)}px "Trebuchet MS", system-ui, sans-serif`;
      const x0 = ix + g.measureText('Lv ' + lv).width + 8, x1 = bx - 10, mw = x1 - x0;
      if (mw > 30) { const prev = milestones[milestones.indexOf(nm) - 1] || 0, k = (lv - prev) / (nm - prev); g.fillStyle = 'rgba(0,0,0,0.45)'; rr(x0, ty + th * 0.52 - 6, mw, 12, 6); g.fill(); g.fillStyle = '#ffe14a'; rr(x0, ty + th * 0.52 - 6, Math.max(8, mw * k), 12, 6); g.fill(); if (mw > 60) txt('x2 @ ' + nm, x0 + mw / 2, ty + th * 0.52, 9, '#fff', 'center', 'rgba(0,0,0,0.85)', 800); }
    }
    const ok = S.coins >= cost && buyN > 0;
    button('up_' + i, bx, by, bw, bh, '', { color: ok ? ['#9de07a', '#3fa02a'] : ['#b8b8b8', '#888'], stroke: ok ? '#1f5f18' : '#555', draw: (x, yy) => {
      txt('UP' + (buyN > 1 ? ' x' + buyN : ''), x, yy - bh * 0.18, bh * 0.28, '#fff', 'center', 'rgba(0,0,0,0.6)');
      coinIcon(x - bw * 0.25, yy + bh * 0.2, bh * 0.13); txt(fmt(cost), x + bw * 0.06, yy + bh * 0.21, bh * 0.26, '#fff', 'center', 'rgba(0,0,0,0.6)', 800);
    } });
    buttons.push({ id: 'tap_' + i, x: cx + 8, y: ty, w: colW * 0.5, h: th, tap: true });
  }
  function drawLocked(i, y) {
    const { cx, colW, fh } = lay;
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, y, W, fh);
    const c = unlockCost(i), ok = S.coins >= c;
    const nz = i % 5 === 0;
    txt((nz ? ZONES[zoneOf(i)].name + ' — ' : '') + ORES[i][0], W / 2, y + fh * 0.24, Math.min(18, fh * 0.16), nz ? '#ffe14a' : '#fff', 'center', 'rgba(0,0,0,0.8)');
    const bw = Math.min(colW * 0.6, 280), bh = Math.min(fh * 0.42, 54);
    button('unlock', W / 2 - bw / 2, y + fh * 0.4, bw, bh, '', { color: ok ? ['#ffe36a', '#ffb020'] : ['#b8b8b8', '#888'], stroke: ok ? '#8a5208' : '#555', draw: (x, yy) => {
      txt('⛏ Dig deeper', x - bw * 0.12, yy, bh * 0.34, '#fff', 'center', 'rgba(0,0,0,0.6)');
      coinIcon(x + bw * 0.2, yy, bh * 0.17); txt(fmt(c), x + bw * 0.34, yy + 1, bh * 0.3, '#fff', 'center', 'rgba(0,0,0,0.6)', 800);
    } });
  }
  function drawParts() {
    for (const p of parts) { g.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1); g.fillStyle = p.col; const y = p.world ? p.y - scroll : p.y; if (p.star) { g.save(); g.translate(p.x, y); g.rotate(p.life * 6); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? p.size * 0.45 : p.size; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.restore(); } else { g.beginPath(); g.arc(p.x, y, p.size, 0, TAU); g.fill(); } }
    g.globalAlpha = 1;
    for (const f of floats) { g.globalAlpha = clamp(f.life * 2, 0, 1); txt(f.s, f.x, (f.world ? f.y - scroll : f.y) - (1.1 - f.life) * 40, 18, f.col, 'center', 'rgba(0,0,0,0.75)'); }
    g.globalAlpha = 1;
  }
  function drawTop() {
    const { top } = lay;
    g.fillStyle = 'rgba(20,16,30,0.82)'; g.fillRect(0, 0, W, top);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, top - 2, W, 2);
    const pad = 12, h = top * 0.66, y = (top - h) / 2;
    g.fillStyle = 'rgba(0,0,0,0.35)'; rr(pad, y, Math.min(W * 0.46, 220), h, h / 2); g.fill();
    coinIcon(pad + h * 0.5, y + h / 2, h * 0.32);
    txt(fmt(S.coins), pad + h * 0.95, y + h * 0.36, h * 0.4, '#fff', 'left', null);
    txt('+' + fmt(rate()) + '/s', pad + h * 0.95, y + h * 0.78, h * 0.24, boostOn() ? '#ffe14a' : '#bff6ff', 'left', null, 800);
    // boost
    const bw = Math.min(W * 0.3, 150), bx = W - pad - 44 - 8 - bw;
    if (boostOn()) {
      const left = Math.ceil((S.boostUntil - Date.now()) / 1000);
      g.fillStyle = lgV(y, y + h, ['#ffe36a', '#ffb020']); rr(bx, y, bw, h, h * 0.3); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 2.5; g.stroke();
      txt('x2  ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), bx + bw / 2, y + h / 2, h * 0.38, '#fff', 'center', 'rgba(100,50,0,0.9)');
    } else adButton('ad_boost', 'boost_x2', bx, y, bw, h, '▶ x2 for 3 min', Math.min(h * 0.32, 15));
    // mute
    const r = Math.min(20, h / 2), mx = W - pad - r, my = top / 2;
    buttons.push({ id: 'mute', x: mx - r, y: my - r, w: r * 2, h: r * 2 });
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.arc(mx, my, r, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(mx - r * 0.45, my - r * 0.18); g.lineTo(mx - r * 0.2, my - r * 0.18); g.lineTo(mx + r * 0.12, my - r * 0.45); g.lineTo(mx + r * 0.12, my + r * 0.45); g.lineTo(mx - r * 0.2, my + r * 0.18); g.lineTo(mx - r * 0.45, my + r * 0.18); g.closePath(); g.fill();
    if (Sound.muted) { g.strokeStyle = '#ff6a6a'; g.lineWidth = 3; g.beginPath(); g.moveTo(mx - r * 0.5, my - r * 0.5); g.lineTo(mx + r * 0.5, my + r * 0.5); g.stroke(); }
  }
  function drawBottom() {
    const { bottom } = lay, y0 = H - bottom;
    g.fillStyle = 'rgba(20,16,30,0.88)'; g.fillRect(0, y0, W, bottom);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y0, W, 2);
    const n = 3, gap = 8, bw = Math.min((W - gap * (n + 1)) / n, 190), bh = bottom * 0.66, by = y0 + (bottom - bh) / 2;
    let x = (W - (bw * n + gap * (n - 1))) / 2;
    // buy mode
    button('buymode', x, by, bw, bh, 'Buy x' + (S.buyMode === 0 ? 'MAX' : S.buyMode), { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: Math.min(bh * 0.36, 18) });
    x += bw + gap;
    if (!daily.claimed) button('daily', x, by, bw, bh, '🎁 Daily gift', { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: Math.min(bh * 0.34, 17) });
    else if (!daily.doubled) adButton('ad_daily', 'daily_x2', x, by, bw, bh, '▶ Gift x2', Math.min(bh * 0.34, 17));
    else { g.fillStyle = 'rgba(255,255,255,0.08)'; rr(x, by, bw, bh, bh * 0.3); g.fill(); txt('Gift tomorrow', x + bw / 2, by + bh / 2, Math.min(bh * 0.28, 14), 'rgba(255,255,255,0.6)', 'center', null, 800); }
    x += bw + gap;
    adButton('ad_free', 'free_coins', x, by, bw, bh, '▶ +' + fmt(freeAmount()), Math.min(bh * 0.34, 17));
  }
  function drawWelcome() {
    g.fillStyle = 'rgba(10,8,20,0.6)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W * 0.88, 420), ph = Math.min(H * 0.6, 330), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,235,0.97)'; rr(px, py, pw, ph, 22); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 4; g.stroke();
    txt('Welcome back!', W / 2, py + ph * 0.12, Math.min(30, pw * 0.075), '#e0801e', 'center', 'rgba(255,255,255,0.9)');
    const h = Math.floor(welcome.away / 3600), m = Math.floor(welcome.away % 3600 / 60);
    txt('Your robots kept digging for ' + (h ? h + 'h ' : '') + m + 'm', W / 2, py + ph * 0.25, Math.min(16, pw * 0.04), '#7a5a28', 'center', null, 700);
    g.save(); g.translate(W / 2 - pw * 0.25, py + ph * 0.47); g.scale(0.9, 0.9); drawRobot(0, true, t, 0.2, 1); g.restore();
    coinIcon(W / 2 + pw * 0.0, py + ph * 0.47, 18); txt('+' + fmt(welcome.earn * (welcome.doubled ? 2 : 1)), W / 2 + 26, py + ph * 0.47, Math.min(30, pw * 0.07), '#a86a08', 'left', null);
    const bw = pw * 0.8, bh = 50;
    if (!welcome.doubled && adButton('ad_offline', 'offline_x2', W / 2 - bw / 2, py + ph * 0.62, bw, bh, '▶  Double it! x2', 20)) {}
    button('welcome_ok', W / 2 - bw / 2, py + ph - bh - 18, bw, bh, welcome.doubled ? 'Great!' : 'Collect', { color: ['#9de07a', '#3fa02a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)', fs: 22 });
  }

  // ---------- Economy actions ----------
  function buyAmount(i) {
    const lv = S.floors[i]; let n = 0, cost = 0;
    if (S.buyMode === 0) { // MAX: as many as we can afford (at least show the price of one)
      while (n < 1000) { const c = upCost(i, lv + n); if (cost + c > S.coins) break; cost += c; n++; }
      if (n === 0) return { n: 1, cost: upCost(i, lv) };
      return { n, cost };
    }
    for (; n < S.buyMode; n++) cost += upCost(i, lv + n);
    return { n, cost };
  }
  const freeAmount = () => Math.max(50, rawRate() * 90);
  function upgrade(i) {
    const { n, cost } = buyAmount(i);
    if (n <= 0 || S.coins < cost) { Sound.deny(); return; }
    const before = msMul(S.floors[i]);
    S.coins -= cost; S.floors[i] += n; Sound.up();
    const y = floorY(i) + lay.fh * 0.5 + scroll;
    for (let k = 0; k < 10; k++) part(lay.cx + lay.colW * 0.3, y, { col: ['#ffe14a', '#9de07a', '#fff'][k % 3], sp: 160, size: 3, star: k % 3 === 0, world: true });
    if (msMul(S.floors[i]) > before) { floatTxt(W / 2, y, 'Speed x2!', '#ffe14a'); Sound.big(); Platform.happytime(); }
    S.save();
  }
  function unlock() {
    const i = S.floors.length; if (i >= NFLOORS) return;
    const c = unlockCost(i); if (S.coins < c) { Sound.deny(); toastMsg('Need ' + fmt(c) + ' coins'); return; }
    S.coins -= c; S.floors.push(1); Sound.big(); Platform.happytime();
    const y = floorY(i) + lay.fh * 0.5 + scroll;
    for (let k = 0; k < 30; k++) part(W / 2 + rnd(-80, 80), y, { col: [ORES[i][1], '#ffe14a', '#fff'][k % 3], sp: 220, size: rnd(3, 6), star: k % 4 === 0, world: true });
    floatTxt(W / 2, y - 20, i % 5 === 0 ? ZONES[zoneOf(i)].name + '!' : ORES[i][0] + '!', '#ffe14a');
    S.save();
  }
  function tapFloor(i, px, py) {
    const gain = Math.max(1, floorRate(i, S.floors[i]) * 1.5) * (boostOn() ? 2 : 1);
    S.coins += gain; S.total += gain; S.taps++;
    Sound.tap(); if (S.taps % 4 === 0) Sound.coin();
    for (let k = 0; k < 6; k++) part(px, py + scroll, { col: k % 2 ? ORES[i][1] : '#ffe14a', sp: 150, size: rnd(2, 4), world: true });
    floatTxt(px, py + scroll - 10, '+' + fmt(gain), '#ffe9a0');
  }

  // ---------- Input ----------
  function ptr(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); Sound.ensure(); const p = ptr(e); hover = p; dragging = { y0: p.y, y: p.y, s0: scroll, moved: false, t: performance.now() }; scrollV = 0; });
  cv.addEventListener('pointermove', (e) => {
    const p = ptr(e); hover = p;
    if (dragging && !welcome) { const dy = p.y - dragging.y; if (Math.abs(p.y - dragging.y0) > 8) dragging.moved = true; if (dragging.moved) { scroll = clamp(scroll - dy, -40, maxScroll + 40); const now = performance.now(); scrollV = -dy / Math.max(0.008, (now - dragging.t) / 1000); dragging.t = now; } dragging.y = p.y; }
  });
  cv.addEventListener('pointerup', (e) => {
    const p = ptr(e); const d = dragging; dragging = null;
    if (d && d.moved) return;
    scrollV = 0;
    const order = buttons.slice().sort((a, b) => (a.tap ? 1 : 0) - (b.tap ? 1 : 0));
    const b = order.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h && (!welcome || !b.tap));
    if (welcome && b && !['ad_offline', 'welcome_ok'].includes(b.id)) return;
    if (b) onButton(b.id, p);
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); scroll = clamp(scroll + e.deltaY, 0, maxScroll); }, { passive: false });
  function onButton(id, p) {
    if (id.startsWith('tap_')) { if (p.y > lay.top && p.y < H - lay.bottom) tapFloor(+id.slice(4), p.x, p.y); return; }
    Sound.click();
    if (id === 'mute') { Sound.toggle(); return; }
    if (id.startsWith('up_')) { upgrade(+id.slice(3)); return; }
    if (id === 'unlock') { unlock(); return; }
    if (id === 'buymode') { S.buyMode = S.buyMode === 1 ? 10 : S.buyMode === 10 ? 0 : 1; S.save(); return; }
    if (id === 'daily') { if (!daily.claimed) { const a = Math.max(100, rawRate() * 300); daily.claimed = true; daily.amount = a; S.coins += a; store.set('daily', daily); S.save(); Sound.big(); toastMsg('Daily gift +' + fmt(a)); } return; }
    if (id === 'ad_daily') { Ads.rewarded('daily_x2').then(ok => { if (ok) { const a = daily.amount || Math.max(100, rawRate() * 300); daily.doubled = true; S.coins += a; store.set('daily', daily); S.save(); Sound.big(); toastMsg('Bonus +' + fmt(a)); } }); return; }
    if (id === 'ad_free') { Ads.rewarded('free_coins').then(ok => { if (ok) { const a = freeAmount(); S.coins += a; S.save(); Sound.big(); toastMsg('+' + fmt(a) + ' coins!'); } }); return; }
    if (id === 'ad_boost') { Ads.rewarded('boost_x2').then(ok => { if (ok) { S.boostUntil = Math.max(Date.now(), S.boostUntil) + 180000; S.save(); Sound.big(); toastMsg('Robots work twice as fast!'); } }); return; }
    if (id === 'ad_offline') { if (welcome && !welcome.doubled) Ads.rewarded('offline_x2').then(ok => { if (ok && welcome) { welcome.doubled = true; Sound.big(); } }); return; }
    if (id === 'welcome_ok') { if (welcome) { const a = welcome.earn * (welcome.doubled ? 2 : 1); S.coins += a; S.total += a; welcome = null; S.save(); Sound.coin(); toastMsg('+' + fmt(a) + ' coins'); } return; }
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) S.save(); else { // came back: offline earnings for long absences
    const away = Math.min(OFFLINE_CAP_H * 3600, Math.max(0, (Date.now() - S.lastSeen) / 1000));
    if (away > 60 && !welcome) { const earn = rawRate() * away * OFFLINE_SHARE; if (earn > 0) welcome = { away, earn, doubled: false }; }
  } });
  window.addEventListener('beforeunload', () => S.save());

  // ---------- Loop ----------
  let lastT = performance.now(), saveT = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; t += dt;
    if (!welcome && !Platform.adMute) { const r = rate(); S.coins += r * dt; S.total += r * dt; }
    saveT += dt; if (saveT > 5) { saveT = 0; S.save(); }
    if (!dragging) { scroll += scrollV * dt; scrollV *= Math.pow(0.04, dt); if (Math.abs(scrollV) < 5) scrollV = 0; scroll = scroll < 0 ? scroll * 0.8 : scroll > maxScroll ? maxScroll + (scroll - maxScroll) * 0.8 : scroll; }
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    render();
    requestAnimationFrame(frame);
  }
  resize();
  Platform.loadingStop();
  requestAnimationFrame(frame);

  // test hooks (harmless)
  window.__db = { S, daily, Ads, press: (id) => onButton(id, { x: W / 2, y: H / 2 }), get buttons() { return buttons.map(b => b.id); }, rate, rawRate, upCost, unlockCost, floorRate, fmt, get welcome() { return welcome; }, setWelcome: (w) => { welcome = w; }, tap: (i) => tapFloor(i, W / 2, H / 2), get scroll() { return scroll; }, setScroll: (s) => { scroll = s; } };
})();
