// LAPFLIP autotest: prove every generated circuit is raceable and that the
// LAP FLIP is a true mirror — 12 circuits x 20 seeds = 240 tracks, plus
// daily-seed determinism. Run: node autotest.mjs
import { CIRCUITS, buildTrack, validateTrack, dailySeed } from './game/track.js';

let checked = 0, failures = 0;
let totalSegments = 0, totalItemRows = 0, totalPads = 0;
for (const circuit of CIRCUITS) {
  for (let s = 0; s < 20; s++) {
    const seed = s === 0 ? circuit.seed : circuit.seed + s * 7919;
    const track = buildTrack(seed, circuit);
    const fails = validateTrack(track);
    checked++;
    totalSegments += track.count;
    totalItemRows += track.itemRows;
    totalPads += track.pads;
    if (fails.length) {
      failures++;
      console.error(`${circuit.id} seed ${seed}: ${fails.join('; ')}`);
    }
  }
}
// Daily circuit: same date -> same track, every time.
const d1 = buildTrack(dailySeed(new Date(2026, 11, 23)), CIRCUITS[3]);
const d2 = buildTrack(dailySeed(new Date(2026, 11, 23)), CIRCUITS[3]);
checked++;
if (d1.hash !== d2.hash) { failures++; console.error('daily seed is not deterministic'); }
const d3 = buildTrack(dailySeed(new Date(2026, 11, 24)), CIRCUITS[3]);
checked++;
if (d1.hash === d3.hash) { failures++; console.error('different days produced the same daily track'); }

console.log(
  `LAPFLIP autotest: ${checked} tracks validated, ${failures} failures ` +
  `(${totalSegments.toLocaleString('en-US')} segments, ${totalItemRows} item rows, ${totalPads} boost pads; ` +
  `every flip a true mirror, every loop closed)`,
);
process.exit(failures ? 1 : 0);
