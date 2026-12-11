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
      free_crate:  { on: true, cooldownSec: 600, dailyLimit: 8 },  // a free robot crate every 10 minutes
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
    musicOn: store.get('music', true), mNext: 0, mStep: 0,
    note(f, t0, d, type, v) { const o = this.ctx.createOscillator(), gn = this.ctx.createGain(); o.type = type; o.frequency.value = f; gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(v, t0 + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(gn); gn.connect(this.master); o.start(t0); o.stop(t0 + d + 0.02); },
    music(on) { // calm, bouncy mine tune (marimba-like)
      if (!this.ctx || !this.musicOn || !on || this.ctx.state !== 'running') { this.mNext = 0; return; }
      const now = this.ctx.currentTime, spb = 0.24;
      if (this.mNext < now) this.mNext = now + 0.05;
      const P = [262, 294, 330, 392, 440, 523, 587, 659], ROOT = [131, 98, 110, 87];
      const MEL = [4, -1, 2, 3, 4, -1, 5, -1, 3, -1, 2, 0, 1, -1, 2, -1, 4, -1, 5, 6, 7, -1, 5, -1, 4, 3, 2, -1, 0, -1, -1, -1];
      while (this.mNext < now + 0.25) {
        const st = this.mStep % 32, bar = Math.floor(this.mStep / 8) % 4, m = MEL[st];
        if (m >= 0) { this.note(P[m], this.mNext, spb * 1.4, 'sine', 0.05); this.note(P[m] * 2, this.mNext, spb * 0.5, 'triangle', 0.012); }
        if (st % 8 === 0) this.note(ROOT[bar], this.mNext, spb * 4, 'triangle', 0.07);
        if (st % 8 === 4) this.note(ROOT[bar] * 1.5, this.mNext, spb * 2, 'triangle', 0.04);
        this.mNext += spb; this.mStep++;
      }
    },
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
  // ---------- Robot collection: 4 per zone (common, rare, epic, legendary) ----------
  const RARITY = [{ n: 'Common', col: '#c8d0dc', w: 60, b: 0.10 }, { n: 'Rare', col: '#5ab0ff', w: 28, b: 0.25 }, { n: 'Epic', col: '#c07aff', w: 10, b: 0.5 }, { n: 'Legendary', col: '#ffc83a', w: 2, b: 1.0 }];
  const ROBOTS = [
    ['Bolty', '#ffd24a', '#e0a010', 'box', 'antenna'], ['Pebblo', '#c8ccd6', '#8a98b0', 'round', 'ears'], ['Rusty', '#ff9a5a', '#c8581a', 'tall', 'hat'], ['Goldbit', '#fff07a', '#e8b010', 'dome', 'crown'],
    ['Glint', '#bfe8ff', '#5ab0ff', 'round', 'antenna'], ['Prismo', '#e0c8ff', '#9a6ae0', 'box', 'prop'], ['Shardy', '#8af0e0', '#2ab0a0', 'dome', 'horns'], ['Gemma', '#ffb0e8', '#e05ab0', 'tall', 'crown'],
    ['Ember', '#ffb07a', '#e0601e', 'box', 'horns'], ['Magmy', '#ff8a6a', '#c0301a', 'round', 'hat'], ['Coalbot', '#8a8a9a', '#4a4a5a', 'tall', 'antenna'], ['Blaze', '#ffe07a', '#ff7a1a', 'dome', 'prop'],
    ['Frosty', '#e8f6ff', '#9ac0e0', 'round', 'hat'], ['Icicle', '#c8f0ff', '#6ac0e8', 'tall', 'horns'], ['Snowby', '#ffffff', '#c8d8ea', 'box', 'ears'], ['Aurora', '#b0ffe0', '#5ad0ff', 'dome', 'crown'],
    ['Dino', '#9de07a', '#4caf3a', 'box', 'horns'], ['Fossy', '#f0e0c0', '#c8a870', 'round', 'antenna'], ['Ambra', '#ffc060', '#e0901a', 'tall', 'prop'], ['Rex', '#7ad08a', '#2a8a4a', 'dome', 'crown'],
    ['Comet', '#c8b0ff', '#7a5ae0', 'round', 'prop'], ['Nova', '#ffb0d0', '#e05a9a', 'box', 'antenna'], ['Quasar', '#9ad8ff', '#3a6ae0', 'tall', 'ears'], ['Starla', '#fff6a0', '#ff9ad8', 'dome', 'crown']
  ].map((r, i) => ({ id: i, name: r[0], c: [r[1], r[2]], head: r[3], acc: r[4], zone: Math.floor(i / 4), rar: i % 4 }));
  const RB_MAX = 5;
  const rbLv = (id) => (S.robots[id] || 0);
  const rbBonus = (id) => { const lv = rbLv(id); return lv ? RARITY[ROBOTS[id].rar].b * (1 + (lv - 1) * 0.5) : 0; };
  const zoneMul = (z) => 1 + [0, 1, 2, 3].reduce((a, k) => a + rbBonus(z * 4 + k), 0);
  const zoneRobot = (z) => { for (let k = 3; k >= 0; k--) if (rbLv(z * 4 + k)) return ROBOTS[z * 4 + k]; return null; };
  const floorIncome = (i) => floorRate(i, S.floors[i] || 0) * zoneMul(zoneOf(i)) * boltMul();
  // ---------- Prestige: fly to a new planet ----------
  const PLANETS = [
    { name: 'Terra',   sky: ['#6ac0ff', '#bfe8ff'], grass: ['#7ad05a', '#5ab83a'] },
    { name: 'Rubyra',  sky: ['#ff9a8a', '#ffd8c8'], grass: ['#e0905a', '#c0703a'] },
    { name: 'Glacia',  sky: ['#9ad8ff', '#e8f8ff'], grass: ['#e8f4ff', '#bcd8ec'] },
    { name: 'Verdis',  sky: ['#7ae0c0', '#d0fff0'], grass: ['#4ac08a', '#2a9a6a'] },
    { name: 'Nebula',  sky: ['#5a4aa8', '#b0a0e8'], grass: ['#9a7ad8', '#7a5ab8'] },
    { name: 'Aurum',   sky: ['#ffd07a', '#fff0c8'], grass: ['#e0c04a', '#c0a02a'] }
  ];
  const BOLT_BONUS = 0.05, PRESTIGE_FLOOR = 10;
  const boltMul = () => 1 + (S.bolts || 0) * BOLT_BONUS;
  const boltsFor = (earn) => Math.floor(Math.pow(Math.max(0, earn) / 1e6, 0.45));
  const canPrestige = () => S.floors.length >= PRESTIGE_FLOOR && boltsFor(S.pEarn) >= 1;
  const planetOf = (n) => PLANETS[n % PLANETS.length];
  const upCost = (i, lv) => base(i) * 9 * Math.pow(1.15, lv - 1);
  const unlockCost = (i) => i === 0 ? 0 : 100 * Math.pow(5.8, i);
  const nextMilestone = (lv) => milestones.find(s => s > lv) || null;

  // ---------- Save ----------
  const S = {
    coins: store.get('coins', 0), floors: store.get('floors', [1]), lastSeen: store.get('lastSeen', Date.now()),
    boostUntil: store.get('boostUntil', 0), robots: store.get('robots', {}), crates: store.get('crates', 0), bolts: store.get('bolts', 0), ups: store.get('ups', 0), unl: store.get('unl', 0), golds: store.get('golds', 0), ach: store.get('ach', {}), tasks: store.get('tasks', null), planet: store.get('planet', 0), pEarn: store.get('pEarn', store.get('total', 0)), taps: store.get('taps', 0), total: store.get('total', 0), buyMode: store.get('buyMode', 1), bs: store.get('bs', {}), bspent: store.get('bspent', 0),
    save() { store.set('coins', this.coins); store.set('floors', this.floors); store.set('lastSeen', Date.now()); store.set('boostUntil', this.boostUntil); store.set('taps', this.taps); store.set('total', this.total); store.set('buyMode', this.buyMode); store.set('robots', this.robots); store.set('crates', this.crates); store.set('bolts', this.bolts); store.set('ups', this.ups); store.set('unl', this.unl); store.set('golds', this.golds); store.set('ach', this.ach); store.set('tasks', this.tasks); store.set('planet', this.planet); store.set('pEarn', this.pEarn); store.set('bs', this.bs); store.set('bspent', this.bspent); }
  };
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const daily = store.get('daily', { day: '', claimed: false, doubled: false });
  if (daily.day !== todayStr()) { daily.day = todayStr(); daily.claimed = false; daily.doubled = false; }

  const boostOn = () => Date.now() < S.boostUntil;
  const rawRate = () => S.floors.reduce((a, lv, i) => a + floorIncome(i), 0);
  const rate = () => rawRate() * (boostOn() ? 2 : 1);
  // ---------- Bolt shop (bolts stay counted for the +5% bonus; spending only uses "free" bolts) ----------
  const BSHOP = [
    { id: 'nap',   name: 'Long Nap',      d: 'Offline earnings up to {v}', v: (l) => (4 + 2 * l) + ' h', max: 4, k: 1 },
    { id: 'dream', name: 'Sweet Dreams',  d: 'Offline robots work at {v}', v: (l) => (50 + 10 * l) + '%', max: 5, k: 1 },
    { id: 'tap',   name: 'Mega Tap',      d: 'Taps give {v} coins', v: (l) => 'x' + (1 + l), max: 5, k: 1 },
    { id: 'oil',   name: 'Turbo Oil',     d: '▶ x2 boost lasts {v}', v: (l) => (3 + l) + ' min', max: 5, k: 1 },
    { id: 'fuel',  name: 'Rocket Fuel',   d: 'New planet start coins {v}', v: (l) => 'x' + (1 + 2 * l), max: 5, k: 1 },
    { id: 'nose',  name: 'Gold Nose',     d: 'More & bigger gold nuggets {v}', v: (l) => '+' + (25 * l) + '%', max: 5, k: 1 },
    { id: 'luck',  name: 'Lucky Crates',  d: 'Robot crates cost {v}', v: (l) => '-' + (10 * l) + '%', max: 5, k: 2 }
  ];  const BS_COST = [1, 2, 4, 7, 11, 16];
  const bsLv = (id) => (S.bs && S.bs[id]) || 0;
  const bsCost = (it) => BS_COST[bsLv(it.id)] * it.k;
  const boltsFree = () => Math.max(0, (S.bolts || 0) - (S.bspent || 0));
  const bsAny = () => BSHOP.some(it => bsLv(it.id) < it.max && boltsFree() >= bsCost(it));
  const OFFLINE_CAP_H0 = 4, OFFLINE_SHARE0 = 0.5;
  const offCap = () => (OFFLINE_CAP_H0 + 2 * bsLv('nap')) * 3600, offShare = () => OFFLINE_SHARE0 + 0.1 * bsLv('dream');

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
  const COVER = /[?&]cover/.test(location.search);
  let t = 0, scroll = 0, scrollV = 0, maxScroll = 0, lay = null, buttons = [], toast = null, welcome = null, parts = [], floats = [];
  let dragging = null, hover = null;
  const shake = [];

  // offline earnings on start
  {
    const away = Math.min(offCap(), Math.max(0, (Date.now() - S.lastSeen) / 1000));
    const earn = rawRate() * away * offShare();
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
  function drawRobot(z, digging, ph, seed, lv, rb) {
    const [c1, c2] = rb ? rb.c : ZONES[z].bot;
    const head = rb ? rb.head : 'box', acc = rb ? rb.acc : 'antenna';
    const bob = digging ? Math.sin(ph * 20) * 1.5 : Math.sin(ph * 3) * 2;
    g.save(); g.translate(0, bob);
    // treads
    g.fillStyle = '#3a3a4a'; g.strokeStyle = '#111'; g.lineWidth = 3; rr(-30, 24, 52, 14, 7); g.fill(); g.stroke();
    g.fillStyle = '#8a8a9a'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-22 + i * 12 + (ph * 30 % 12) * (digging ? 0.3 : 0), 31, 4, 0, TAU); g.fill(); }
    // body
    g.fillStyle = lgV(-6, 26, [c1, c2]); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3.5; rr(-26, -6, 44, 32, 9); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; rr(-22, -3, 10, 20, 4); g.fill();
    g.fillStyle = '#2a2a3a'; g.beginPath(); g.arc(-4, 12, 5, 0, TAU); g.fill(); g.fillStyle = Math.floor(ph * 4) % 2 ? '#7aff8a' : '#3ac84a'; g.beginPath(); g.arc(-4, 12, 3, 0, TAU); g.fill();
    // head (shape per robot)
    g.fillStyle = rg(-4, -22, 22, '#ffffff', rb ? rb.c[0] : '#c8d0dc'); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3.5;
    if (head === 'round') { g.beginPath(); g.arc(-4, -22, 17, 0, TAU); g.fill(); g.stroke(); }
    else if (head === 'dome') { g.beginPath(); g.moveTo(-22, -8); g.lineTo(-22, -20); g.arc(-4, -20, 18, Math.PI, TAU); g.lineTo(14, -8); g.closePath(); g.fill(); g.stroke(); }
    else if (head === 'tall') { rr(-19, -42, 30, 34, 9); g.fill(); g.stroke(); }
    else { rr(-22, -36, 36, 28, 10); g.fill(); g.stroke(); }
    g.fillStyle = '#1a2a3a'; rr(-17, -30, 26, 15, 6); g.fill();
    const blink = ((ph * 0.37 + seed * 7) % 4) < 0.12;
    g.fillStyle = '#7af0ff'; for (const ex of [-10, 2]) { g.beginPath(); g.ellipse(ex + 2, -22, 3.5, blink ? 0.6 : 4.5, 0, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(255,140,160,0.6)'; g.beginPath(); g.ellipse(-16, -12, 4, 2.5, 0, 0, TAU); g.ellipse(8, -12, 4, 2.5, 0, 0, TAU); g.fill();
    // accessory
    const topY = head === 'tall' ? -42 : head === 'round' ? -39 : -36;
    g.strokeStyle = '#2a2a3a'; g.lineWidth = 2.5;
    if (acc === 'antenna') { g.beginPath(); g.moveTo(-4, topY); g.lineTo(-6, topY - 10); g.stroke(); g.fillStyle = Math.sin(ph * 6) > 0 ? '#ff5a5a' : '#ffb0b0'; g.beginPath(); g.arc(-6, topY - 12, 4, 0, TAU); g.fill(); }
    else if (acc === 'ears') { g.fillStyle = c2; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(-4 + sx * 6, topY + 2); g.lineTo(-4 + sx * 15, topY - 10); g.lineTo(-4 + sx * 16, topY + 6); g.closePath(); g.fill(); g.stroke(); } }
    else if (acc === 'horns') { g.fillStyle = '#fff6d0'; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(-4 + sx * 8, topY + 2); g.quadraticCurveTo(-4 + sx * 18, topY - 4, -4 + sx * 14, topY - 14); g.lineTo(-4 + sx * 4, topY + 2); g.closePath(); g.fill(); g.stroke(); } }
    else if (acc === 'hat') { g.fillStyle = c2; rr(-18, topY - 4, 28, 6, 3); g.fill(); g.stroke(); rr(-12, topY - 16, 16, 13, 4); g.fill(); g.stroke(); }
    else if (acc === 'prop') { g.beginPath(); g.moveTo(-4, topY); g.lineTo(-4, topY - 8); g.stroke(); g.save(); g.translate(-4, topY - 9); g.scale(1, 0.3); g.rotate(ph * 12); g.fillStyle = c2; g.fillRect(-14, -3, 28, 6); g.restore(); }
    else if (acc === 'crown') { g.fillStyle = '#ffd24a'; g.strokeStyle = '#7a4a06'; g.beginPath(); g.moveTo(-16, topY + 2); g.lineTo(-17, topY - 10); g.lineTo(-10, topY - 4); g.lineTo(-4, topY - 13); g.lineTo(2, topY - 4); g.lineTo(9, topY - 10); g.lineTo(8, topY + 2); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#ff4a8a'; g.beginPath(); g.arc(-4, topY - 3, 2.5, 0, TAU); g.fill(); }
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
    if (A3) {
      txt('DIGGERBOLT', cx + colW / 2, y + surf * 0.22, Math.min(colW * 0.11, 52), '#ffd24a', 'center', 'rgba(90,50,0,0.95)');
      const gl = { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[window.Mine3D.gfx] || 'AUTO';
      button('gfx', cx + 10, y + 8, 116, 30, 'Graphics: ' + gl, { color: ['#c8e8ff', '#5a8ad0'], stroke: '#1a3a6a', ts: 'rgba(10,30,70,0.9)', fs: 13 });
      if (canPrestige()) { const rx = cx + colW * 0.62, ry = y + surf - 12, bw = 120, bh = 34; button('planet', rx - bw / 2, Math.max(y + lay.surf * 0.4, ry - 98), bw, bh, '🚀 New planet!', { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: 14 }); }
      return;
    }
    const PL = planetOf(S.planet || 0);
    const sky = lgV(y - surf * 3, y + surf, PL.sky); g.fillStyle = sky; g.fillRect(0, y - surf * 4, W, surf * 4 + surf);
    // sun + clouds
    g.fillStyle = 'rgba(255,240,150,0.9)'; g.beginPath(); g.arc(cx + colW * 0.85, y + surf * 0.25, surf * 0.18, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; for (const [fx, fy, s] of [[0.15, 0.2, 1], [0.5, 0.12, 0.8]]) { const x = cx + colW * fx + Math.sin(t * 0.1 + fx * 9) * 20, yy = y + surf * fy; for (const [ox, r] of [[0, 18], [20, 22], [42, 16]]) { g.beginPath(); g.arc(x + ox * s, yy, r * s, 0, TAU); g.fill(); } }
    txt('DIGGERBOLT', cx + colW / 2, y + surf * 0.22, Math.min(colW * 0.11, 52), '#ffd24a', 'center', 'rgba(90,50,0,0.95)');
    // hills + grass
    g.fillStyle = PL.grass[0]; g.beginPath(); g.moveTo(0, y + surf); g.quadraticCurveTo(W * 0.3, y + surf * 0.45, W * 0.6, y + surf * 0.8); g.quadraticCurveTo(W * 0.85, y + surf * 0.55, W, y + surf * 0.7); g.lineTo(W, y + surf); g.closePath(); g.fill();
    g.fillStyle = PL.grass[1]; g.fillRect(0, y + surf - 10, W, 12);
    // rocket pad: shows up when the next planet is reachable
    { const rx = cx + colW * 0.62, ry = y + surf - 12;
      g.save(); g.translate(rx, ry - 30 + (canPrestige() ? Math.sin(t * 3) * 3 : 0));
      g.fillStyle = '#e8eef8'; g.strokeStyle = '#2a3448'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -32); g.quadraticCurveTo(12, -12, 10, 18); g.lineTo(-10, 18); g.quadraticCurveTo(-12, -12, 0, -32); g.fill(); g.stroke();
      g.fillStyle = '#ff6a4a'; g.beginPath(); g.moveTo(-10, 8); g.lineTo(-18, 22); g.lineTo(-10, 18); g.closePath(); g.moveTo(10, 8); g.lineTo(18, 22); g.lineTo(10, 18); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#5ab0ff'; g.beginPath(); g.arc(0, -8, 5, 0, TAU); g.fill(); g.stroke();
      if (canPrestige()) { g.fillStyle = `rgba(255,${160 + Math.random() * 80 | 0},40,0.9)`; g.beginPath(); g.moveTo(-6, 18); g.lineTo(0, 30 + Math.random() * 8); g.lineTo(6, 18); g.closePath(); g.fill(); }
      g.restore();
      if (canPrestige()) { const bw = 120, bh = 34; button('planet', rx - bw / 2, Math.max(y + lay.surf * 0.4, ry - 98), bw, bh, '🚀 New planet!', { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: 14 }); }
    }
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
  let G3 = null, A3 = false;
  function ensureG3() { if (G3 === null) { G3 = false; try { const c3 = document.getElementById('g3'); G3 = !!(c3 && window.Mine3D && !/[?&]flat/.test(location.search) && window.Mine3D.init(c3)); if (!G3 && c3) c3.style.display = 'none'; } catch (e) { G3 = false; } } return G3; }
  function frame3d() {
    A3 = false;
    try { A3 = !!window.Mine3D.frame({ lay, n: S.floors.length, NF: NFLOORS, ZONES, ORES, mulberry, planet: planetOf(S.planet || 0), planetIdx: S.planet || 0, w: W, h: H, dpr: DPR, zoneRobot, narrow: lay.colW < 440, scroll, t, canPrestige: canPrestige() }); }
    catch (e) { console.error(e); G3 = false; A3 = false; document.getElementById('g3').style.display = 'none'; }
  }
  function render() {
    buttons = [];
    const { cx, colW, fh, top, bottom } = lay;
    if (ensureG3()) { g.clearRect(0, 0, W, H); frame3d(); }
    if (!A3) { g.fillStyle = '#1a1208'; g.fillRect(0, 0, W, H); }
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
      if (!A3) { g.save(); g.translate(0, y);
      g.fillStyle = rockPattern(z); g.fillRect(0, 0, W, fh);
      g.restore(); }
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
    drawGold();
    drawParts();
    drawHint();
    if (COVER) { txt('DIGGERBOLT', W / 2, H * 0.09, Math.min(W / 7, 90), '#ffd24a', 'center', 'rgba(90,50,0,0.95)'); return; }
    // top bar
    drawTop();
    drawBottom();
    if (screen === 'robots') drawRobots();
    if (reveal) drawReveal();
    if (screen === 'planet') drawPlanet();
    if (screen === 'tasks') drawTasks();
    if (screen === 'bshop') drawBoltShop();
    if (welcome) drawWelcome();
    if (toast) { g.globalAlpha = clamp(toast.t, 0, 1); g.fillStyle = 'rgba(20,20,30,0.8)'; g.font = '800 17px "Trebuchet MS", system-ui'; const tw = g.measureText(toast.m).width + 40; rr(W / 2 - tw / 2, H * 0.45 - 22, tw, 44, 22); g.fill(); txt(toast.m, W / 2, H * 0.45, 17, '#fff', 'center', null, 800); g.globalAlpha = 1; }
  }
  function drawFloor(i, y) {
    const { cx, colW, fh } = lay;
    const lv = S.floors[i], z = zoneOf(i);
    // tunnel
    const ty = y + fh * 0.18, th = fh * 0.64;
    if (!A3) { g.fillStyle = ZONES[z].dark; rr(cx + 8, ty, colW - 62, th, th * 0.25); g.fill(); }
    if (!A3) { g.fillStyle = 'rgba(255,220,150,0.08)'; rr(cx + 8, ty, colW - 62, th * 0.35, th * 0.2); g.fill(); }
    // ore vein on the rock face (where the robot digs)
    const narrow = colW < 440;
    const faceX = cx + colW * (narrow ? 0.31 : 0.36);
    const ore = ORES[i][1];
    if (!A3) {
    g.fillStyle = ZONES[z].rock[1]; rr(faceX, ty + 4, 26, th - 8, 8); g.fill();
    const r = mulberry(i * 13 + 5);
    for (let k = 0; k < 7; k++) { const ox = faceX + 4 + r() * 22, oy = ty + 8 + r() * (th - 16), s = 3 + r() * 5; g.fillStyle = ore; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ox, oy - s); g.lineTo(ox + s, oy); g.lineTo(ox, oy + s); g.lineTo(ox - s, oy); g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(ox - s * 0.3, oy - s * 0.3, s * 0.25, 0, TAU); g.fill(); }
    // ore pile / cart
    const px = cx + 18, py = ty + th - 6;
    g.fillStyle = '#6a6a7a'; g.strokeStyle = '#2a2a3a'; g.lineWidth = 2; rr(px, py - 18, 38, 16, 3); g.fill(); g.stroke();
    for (let k = 0; k < 5; k++) { g.fillStyle = ore; g.beginPath(); g.arc(px + 7 + k * 6, py - 19 - (k % 2) * 4, 5, 0, TAU); g.fill(); }
    }
    // robot (digs, steps back, digs)
    const ph = t + i * 0.7;
    const cyc = (ph * 0.5) % 1, dig = cyc < 0.75;
    const rx = faceX - th * 0.42 - (dig ? 0 : Math.sin((cyc - 0.75) / 0.25 * Math.PI) * 14);
    if (!A3) { g.save(); g.translate(rx, ty + th * 0.5); const s = th / 92; g.scale(s, s); drawRobot(z, dig, ph, i * 0.31, lv, zoneRobot(z)); g.restore(); }
    if (dig && Math.random() < 0.3) part(faceX, ty + th * 0.55 + rnd(-8, 8), { col: Math.random() < 0.5 ? ore : '#ffe14a', sp: 90, size: rnd(2, 4), life: 0.4, up: 60, world: true });
    // info + upgrade
    const ix = cx + colW * (narrow ? 0.37 : 0.43), rateV = floorIncome(i) * (boostOn() ? 2 : 1);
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
  // gentle first-time hints: an arrow + bubble pointing at the next useful button
  function drawHint() {
    if (screen || welcome || reveal || S.total > 5e4) return;
    let target = null, msg = '';
    if (S.floors.length === 1 && S.floors[0] < 5) { target = buttons.find(b => b.id === 'up_0'); msg = 'Tap UP to make your robot dig faster!'; }
    else if (S.floors.length === 1) { target = buttons.find(b => b.id === 'unlock'); msg = S.coins >= unlockCost(1) ? 'Dig deeper to find new ore!' : 'Tap the tunnel for extra coins!'; if (S.coins < unlockCost(1)) target = buttons.find(b => b.id === 'tap_0'); }
    else if (S.floors.length === 2 && S.floors[1] < 3) { target = buttons.find(b => b.id === 'up_1'); msg = 'Every floor has its own robot. Upgrade it!'; }
    if (!target) return;
    const ax = target.x + target.w / 2, ay = target.y - 6 + Math.sin(t * 6) * 6;
    g.fillStyle = '#fff'; g.strokeStyle = '#8a5208'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - 12, ay - 18); g.lineTo(ax + 12, ay - 18); g.closePath(); g.fill(); g.stroke();
    const fs = Math.min(16, W * 0.04); g.font = `800 ${fs}px "Trebuchet MS", system-ui, sans-serif`; const tw = g.measureText(msg).width + 28;
    const bx = clamp(ax - tw / 2, 8, W - tw - 8), by = ay - 18 - fs * 2.2;
    g.fillStyle = 'rgba(255,255,240,0.95)'; rr(bx, by, tw, fs * 2, fs); g.fill(); g.stroke();
    txt(msg, bx + tw / 2, by + fs, fs, '#4a3008', 'center', null, 800);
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
    if (S.bolts) { g.font = `900 ${h * 0.4}px "Trebuchet MS", system-ui, sans-serif`; const bx_ = pad + h * 0.95 + g.measureText(fmt(S.coins)).width + 14; boltIcon(bx_, y + h * 0.36, h * 0.2); txt(fmt(S.bolts), bx_ + h * 0.25, y + h * 0.37, h * 0.3, '#ffe14a', 'left', null);
      buttons.push({ id: 'bshop', x: bx_ - h * 0.35, y, w: h * 1.4, h }); if (bsAny()) { g.fillStyle = '#ff4a6a'; g.beginPath(); g.arc(bx_ + h * 0.15, y + h * 0.08, 5, 0, TAU); g.fill(); } }
    txt('+' + fmt(rate()) + '/s', pad + h * 0.95, y + h * 0.78, h * 0.24, boostOn() ? '#ffe14a' : '#bff6ff', 'left', null, 800);
    // boost
    const bw = Math.min(W * 0.3, 150), bx = W - pad - 44 - 8 - bw - 46;
    { const tr = Math.min(20, h / 2), tx = W - pad - 44 - 8 - tr, ty_ = top / 2; buttons.push({ id: 'tasks', x: tx - tr, y: ty_ - tr, w: tr * 2, h: tr * 2 });
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.arc(tx, ty_, tr, 0, TAU); g.fill();
      g.fillStyle = '#fff6d0'; g.strokeStyle = '#8a5208'; g.lineWidth = 2; rr(tx - tr * 0.45, ty_ - tr * 0.55, tr * 0.9, tr * 1.1, 3); g.fill(); g.stroke();
      g.strokeStyle = '#8a5208'; g.lineWidth = 1.5; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(tx - tr * 0.28, ty_ - tr * 0.25 + k * tr * 0.3); g.lineTo(tx + tr * 0.28, ty_ - tr * 0.25 + k * tr * 0.3); g.stroke(); }
      if (anyClaim()) { g.fillStyle = '#ff4a6a'; g.beginPath(); g.arc(tx + tr * 0.7, ty_ - tr * 0.7, 6, 0, TAU); g.fill(); } }
    if (boostOn()) {
      const left = Math.ceil((S.boostUntil - Date.now()) / 1000);
      g.fillStyle = lgV(y, y + h, ['#ffe36a', '#ffb020']); rr(bx, y, bw, h, h * 0.3); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 2.5; g.stroke();
      txt('x2  ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), bx + bw / 2, y + h / 2, h * 0.38, '#fff', 'center', 'rgba(100,50,0,0.9)');
    } else adButton('ad_boost', 'boost_x2', bx, y, bw, h, '▶ x2 for ' + (3 + bsLv('oil')) + ' min', Math.min(h * 0.32, 15));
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
    const n = 4, gap = 6, bw = Math.min((W - gap * (n + 1)) / n, 170), bh = bottom * 0.66, by = y0 + (bottom - bh) / 2;
    let x = (W - (bw * n + gap * (n - 1))) / 2;
    // buy mode
    button('buymode', x, by, bw, bh, 'x' + (S.buyMode === 0 ? 'MAX' : S.buyMode), { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: Math.min(bh * 0.36, 18) });
    x += bw + gap;
    const owned = ROBOTS.filter(r => rbLv(r.id)).length;
    button('robots', x, by, bw, bh, '', { color: ['#ffe36a', '#ffb020'], draw: (cx_, cy_) => { g.save(); g.translate(cx_ - bw * 0.2, cy_ + 2); g.scale(bh / 110, bh / 110); drawRobot(0, false, t, 0.4, 1, zoneRobot(0)); g.restore(); txt(owned + '/24', cx_ + bw * 0.14, cy_, Math.min(bh * 0.32, 16), '#fff', 'center', 'rgba(100,50,0,0.9)'); if (Ads.canShow('free_crate')) { g.fillStyle = '#ff4a6a'; g.beginPath(); g.arc(cx_ + bw / 2 - 6, cy_ - bh / 2 + 6, 7, 0, TAU); g.fill(); txt('!', cx_ + bw / 2 - 6, cy_ - bh / 2 + 7, 11, '#fff', 'center', null); } } });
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

  // ---------- Daily tasks & achievements ----------
  const statOf = (k) => k === 'taps' ? S.taps : k === 'ups' ? S.ups : k === 'unl' ? S.unl : k === 'crates' ? S.crates : k === 'golds' ? S.golds : 0;
  const TASK_POOL = [['taps', 60, 'Tap the rocks 60 times'], ['ups', 25, 'Upgrade robots 25 times'], ['unl', 1, 'Dig one floor deeper'], ['crates', 1, 'Open a robot crate'], ['golds', 3, 'Catch 3 gold nuggets'], ['taps', 150, 'Tap the rocks 150 times'], ['ups', 60, 'Upgrade robots 60 times']];
  function ensureTasks() {
    if (S.tasks && S.tasks.day === todayStr()) return;
    const r = mulberry(Number(todayStr().replace(/-/g, '')));
    const pick = []; while (pick.length < 3) { const k = Math.floor(r() * TASK_POOL.length); if (!pick.includes(k) && !pick.some(p => TASK_POOL[p][0] === TASK_POOL[k][0])) pick.push(k); }
    S.tasks = { day: todayStr(), list: pick.map(k => ({ k, base: statOf(TASK_POOL[k][0]), done: false })), bonus: false };
    S.save();
  }
  const taskProg = (tk) => Math.min(TASK_POOL[tk.k][1], statOf(TASK_POOL[tk.k][0]) - tk.base);
  const taskReward = () => Math.max(200, rawRate() * 120);
  const ACH = [];
  for (const n of [5, 10, 15, 20, 25, 30]) ACH.push({ id: 'f' + n, txt: 'Reach floor ' + n, v: () => S.floors.length, n });
  for (const n of [4, 8, 12, 16, 20, 24]) ACH.push({ id: 'r' + n, txt: 'Collect ' + n + ' robots', v: () => ROBOTS.filter(r => rbLv(r.id)).length, n });
  for (const n of [100, 1000, 5000, 20000]) ACH.push({ id: 't' + n, txt: 'Tap ' + fmt(n) + ' times', v: () => S.taps, n });
  for (const n of [100, 500, 2000, 10000]) ACH.push({ id: 'u' + n, txt: 'Upgrade ' + fmt(n) + ' times', v: () => S.ups, n });
  for (const n of [1, 3, 6, 12]) ACH.push({ id: 'p' + n, txt: 'Visit ' + (n + 1) + ' planets', v: () => S.planet || 0, n });
  for (const n of [10, 50, 200]) ACH.push({ id: 'g' + n, txt: 'Catch ' + n + ' gold nuggets', v: () => S.golds, n });
  for (const n of [5, 25, 100]) ACH.push({ id: 'c' + n, txt: 'Open ' + n + ' crates', v: () => S.crates, n });
  const achReady = (a) => !S.ach[a.id] && a.v() >= a.n;
  const anyClaim = () => { ensureTasks(); return S.tasks.list.some(tk => !tk.done && taskProg(tk) >= TASK_POOL[tk.k][1]) || (!S.tasks.bonus && S.tasks.list.every(tk => tk.done)) || ACH.some(achReady); };
  function drawTasks() {
    ensureTasks();
    g.fillStyle = 'rgba(10,8,20,0.78)'; g.fillRect(0, 0, W, H);
    buttons = buttons.filter(b => !b.tap && (b.y >= H - lay.bottom || b.y + b.h <= lay.top));
    const pw = Math.min(W - 16, 560), px = (W - pw) / 2, py = lay.top + 8, ph = H - lay.top - lay.bottom - 16;
    g.fillStyle = 'rgba(255,250,235,0.97)'; rr(px, py, pw, ph, 20); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 3; g.stroke();
    txt('Daily tasks', W / 2, py + 26, Math.min(24, pw * 0.055), '#e0801e', 'center', 'rgba(255,255,255,0.9)');
    button('tk_close', px + pw - 44, py + 8, 36, 36, '✕', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 18 });
    const rh = Math.min(52, ph * 0.1), fs = Math.min(15, pw * 0.035);
    let y = py + 52;
    S.tasks.list.forEach((tk, i) => {
      const T = TASK_POOL[tk.k], p = taskProg(tk), ok = p >= T[1];
      g.fillStyle = tk.done ? 'rgba(157,224,122,0.35)' : 'rgba(0,0,0,0.06)'; rr(px + 12, y, pw - 24, rh, 12); g.fill();
      txt(T[2], px + 24, y + rh * 0.32, fs, '#4a3008', 'left', null, 800);
      const bw = pw * 0.36; g.fillStyle = 'rgba(0,0,0,0.12)'; rr(px + 24, y + rh * 0.6, bw, 9, 4.5); g.fill(); g.fillStyle = '#ffb020'; rr(px + 24, y + rh * 0.6, Math.max(9, bw * p / T[1]), 9, 4.5); g.fill();
      txt(fmt(p) + '/' + fmt(T[1]), px + 30 + bw, y + rh * 0.64, fs * 0.8, '#7a5a28', 'left', null, 800);
      const cbw = Math.min(120, pw * 0.26);
      if (tk.done) txt('✓ Done', px + pw - 24 - cbw / 2, y + rh / 2, fs, '#3fa02a', 'center', null);
      else button('tk_' + i, px + pw - 24 - cbw, y + rh * 0.15, cbw, rh * 0.7, '', { color: ok ? ['#9de07a', '#3fa02a'] : ['#d0d0d0', '#a0a0a0'], stroke: ok ? '#1f5f18' : '#666', draw: (x, yy) => { coinIcon(x - cbw * 0.25, yy, rh * 0.14); txt(fmt(taskReward()), x + cbw * 0.08, yy + 1, rh * 0.26, '#fff', 'center', 'rgba(0,0,0,0.6)', 800); } });
      y += rh + 6;
    });
    const allDone = S.tasks.list.every(tk => tk.done);
    if (!S.tasks.bonus) button('tk_bonus', W / 2 - pw * 0.3, y + 2, pw * 0.6, rh * 0.8, allDone ? '📦 All done! Free crate' : '📦 Finish all 3 for a crate', { color: allDone ? ['#ffd0f0', '#e060b0'] : ['#d0d0d0', '#a0a0a0'], stroke: allDone ? '#6a1050' : '#666', ts: 'rgba(60,10,40,0.9)', fs: Math.min(15, pw * 0.034) });
    else txt('Come back tomorrow for new tasks!', W / 2, y + rh * 0.4, fs, '#7a5a28', 'center', null, 800);
    y += rh + 12;
    txt('Achievements  ' + Object.keys(S.ach).length + '/' + ACH.length, W / 2, y, Math.min(20, pw * 0.045), '#e0801e', 'center', 'rgba(255,255,255,0.9)');
    y += 18;
    // list: claimable first, then next unfinished
    const list = ACH.filter(a => !S.ach[a.id]).sort((a, b) => (achReady(b) - achReady(a)) || (a.v() / a.n < b.v() / b.n ? 1 : -1)).slice(0, Math.max(1, Math.floor((py + ph - y - 10) / (rh * 0.8 + 4))));
    for (const a of list) {
      const ok = achReady(a), ah = rh * 0.8;
      g.fillStyle = 'rgba(0,0,0,0.06)'; rr(px + 12, y, pw - 24, ah, 10); g.fill();
      txt(a.txt, px + 24, y + ah / 2, fs * 0.95, '#4a3008', 'left', null, 800);
      const cbw = Math.min(110, pw * 0.24);
      if (ok) button('ach_' + a.id, px + pw - 24 - cbw, y + ah * 0.12, cbw, ah * 0.76, '', { color: ['#ffe36a', '#ffb020'], draw: (x, yy) => { boltIcon(x - cbw * 0.2, yy, ah * 0.2); txt('+1', x + cbw * 0.12, yy + 1, ah * 0.32, '#fff', 'center', 'rgba(100,50,0,0.9)'); } });
      else txt(fmt(Math.min(a.v(), a.n)) + '/' + fmt(a.n), px + pw - 24 - cbw / 2, y + ah / 2, fs * 0.9, '#9a7a48', 'center', null, 800);
      y += ah + 4;
    }
  }
  // gold nugget event: a sparkling nugget pops up on a random floor; tap it for a bonus
  let gold = null, goldT = 40;
  function updateGold(dt) {
    if (gold) { gold.life -= dt; if (gold.life <= 0) gold = null; return; }
    goldT -= dt; if (goldT > 0 || welcome || screen) return;
    goldT = rnd(45, 90) / (1 + 0.25 * bsLv('nose')); const i = Math.floor(Math.random() * S.floors.length);
    gold = { i, fx: rnd(0.08, 0.3), life: 12 };
  }
  function drawGold() {
    if (!gold) return;
    const y = floorY(gold.i) + lay.fh * 0.5, x = lay.cx + lay.colW * gold.fx;
    if (y < lay.top || y > H - lay.bottom) return;
    const pulse = 1 + Math.sin(t * 8) * 0.1, a = Math.min(1, gold.life);
    g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(pulse, pulse);
    g.fillStyle = 'rgba(255,230,120,0.35)'; g.beginPath(); g.arc(0, 0, 26, 0, TAU); g.fill();
    g.fillStyle = rg(-3, -3, 16, '#fffbd0', '#f2b01a'); g.strokeStyle = '#8a5208'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-14, 4); g.lineTo(-8, -10); g.lineTo(6, -12); g.lineTo(15, 0); g.lineTo(8, 11); g.lineTo(-8, 10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.save(); g.rotate(t * 3); for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.fillRect(-1, -22, 2, 7); } g.restore();
    g.restore();
    buttons.push({ id: 'gold', x: x - 30, y: y - 30, w: 60, h: 60 });
  }
  function catchGold() {
    if (!gold) return;
    const y = floorY(gold.i) + lay.fh * 0.5, x = lay.cx + lay.colW * gold.fx;
    const gain = Math.max(100, rawRate() * 30) * (1 + 0.25 * bsLv('nose')) * (boostOn() ? 2 : 1);
    S.coins += gain; S.total += gain; S.pEarn += gain; S.golds++; gold = null;
    for (let k = 0; k < 24; k++) part(x, y + scroll, { col: ['#ffe14a', '#fff', '#ffb020'][k % 3], sp: 220, size: rnd(3, 6), star: k % 3 === 0, world: true });
    floatTxt(x, y + scroll - 10, 'Gold! +' + fmt(gain), '#ffe14a'); Sound.big(); S.save();
  }

  function drawBoltShop() {
    g.fillStyle = 'rgba(10,8,20,0.78)'; g.fillRect(0, 0, W, H);
    buttons = buttons.filter(b => !b.tap && (b.y >= H - lay.bottom || b.y + b.h <= lay.top));
    const pw = Math.min(W - 16, 540), px = (W - pw) / 2, py = lay.top + 8, ph = H - lay.top - lay.bottom - 16;
    g.fillStyle = 'rgba(255,250,235,0.97)'; rr(px, py, pw, ph, 20); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 3; g.stroke();
    txt('Bolt workshop', W / 2, py + 26, Math.min(24, pw * 0.055), '#e0801e', 'center', 'rgba(255,255,255,0.9)');
    button('bs_close', px + pw - 44, py + 8, 36, 36, '✕', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 18 });
    const fs = Math.min(14, pw * 0.033);
    boltIcon(px + 30, py + 54, 9); txt(boltsFree() + ' free bolts  •  all ' + (S.bolts || 0) + ' bolts give +' + Math.round((S.bolts || 0) * BOLT_BONUS * 100) + '% income', px + 46, py + 54, fs, '#7a5a28', 'left', null, 800);
    const top = py + 74, rh = Math.min(64, (ph - 108) / BSHOP.length);
    BSHOP.forEach((it, i) => {
      const y = top + i * rh, lv = bsLv(it.id), c = lv < it.max ? bsCost(it) : 0, ok = lv < it.max && boltsFree() >= c;
      g.fillStyle = i % 2 ? 'rgba(0,0,0,0.05)' : 'rgba(255,220,150,0.25)'; rr(px + 10, y + 2, pw - 20, rh - 4, 12); g.fill();
      txt(it.name, px + 22, y + rh * 0.3, Math.min(17, pw * 0.04), '#4a3008', 'left', null, 900);
      const bw0 = Math.min(100, pw * 0.22); g.save(); g.beginPath(); g.rect(px + 14, y, pw - bw0 - 46, rh); g.clip();
      txt(it.d.replace('{v}', it.v(lv)) + (lv < it.max ? ' → ' + it.v(lv + 1) : ''), px + 22, y + rh * 0.56, fs * 0.9, '#7a5a28', 'left', null, 700); g.restore();
      for (let k = 0; k < it.max; k++) { g.fillStyle = k < lv ? '#ffb020' : 'rgba(0,0,0,0.15)'; rr(px + 22 + k * 14, y + rh * 0.74, 11, 5, 2.5); g.fill(); }
      const bw = Math.min(100, pw * 0.22);
      if (lv >= it.max) txt('MAX', px + pw - 20 - bw / 2, y + rh / 2, 16, '#3fa02a', 'center', null);
      else button('bs_' + it.id, px + pw - 20 - bw, y + rh * 0.18, bw, rh * 0.64, '', { color: ok ? ['#ffe36a', '#ffb020'] : ['#d0d0d0', '#a0a0a0'], stroke: ok ? '#8a5208' : '#666', draw: (x, yy) => { boltIcon(x - bw * 0.2, yy, rh * 0.12); txt(String(c), x + bw * 0.12, yy + 1, rh * 0.28, '#fff', 'center', 'rgba(80,40,0,0.85)', 900); } });
    });
    txt('Get bolts: fly to new planets 🚀 and finish achievements', W / 2, py + ph - 16, fs * 0.9, '#7a5a28', 'center', null, 700);
  }
  // ---------- Robots screen ----------
  let screen = null, rbSel = 0, reveal = null;
  const crateCost = () => Math.max(250, rawRate() * 240) * (1 - 0.1 * bsLv('luck'));
  function drawRobots() {
    g.fillStyle = 'rgba(10,8,20,0.75)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 16, 600), px = (W - pw) / 2, py = lay.top + 8, ph = H - lay.top - lay.bottom - 16;
    g.fillStyle = 'rgba(255,250,235,0.97)'; rr(px, py, pw, ph, 20); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 3; g.stroke();
    buttons = buttons.filter(b => !b.tap && (b.y >= H - lay.bottom || b.y + b.h <= lay.top));
    txt('My Robots', W / 2, py + 26, Math.min(26, pw * 0.06), '#e0801e', 'center', 'rgba(255,255,255,0.9)');
    // grid: 6 zones x 4
    const cols = 4, cs = Math.min((pw - 30) / cols - 8, (ph * 0.56) / 6 - 6), gw = cols * (cs + 8) - 8, gx = W / 2 - gw / 2 + 40 * 0, gy = py + 50;
    const lblW = 0;
    for (let z = 0; z < 6; z++) for (let k = 0; k < 4; k++) {
      const r = ROBOTS[z * 4 + k], x = gx + k * (cs + 8), y = gy + z * (cs + 6), lv = rbLv(r.id);
      g.fillStyle = lv ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.12)'; rr(x, y, cs, cs, 10); g.fill();
      g.strokeStyle = rbSel === r.id ? '#ff7a1a' : RARITY[r.rar].col; g.lineWidth = rbSel === r.id ? 4 : 3; g.stroke();
      g.save(); g.translate(x + cs / 2, y + cs * 0.56); g.scale(cs / 120, cs / 120);
      if (!lv) { g.globalAlpha = 0.25; g.filter = 'brightness(0)'; }
      drawRobot(r.zone, false, t + r.id, r.id * 0.37, 1, r); g.restore(); g.filter = 'none'; g.globalAlpha = 1;
      if (lv) for (let j = 0; j < lv; j++) { g.fillStyle = '#ffc83a'; g.strokeStyle = '#8a5208'; g.lineWidth = 1; g.beginPath(); g.arc(x + cs * 0.14 + j * cs * 0.13, y + cs * 0.12, Math.max(2.5, cs * 0.045), 0, TAU); g.fill(); g.stroke(); }
      buttons.push({ id: 'rb_' + r.id, x, y, w: cs, h: cs });
    }
    // detail
    const r = ROBOTS[rbSel], lv = rbLv(r.id), dy = gy + 6 * (cs + 6) + 4;
    const fs = Math.min(18, pw * 0.042);
    txt((lv ? r.name : '???') + '  •  ' + RARITY[r.rar].n, W / 2, dy + 10, fs, RARITY[r.rar].col, 'center', 'rgba(40,30,10,0.9)');
    txt(lv ? (ZONES[r.zone].name + ' income +' + Math.round(rbBonus(r.id) * 100) + '%  (Lv ' + lv + '/' + RB_MAX + ')') : ('Find it in a crate! Boosts ' + ZONES[r.zone].name), W / 2, dy + 10 + fs * 1.3, fs * 0.8, '#7a5a28', 'center', null, 800);
    const bw = Math.min(pw * 0.44, 230), bh = Math.min(48, ph * 0.09), by = py + ph - bh - 14;
    const c = crateCost(), ok = S.coins >= c;
    button('crate', W / 2 - bw - 6, by, bw, bh, '', { color: ok ? ['#9de07a', '#3fa02a'] : ['#b8b8b8', '#888'], stroke: ok ? '#1f5f18' : '#555', draw: (x, yy) => { txt('📦 Crate', x - bw * 0.16, yy, bh * 0.34, '#fff', 'center', 'rgba(0,0,0,0.6)'); coinIcon(x + bw * 0.14, yy, bh * 0.16); txt(fmt(c), x + bw * 0.31, yy + 1, bh * 0.3, '#fff', 'center', 'rgba(0,0,0,0.6)', 800); } });
    adButton('ad_crate', 'free_crate', W / 2 + 6, by, bw, bh, '▶ Free crate', Math.min(bh * 0.36, 18));
    button('rb_close', px + pw - 44, py + 8, 36, 36, '✕', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 18 });
  }
  function openCrate() {
    const maxZ = Math.min(5, zoneOf(S.floors.length - 1) + (S.floors.length % 5 === 0 ? 0 : 0));
    let roll = Math.random() * 100, rar = 0;
    for (let k = 3; k >= 0; k--) { const acc = RARITY.slice(k).reduce((a, r) => a + r.w, 0); if (roll < acc && k > 0 && roll < RARITY.slice(k).reduce((a, r) => a + r.w, 0)) { } }
    const w = RARITY.map(r => r.w), tot = w.reduce((a, b) => a + b, 0); let x = Math.random() * tot; rar = 0; while (x >= w[rar]) { x -= w[rar]; rar++; }
    const z = Math.floor(Math.random() * (maxZ + 1));
    const r = ROBOTS[z * 4 + rar], lv = rbLv(r.id);
    let refund = 0;
    if (lv >= RB_MAX) { refund = crateCost() * 0.3; S.coins += refund; }
    else S.robots[r.id] = lv + 1;
    S.crates++; S.save();
    reveal = { r, isNew: lv === 0, lv: Math.min(RB_MAX, lv + 1), refund, t: 0 };
    rbSel = r.id; Sound.big(); Platform.happytime();
  }
  function drawReveal() {
    reveal.t += 1 / 60;
    g.fillStyle = 'rgba(10,8,20,0.8)'; g.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.44, k = reveal.t;
    const r = reveal.r, rc = RARITY[r.rar].col;
    if (k < 0.9) { // crate shakes
      g.save(); g.translate(cx + Math.sin(k * 60) * 6 * k, cy); g.rotate(Math.sin(k * 50) * 0.08 * k);
      g.fillStyle = lgV(-50, 50, ['#d8a060', '#9a6030']); g.strokeStyle = '#4a2a0a'; g.lineWidth = 4; rr(-60, -50, 120, 100, 10); g.fill(); g.stroke();
      g.strokeStyle = '#ffd24a'; g.lineWidth = 6; g.beginPath(); g.moveTo(-60, -10); g.lineTo(60, -10); g.moveTo(0, -50); g.lineTo(0, 50); g.stroke();
      boltIcon(0, 22, 14); g.restore();
      if (Math.random() < 0.3) part(cx + rnd(-50, 50), cy + rnd(-40, 40), { col: rc, sp: 100, size: 3, life: 0.5 });
      return;
    }
    if (!reveal.boom) { reveal.boom = true; for (let i = 0; i < 40; i++) part(cx, cy, { col: [rc, '#ffe14a', '#fff'][i % 3], sp: 300, size: rnd(3, 6), star: i % 3 === 0, life: 1 }); Sound.big(); }
    // rays
    g.save(); g.translate(cx, cy); g.rotate(k * 0.5); g.fillStyle = rc; g.globalAlpha = 0.25;
    for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(-20, -220); g.lineTo(20, -220); g.closePath(); g.fill(); } g.restore(); g.globalAlpha = 1;
    const sc = Math.min(1.8, (k - 0.9) * 6) * Math.min(W, H) / 380;
    g.save(); g.translate(cx, cy); g.scale(sc, sc); drawRobot(r.zone, false, t, 0.3, 1, r); g.restore();
    txt(reveal.isNew ? 'New robot!' : reveal.refund ? 'Max level! +' + fmt(reveal.refund) : 'Level up! Lv ' + reveal.lv, cx, H * 0.18, Math.min(34, W * 0.08), '#fff6c0', 'center', 'rgba(60,30,0,0.9)');
    txt(r.name, cx, H * 0.66, Math.min(30, W * 0.07), rc, 'center', 'rgba(20,10,30,0.9)');
    txt(RARITY[r.rar].n + ' • ' + ZONES[r.zone].name + ' +' + Math.round(rbBonus(r.id) * 100) + '%', cx, H * 0.72, Math.min(18, W * 0.045), '#fff', 'center', 'rgba(20,10,30,0.9)', 800);
    if (k > 1.3) button('reveal_ok', cx - 90, H * 0.8, 180, 54, 'Yay!', { color: ['#9de07a', '#3fa02a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)', fs: 24 });
  }

  function drawPlanet() {
    g.fillStyle = 'rgba(10,8,30,0.82)'; g.fillRect(0, 0, W, H);
    buttons = [];
    const pw = Math.min(W * 0.9, 440), ph = Math.min(H * 0.7, 420), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,235,0.97)'; rr(px, py, pw, ph, 22); g.fill(); g.strokeStyle = '#6a1050'; g.lineWidth = 4; g.stroke();
    const next = planetOf((S.planet || 0) + 1), nb = boltsFor(S.pEarn);
    txt('Fly to ' + next.name + '!', W / 2, py + ph * 0.1, Math.min(30, pw * 0.075), '#c04aa0', 'center', 'rgba(255,255,255,0.9)');
    // planet picture
    const r = Math.min(pw, ph) * 0.15, cx_ = W / 2, cy_ = py + ph * 0.32;
    g.fillStyle = rg(cx_, cy_, r, next.sky[1], next.grass[1]); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3; g.beginPath(); g.arc(cx_, cy_, r, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 4; g.beginPath(); g.ellipse(cx_, cy_, r * 1.5, r * 0.35, -0.3, 0, TAU); g.stroke();
    const fs = Math.min(16, pw * 0.04);
    const lines = ['Your mine starts again on a new planet.', 'Robots come with you!', 'You get ' + nb + ' bolt' + (nb === 1 ? '' : 's') + ': +' + Math.round(nb * BOLT_BONUS * 100) + '% income forever', '(now: +' + Math.round((S.bolts || 0) * BOLT_BONUS * 100) + '%) and a free robot crate.'];
    lines.forEach((l, i) => txt(l, W / 2, py + ph * 0.55 + i * fs * 1.45, fs, i === 2 ? '#a86a08' : '#7a5a28', 'center', null, 800));
    const bw = pw * 0.4, bh = 50;
    button('planet_no', W / 2 - bw - 8, py + ph - bh - 20, bw, bh, 'Not yet', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 20 });
    button('planet_go', W / 2 + 8, py + ph - bh - 20, bw, bh, '🚀 Fly!', { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: 22 });
  }
  function prestige() {
    if (!canPrestige()) return;
    const nb = boltsFor(S.pEarn);
    S.bolts = (S.bolts || 0) + nb; S.planet = (S.planet || 0) + 1; S.pEarn = 0;
    S.floors = [1]; S.coins = 100 * S.bolts * (1 + 2 * bsLv('fuel')); S.save();
    scroll = 0; screen = null;
    for (let i = 0; i < 50; i++) part(W / 2 + rnd(-60, 60), H * 0.4, { col: ['#ff6a4a', '#ffe14a', '#fff', '#c07aff'][i % 4], sp: 320, size: rnd(3, 7), star: i % 3 === 0, life: 1.2 });
    toastMsg('Welcome to ' + planetOf(S.planet).name + '! +' + nb + ' bolts');
    Sound.big(); Platform.happytime();
    setTimeout(() => openCrate(), 600);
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
    S.coins -= cost; S.floors[i] += n; S.ups += n; Sound.up();
    const y = floorY(i) + lay.fh * 0.5 + scroll;
    for (let k = 0; k < 10; k++) part(lay.cx + lay.colW * 0.3, y, { col: ['#ffe14a', '#9de07a', '#fff'][k % 3], sp: 160, size: 3, star: k % 3 === 0, world: true });
    if (msMul(S.floors[i]) > before) { floatTxt(W / 2, y, 'Speed x2!', '#ffe14a'); Sound.big(); Platform.happytime(); }
    S.save();
  }
  function unlock() {
    const i = S.floors.length; if (i >= NFLOORS) return;
    const c = unlockCost(i); if (S.coins < c) { Sound.deny(); toastMsg('Need ' + fmt(c) + ' coins'); return; }
    S.coins -= c; S.floors.push(1); S.unl++; Sound.big(); Platform.happytime();
    const y = floorY(i) + lay.fh * 0.5 + scroll;
    for (let k = 0; k < 30; k++) part(W / 2 + rnd(-80, 80), y, { col: [ORES[i][1], '#ffe14a', '#fff'][k % 3], sp: 220, size: rnd(3, 6), star: k % 4 === 0, world: true });
    floatTxt(W / 2, y - 20, i % 5 === 0 ? ZONES[zoneOf(i)].name + '!' : ORES[i][0] + '!', '#ffe14a');
    S.save();
  }
  function tapFloor(i, px, py) {
    const gain = Math.max(1, floorIncome(i) * 1.5) * (1 + bsLv('tap')) * (boostOn() ? 2 : 1);
    S.coins += gain; S.total += gain; S.pEarn += gain; S.taps++;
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
    if (reveal) { if (b && b.id === 'reveal_ok') onButton('reveal_ok', p); return; }
    if (screen === 'planet' && b && !b.id.startsWith('planet')) return;
    if ((screen === 'tasks' || screen === 'bshop') && b && b.tap) return;
    if (b) onButton(b.id, p);
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); scroll = clamp(scroll + e.deltaY, 0, maxScroll); }, { passive: false });
  function onButton(id, p) {
    if (id.startsWith('tap_')) { if (p.y > lay.top && p.y < H - lay.bottom) tapFloor(+id.slice(4), p.x, p.y); return; }
    Sound.click();
    if (id === 'gfx') { const L = ['auto', 'low', 'med', 'high']; window.Mine3D.setQ(L[(L.indexOf(window.Mine3D.gfx) + 1) % 4]); return; }
    if (id === 'mute') { // cycle: all on -> music off -> all off -> all on
      if (!Sound.muted && Sound.musicOn) { Sound.musicOn = false; toastMsg('Music off'); }
      else if (!Sound.muted) { Sound.toggle(); toastMsg('Sound off'); }
      else { Sound.toggle(); Sound.musicOn = true; toastMsg('Sound + music on'); }
      store.set('music', Sound.musicOn); return; }
    if (id.startsWith('up_')) { upgrade(+id.slice(3)); return; }
    if (id === 'unlock') { unlock(); return; }
    if (id === 'robots') { screen = screen === 'robots' ? null : 'robots'; return; }
    if (id === 'rb_close') { screen = null; return; }
    if (id.startsWith('rb_')) { rbSel = +id.slice(3); return; }
    if (id === 'crate') { const c = crateCost(); if (S.coins < c) { Sound.deny(); toastMsg('Need ' + fmt(c) + ' coins'); return; } S.coins -= c; openCrate(); return; }
    if (id === 'ad_crate') { Ads.rewarded('free_crate').then(ok => { if (ok) openCrate(); }); return; }
    if (id === 'reveal_ok') { reveal = null; return; }
    if (id === 'planet') { screen = 'planet'; return; }
    if (id === 'tasks') { screen = screen === 'tasks' ? null : 'tasks'; return; }
    if (id === 'tk_close') { screen = null; return; }
    if (id === 'bshop') { screen = screen === 'bshop' ? null : 'bshop'; return; }
    if (id === 'bs_close') { screen = null; return; }
    if (id.startsWith('bs_')) { const it = BSHOP.find(q => q.id === id.slice(3)); if (!it || bsLv(it.id) >= it.max) return; const c = bsCost(it); if (boltsFree() < c) { Sound.deny(); toastMsg('Need ' + c + ' free bolts'); return; } S.bspent = (S.bspent || 0) + c; S.bs[it.id] = bsLv(it.id) + 1; S.save(); Sound.big(); toastMsg(it.name + '!'); return; }
    if (id === 'gold') { catchGold(); return; }
    if (id === 'tk_bonus') { ensureTasks(); if (!S.tasks.bonus && S.tasks.list.every(tk => tk.done)) { S.tasks.bonus = true; S.save(); openCrate(); } else Sound.deny(); return; }
    if (id.startsWith('tk_')) { ensureTasks(); const tk = S.tasks.list[+id.slice(3)]; if (tk && !tk.done && taskProg(tk) >= TASK_POOL[tk.k][1]) { tk.done = true; const a = taskReward(); S.coins += a; S.save(); Sound.big(); toastMsg('+' + fmt(a) + ' coins!'); } else Sound.deny(); return; }
    if (id.startsWith('ach_')) { const a = ACH.find(a => a.id === id.slice(4)); if (a && achReady(a)) { S.ach[a.id] = 1; S.bolts = (S.bolts || 0) + 1; S.save(); Sound.big(); Platform.happytime(); toastMsg('+1 bolt: +5% income forever!'); } return; }
    if (id === 'planet_no') { screen = null; return; }
    if (id === 'planet_go') { prestige(); return; }
    if (id === 'buymode') { S.buyMode = S.buyMode === 1 ? 10 : S.buyMode === 10 ? 0 : 1; S.save(); return; }
    if (id === 'daily') { if (!daily.claimed) { const a = Math.max(100, rawRate() * 300); daily.claimed = true; daily.amount = a; S.coins += a; store.set('daily', daily); S.save(); Sound.big(); toastMsg('Daily gift +' + fmt(a)); } return; }
    if (id === 'ad_daily') { Ads.rewarded('daily_x2').then(ok => { if (ok) { const a = daily.amount || Math.max(100, rawRate() * 300); daily.doubled = true; S.coins += a; store.set('daily', daily); S.save(); Sound.big(); toastMsg('Bonus +' + fmt(a)); } }); return; }
    if (id === 'ad_free') { Ads.rewarded('free_coins').then(ok => { if (ok) { const a = freeAmount(); S.coins += a; S.save(); Sound.big(); toastMsg('+' + fmt(a) + ' coins!'); } }); return; }
    if (id === 'ad_boost') { Ads.rewarded('boost_x2').then(ok => { if (ok) { S.boostUntil = Math.max(Date.now(), S.boostUntil) + (3 + bsLv('oil')) * 60000; S.save(); Sound.big(); toastMsg('Robots work twice as fast!'); } }); return; }
    if (id === 'ad_offline') { if (welcome && !welcome.doubled) Ads.rewarded('offline_x2').then(ok => { if (ok && welcome) { welcome.doubled = true; Sound.big(); } }); return; }
    if (id === 'welcome_ok') { if (welcome) { const a = welcome.earn * (welcome.doubled ? 2 : 1); S.coins += a; S.total += a; S.pEarn += a; welcome = null; S.save(); Sound.coin(); toastMsg('+' + fmt(a) + ' coins'); } return; }
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) S.save(); else { // came back: offline earnings for long absences
    const away = Math.min(offCap(), Math.max(0, (Date.now() - S.lastSeen) / 1000));
    if (away > 60 && !welcome) { const earn = rawRate() * away * offShare(); if (earn > 0) welcome = { away, earn, doubled: false }; }
  } });
  window.addEventListener('beforeunload', () => S.save());

  // ---------- Loop ----------
  let lastT = performance.now(), saveT = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; t += dt;
    updateGold(dt);
    Sound.music(!COVER && !Platform.adMute);
    if (!welcome && !Platform.adMute) { const r = rate(); S.coins += r * dt; S.total += r * dt; S.pEarn += r * dt; }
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
  window.__db = { S, daily, Ads, ACH, ensureTasks, anyClaim, spawnGold: (i) => { gold = { i, fx: 0.2, life: 12 }; }, catchGold, ROBOTS, canPrestige, boltsFor, prestige, zoneMul, openCrate, get reveal() { return reveal; }, get screen() { return screen; }, press: (id) => onButton(id, { x: W / 2, y: H / 2 }), get buttons() { return buttons.map(b => b.id); }, rate, rawRate, upCost, unlockCost, floorRate, fmt, get welcome() { return welcome; }, setWelcome: (w) => { welcome = w; }, tap: (i) => tapFloor(i, W / 2, H / 2), get scroll() { return scroll; }, BSHOP, bsLv, boltsFree, crateCost, setScroll: (s) => { scroll = s; } };
})();
