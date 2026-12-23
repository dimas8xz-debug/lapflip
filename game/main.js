// LAPFLIP — every lap, the circuit flips mirror-image, and your ghost from the
// last lap races beside you; pass your ghost to steal its boost.
// Pseudo-3D kart racer: 8-kart grid, items, drift boost, 12 procedural
// circuits + daily + Grand Prix. Offline, canvas only, Android touch + PC keys.
import { CIRCUITS, SEG_LEN, ROAD_W, buildTrack, dailySeed, mulberry32 } from './track.js';
import { KART_COLORS, makeKart, makeRoadside, makeItemBox } from './sprites.js';
import { AudioEngine } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new AudioEngine();

let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(1.5, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const CAM_H = 1150, CAM_DEPTH = 0.84, PLAYER_Z = CAM_H * CAM_DEPTH;
const DRAW_DIST = 130;
const MAX_SPEED = 12500, BOOST_SPEED = 16800;
const ACCEL = 5600, BRAKE = 9500, DECEL = 2400, OFFROAD_LIMIT = 4300;
const TOTAL_LAPS = 3;
const ITEMS = [
  { id: 'pepper', name: 'PEPPER TURBO', icon: '🌶', color: '#e63946' },
  { id: 'aegis', name: 'BUBBLE AEGIS', icon: '🫧', color: '#4cc9f0' },
  { id: 'slick', name: 'GREASE SLICK', icon: '🛢', color: '#343a40' },
];
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
const fmtTime = (t) => {
  if (!isFinite(t) || t == null) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
};

// ---------------- state ----------------
const G = {
  screen: 'menu', // menu | help | countdown | race | pause | results
  circuitIdx: 0, mode: 'single', // single | gp | daily
  gpRace: 0, gpPoints: new Array(8).fill(0), gpCircuits: [],
  track: null, theme: null, sprites: {}, kartImgs: [], ghostImg: null, itemBoxImg: null,
  racers: [], player: null, flip: 1, raceTime: 0, countdown: 0, lastCount: 4,
  banner: null, flash: 0, shake: 0, particles: [], slicks: [],
  ghostRec: [], ghostPlay: null, ghostStolen: false, ghostDelta: null,
  itemHeld: null, itemRoulette: 0, itemShown: 0,
  skyOff: 0, hillOff: 0, cloudOff: 0, menuT: 0,
  results: null, finishTimer: 0, touchMode: false, shot: null,
  best: JSON.parse(localStorage.getItem('lapflip-best') || '{}'),
};
const keys = {};
const pointers = new Map(); // pointerId -> {x,y,btn}
let mouse = { x: -1, y: -1 };
let clickQueue = [];

// ---------------- race setup ----------------
function prepareSprites(theme) {
  G.sprites = {};
  for (const kind of [theme.sprite, 'sign', 'chevron']) {
    G.sprites[kind] = [0, 1, 2].map((v) => makeRoadside(kind, v));
  }
  G.kartImgs = KART_COLORS.map((k) => makeKart(k.body, k.accent, k.helmet));
  G.ghostImg = makeKart('#78f0ff', '#ffffff', '#aaf5ff', true);
  G.itemBoxImg = makeItemBox();
}

function startRace(circuitIdx, mode, seedOverride = null) {
  G.circuitIdx = circuitIdx;
  G.mode = mode;
  const circuit = CIRCUITS[circuitIdx];
  G.theme = circuit;
  const seed = seedOverride ?? circuit.seed;
  G.track = buildTrack(seed, circuit);
  prepareSprites(circuit);
  const rng = mulberry32(seed * 7 + 13);
  G.racers = KART_COLORS.map((k, i) => ({
    idx: i, name: k.name, isPlayer: i === 0,
    dist: 0, x: 0, speed: 0, lap: 1, finished: false, finishTime: null,
    skill: i === 0 ? 1 : 0.865 + rng() * 0.095,
    laneTarget: 0, laneTimer: rng() * 3, wobble: rng() * Math.PI * 2,
    boost: 0, spin: 0, shield: 0, tilt: 0,
  }));
  // Grid: 2 per row, player starts 6th — overtaking from the first corner.
  const gridOrder = [1, 2, 3, 4, 5, 0, 6, 7];
  gridOrder.forEach((racerIdx, slot) => {
    const r = G.racers[racerIdx];
    const row = Math.floor(slot / 2);
    r.dist = -420 - row * 560;
    r.x = (slot % 2 === 0 ? -0.42 : 0.42);
    r.laneTarget = r.x;
  });
  G.player = G.racers[0];
  Object.assign(G.player, { steerVis: 0, drift: 0, driftDir: 0, driftCharge: 0, offroad: false, lapStart: 0, lapTimes: [], padCooldown: 0 });
  G.flip = 1;
  G.raceTime = 0;
  G.countdown = 3.6; G.lastCount = 4;
  G.banner = null; G.flash = 0; G.shake = 0;
  G.particles = []; G.slicks = [];
  G.ghostRec = []; G.ghostPlay = null; G.ghostStolen = false; G.ghostDelta = null;
  G.ghost = null; G.ghostPrevDelta = null;
  G.itemHeld = null; G.itemRoulette = 0;
  G.results = null; G.finishTimer = 0;
  G.screen = 'countdown';
  statusEl.textContent = `Race starting on ${circuit.name}. Lap 1 of ${TOTAL_LAPS}.`;
}

function startGP() {
  G.gpPoints = new Array(8).fill(0);
  G.gpRace = 0;
  const start = G.circuitIdx;
  G.gpCircuits = [0, 1, 2, 3].map((i) => (start + i * 3) % CIRCUITS.length);
  startRace(G.gpCircuits[0], 'gp');
}

function banner(text, sub = '', dur = 2.2, color = '#ffffff') {
  G.banner = { text, sub, until: performance.now() / 1000 + dur, born: performance.now() / 1000, color };
}

// ---------------- input ----------------
window.addEventListener('keydown', (e) => {
  audio.ensure();
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'm') { audio.setMuted(!audio.muted); }
  if (G.screen === 'race' || G.screen === 'countdown') {
    if (k === 'escape' || k === 'p') { G.screen = 'pause'; audio.engine(0, false); }
    if (k === 'r') restartRace();
    if (k === ' ' || k === 'e' || k === 'enter') useItem();
  } else if (G.screen === 'pause') {
    if (k === 'escape' || k === 'p') G.screen = 'race';
    if (k === 'r') restartRace();
  } else if (G.screen === 'help') {
    if (k === 'escape' || k === 'enter') G.screen = 'menu';
  } else if (G.screen === 'menu') {
    if (k === 'enter') startRace(G.circuitIdx, 'single');
    if (k === 'arrowright') G.circuitIdx = (G.circuitIdx + 1) % CIRCUITS.length;
    if (k === 'arrowleft') G.circuitIdx = (G.circuitIdx + CIRCUITS.length - 1) % CIRCUITS.length;
  }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function restartRace() {
  if (G.mode === 'daily') startRace(G.circuitIdx, 'daily', dailySeed());
  else startRace(G.circuitIdx, G.mode);
}

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  if (e.pointerType === 'touch') G.touchMode = true;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  clickQueue.push({ x: e.clientX, y: e.clientY });
});
canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
const endPointer = (e) => pointers.delete(e.pointerId);
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function touchButtons() {
  const s = Math.min(W, H);
  const b = s * 0.115;
  return [
    { id: 'left', x: b * 0.75, y: H - b * 0.85, r: b * 0.62, label: '◀' },
    { id: 'right', x: b * 2.15, y: H - b * 0.85, r: b * 0.62, label: '▶' },
    { id: 'drift', x: b * 1.45, y: H - b * 2.25, r: b * 0.55, label: 'DRIFT' },
    { id: 'item', x: W - b * 2.3, y: H - b * 2.25, r: b * 0.55, label: 'ITEM' },
    { id: 'brake', x: W - b * 2.15, y: H - b * 0.85, r: b * 0.62, label: '▼' },
    { id: 'gas', x: W - b * 0.75, y: H - b * 0.85, r: b * 0.68, label: '▲' },
  ];
}
function touchHeld(id) {
  for (const p of pointers.values()) {
    for (const b of touchButtons()) {
      if (b.id === id && Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.25) return true;
    }
  }
  return false;
}
let itemTouchWas = false;

function inputState() {
  const left = keys['arrowleft'] || keys['a'] || touchHeld('left');
  const right = keys['arrowright'] || keys['d'] || touchHeld('right');
  const gas = keys['arrowup'] || keys['w'] || touchHeld('gas');
  const brake = keys['arrowdown'] || keys['s'] || touchHeld('brake');
  const drift = keys['shift'] || keys['x'] || touchHeld('drift');
  const itemTouch = touchHeld('item');
  if (itemTouch && !itemTouchWas && G.screen === 'race') useItem();
  itemTouchWas = itemTouch;
  return { steer: (right ? 1 : 0) - (left ? 1 : 0), gas, brake, drift };
}

// ---------------- items ----------------
function giveItem() {
  if (G.itemHeld || G.itemRoulette > 0) return;
  G.itemRoulette = 0.85;
  audio.pickup();
}
function settleItem() {
  const pos = playerPosition();
  const r = Math.random();
  // Behind = better odds of a turbo, classic kart mercy rule.
  const turboP = pos <= 2 ? 0.3 : pos <= 5 ? 0.5 : 0.68;
  G.itemHeld = r < turboP ? ITEMS[0] : r < turboP + 0.3 ? ITEMS[1] : ITEMS[2];
}
function useItem() {
  if (G.screen !== 'race' || !G.itemHeld) return;
  const it = G.itemHeld;
  G.itemHeld = null;
  const p = G.player;
  if (it.id === 'pepper') { p.boost = Math.max(p.boost, 2.3); audio.boost(); burst(particleAnchor(), '#ffb703', 26, 320); }
  if (it.id === 'aegis') { p.shield = 9; audio.shield(); }
  if (it.id === 'slick') {
    G.slicks.push({ dist: p.dist - 500, x: p.x, owner: 0, born: G.raceTime });
    audio.tone(300, 0.25, 'triangle', 0.12, 140);
  }
}
function particleAnchor() {
  return { x: W / 2 + G.player.steerVis * 30, y: H - H * 0.16 };
}
function burst(at, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * speed;
    G.particles.push({
      x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      life: 0.5 + Math.random() * 0.7, maxLife: 1.2, color, size: 2 + Math.random() * 5, grav: 300,
    });
  }
  if (G.particles.length > 420) G.particles.splice(0, G.particles.length - 420);
}

function playerPosition() {
  return 1 + G.racers.filter((r) => !r.isPlayer && r.dist > G.player.dist).length;
}
function standings() {
  return [...G.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
}

// ---------------- simulation ----------------
function segmentAt(dist) {
  const N = G.track.count;
  const idx = ((Math.floor(dist / SEG_LEN) % N) + N) % N;
  return G.track.segments[idx];
}

function update(dt) {
  G.menuT += dt;
  if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 1.6);
  updateParticles(dt);
  if (G.screen === 'countdown') {
    G.countdown -= dt;
    const c = Math.ceil(G.countdown - 0.6);
    if (c !== G.lastCount && c >= 0 && c <= 3) { G.lastCount = c; audio.beep(c === 0); }
    const inp = inputState();
    // Revving: kart shudders if you hold gas.
    G.player.steerVis = inp.steer * 0.4;
    audio.engine(inp.gas ? 0.35 + Math.random() * 0.1 : 0.06, true);
    if (G.countdown <= 0.6) {
      G.screen = 'race';
      banner('GO!', 'Lap 2 flips the whole circuit ↺', 1.6, '#7bf1a8');
    }
    return;
  }
  if (G.screen !== 'race') { audio.engine(0, false); return; }

  G.raceTime += dt;
  const p = G.player;
  const trackLen = G.track.length;
  const inp = G.shot ? autopilot() : inputState();
  const playerSeg = segmentAt(p.dist + PLAYER_Z);
  const curveEff = playerSeg.curve * G.flip;
  const speedPct = p.speed / MAX_SPEED;

  // --- player physics ---
  const boosting = p.boost > 0;
  if (p.boost > 0) p.boost -= dt;
  if (p.shield > 0) p.shield -= dt;
  if (p.padCooldown > 0) p.padCooldown -= dt;
  const topSpeed = boosting ? BOOST_SPEED : MAX_SPEED;
  if (p.spin > 0) {
    p.spin -= dt;
    p.speed = Math.max(0, p.speed - 9000 * dt);
  } else {
    if (inp.gas || boosting) p.speed += ACCEL * dt * (boosting ? 1.5 : 1);
    else p.speed -= DECEL * dt;
    if (inp.brake) p.speed -= BRAKE * dt;
  }
  p.offroad = Math.abs(p.x) > 1.02;
  if (p.offroad && p.speed > OFFROAD_LIMIT && !boosting) {
    p.speed -= 6200 * dt;
    if (Math.random() < 0.7) spawnDust();
  }
  p.speed = clamp(p.speed, 0, topSpeed);

  // Steering + centrifugal push from the (possibly mirrored) curve.
  const dx = dt * 2.15 * clamp(speedPct * 1.6, 0.25, 1);
  const wasDrifting = p.drift > 0;
  if (p.spin <= 0) {
    p.x += dx * inp.steer * (p.drift > 0 ? 1.35 : 1);
    p.x -= dx * speedPct * curveEff * 0.31;
  }
  p.x = clamp(p.x, -2.4, 2.4);
  p.steerVis = lerp(p.steerVis, inp.steer, dt * 10);

  // Drift: hold drift + steer at speed, release for a mini-turbo.
  if (inp.drift && inp.steer !== 0 && p.speed > MAX_SPEED * 0.42 && p.spin <= 0) {
    if (p.drift === 0) p.driftDir = inp.steer;
    p.drift += dt;
    const lvl = p.drift > 1.5 ? 2 : p.drift > 0.7 ? 1 : 0;
    if (lvl > (p.driftLvl || 0)) { p.driftLvl = lvl; audio.driftCharge(lvl); }
    spawnDriftSparks(lvl);
    p.speed -= 500 * dt;
  } else {
    if (wasDrifting && p.drift > 0.7) {
      p.boost = Math.max(p.boost, p.drift > 1.5 ? 1.5 : 0.85);
      audio.boost();
      banner('DRIFT BOOST!', '', 0.9, '#4cc9f0');
    }
    p.drift = 0; p.driftLvl = 0;
  }

  const prevDist = p.dist;
  p.dist += p.speed * dt;

  // Item roulette.
  if (G.itemRoulette > 0) {
    G.itemRoulette -= dt;
    if (Math.random() < 0.5) audio.roulette();
    G.itemShown = Math.floor(Math.random() * 3);
    if (G.itemRoulette <= 0) settleItem();
  }
  // Item boxes + boost pads on the player's segment.
  if (playerSeg.items && !G.itemHeld && G.itemRoulette <= 0) {
    for (const lane of playerSeg.items) {
      if (Math.abs(p.x - lane * G.flip) < 0.36) { giveItem(); break; }
    }
  }
  if (playerSeg.pad && Math.abs(p.x) < 0.85 && p.padCooldown <= 0) {
    p.boost = Math.max(p.boost, 1.15);
    p.padCooldown = 2;
    audio.boost();
  }

  // --- lap / flip / ghost bookkeeping ---
  const lapBefore = Math.floor(Math.max(0, prevDist) / trackLen);
  const lapAfter = Math.floor(Math.max(0, p.dist) / trackLen);
  // Record this lap for next lap's ghost.
  const lapDist = p.dist - lapAfter * trackLen;
  const lapTime = G.raceTime - p.lapStart;
  if (p.dist > 0 && (!G.ghostRec.length || lapTime - G.ghostRec[G.ghostRec.length - 1].t > 0.08)) {
    G.ghostRec.push({ t: lapTime, d: lapDist, x: p.x });
  }
  if (lapAfter > lapBefore && lapAfter >= 1) {
    p.lapTimes.push(G.raceTime - p.lapStart);
    p.lapStart = G.raceTime;
    if (lapAfter >= TOTAL_LAPS) {
      finishRace();
    } else {
      // THE LAP FLIP.
      G.flip = lapAfter % 2 === 1 ? -1 : 1;
      G.ghostPlay = { samples: G.ghostRec, flip: -G.flip };
      G.ghostRec = [];
      G.ghostStolen = false;
      G.flash = 0.85;
      G.shake = 0.35;
      audio.flip();
      burst({ x: W / 2, y: H * 0.42 }, '#8be9fd', 60, 520);
      if (lapAfter === TOTAL_LAPS - 1) banner('FINAL LAP — FLIPPED BACK!', 'The circuit mirrors again ↺', 2.4, '#ffd166');
      else banner('↺ LAP FLIP!', 'The circuit just mirrored — chase your ghost!', 2.4, '#8be9fd');
      statusEl.textContent = `Lap ${lapAfter + 1} of ${TOTAL_LAPS}. The circuit flipped mirror-image.`;
    }
  }
  p.lap = clamp(lapAfter + 1, 1, TOTAL_LAPS);
  updateGhost(dt, lapDist, lapTime);

  // --- AI racers ---
  for (const r of G.racers) {
    if (r.isPlayer) continue;
    updateAI(r, dt);
  }
  // --- collisions player vs AI ---
  for (const r of G.racers) {
    if (r.isPlayer) continue;
    const dz = r.dist - p.dist;
    const rx = r.x * G.flip;
    if (Math.abs(dz) < 340 && Math.abs(rx - p.x) < 0.34) {
      if (p.shield > 0) {
        r.spin = Math.max(r.spin, 0.9);
        r.speed *= 0.45;
        audio.bump();
      } else if (dz > 0 && p.speed > r.speed) {
        p.speed = r.speed * 0.82;
        p.x += (p.x < rx ? -1 : 1) * 0.16;
        G.shake = Math.max(G.shake, 0.22);
        audio.bump();
        burst(particleAnchor(), '#ffd166', 14, 260);
      } else if (dz < 0 && r.speed > p.speed) {
        r.speed = p.speed * 0.9;
        r.x += (rx < p.x ? -1 : 1) * 0.1 / G.flip;
      }
    }
  }
  // --- slicks ---
  for (const s of G.slicks) {
    if (G.raceTime - s.born > 30) s.dead = true;
    for (const r of G.racers) {
      if (r.spin > 0 || r.finished) continue;
      if (s.owner === r.idx && G.raceTime - s.born < 1.2) continue;
      const rx = r.isPlayer ? r.x : r.x * G.flip;
      if (Math.abs(r.dist - s.dist) < 260 && Math.abs(rx - s.x) < 0.3) {
        if (r.shield > 0) { s.dead = true; if (r.isPlayer) banner('AEGIS BLOCKED IT!', '', 1.1, '#4cc9f0'); }
        else {
          r.spin = 1.15;
          r.speed *= 0.35;
          s.dead = true;
          if (r.isPlayer) { audio.spin(); banner('SLICKED!', '', 1.1, '#ff8fab'); }
        }
      }
    }
  }
  G.slicks = G.slicks.filter((s) => !s.dead);

  // Parallax follows the mirrored curve too.
  G.skyOff += curveEff * speedPct * dt * 26;
  G.hillOff += curveEff * speedPct * dt * 60;
  G.cloudOff += dt * 4;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 1.4);
  audio.engine(clamp(p.speed / BOOST_SPEED, 0, 1), true);
  if (boosting && Math.random() < 0.9) spawnFlames();
}

function updateAI(r, dt) {
  const trackLen = G.track.length;
  if (r.finished) { r.speed = Math.max(3000, r.speed - 2000 * dt); r.dist += r.speed * dt; return; }
  if (r.boost > 0) r.boost -= dt;
  if (r.shield > 0) r.shield -= dt;
  const seg = segmentAt(r.dist + PLAYER_Z);
  const curve = Math.abs(seg.curve);
  // Rubber-banding keeps the pack honest but beatable.
  const gap = r.dist - G.player.dist;
  let target = MAX_SPEED * r.skill;
  if (gap > 9000) target *= 0.93;
  else if (gap < -9000) target *= 1.045;
  target *= 1 - clamp((curve - 2.2) * 0.045, 0, 0.2); // brake for hard corners
  if (r.boost > 0) target = BOOST_SPEED * 0.96;
  if (r.spin > 0) { r.spin -= dt; target = 1200; }
  const rate = r.speed < target ? 4200 : 7000;
  r.speed += clamp(target - r.speed, -rate * dt, rate * dt);
  r.dist += r.speed * dt;
  // Lane wandering + mild curve avoidance; occasional item use.
  r.laneTimer -= dt;
  if (r.laneTimer <= 0) {
    r.laneTimer = 1.6 + Math.random() * 2.6;
    r.laneTarget = (Math.random() * 1.5 - 0.75) - seg.curve * 0.06;
    if (Math.random() < 0.16 && r.dist > 0) {
      const roll = Math.random();
      if (roll < 0.45) r.boost = 1.8;
      else if (roll < 0.7) r.shield = 8;
      else G.slicks.push({ dist: r.dist - 500, x: r.x * G.flip, owner: r.idx, born: G.raceTime });
    }
  }
  r.x += clamp(r.laneTarget - r.x, -dt * 0.85, dt * 0.85);
  r.x = clamp(r.x, -0.95, 0.95);
  r.tilt = clamp((r.laneTarget - r.x) * 1.4, -0.5, 0.5);
  r.lap = clamp(Math.floor(Math.max(0, r.dist) / trackLen) + 1, 1, TOTAL_LAPS);
  if (r.dist >= TOTAL_LAPS * trackLen && !r.finished) {
    r.finished = true;
    r.finishTime = G.raceTime;
  }
}

function updateGhost(dt, lapDist, lapTime) {
  G.ghostDelta = null;
  if (!G.ghostPlay || !G.ghostPlay.samples.length) return;
  const s = G.ghostPlay.samples;
  // Binary search the sample at this lap-time.
  let lo = 0, hi = s.length - 1;
  if (lapTime >= s[hi].t) { G.ghost = { d: s[hi].d, x: -s[hi].x, done: true }; }
  else {
    while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid].t < lapTime) lo = mid + 1; else hi = mid; }
    const b = s[lo], a = s[Math.max(0, lo - 1)];
    const t = b.t > a.t ? (lapTime - a.t) / (b.t - a.t) : 0;
    G.ghost = { d: lerp(a.d, b.d, t), x: -lerp(a.x, b.x, t), done: false };
  }
  const delta = G.ghost.d - lapDist;
  G.ghostDelta = delta;
  // Pass your ghost -> steal its boost.
  if (!G.ghostStolen && G.ghostPrevDelta != null && G.ghostPrevDelta > 60 && delta <= 60 && Math.abs(G.player.x - G.ghost.x) < 1.15) {
    G.ghostStolen = true;
    G.player.boost = Math.max(G.player.boost, 1.9);
    audio.ghostSteal(); audio.boost();
    banner('GHOST BOOST STOLEN!', 'You passed your last lap ↺', 1.7, '#8be9fd');
    burst(particleAnchor(), '#8be9fd', 34, 380);
  }
  G.ghostPrevDelta = delta;
}

function finishRace() {
  const p = G.player;
  p.finished = true;
  p.finishTime = G.raceTime;
  audio.fanfare();
  burst({ x: W / 2, y: H * 0.35 }, '#ffd166', 70, 560);
  burst({ x: W * 0.3, y: H * 0.3 }, '#ff8fab', 50, 480);
  burst({ x: W * 0.7, y: H * 0.3 }, '#4cc9f0', 50, 480);
  // Project unfinished AI times from remaining distance.
  const total = TOTAL_LAPS * G.track.length;
  const rows = standings().map((r, i) => ({
    racer: r, place: i + 1,
    time: r.finished ? r.finishTime : G.raceTime + (total - r.dist) / Math.max(4000, r.speed),
    projected: !r.finished,
  }));
  if (G.mode === 'gp') rows.forEach((row) => { G.gpPoints[row.racer.idx] += POINTS[row.place - 1]; });
  const key = G.theme.id;
  const prevBest = G.best[key];
  const isBest = !prevBest || G.raceTime < prevBest.total;
  if (isBest && G.mode !== 'daily') {
    G.best[key] = { total: G.raceTime, lap: Math.min(...p.lapTimes) };
    localStorage.setItem('lapflip-best', JSON.stringify(G.best));
  }
  G.results = { rows, playerPlace: rows.find((r) => r.racer.isPlayer).place, isBest };
  G.finishTimer = 1.4;
  statusEl.textContent = `Finished ${ordinal(G.results.playerPlace)} of 8 on ${G.theme.name}.`;
}

function spawnDust() {
  const a = particleAnchor();
  G.particles.push({ x: a.x + (Math.random() - 0.5) * W * 0.2, y: a.y + 30, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 80, life: 0.6, maxLife: 0.6, color: 'rgba(214,178,128,0.8)', size: 5 + Math.random() * 8, grav: -60 });
}
function spawnDriftSparks(lvl) {
  const a = particleAnchor();
  const colors = ['#e0e0e0', '#4cc9f0', '#ffd166'];
  for (let i = 0; i < 3; i++) {
    G.particles.push({
      x: a.x + (Math.random() < 0.5 ? -1 : 1) * W * 0.085, y: a.y + 34,
      vx: (Math.random() - 0.5) * 260 - G.player.steerVis * 160, vy: -30 - Math.random() * 90,
      life: 0.4, maxLife: 0.4, color: colors[lvl], size: 2.5 + Math.random() * 3.5, grav: 240,
    });
  }
}
function spawnFlames() {
  const a = particleAnchor();
  for (const side of [-1, 1]) {
    G.particles.push({
      x: a.x + side * W * 0.052, y: a.y + 30,
      vx: (Math.random() - 0.5) * 60, vy: 160 + Math.random() * 160,
      life: 0.28, maxLife: 0.28, color: Math.random() < 0.5 ? '#ff8500' : '#ffd166',
      size: 6 + Math.random() * 9, grav: -320,
    });
  }
}
function updateParticles(dt) {
  for (const pt of G.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += pt.grav * dt;
  }
  G.particles = G.particles.filter((pt) => pt.life > 0);
}

// Shot-mode autopilot: steady gas, steer to the racing line.
function autopilot() {
  const p = G.player;
  const seg = segmentAt(p.dist + PLAYER_Z * 2.2);
  const target = clamp(-seg.curve * G.flip * 0.14, -0.7, 0.7);
  const steer = clamp((target - p.x) * 2.4, -1, 1);
  return { steer, gas: true, brake: Math.abs(seg.curve) > 4.4 && p.speed > MAX_SPEED * 0.8, drift: false };
}

// ---------------- rendering ----------------
const ridgeCache = {};
function ridgePoints(seed, n = 28) {
  if (ridgeCache[seed]) return ridgeCache[seed];
  const rng = mulberry32(seed);
  const pts = [];
  let y = 0.5;
  for (let i = 0; i <= n; i++) { y = clamp(y + (rng() - 0.5) * 0.55, 0.08, 0.95); pts.push(y); }
  pts[n] = pts[0];
  ridgeCache[seed] = pts;
  return pts;
}
function drawRidge(seed, baseY, amp, color, offset) {
  const pts = ridgePoints(seed);
  const segW = W / 7;
  const totalW = segW * (pts.length - 1);
  let ox = -(((offset % totalW) + totalW) % totalW);
  ctx.fillStyle = color;
  for (let rep = 0; rep < 2; rep++) {
    ctx.beginPath();
    ctx.moveTo(ox, baseY);
    for (let i = 0; i < pts.length; i++) ctx.lineTo(ox + i * segW, baseY - pts[i] * amp);
    ctx.lineTo(ox + totalW, baseY);
    ctx.closePath(); ctx.fill();
    ox += totalW;
  }
}
const starField = (() => {
  const rng = mulberry32(4242);
  return Array.from({ length: 150 }, () => ({ x: rng(), y: rng() * 0.55, r: 0.6 + rng() * 1.7, tw: rng() * 7 }));
})();

function drawSky(theme) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, theme.sky[0]);
  grad.addColorStop(1, theme.sky[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (theme.stars) {
    ctx.fillStyle = '#ffffff';
    for (const s of starField) {
      const x = ((s.x * W - G.skyOff * 0.25) % W + W) % W;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(G.menuT * 2 + s.tw);
      ctx.beginPath(); ctx.arc(x, s.y * H, s.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Sun / moon with glow, parallax-wrapped.
  const sunX = (((W * 0.74 - G.skyOff * 0.55) % (W + 420)) + W + 420) % (W + 420) - 210;
  const sunY = H * 0.21, sunR = Math.min(W, H) * 0.075;
  const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 2.7);
  glow.addColorStop(0, theme.sun);
  glow.addColorStop(0.25, theme.sun + '55');
  glow.addColorStop(1, theme.sun + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 2.7, 0, 7); ctx.fill();
  ctx.fillStyle = theme.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, 7); ctx.fill();
  // Clouds.
  ctx.fillStyle = theme.stars ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 7; i++) {
    const cx = (((i * 0.19 + 0.06) * W - G.cloudOff * (6 + i) - G.skyOff * 0.4) % (W + 360) + W + 360) % (W + 360) - 180;
    const cy = H * (0.07 + (i % 3) * 0.075);
    const s = (0.7 + (i % 4) * 0.22) * Math.min(W, H) * 0.0016;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74 * s * 10, 17 * s * 10, 0, 0, 7);
    ctx.ellipse(cx + 44 * s * 10, cy + 6 * s * 10, 52 * s * 10, 14 * s * 10, 0, 0, 7);
    ctx.ellipse(cx - 48 * s * 10, cy + 8 * s * 10, 46 * s * 10, 12 * s * 10, 0, 0, 7);
    ctx.fill();
  }
  drawRidge(theme.seed + 1, H * 0.585, H * 0.30, theme.far, G.skyOff * 1.6);
  drawRidge(theme.seed + 2, H * 0.615, H * 0.20, theme.near, G.hillOff * 1.6);
}

function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function renderSegment(seg, x1, y1, w1, x2, y2, w2) {
  const theme = G.theme;
  const band = seg.color;
  ctx.fillStyle = theme.ground[band];
  ctx.fillRect(0, y2, W, y1 - y2);
  const r1 = w1 * 1.16, r2 = w2 * 1.16;
  polygon(x1 - r1, y1, x1 + r1, y1, x2 + r2, y2, x2 - r2, y2, theme.rumble[band]);
  polygon(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, theme.road[band]);
  // Asphalt texture: subtle centre wear + edge lines.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  polygon(x1 - w1 * 0.55, y1, x1 + w1 * 0.55, y1, x2 + w2 * 0.55, y2, x2 - w2 * 0.55, y2, 'rgba(255,255,255,0.05)');
  const edge = Math.max(1, w1 * 0.018);
  polygon(x1 - w1, y1, x1 - w1 + edge, y1, x2 - w2 + Math.max(1, w2 * 0.018), y2, x2 - w2, y2, 'rgba(255,255,255,0.75)');
  polygon(x1 + w1 - edge, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 - Math.max(1, w2 * 0.018), y2, 'rgba(255,255,255,0.75)');
  if (band === 1) {
    const lw1 = Math.max(1, w1 * 0.022), lw2 = Math.max(1, w2 * 0.022);
    for (const f of [-1 / 3, 1 / 3]) {
      polygon(x1 + w1 * f - lw1, y1, x1 + w1 * f + lw1, y1, x2 + w2 * f + lw2, y2, x2 + w2 * f - lw2, y2, theme.lane);
    }
  }
  if (seg.index === 0 || seg.index === 1) {
    // Chequered start/finish line.
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const f1 = -1 + (2 * i) / cols, f2 = -1 + (2 * (i + 1)) / cols;
      const dark = (i + seg.index) % 2 === 0;
      polygon(x1 + w1 * f1, y1, x1 + w1 * f2, y1, x2 + w2 * f2, y2, x2 + w2 * f1, y2, dark ? '#14161c' : '#f8f9fa');
    }
  }
  if (seg.pad) {
    const pw1 = w1 * 0.5, pw2 = w2 * 0.5;
    polygon(x1 - pw1, y1, x1 + pw1, y1, x2 + pw2, y2, x2 - pw2, y2, 'rgba(0,245,212,0.5)');
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    const cy = (y1 + y2) / 2, ch = Math.max(2, (y1 - y2) * 0.8);
    ctx.beginPath();
    ctx.moveTo(x1 - pw1 * 0.55, cy + ch * 0.4);
    ctx.lineTo(x1, cy - ch * 0.5);
    ctx.lineTo(x1 + pw1 * 0.55, cy + ch * 0.4);
    ctx.lineTo(x1 + pw1 * 0.55, cy + ch * 0.75);
    ctx.lineTo(x1, cy - ch * 0.12);
    ctx.lineTo(x1 - pw1 * 0.55, cy + ch * 0.75);
    ctx.closePath(); ctx.fill();
  }
}

function drawClipped(img, dx, dy, dw, dh, clipY) {
  if (dw < 2 || dh < 2) return;
  const bottom = dy + dh;
  if (bottom <= clipY) { ctx.drawImage(img, dx, dy, dw, dh); return; }
  const visible = clipY - dy;
  if (visible <= 1) return;
  const srcH = img.height * (visible / dh);
  ctx.drawImage(img, 0, 0, img.width, srcH, dx, dy, dw, visible);
}

function renderWorld() {
  const theme = G.theme, track = G.track, N = track.count;
  drawSky(theme);
  // Projection works in lap-local coordinates: camDist itself runs negative
  // on the grid and past track.length on laps 2-3. During the countdown the
  // camera pulls back so the whole 8-kart grid is in frame, then pushes in.
  const pull = G.screen === 'countdown' ? 1550 * clamp((G.countdown - 0.6) / 1.4, 0, 1) : 0;
  const camTotal = G.player.dist - pull;
  const camDist = ((camTotal % track.length) + track.length) % track.length;
  const baseIdx = Math.floor(camDist / SEG_LEN) % N;
  const basePct = (camDist % SEG_LEN) / SEG_LEN;
  const playerSegIdx = Math.floor(((camDist + PLAYER_Z) % track.length) / SEG_LEN) % N;
  const playerPct = ((camDist + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(track.segments[playerSegIdx].y, track.segments[(playerSegIdx + 1) % N].y, playerPct);

  let x = 0;
  let dx = -(track.segments[baseIdx].curve * G.flip * basePct);
  let maxY = H;
  const shakeX = G.shake ? (Math.random() - 0.5) * G.shake * 26 : 0;
  const shakeY = G.shake ? (Math.random() - 0.5) * G.shake * 18 : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = track.segments[(baseIdx + n) % N];
    const looped = seg.index < baseIdx;
    seg.clip = maxY;
    seg.fog = 1 - Math.exp(-0.000055 * n * SEG_LEN);
    const z1 = seg.index * SEG_LEN + (looped ? track.length : 0);
    const nextSeg = track.segments[(seg.index + 1) % N];
    const project = (worldY, worldZ, xOff) => {
      const camX = xOff - G.player.x * ROAD_W;
      const camY = CAM_H + playerY - worldY;
      const camZ = worldZ - camDist;
      const scale = CAM_DEPTH / Math.max(1, camZ);
      return {
        scale, camZ,
        x: W / 2 + scale * camX * W / 2,
        y: H / 2 + scale * camY * H / 2,
        w: scale * ROAD_W * W / 2,
      };
    };
    seg.p1 = project(seg.y, z1, x);
    seg.p2 = project(nextSeg.y, z1 + SEG_LEN, x + dx);
    x += dx;
    dx += seg.curve * G.flip;
    seg.hidden = seg.p1.camZ <= CAM_DEPTH || seg.p2.y >= seg.p1.y || seg.p2.y >= maxY;
    if (seg.hidden) continue;
    renderSegment(seg, seg.p1.x, seg.p1.y, seg.p1.w, seg.p2.x, seg.p2.y, seg.p2.w);
    if (seg.fog > 0.02) {
      ctx.globalAlpha = seg.fog * 0.85;
      ctx.fillStyle = theme.fog;
      ctx.fillRect(0, seg.p2.y, W, seg.p1.y - seg.p2.y);
      ctx.globalAlpha = 1;
    }
    maxY = seg.p1.y;
  }

  // Group dynamic objects by segment for correct back-to-front order.
  const bySeg = new Map();
  const addToSeg = (dist, obj) => {
    const dz = dist - camTotal;
    if (dz < 120 || dz > DRAW_DIST * SEG_LEN) return;
    const idx = ((Math.floor(dist / SEG_LEN) % N) + N) % N;
    if (!bySeg.has(idx)) bySeg.set(idx, []);
    bySeg.get(idx).push({ ...obj, dist, dz });
  };
  for (const r of G.racers) if (!r.isPlayer) addToSeg(r.dist, { kind: 'kart', racer: r });
  if (G.ghost) {
    const lapBase = Math.floor(Math.max(0, G.player.dist) / track.length) * track.length;
    addToSeg(lapBase + G.ghost.d, { kind: 'ghost' });
  }
  for (const s of G.slicks) addToSeg(s.dist, { kind: 'slick', slick: s });

  for (let n = DRAW_DIST - 1; n >= 0; n--) {
    const seg = track.segments[(baseIdx + n) % N];
    if (seg.hidden || !seg.p1) continue;
    const { p1, p2 } = seg;
    const fogA = 1 - seg.fog * 0.75;
    // Roadside sprites (mirrored with the circuit).
    for (const sp of seg.sprites) {
      const img = (G.sprites[sp.kind] || G.sprites[theme.sprite])[sp.variant];
      const scale = p1.scale;
      const destW = scale * (W / 2) * ROAD_W * 0.62 * sp.scale;
      const destH = destW * (img.height / img.width);
      const destX = p1.x + scale * (sp.offset * G.flip) * ROAD_W * W / 2 - destW / 2;
      const destY = p1.y - destH;
      ctx.globalAlpha = fogA;
      drawClipped(img, destX, destY, destW, destH, seg.clip);
      ctx.globalAlpha = 1;
    }
    // Gantry over the start line.
    if (seg.gantry) drawGantry(seg);
    // Item boxes.
    if (seg.items) {
      for (const lane of seg.items) {
        const scale = p1.scale;
        const bob = Math.sin(G.menuT * 3.2 + seg.index) * 0.06;
        const size = scale * (W / 2) * ROAD_W * 0.17;
        const squash = 0.82 + 0.18 * Math.abs(Math.sin(G.menuT * 2.4 + lane * 3));
        const cx = p1.x + scale * (lane * G.flip) * ROAD_W * W / 2;
        const cy = p1.y - size * (0.95 + bob);
        ctx.globalAlpha = fogA;
        ctx.save();
        ctx.shadowColor = 'rgba(255,183,3,0.9)';
        ctx.shadowBlur = Math.min(26, size * 0.35);
        ctx.drawImage(G.itemBoxImg, cx - (size * squash) / 2, cy - size / 2, size * squash, size);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }
  }
  // Karts / ghost / slicks back-to-front. Drawn separately from segments so
  // grid rivals a few hundred units ahead (on near, "hidden" road bands)
  // still render, cropped by their segment's clip line.
  const allObjs = [];
  for (const [idx, objs] of bySeg) for (const o of objs) allObjs.push({ o, seg: track.segments[idx] });
  allObjs.sort((a, b) => b.o.dz - a.o.dz);
  for (const { o, seg } of allObjs) if (seg.p1) drawTrackObject(o, seg);
  ctx.restore();
  drawPlayerKart();
  drawParticles();
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(190,245,255,${G.flash * 0.55})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawGantry(seg) {
  const { p1 } = seg;
  if (p1.w > W * 0.62) return; // passing underneath it
  const w = p1.w * 1.22;
  const topY = p1.y - p1.w * 0.66;
  ctx.fillStyle = '#22223b';
  ctx.fillRect(p1.x - w - p1.w * 0.05, topY, p1.w * 0.09, p1.y - topY);
  ctx.fillRect(p1.x + w - p1.w * 0.04, topY, p1.w * 0.09, p1.y - topY);
  ctx.fillStyle = '#e63946';
  const bh = Math.max(6, p1.w * 0.24);
  ctx.beginPath(); ctx.roundRect(p1.x - w, topY, w * 2, bh, 6); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.max(8, bh * 0.62)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('↺ LAPFLIP ↺', p1.x, topY + bh / 2 + 1);
}

function drawTrackObject(o, seg) {
  const { p1, p2 } = seg;
  const pct = (((o.dist % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const scale = lerp(p1.scale, p2.scale, pct);
  const roadX = lerp(p1.x, p2.x, pct);
  const roadY = lerp(p1.y, p2.y, pct);
  const fogA = 1 - seg.fog * 0.7;
  if (o.kind === 'slick') {
    const w = scale * (W / 2) * ROAD_W * 0.34;
    const cx = roadX + scale * o.slick.x * ROAD_W * W / 2;
    ctx.globalAlpha = fogA * 0.9;
    ctx.fillStyle = '#14161c';
    ctx.beginPath(); ctx.ellipse(cx, roadY - w * 0.05, w / 2, w * 0.13, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,200,255,0.35)';
    ctx.beginPath(); ctx.ellipse(cx - w * 0.14, roadY - w * 0.08, w * 0.2, w * 0.05, -0.2, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const isGhost = o.kind === 'ghost';
  const r = o.racer;
  const img = isGhost ? G.ghostImg : G.kartImgs[r.idx];
  const kartX = isGhost ? G.ghost.x : r.x * G.flip;
  const destW = scale * (W / 2) * ROAD_W * 0.30;
  const destH = destW * (img.height / img.width);
  const bounce = isGhost ? Math.sin(G.menuT * 6) * destH * 0.012 : Math.sin(G.menuT * 22 + r.idx * 2) * destH * 0.008;
  const cx = roadX + scale * kartX * ROAD_W * W / 2;
  const destY = roadY - destH + bounce;
  ctx.globalAlpha = fogA * (isGhost ? 0.82 : 1);
  ctx.save();
  ctx.translate(cx, destY + destH / 2);
  const tilt = isGhost ? 0 : (r.spin > 0 ? Math.sin((1.15 - r.spin) * 9) * 0.7 : r.tilt * G.flip * 0.14);
  ctx.rotate(tilt);
  if (isGhost) { ctx.shadowColor = 'rgba(120,240,255,0.95)'; ctx.shadowBlur = Math.min(30, destW * 0.22); }
  drawClipped(img, -destW / 2, -destH / 2, destW, destH, seg.clip - (destY + destH / 2));
  ctx.restore();
  ctx.globalAlpha = 1;
  // Name tag + shield/boost cues for rivals close enough to read.
  if (!isGhost && destW > 54) {
    ctx.font = `800 ${clamp(destW * 0.11, 10, 17)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,20,0.55)';
    const tw = ctx.measureText(r.name).width + 14;
    ctx.beginPath(); ctx.roundRect(cx - tw / 2, destY - 24, tw, 19, 9); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(r.name, cx, destY - 10);
  }
  if (!isGhost && r.shield > 0 && destW > 30) {
    ctx.strokeStyle = 'rgba(120,220,255,0.8)';
    ctx.lineWidth = Math.max(2, destW * 0.02);
    ctx.beginPath(); ctx.ellipse(cx, destY + destH * 0.52, destW * 0.56, destH * 0.56, 0, 0, 7); ctx.stroke();
  }
  if (isGhost && destW > 44) {
    ctx.font = `900 ${clamp(destW * 0.12, 11, 18)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bffbff';
    ctx.shadowColor = 'rgba(0,180,220,0.9)'; ctx.shadowBlur = 10;
    ctx.fillText('👻 YOUR GHOST', cx, destY - 12);
    ctx.shadowBlur = 0;
  }
}

function drawPlayerKart() {
  const p = G.player;
  const pullF = G.screen === 'countdown' ? clamp((G.countdown - 0.6) / 1.4, 0, 1) : 0;
  const kw = Math.min(W * 0.30, H * 0.56) * (1 - 0.2 * pullF);
  const kh = kw * 0.75;
  const speedPct = p.speed / MAX_SPEED;
  const bounce = Math.sin(G.menuT * 26) * (1 + speedPct * 2.2) + (p.offroad && p.speed > 800 ? (Math.random() - 0.5) * 7 : 0);
  const slide = p.drift > 0 ? p.driftDir * W * 0.016 : 0;
  const cx = W / 2 + p.steerVis * W * 0.014 + slide;
  const cy = H - kh * 0.52 - H * 0.012 + bounce;
  ctx.save();
  ctx.translate(cx, cy);
  let rot = p.steerVis * 0.045;
  if (p.drift > 0) rot += p.driftDir * 0.17;
  if (p.spin > 0) rot += Math.sin((1.15 - p.spin) * 10) * 0.85;
  ctx.rotate(rot);
  if (p.boost > 0) { ctx.shadowColor = 'rgba(255,150,0,0.85)'; ctx.shadowBlur = 34; }
  ctx.drawImage(G.kartImgs[0], -kw / 2, -kh / 2, kw, kh);
  ctx.restore();
  if (p.shield > 0) {
    ctx.strokeStyle = `rgba(120,220,255,${0.55 + 0.3 * Math.sin(G.menuT * 6)})`;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(cx, cy, kw * 0.58, kh * 0.6, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(140,225,255,0.10)';
    ctx.beginPath(); ctx.ellipse(cx, cy, kw * 0.58, kh * 0.6, 0, 0, 7); ctx.fill();
  }
}

function drawParticles() {
  for (const pt of G.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------- HUD ----------------
const minimapCache = {};
function minimapPoints(track) {
  if (minimapCache[track.hash]) return minimapCache[track.hash];
  let heading = 0, x = 0, y = 0;
  const pts = [];
  for (const seg of track.segments) {
    heading += seg.curve * 0.0105;
    x += Math.sin(heading); y -= Math.cos(heading);
    pts.push({ x, y });
  }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const norm = pts.map((p) => ({ x: (p.x - minX) / Math.max(1, maxX - minX), y: (p.y - minY) / Math.max(1, maxY - minY) }));
  minimapCache[track.hash] = norm;
  return norm;
}

function panel(x, y, w, h, r = 14, alpha = 0.55) {
  ctx.fillStyle = `rgba(10,12,24,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
}
function text(str, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}

function drawHUD() {
  const p = G.player;
  const u = Math.min(W, H) / 720; // UI unit
  // Position + lap (top-left).
  panel(16, 14, 252 * u + 44, 104 * u + 16);
  const posStr = ordinal(playerPosition());
  text(posStr, 34, 14 + 40 * u, 52 * u + 14, '#ffd166', 'left', 900);
  ctx.font = `900 ${52 * u + 14}px system-ui, sans-serif`;
  text('/ 8', 40 + ctx.measureText(posStr).width, 14 + 48 * u, 22 * u + 6, 'rgba(255,255,255,0.75)');
  text(`LAP ${p.lap}/${TOTAL_LAPS}`, 34, 14 + 88 * u, 24 * u + 6, '#ffffff', 'left', 900);
  if (G.flip < 0) {
    ctx.fillStyle = '#8be9fd';
    ctx.beginPath(); ctx.roundRect(128 * u + 34, 14 + 76 * u, 122 * u + 30, 26 * u + 6, 13); ctx.fill();
    text('↺ MIRRORED', 128 * u + 47, 14 + 90 * u, 15 * u + 4, '#06303d', 'left', 900);
  }
  // Circuit + time (top-right).
  panel(W - 252 * u - 56, 14, 252 * u + 40, 104 * u + 16);
  text(G.theme.name.toUpperCase(), W - 34, 14 + 26 * u, 19 * u + 5, '#ffffff', 'right', 900);
  text(fmtTime(G.raceTime), W - 34, 14 + 58 * u, 30 * u + 8, '#ffd166', 'right', 900);
  const bestLap = p.lapTimes.length ? Math.min(...p.lapTimes) : null;
  text(bestLap ? `BEST LAP ${fmtTime(bestLap)}` : 'BEST LAP --:--.-', W - 34, 14 + 90 * u, 15 * u + 4, 'rgba(255,255,255,0.8)', 'right');
  // Ghost delta chip.
  if (G.ghostDelta != null && G.screen === 'race') {
    const secs = G.ghostDelta / Math.max(3000, p.speed);
    const ahead = G.ghostDelta > 0;
    const label = G.ghostStolen ? '👻 GHOST BOOST STOLEN ✓' : `👻 GHOST ${ahead ? '+' : ''}${secs.toFixed(1)}s${ahead ? ' — CATCH IT!' : ''}`;
    const w = 250 * u + 60;
    panel(W / 2 - w / 2, 14, w, 38 * u + 8, 19, 0.5);
    text(label, W / 2, 14 + 19 * u + 4, 17 * u + 4, '#bffbff', 'center', 900);
  }
  // Standings (right, under time).
  const rows = standings();
  const sx = W - 168 * u - 30, sy = 140 * u + 34;
  panel(sx, sy, 168 * u + 14, 8 * (24 * u + 5) + 12, 12, 0.42);
  rows.forEach((r, i) => {
    const y = sy + 18 * u + 6 + i * (24 * u + 5);
    const isP = r.isPlayer;
    if (isP) { ctx.fillStyle = 'rgba(255,209,102,0.3)'; ctx.beginPath(); ctx.roundRect(sx + 5, y - 12 * u - 3, 168 * u + 4, 24 * u + 6, 8); ctx.fill(); }
    ctx.fillStyle = KART_COLORS[r.idx].body;
    ctx.beginPath(); ctx.arc(sx + 20 * u + 4, y, 7 * u + 2, 0, 7); ctx.fill();
    text(`${i + 1}. ${r.name}`, sx + 36 * u + 8, y, 16 * u + 4, isP ? '#ffd166' : '#ffffff', 'left', isP ? 900 : 700);
    if (r.finished) text('🏁', sx + 168 * u - 6, y, 15 * u + 4, '#ffffff', 'right');
  });
  // Item slot (bottom-left, above minimap).
  const slot = 84 * u + 22;
  const ix = 18, iy = H - slot - 168 * u - 44;
  panel(ix, iy, slot, slot, 16, 0.6);
  if (G.itemRoulette > 0) {
    text(ITEMS[G.itemShown].icon, ix + slot / 2, iy + slot / 2 - 8, slot * 0.52, '#ffffff', 'center');
    text('...', ix + slot / 2, iy + slot - 16, 16, '#ffd166', 'center', 900);
  } else if (G.itemHeld) {
    const pulse = 1 + Math.sin(G.menuT * 7) * 0.05;
    ctx.save(); ctx.translate(ix + slot / 2, iy + slot / 2 - 10); ctx.scale(pulse, pulse);
    text(G.itemHeld.icon, 0, 0, slot * 0.52, '#ffffff', 'center');
    ctx.restore();
    text(G.itemHeld.name, ix + slot / 2, iy + slot - 15, 10.5 * u + 2, '#ffd166', 'center', 900);
  } else {
    text('★', ix + slot / 2, iy + slot / 2 - 8, slot * 0.44, 'rgba(255,255,255,0.35)', 'center');
    text('NO ITEM', ix + slot / 2, iy + slot - 15, 12.5 * u + 3, 'rgba(255,255,255,0.55)', 'center', 800);
  }
  // Minimap (bottom-left) — mirrors with the circuit.
  const mm = 150 * u + 26;
  const mx = 18, my = H - mm - 16;
  panel(mx, my, mm, mm, 16, 0.5);
  const pts = minimapPoints(G.track);
  const pad = 16 * u + 4;
  const toXY = (pt) => {
    const fx = G.flip < 0 ? 1 - pt.x : pt.x;
    return [mx + pad + fx * (mm - pad * 2), my + pad + pt.y * (mm - pad * 2)];
  };
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5 * u + 2; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((pt, i) => { const [px, py] = toXY(pt); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,22,34,0.9)';
  ctx.lineWidth = 2.2 * u + 1;
  ctx.beginPath();
  pts.forEach((pt, i) => { const [px, py] = toXY(pt); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  ctx.closePath(); ctx.stroke();
  const dotAt = (dist, color, r, ring) => {
    const frac = (((dist % G.track.length) + G.track.length) % G.track.length) / G.track.length;
    const pt = pts[Math.floor(frac * pts.length) % pts.length];
    const [px, py] = toXY(pt);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill();
    if (ring) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(px, py, r + 2.6, 0, 7); ctx.stroke(); }
  };
  for (const r of G.racers) if (!r.isPlayer) dotAt(r.dist, KART_COLORS[r.idx].body, 4.4 * u + 1.6);
  if (G.ghost) dotAt(Math.floor(Math.max(0, p.dist) / G.track.length) * G.track.length + G.ghost.d, '#8be9fd', 4.4 * u + 1.6);
  dotAt(p.dist, '#ffd166', 5.6 * u + 2, true);
  // Speedometer (bottom-right).
  const gx = W - 118 * u - 26, gy = H - 104 * u - 22, gr = 86 * u + 18;
  panel(gx - gr - 12, gy - gr - 12, (gr + 12) * 2, gr + 64 * u + 24, 18, 0.5);
  const kmh = Math.round((p.speed / MAX_SPEED) * 168);
  const frac = clamp(p.speed / BOOST_SPEED, 0, 1);
  ctx.lineWidth = 13 * u + 4; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.arc(gx, gy, gr, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  ctx.strokeStyle = p.boost > 0 ? '#ff8500' : '#ffd166';
  ctx.beginPath(); ctx.arc(gx, gy, gr, Math.PI * 0.85, Math.PI * 0.85 + frac * Math.PI * 1.3); ctx.stroke();
  text(String(kmh), gx, gy - 6 * u, 44 * u + 12, '#ffffff', 'center', 900);
  text('km/h', gx, gy + 26 * u + 8, 15 * u + 4, 'rgba(255,255,255,0.75)', 'center');
  if (p.drift > 0) {
    const lvl = p.drift > 1.5 ? 2 : p.drift > 0.7 ? 1 : 0;
    text(['DRIFT…', 'DRIFT BOOST READY!', 'MAX DRIFT BOOST!'][lvl], gx, gy + 52 * u + 14, 15 * u + 4, ['#e0e0e0', '#4cc9f0', '#ffd166'][lvl], 'center', 900);
  }
  // Banner.
  if (G.banner) {
    const now = performance.now() / 1000;
    if (now > G.banner.until) G.banner = null;
    else {
      const age = now - G.banner.born;
      const scale = age < 0.22 ? 0.6 + (age / 0.22) * 0.5 : 1.1 - Math.min(0.1, (age - 0.22) * 0.25);
      const alpha = clamp((G.banner.until - now) / 0.4, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(W / 2, H * 0.30);
      ctx.scale(scale, scale);
      text(G.banner.text, 0, 0, Math.min(64, W * 0.062), G.banner.color, 'center', 900);
      if (G.banner.sub) text(G.banner.sub, 0, Math.min(64, W * 0.062) * 0.78, Math.min(24, W * 0.024), '#ffffff', 'center', 800);
      ctx.restore();
    }
  }
  // Countdown numerals.
  if (G.screen === 'countdown') {
    const c = Math.ceil(G.countdown - 0.6);
    if (c >= 1 && c <= 3) {
      text(String(c), W / 2, H * 0.30, Math.min(150, W * 0.15), '#ffffff', 'center', 900);
      const sub = `${G.theme.name} — ${TOTAL_LAPS} laps · lap 2 flips ↺`;
      ctx.font = `800 ${Math.min(26, W * 0.026)}px system-ui, sans-serif`;
      const subW = ctx.measureText(sub).width + 44;
      panel(W / 2 - subW / 2, H * 0.30 + Math.min(78, W * 0.07), subW, 44, 22, 0.55);
      text(sub, W / 2, H * 0.30 + Math.min(78, W * 0.07) + 23, Math.min(26, W * 0.026), '#ffd166', 'center', 800);
    }
  }
  if (G.touchMode && (G.screen === 'race' || G.screen === 'countdown')) drawTouchButtons();
}

function drawTouchButtons() {
  for (const b of touchButtons()) {
    const held = touchHeld(b.id);
    ctx.fillStyle = held ? 'rgba(255,209,102,0.55)' : 'rgba(10,12,24,0.42)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.stroke();
    text(b.label, b.x, b.y, b.label.length > 1 ? b.r * 0.42 : b.r * 0.8, '#ffffff', 'center', 900);
  }
}

// ---------------- menus ----------------
function button(rect, label, opts = {}) {
  const hover = mouse.x >= rect.x && mouse.x <= rect.x + rect.w && mouse.y >= rect.y && mouse.y <= rect.y + rect.h;
  ctx.fillStyle = opts.primary ? (hover ? '#ff5964' : '#e63946') : hover ? 'rgba(255,255,255,0.28)' : 'rgba(10,12,24,0.62)';
  ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 14); ctx.fill();
  ctx.strokeStyle = opts.primary ? '#ffd166' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 14); ctx.stroke();
  text(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1, opts.size || Math.min(23, rect.h * 0.42), '#ffffff', 'center', 900);
  return rect;
}
const inRect = (pt, r) => pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h;

function menuLayout() {
  const gridW = Math.min(W * 0.94, 1060);
  const cardW = (gridW - 3 * 12) / 4;
  const cardH = Math.min(92, H * 0.128);
  const gx = (W - gridW) / 2;
  const gy = H * 0.385;
  const cards = CIRCUITS.map((c, i) => ({
    x: gx + (i % 4) * (cardW + 12), y: gy + Math.floor(i / 4) * (cardH + 12), w: cardW, h: cardH, idx: i,
  }));
  const by = gy + 3 * (cardH + 12) + 14;
  const bw = Math.min(250, gridW / 4 - 9);
  const buttons = {
    gp: { x: gx, y: by, w: bw, h: 56 },
    daily: { x: gx + (bw + 12), y: by, w: bw, h: 56 },
    help: { x: gx + 2 * (bw + 12), y: by, w: bw, h: 56 },
    sound: { x: gx + 3 * (bw + 12), y: by, w: bw, h: 56 },
  };
  return { cards, buttons };
}

function drawMenu() {
  const theme = CIRCUITS[G.circuitIdx];
  G.theme = theme;
  drawSky(theme);
  // Perspective road strip at the bottom with moving bands.
  const horizon = H * 0.40;
  ctx.fillStyle = theme.ground[0];
  ctx.fillRect(0, horizon, W, H - horizon);
  for (let i = 0; i < 14; i++) {
    const t1 = Math.pow(i / 14, 1.7), t2 = Math.pow((i + 1) / 14, 1.7);
    const y1 = horizon + t1 * (H - horizon), y2 = horizon + t2 * (H - horizon);
    const w1 = W * 0.035 + t1 * W * 0.30, w2 = W * 0.035 + t2 * W * 0.30;
    const band = (i + Math.floor(G.menuT * 6)) % 2;
    polygon(W / 2 - w1 * 1.16, y1, W / 2 + w1 * 1.16, y1, W / 2 + w2 * 1.16, y2, W / 2 - w2 * 1.16, y2, theme.rumble[band]);
    polygon(W / 2 - w1, y1, W / 2 + w1, y1, W / 2 + w2, y2, W / 2 - w2, y2, theme.road[band]);
  }
  ctx.fillStyle = 'rgba(8,10,20,0.30)';
  ctx.fillRect(0, 0, W, H);
  // Title block.
  const titleSize = Math.min(104, W * 0.11);
  text('↺ LAPFLIP', W / 2, H * 0.115, titleSize, '#ffffff', 'center', 900);
  text('Every lap, the circuit flips mirror-image — and your ghost races beside you.', W / 2, H * 0.115 + titleSize * 0.72, Math.min(25, W * 0.026), '#ffd166', 'center', 800);
  text('Pass your ghost to steal its boost. 8 karts · items · drift · 12 circuits', W / 2, H * 0.115 + titleSize * 0.72 + Math.min(34, H * 0.045), Math.min(20, W * 0.021), 'rgba(255,255,255,0.85)', 'center', 700);
  // Circuit cards.
  const { cards, buttons } = menuLayout();
  for (const card of cards) {
    const c = CIRCUITS[card.idx];
    const hover = inRect(mouse, card);
    const selected = card.idx === G.circuitIdx;
    if (hover) G.circuitIdx = card.idx;
    const grad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    grad.addColorStop(0, c.sky[0]); grad.addColorStop(1, c.sky[1]);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(card.x, card.y, card.w, card.h, 14); ctx.fill();
    ctx.strokeStyle = selected ? '#ffd166' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = selected ? 3.5 : 1.5;
    ctx.beginPath(); ctx.roundRect(card.x, card.y, card.w, card.h, 14); ctx.stroke();
    ctx.fillStyle = c.ground[0];
    ctx.beginPath(); ctx.roundRect(card.x + 4, card.y + card.h * 0.62, card.w - 8, card.h * 0.34, 10); ctx.fill();
    ctx.fillStyle = 'rgba(8,10,20,0.38)';
    ctx.beginPath(); ctx.roundRect(card.x + 4, card.y + card.h * 0.62, card.w - 8, card.h * 0.34, 10); ctx.fill();
    text(c.name, card.x + card.w / 2, card.y + card.h * 0.34, Math.min(21, card.w * 0.105), '#ffffff', 'center', 900);
    const best = G.best[c.id];
    text(best ? `BEST ${fmtTime(best.total)}` : 'TAP TO RACE', card.x + card.w / 2, card.y + card.h * 0.79, Math.min(15, card.w * 0.08), '#ffffff', 'center', 900);
  }
  button(buttons.gp, '🏆 GRAND PRIX', { primary: true });
  button(buttons.daily, '📅 DAILY CIRCUIT');
  button(buttons.help, '❓ HOW TO PLAY');
  button(buttons.sound, audio.muted ? '🔇 SOUND OFF' : '🔊 SOUND ON');
  text('Arrows / WASD drive · Shift drift · Space item · Esc pause · M mute', W / 2, H - 22, Math.min(17, W * 0.018), 'rgba(255,255,255,0.75)', 'center', 700);
}

function drawHelp() {
  drawMenuBackdropDim();
  const w = Math.min(680, W * 0.92), h = Math.min(560, H * 0.88);
  const x = (W - w) / 2, y = (H - h) / 2;
  panel(x, y, w, h, 20, 0.88);
  text('HOW TO PLAY', W / 2, y + 44, 34, '#ffd166', 'center', 900);
  const lines = [
    ['🏁', '3 laps against 7 rivals. Finish 1st.'],
    ['↺', 'LAP FLIP: every lap the whole circuit mirrors —'],
    ['', 'left corners become right corners.'],
    ['👻', 'Your previous lap races beside you as a ghost.'],
    ['', 'Pass it to steal a GHOST BOOST.'],
    ['★', 'Grab item boxes: PEPPER TURBO, BUBBLE AEGIS,'],
    ['', 'GREASE SLICK. Space / E / ITEM button to use.'],
    ['💨', 'Drift: hold Shift + steer, release for mini-turbo.'],
    ['🟩', 'Off-road is slow. Cyan pads boost.'],
    ['⌨', 'Arrows/WASD drive · Shift drift · Space item'],
    ['', 'Esc pause · R restart · M mute. Touch works too.'],
  ];
  lines.forEach(([icon, line], i) => {
    text(icon, x + 52, y + 96 + i * 36, 22, '#ffffff', 'center');
    text(line, x + 84, y + 96 + i * 36, Math.min(20, w * 0.031), '#ffffff', 'left', 700);
  });
  G.helpBack = { x: W / 2 - 110, y: y + h - 72, w: 220, h: 52 };
  button(G.helpBack, 'BACK', { primary: true });
}
function drawMenuBackdropDim() {
  if (G.track && G.player) { renderWorld(); }
  else { G.theme = CIRCUITS[G.circuitIdx]; drawSky(G.theme); }
  ctx.fillStyle = 'rgba(6,8,18,0.62)';
  ctx.fillRect(0, 0, W, H);
}

function resultsLayout() {
  const w = Math.min(620, W * 0.94);
  const h = Math.min(640, H * 0.92);
  const x = (W - w) / 2, y = (H - h) / 2;
  const bw = (w - 48) / 2;
  return {
    x, y, w, h,
    primary: { x: x + 16, y: y + h - 72, w: bw, h: 54 },
    menu: { x: x + 32 + bw, y: y + h - 72, w: bw, h: 54 },
  };
}
function drawResults() {
  renderWorld();
  ctx.fillStyle = 'rgba(6,8,18,0.55)';
  ctx.fillRect(0, 0, W, H);
  const L = resultsLayout();
  panel(L.x, L.y, L.w, L.h, 20, 0.9);
  const res = G.results;
  const gpFinal = G.mode === 'gp' && G.gpRace >= 3;
  text(gpFinal ? '🏆 GRAND PRIX FINAL' : `${ordinal(res.playerPlace)} PLACE!`, W / 2, L.y + 46, 40, res.playerPlace === 1 ? '#ffd166' : '#ffffff', 'center', 900);
  text(`${G.theme.name} · ${fmtTime(G.player.finishTime)}${res.isBest ? ' · NEW BEST! ⭐' : ''}`, W / 2, L.y + 86, 19, 'rgba(255,255,255,0.85)', 'center', 700);
  const rows = gpFinal
    ? [...G.racers].sort((a, b) => G.gpPoints[b.idx] - G.gpPoints[a.idx]).map((r, i) => ({ racer: r, place: i + 1, time: null }))
    : res.rows;
  rows.forEach((row, i) => {
    const y = L.y + 128 + i * 44;
    const r = row.racer;
    if (r.isPlayer) { ctx.fillStyle = 'rgba(255,209,102,0.28)'; ctx.beginPath(); ctx.roundRect(L.x + 14, y - 20, L.w - 28, 40, 10); ctx.fill(); }
    text(ordinal(row.place), L.x + 62, y, 23, row.place === 1 ? '#ffd166' : '#ffffff', 'center', 900);
    ctx.fillStyle = KART_COLORS[r.idx].body;
    ctx.beginPath(); ctx.arc(L.x + 112, y, 11, 0, 7); ctx.fill();
    text(r.name, L.x + 136, y, 22, r.isPlayer ? '#ffd166' : '#ffffff', 'left', 900);
    const right = gpFinal ? `${G.gpPoints[r.idx]} pts`
      : G.mode === 'gp' ? `${fmtTime(row.time)}  ·  ${G.gpPoints[r.idx]} pts`
      : fmtTime(row.time) + (row.projected ? ' ~' : '');
    text(right, L.x + L.w - 34, y, 20, 'rgba(255,255,255,0.9)', 'right', 800);
  });
  const primaryLabel = G.mode === 'gp' && G.gpRace < 3 ? `▶ NEXT: ${CIRCUITS[G.gpCircuits[G.gpRace + 1]].name.toUpperCase()}` : '↻ REMATCH';
  button(L.primary, primaryLabel, { primary: true, size: 19 });
  button(L.menu, 'MENU');
}

function drawPause() {
  renderWorld();
  drawHUD();
  ctx.fillStyle = 'rgba(6,8,18,0.6)';
  ctx.fillRect(0, 0, W, H);
  const w = 340, x = (W - w) / 2, y = H / 2 - 190;
  panel(x, y, w, 380, 20, 0.9);
  text('⏸ PAUSED', W / 2, y + 52, 36, '#ffffff', 'center', 900);
  G.pauseBtns = {
    resume: { x: x + 40, y: y + 96, w: w - 80, h: 56 },
    restart: { x: x + 40, y: y + 166, w: w - 80, h: 56 },
    menu: { x: x + 40, y: y + 236, w: w - 80, h: 56 },
  };
  button(G.pauseBtns.resume, '▶ RESUME', { primary: true });
  button(G.pauseBtns.restart, '↻ RESTART');
  button(G.pauseBtns.menu, 'MENU');
}

function handleClicks() {
  while (clickQueue.length) {
    const pt = clickQueue.shift();
    audio.ensure();
    if (G.screen === 'menu') {
      const { cards, buttons } = menuLayout();
      const card = cards.find((c) => inRect(pt, c));
      if (card) { audio.click(); startRace(card.idx, 'single'); continue; }
      if (inRect(pt, buttons.gp)) { audio.click(); startGP(); }
      else if (inRect(pt, buttons.daily)) {
        audio.click();
        const seed = dailySeed();
        startRace(seed % CIRCUITS.length, 'daily', seed);
      } else if (inRect(pt, buttons.help)) { audio.click(); G.screen = 'help'; }
      else if (inRect(pt, buttons.sound)) { audio.setMuted(!audio.muted); }
    } else if (G.screen === 'help') {
      if (G.helpBack && inRect(pt, G.helpBack)) { audio.click(); G.screen = 'menu'; }
    } else if (G.screen === 'results') {
      const L = resultsLayout();
      if (inRect(pt, L.primary)) {
        audio.click();
        if (G.mode === 'gp' && G.gpRace < 3) { G.gpRace++; startRace(G.gpCircuits[G.gpRace], 'gp'); }
        else restartRace();
      } else if (inRect(pt, L.menu)) { audio.click(); G.screen = 'menu'; }
    } else if (G.screen === 'pause' && G.pauseBtns) {
      if (inRect(pt, G.pauseBtns.resume)) G.screen = 'race';
      else if (inRect(pt, G.pauseBtns.restart)) restartRace();
      else if (inRect(pt, G.pauseBtns.menu)) G.screen = 'menu';
    }
  }
}

// ---------------- shot staging (screenshots from the real game) ----------------
function stageShot(name) {
  G.shot = name;
  const place = (playerDist, offsets) => {
    G.player.dist = playerDist;
    G.racers.forEach((r, i) => {
      if (r.isPlayer) return;
      r.dist = playerDist + (offsets[i] ?? -4000 - i * 900);
      r.x = [-0.45, 0.4, -0.1, 0.65, -0.7, 0.15, -0.3][i - 1] ?? 0;
      r.speed = MAX_SPEED * (0.9 + (i % 3) * 0.03);
    });
    G.player.speed = MAX_SPEED * 0.97;
    G.player.x = 0.12;
  };
  const fakeGhost = (aheadBy, gx) => {
    const lapDist = G.player.dist % G.track.length;
    const lapTime = lapDist / 10200;
    const samples = [];
    for (let t = 0; t <= lapTime + 6; t += 0.08) {
      samples.push({ t, d: lapDist + aheadBy + (t - lapTime) * 9800, x: -gx });
    }
    G.ghostPlay = { samples, flip: -G.flip };
    G.player.lapStart = G.raceTime - lapTime;
    updateGhost(0, lapDist, lapTime);
  };
  if (name === 'race') {
    startRace(5, 'single'); // Sakura Circuit
    G.screen = 'race';
    G.flip = -1;
    G.raceTime = 76.4;
    G.player.lapTimes = [39.8];
    // Put an item row ~15 segments ahead, mid lap 2 on a curve.
    const target = G.track.length * 1.42;
    let d = target;
    for (let i = 0; i < G.track.count; i++) {
      const seg = G.track.segments[Math.floor(d / SEG_LEN) % G.track.count];
      if (seg.items) break;
      d += SEG_LEN;
    }
    place(d - 15 * SEG_LEN, { 1: 2400, 2: 1250, 3: 3600, 4: -900, 5: 5200, 6: -2100, 7: 6800 });
    G.player.lap = 2;
    G.itemHeld = ITEMS[0];
    G.player.boost = 1.2;
    fakeGhost(2900, -0.35);
    banner('', '', 0.01);
    G.banner = null;
    for (let i = 0; i < 26; i++) spawnFlames();
  } else if (name === 'grid') {
    startRace(8, 'single'); // Coral Coast
    G.screen = 'countdown';
    G.countdown = 2.55; // shows "2"
    G.raceTime = 0;
  } else if (name === 'flip') {
    startRace(1, 'single'); // Neon Harbor
    G.screen = 'race';
    G.flip = -1;
    G.raceTime = 41.2;
    G.player.lapTimes = [40.6];
    place(G.track.length + 1500, { 1: 2300, 2: 2600, 3: -700, 4: 3900, 5: -1600, 6: 5400, 7: -2600 });
    G.player.lap = 2;
    G.flash = 0.4;
    fakeGhost(950, -0.28);
    banner('↺ LAP FLIP!', 'The circuit just mirrored — chase your ghost!', 30, '#8be9fd');
    burst({ x: W / 2, y: H * 0.42 }, '#8be9fd', 46, 460);
  } else if (name === 'results') {
    startRace(0, 'single'); // Sunset Dunes
    G.screen = 'results';
    G.raceTime = 118.6;
    place(G.track.length * 2.55, { 1: -1400, 2: -2600, 3: -3900, 4: -5200, 5: -6800, 6: -8400, 7: -10100 });
    G.player.lap = 3;
    G.player.finished = true;
    G.player.finishTime = 118.6;
    G.player.lapTimes = [40.1, 39.4, 39.1];
    const times = [118.6, 120.9, 122.4, 124.8, 127.1, 129.5, 132.2, 135.9];
    const order = [0, 2, 1, 4, 3, 6, 5, 7];
    G.results = {
      playerPlace: 1, isBest: true,
      rows: order.map((idx, i) => ({ racer: G.racers[idx], place: i + 1, time: times[i], projected: i > 2 })),
    };
  }
}

// ---------------- main loop ----------------
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  handleClicks();
  if (!G.shot) {
    update(dt);
    if (G.finishTimer > 0 && G.screen === 'race') {
      G.finishTimer -= dt;
      if (G.finishTimer <= 0) G.screen = 'results';
    }
  } else {
    G.menuT += dt;
  }
  if (G.screen === 'menu') drawMenu();
  else if (G.screen === 'help') drawHelp();
  else if (G.screen === 'results') drawResults();
  else if (G.screen === 'pause') drawPause();
  else { renderWorld(); drawHUD(); }
  if (G.shot && !window.__shotReady) {
    // Let fonts/layout settle for two frames, then signal the screenshotter.
    G.shotFrames = (G.shotFrames || 0) + 1;
    if (G.shotFrames >= 3) window.__shotReady = true;
  }
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);

window.__lapflip = G; // playtest/debug handle
