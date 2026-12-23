// LAPFLIP procedural sprites: every kart and roadside object is drawn once to
// an offscreen canvas at race start (per circuit theme), then blitted. No image
// files, no network — the whole game is code.

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
};

// Rear-view kart, 240x180, drawn facing away from camera. `ghost` renders the
// translucent cyan lap-ghost version.
export function makeKart(body, accent, helmet, ghost = false) {
  const c = canvas(240, 180);
  const g = c.getContext('2d');
  const B = ghost ? 'rgba(120,240,255,0.55)' : body;
  const Bd = ghost ? 'rgba(60,180,220,0.55)' : shade(body, 0.62);
  const A = ghost ? 'rgba(200,250,255,0.6)' : accent;
  const H = ghost ? 'rgba(170,245,255,0.65)' : helmet;
  const tyre = ghost ? 'rgba(40,90,120,0.6)' : '#191a1f';
  const hub = ghost ? 'rgba(200,250,255,0.7)' : '#d9dee6';
  g.lineJoin = 'round';
  // shadow blob
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath(); g.ellipse(120, 166, 104, 14, 0, 0, Math.PI * 2); g.fill();
  // rear wheels (big) + front wheels (small, peeking out)
  const wheel = (x, y, w, h) => {
    g.fillStyle = tyre;
    g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, w * 0.32); g.fill();
    g.fillStyle = hub;
    g.beginPath(); g.ellipse(x, y, w * 0.26, h * 0.26, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = ghost ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.20)';
    g.beginPath(); g.roundRect(x - w / 2 + 3, y - h / 2 + 4, w * 0.28, h - 8, 6); g.fill();
  };
  wheel(38, 118, 34, 52); wheel(202, 118, 34, 52);
  wheel(30, 138, 44, 66); wheel(210, 138, 44, 66);
  // rear wing
  g.fillStyle = Bd;
  g.beginPath(); g.roundRect(52, 44, 136, 20, 8); g.fill();
  g.fillStyle = A;
  g.beginPath(); g.roundRect(52, 44, 136, 8, 4); g.fill();
  g.fillStyle = Bd;
  g.fillRect(78, 62, 12, 30); g.fillRect(150, 62, 12, 30);
  // body shell
  const grad = g.createLinearGradient(0, 70, 0, 160);
  grad.addColorStop(0, B); grad.addColorStop(1, Bd);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(48, 152); g.quadraticCurveTo(44, 104, 78, 92);
  g.lineTo(162, 92); g.quadraticCurveTo(196, 104, 192, 152);
  g.quadraticCurveTo(120, 164, 48, 152); g.fill();
  // side pods + stripe
  g.fillStyle = A;
  g.beginPath(); g.roundRect(52, 122, 136, 13, 6); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath(); g.roundRect(104, 96, 32, 40, 8); g.fill();
  g.fillStyle = ghost ? 'rgba(10,60,90,0.8)' : '#14161c';
  g.font = '900 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('↺', 120, 117);
  // seat + driver torso
  g.fillStyle = ghost ? 'rgba(50,140,180,0.6)' : '#23252e';
  g.beginPath(); g.roundRect(88, 66, 64, 40, 12); g.fill();
  g.fillStyle = A;
  g.beginPath(); g.roundRect(96, 74, 48, 30, 10); g.fill();
  // arms to wheel
  g.strokeStyle = A; g.lineWidth = 13; g.lineCap = 'round';
  g.beginPath(); g.moveTo(98, 82); g.lineTo(76, 98); g.stroke();
  g.beginPath(); g.moveTo(142, 82); g.lineTo(164, 98); g.stroke();
  // helmet
  const hg = g.createRadialGradient(108, 38, 6, 120, 52, 34);
  hg.addColorStop(0, ghost ? 'rgba(230,255,255,0.8)' : '#ffffff');
  hg.addColorStop(0.35, H); hg.addColorStop(1, ghost ? 'rgba(60,180,220,0.6)' : shade(helmet, 0.6));
  g.fillStyle = hg;
  g.beginPath(); g.arc(120, 52, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = A;
  g.beginPath(); g.roundRect(112, 22, 16, 34, 8); g.fill(); // centre stripe
  g.fillStyle = 'rgba(20,24,34,0.9)';
  g.beginPath(); g.roundRect(94, 58, 52, 10, 5); g.fill(); // visor shadow line (back strap)
  // exhausts
  g.fillStyle = ghost ? 'rgba(160,230,250,0.7)' : '#9aa3b2';
  g.beginPath(); g.roundRect(70, 146, 20, 12, 5); g.fill();
  g.beginPath(); g.roundRect(150, 146, 20, 12, 5); g.fill();
  g.fillStyle = '#101216';
  g.beginPath(); g.ellipse(80, 152, 6, 4, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(160, 152, 6, 4, 0, 0, Math.PI * 2); g.fill();
  return c;
}

export const KART_COLORS = [
  { name: 'YOU',   body: '#e63946', accent: '#ffd166', helmet: '#e63946' },
  { name: 'VEX',   body: '#4361ee', accent: '#4cc9f0', helmet: '#3a0ca3' },
  { name: 'MIRA',  body: '#2a9d8f', accent: '#e9c46a', helmet: '#264653' },
  { name: 'KOBO',  body: '#f77f00', accent: '#003049', helmet: '#fcbf49' },
  { name: 'LUNA',  body: '#7209b7', accent: '#f72585', helmet: '#b5179e' },
  { name: 'PIKO',  body: '#06d6a0', accent: '#073b4c', helmet: '#ffd166' },
  { name: 'SABLE', body: '#343a40', accent: '#e0aaff', helmet: '#212529' },
  { name: 'ROOK',  body: '#f1faee', accent: '#e63946', helmet: '#457b9d' },
];

// Roadside sprite painters. Each draws into a 200x260 canvas, base at bottom.
const PAINTERS = {
  pine(g, v) {
    g.fillStyle = '#5b3a29'; g.fillRect(92, 205, 16, 55);
    const greens = ['#1b4332', '#2d6a4f', '#40916c'];
    for (let i = 0; i < 3; i++) {
      g.fillStyle = greens[(i + v) % 3];
      const w = 150 - i * 38, y = 215 - i * 62;
      g.beginPath(); g.moveTo(100 - w / 2, y); g.lineTo(100, y - 95); g.lineTo(100 + w / 2, y); g.closePath(); g.fill();
    }
  },
  snowpine(g, v) {
    PAINTERS.pine(g, v);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 3; i++) {
      const w = 90 - i * 24, y = 196 - i * 62;
      g.beginPath(); g.moveTo(100 - w / 2, y); g.lineTo(100, y - 52); g.lineTo(100 + w / 2, y); g.closePath(); g.fill();
    }
  },
  palm(g, v) {
    g.strokeStyle = '#8a5a3b'; g.lineWidth = 15; g.lineCap = 'round';
    g.beginPath(); g.moveTo(100, 260); g.quadraticCurveTo(112, 170, 128, 105); g.stroke();
    g.strokeStyle = ['#2a9d4f', '#35b558', '#1f7a3d'][v % 3]; g.lineWidth = 11;
    for (let i = 0; i < 7; i++) {
      const a = -0.25 - i * 0.42;
      g.beginPath(); g.moveTo(128, 105);
      g.quadraticCurveTo(128 + Math.cos(a) * 62, 105 + Math.sin(a) * 52 - 26, 128 + Math.cos(a) * 92, 105 + Math.sin(a) * 78 + 18);
      g.stroke();
    }
    g.fillStyle = '#6b4226';
    g.beginPath(); g.arc(118, 112, 9, 0, 7); g.arc(138, 114, 9, 0, 7); g.fill();
  },
  cactus(g, v) {
    const greens = ['#2d6a4f', '#40916c', '#1b7a43'];
    g.fillStyle = greens[v % 3];
    g.beginPath(); g.roundRect(82, 70, 36, 190, 18); g.fill();
    g.beginPath(); g.roundRect(38, 120, 26, 70, 13); g.fill();
    g.beginPath(); g.roundRect(38, 168, 52, 24, 12); g.fill();
    g.beginPath(); g.roundRect(138, 96, 26, 84, 13); g.fill();
    g.beginPath(); g.roundRect(112, 158, 52, 24, 12); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(94, 78, 6, 174);
    g.fillStyle = '#ff8fab';
    g.beginPath(); g.arc(100, 66, 11, 0, 7); g.fill();
  },
  crystal(g, v) {
    const cols = [['#c77dff', '#7b2cbf'], ['#4cc9f0', '#4361ee'], ['#f72585', '#7209b7']][v % 3];
    const shard = (x, h, w, lean) => {
      const grad = g.createLinearGradient(x, 260 - h, x, 260);
      grad.addColorStop(0, cols[0]); grad.addColorStop(1, cols[1]);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x - w, 260); g.lineTo(x + lean, 260 - h); g.lineTo(x + w, 260); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath(); g.moveTo(x, 260); g.lineTo(x + lean, 260 - h); g.lineTo(x + w * 0.4, 260); g.closePath(); g.fill();
    };
    shard(70, 150, 34, -14); shard(112, 225, 42, 10); shard(148, 120, 28, 18);
  },
  bamboo(g, v) {
    for (let i = 0; i < 5; i++) {
      const x = 52 + i * 26 + (v * 7) % 9;
      g.fillStyle = ['#588157', '#3a5a40', '#74a12e'][i % 3];
      g.fillRect(x - 7, 30 + (i % 2) * 26, 14, 230);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      for (let y = 70; y < 250; y += 44) g.fillRect(x - 7, y + (i % 2) * 26, 14, 5);
      g.strokeStyle = '#74a12e'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, 60 + (i % 2) * 26); g.quadraticCurveTo(x + 34, 44, x + 48, 66); g.stroke();
      g.beginPath(); g.moveTo(x, 96 + (i % 2) * 26); g.quadraticCurveTo(x - 32, 80, x - 44, 102); g.stroke();
    }
  },
  sakura(g, v) {
    g.strokeStyle = '#4a2c2a'; g.lineWidth = 17; g.lineCap = 'round';
    g.beginPath(); g.moveTo(100, 260); g.quadraticCurveTo(96, 190, 104, 140); g.stroke();
    g.lineWidth = 10;
    g.beginPath(); g.moveTo(102, 165); g.quadraticCurveTo(66, 140, 48, 112); g.stroke();
    g.beginPath(); g.moveTo(103, 150); g.quadraticCurveTo(140, 128, 156, 100); g.stroke();
    const pinks = ['#ff8fab', '#ffb3c6', '#ffc2d1'];
    const blobs = [[100, 84, 58], [52, 112, 40], [152, 104, 42], [78, 128, 36], [128, 130, 34]];
    blobs.forEach(([x, y, r], i) => {
      g.fillStyle = pinks[(i + v) % 3];
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    });
    g.fillStyle = 'rgba(255,255,255,0.5)';
    blobs.forEach(([x, y, r]) => { g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.4, 0, 7); g.fill(); });
  },
  rock(g, v) {
    const cols = ['#6c757d', '#868e96', '#5c6770'];
    g.fillStyle = cols[v % 3];
    g.beginPath();
    g.moveTo(28, 260); g.lineTo(48, 150); g.lineTo(96, 96); g.lineTo(150, 128); g.lineTo(176, 260); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.moveTo(96, 96); g.lineTo(150, 128); g.lineTo(120, 260); g.lineTo(74, 260); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.moveTo(28, 260); g.lineTo(48, 150); g.lineTo(74, 260); g.closePath(); g.fill();
  },
  lamp(g, v) {
    g.fillStyle = '#22223b'; g.fillRect(95, 80, 10, 180);
    g.beginPath(); g.roundRect(70, 252, 60, 10, 4); g.fill();
    const glow = g.createRadialGradient(100, 62, 4, 100, 62, 58);
    glow.addColorStop(0, 'rgba(255,240,180,0.95)');
    glow.addColorStop(0.35, 'rgba(255,214,120,0.45)');
    glow.addColorStop(1, 'rgba(255,214,120,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(100, 62, 58, 0, 7); g.fill();
    g.fillStyle = ['#ffe9a8', '#a8f0ff', '#ffc2d1'][v % 3];
    g.beginPath(); g.arc(100, 62, 17, 0, 7); g.fill();
    g.fillStyle = '#22223b';
    g.beginPath(); g.moveTo(76, 52); g.lineTo(100, 30); g.lineTo(124, 52); g.closePath(); g.fill();
  },
  sign(g, v) {
    g.fillStyle = '#3a3a44'; g.fillRect(94, 130, 12, 130);
    const cols = ['#e63946', '#4361ee', '#f77f00'];
    g.fillStyle = cols[v % 3];
    g.beginPath(); g.roundRect(28, 52, 144, 84, 12); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 6;
    g.beginPath(); g.roundRect(38, 62, 124, 64, 8); g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '900 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('↺', 100, 96);
  },
  chevron(g, v) {
    // v=1: corner bends right (sign points right), v=0: left.
    g.fillStyle = '#2b2d42'; g.fillRect(94, 150, 12, 110);
    g.fillStyle = '#ffd60a';
    g.beginPath(); g.roundRect(24, 66, 152, 92, 10); g.fill();
    g.strokeStyle = '#14161c'; g.lineWidth = 7;
    g.beginPath(); g.roundRect(24, 66, 152, 92, 10); g.stroke();
    g.fillStyle = '#14161c';
    const dir = v ? 1 : -1;
    for (let i = 0; i < 2; i++) {
      const cx = 100 + dir * (i * 52 - 26);
      g.beginPath();
      g.moveTo(cx - dir * 18, 84); g.lineTo(cx + dir * 20, 112); g.lineTo(cx - dir * 18, 140);
      g.lineTo(cx - dir * 18, 122); g.lineTo(cx + dir * 2, 112); g.lineTo(cx - dir * 18, 102);
      g.closePath(); g.fill();
    }
  },
};

export function makeRoadside(kind, variant) {
  const c = canvas(200, 260);
  const g = c.getContext('2d');
  // soft ground shadow
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath(); g.ellipse(100, 254, 74, 10, 0, 0, Math.PI * 2); g.fill();
  (PAINTERS[kind] || PAINTERS.pine)(g, variant);
  return c;
}

// Floating item box: golden cube with a star, drawn per-frame for spin/bob,
// but the face art is pre-rendered.
export function makeItemBox() {
  const c = canvas(120, 120);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 8, 0, 112);
  grad.addColorStop(0, '#ffe66d'); grad.addColorStop(0.5, '#ffb703'); grad.addColorStop(1, '#fb8500');
  g.fillStyle = grad;
  g.beginPath(); g.roundRect(10, 10, 100, 100, 18); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 6;
  g.beginPath(); g.roundRect(18, 18, 84, 84, 13); g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '900 58px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(160,70,0,0.8)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
  g.fillText('★', 60, 64);
  return c;
}
