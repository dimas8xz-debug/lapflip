// LAPFLIP track generation — pure, seeded, shared by the game and autotest.mjs.
// A track is a loop of segments. Each segment has a curve (signed; the LAP FLIP
// mechanic negates it every lap), a height y, roadside sprites, and optionally
// an item-box row or a boost pad. Everything is procedural from a seed, so the
// 12 named circuits plus the daily circuit are endless but reproducible.

export const SEG_LEN = 200;          // world units per segment
export const RUMBLE = 3;             // segments per colour band
export const ROAD_W = 2000;          // half-width of the road in world units
export const MAX_CURVE = 6;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CIRCUITS = [
  { id: 'sunset-dunes',   name: 'Sunset Dunes',   seed: 1101, sprite: 'cactus',  sky: ['#2b1055', '#ff7e47'], sun: '#ffd166', far: '#7b2d5b', near: '#4a1942', ground: ['#e8a15c', '#dd9250'], road: ['#4b4b57', '#454551'], rumble: ['#e63946', '#f1faee'], lane: '#ffe8b3', fog: '#ff9e6b', stars: false, hills: 0.7, curves: 0.8 },
  { id: 'neon-harbor',    name: 'Neon Harbor',    seed: 2202, sprite: 'lamp',    sky: ['#050520', '#123a6d'], sun: '#e0fbfc', far: '#0d2b4d', near: '#081c33', ground: ['#123524', '#0f2e1f'], road: ['#2e3440', '#2a303b'], rumble: ['#00f5d4', '#0b132b'], lane: '#9bf6ff', fog: '#123a6d', stars: true,  hills: 0.3, curves: 1.0 },
  { id: 'pinewood-pass',  name: 'Pinewood Pass',  seed: 3303, sprite: 'pine',    sky: ['#3a86ff', '#bde0fe'], sun: '#fff3b0', far: '#5a7d5a', near: '#386641', ground: ['#6a994e', '#5f8c45'], road: ['#55565e', '#4f5058'], rumble: ['#bc4749', '#f2e8cf'], lane: '#ffffff', fog: '#bde0fe', stars: false, hills: 1.2, curves: 1.0 },
  { id: 'candy-volcano',  name: 'Candy Volcano',  seed: 4404, sprite: 'rock',    sky: ['#3d0c02', '#c1440e'], sun: '#ffb703', far: '#6a040f', near: '#370617', ground: ['#5c374c', '#52303f'], road: ['#3f3d56', '#3a3850'], rumble: ['#ffba08', '#370617'], lane: '#ffe5d9', fog: '#c1440e', stars: false, hills: 1.0, curves: 0.9 },
  { id: 'crystal-cavern', name: 'Crystal Cavern', seed: 5505, sprite: 'crystal', sky: ['#10002b', '#3c096c'], sun: '#e0aaff', far: '#240046', near: '#16002e', ground: ['#2b2d5c', '#252753'], road: ['#3a3a5e', '#343456'], rumble: ['#c77dff', '#10002b'], lane: '#e0aaff', fog: '#3c096c', stars: true,  hills: 0.5, curves: 1.1 },
  { id: 'sakura-circuit', name: 'Sakura Circuit', seed: 6606, sprite: 'sakura',  sky: ['#ff5d8f', '#ffd6e0'], sun: '#fff3b0', far: '#c9184a', near: '#a4133c', ground: ['#95d5b2', '#85c69f'], road: ['#6d6875', '#655f6e'], rumble: ['#ff4d6d', '#fff0f3'], lane: '#ffffff', fog: '#ffc2d1', stars: false, hills: 0.6, curves: 1.0 },
  { id: 'frostbite-ridge',name: 'Frostbite Ridge',seed: 7707, sprite: 'snowpine',sky: ['#023e8a', '#caf0f8'], sun: '#ffffff', far: '#0077b6', near: '#03045e', ground: ['#edf6f9', '#ddeef5'], road: ['#495057', '#42484f'], rumble: ['#e63946', '#ffffff'], lane: '#caf0f8', fog: '#caf0f8', stars: false, hills: 1.3, curves: 0.9 },
  { id: 'bamboo-hollow',  name: 'Bamboo Hollow',  seed: 8808, sprite: 'bamboo',  sky: ['#606c38', '#fefae0'], sun: '#fff3b0', far: '#606c38', near: '#283618', ground: ['#7f9c4a', '#728c40'], road: ['#5a5148', '#534b42'], rumble: ['#dda15e', '#283618'], lane: '#fefae0', fog: '#dde5b6', stars: false, hills: 0.8, curves: 1.2 },
  { id: 'coral-coast',    name: 'Coral Coast',    seed: 9909, sprite: 'palm',    sky: ['#0077b6', '#90e0ef'], sun: '#ffe66d', far: '#0096c7', near: '#023e8a', ground: ['#f4e1a6', '#ecd493'], road: ['#5b5b66', '#54545f'], rumble: ['#ff6b6b', '#ffffff'], lane: '#ffffff', fog: '#ade8f4', stars: false, hills: 0.4, curves: 1.0 },
  { id: 'ember-foundry',  name: 'Ember Foundry',  seed: 10110, sprite: 'sign',   sky: ['#1a1a2e', '#533483'], sun: '#ff9e00', far: '#2d2d44', near: '#16213e', ground: ['#3d405b', '#353852'], road: ['#2b2d42', '#26283c'], rumble: ['#ff8500', '#1a1a2e'], lane: '#ffd60a', fog: '#533483', stars: true,  hills: 0.5, curves: 1.1 },
  { id: 'moonlit-oasis',  name: 'Moonlit Oasis',  seed: 11111, sprite: 'palm',   sky: ['#03071e', '#370617'], sun: '#f8edeb', far: '#370617', near: '#22040f', ground: ['#9d6b53', '#8f604b'], road: ['#43434e', '#3d3d47'], rumble: ['#faa307', '#370617'], lane: '#ffba08', fog: '#6a040f', stars: true,  hills: 0.7, curves: 0.9 },
  { id: 'prism-peaks',    name: 'Prism Peaks',    seed: 12112, sprite: 'crystal',sky: ['#7209b7', '#4cc9f0'], sun: '#f72585', far: '#560bad', near: '#3a0ca3', ground: ['#4361ee', '#3a55d6'], road: ['#34344e', '#2f2f47'], rumble: ['#f72585', '#4cc9f0'], lane: '#ffffff', fog: '#7209b7', stars: true,  hills: 1.4, curves: 1.2 },
];

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Build one circuit loop. `seed` fully determines it; `circuit` tunes flavour.
export function buildTrack(seed, circuit) {
  const rng = mulberry32(seed);
  const segs = [];
  const addSeg = (curve, y) => {
    const n = segs.length;
    segs.push({
      index: n, curve, y,
      sprites: [],        // {kind, offset} offset in road-half-widths, |offset|>1.15
      items: null,        // null or [laneOffset,...] item-box row
      pad: false,         // boost pad
      color: Math.floor(n / RUMBLE) % 2,
    });
  };
  const lastY = () => (segs.length ? segs[segs.length - 1].y : 0);
  const addRoad = (enter, hold, leave, curve, dy) => {
    const startY = lastY();
    const endY = startY + dy * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSeg(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSeg(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSeg(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  };
  const straight = (len = 25) => addRoad(len, len, len, 0, 0);
  const hill = (len, dy) => addRoad(len, len, len, 0, dy);
  const curveRoad = (len, curve, dy) => addRoad(len, len, len, curve, dy);
  const S = (lo, hi) => lo + rng() * (hi - lo);
  const pickCurve = () => {
    const mag = S(1.6, 4.6) * circuit.curves;
    return clamp((rng() < 0.5 ? -1 : 1) * mag, -MAX_CURVE, MAX_CURVE);
  };

  // Opening straight (start grid + first item row live here).
  straight(18);
  const sections = 10 + Math.floor(rng() * 4); // 10..13 feature sections
  for (let i = 0; i < sections; i++) {
    const kind = rng();
    const len = Math.floor(S(14, 26));
    const dy = S(-10, 10) * circuit.hills;
    if (kind < 0.55) curveRoad(len, pickCurve(), dy);
    else if (kind < 0.75) { curveRoad(len, pickCurve(), dy); curveRoad(len, pickCurve(), -dy * S(0.4, 1)); } // S-bend
    else if (kind < 0.9) hill(len, dy * 1.2);
    else straight(Math.floor(S(10, 18)));
  }
  // Bring height smoothly back to zero so the loop closes.
  const dyBack = -lastY() / SEG_LEN;
  const closeLen = Math.max(20, Math.min(70, Math.ceil(Math.abs(dyBack) * 1.6)));
  addRoad(closeLen, closeLen, closeLen, 0, dyBack);
  // Force exact closure.
  const drift = segs[segs.length - 1].y;
  for (let i = 0; i < segs.length; i++) segs[i].y -= drift * (i / segs.length);

  const N = segs.length;
  // Roadside sprites: denser on curves, both sides, never on the road.
  for (let i = 0; i < N; i++) {
    const seg = segs[i];
    if (i % 2 === 0 && rng() < 0.85) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({ kind: circuit.sprite, offset: side * S(1.7, 3.4), scale: S(0.8, 1.5), variant: Math.floor(rng() * 3) });
    }
    if (i % 3 === 0 && rng() < 0.6) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({ kind: rng() < 0.3 ? 'sign' : circuit.sprite, offset: side * S(1.45, 2.2), scale: S(0.7, 1.1), variant: Math.floor(rng() * 3) });
    }
    if (Math.abs(seg.curve) > 3.2 && i % 4 === 0) {
      // Chevron sign on the outside of hard corners.
      seg.sprites.push({ kind: 'chevron', offset: -Math.sign(seg.curve) * 1.5, scale: 1, variant: seg.curve > 0 ? 1 : 0 });
    }
  }
  // Item-box rows: first one early (visible in the opening seconds), then spaced.
  let nextItem = 42;
  let itemRows = 0;
  while (nextItem < N - 30) {
    segs[nextItem].items = [-0.55, 0, 0.55];
    itemRows++;
    nextItem += Math.floor(S(38, 58));
  }
  // Boost pads on straights.
  let pads = 0;
  for (let i = 60; i < N - 40; i += Math.floor(S(70, 110))) {
    if (Math.abs(segs[i].curve) < 1.2) { segs[i].pad = true; pads++; }
  }
  // Start/finish gantry markers.
  segs[6].gantry = true;

  return {
    seed, circuit, segments: segs, count: N,
    length: N * SEG_LEN, itemRows, pads,
    hash: trackHash(segs),
  };
}

export function trackHash(segs) {
  let h = 2166136261;
  for (const s of segs) {
    h ^= (Math.round(s.curve * 1000) + 10000) & 0xffff;
    h = Math.imul(h, 16777619);
    h ^= (Math.round(s.y) + 100000) & 0xffff;
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

// The LAP FLIP: every curve negates, so the circuit mirrors. These invariants
// are what autotest proves for hundreds of generated tracks.
export function flippedCurves(track) {
  return track.segments.map((s) => -s.curve);
}

export function validateTrack(track) {
  const fails = [];
  const segs = track.segments;
  const N = segs.length;
  if (N < 450 || N > 1750) fails.push(`segment count ${N} out of bounds`);
  let curveSum = 0, maxCurve = 0, maxStep = 0, sprites = 0, itemRows = 0, pads = 0;
  for (let i = 0; i < N; i++) {
    const s = segs[i];
    curveSum += s.curve;
    maxCurve = Math.max(maxCurve, Math.abs(s.curve));
    const next = segs[(i + 1) % N];
    maxStep = Math.max(maxStep, Math.abs(next.y - s.y));
    sprites += s.sprites.length;
    if (s.items) {
      itemRows++;
      if (s.items.length !== 3) fails.push(`item row at ${i} has ${s.items.length} boxes`);
      for (const lane of s.items) if (Math.abs(lane) > 0.9) fails.push(`item lane ${lane} off road`);
    }
    if (s.pad) pads++;
    for (const sp of s.sprites) if (Math.abs(sp.offset) < 1.2) fails.push(`sprite on road at ${i}`);
  }
  if (maxCurve > MAX_CURVE + 0.001) fails.push(`curve ${maxCurve} exceeds ${MAX_CURVE}`);
  if (maxStep > SEG_LEN * 1.2) fails.push(`height step ${maxStep} too steep`);
  if (Math.abs(segs[0].y) > 1) fails.push(`loop does not close: start y=${segs[0].y}`);
  if (itemRows < 4) fails.push(`only ${itemRows} item rows`);
  if (sprites < N * 0.5) fails.push(`only ${sprites} sprites`);
  // Start straight must be flat and straight for the grid.
  for (let i = 0; i < 30; i++) if (Math.abs(segs[i].curve) > 0.01) { fails.push('start straight is curved'); break; }
  // Flip symmetry: negated curves sum to the negated total, same magnitudes.
  const flip = flippedCurves(track);
  const flipSum = flip.reduce((a, b) => a + b, 0);
  if (Math.abs(flipSum + curveSum) > 1e-6) fails.push('flip is not a true mirror');
  const magA = segs.reduce((a, s) => a + Math.abs(s.curve), 0);
  const magB = flip.reduce((a, c) => a + Math.abs(c), 0);
  if (Math.abs(magA - magB) > 1e-6) fails.push('flip changes corner severity');
  return fails;
}

export function dailySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
