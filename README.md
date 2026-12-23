# LAPFLIP — the circuit flips every lap

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/dimas8xz-debug/lapflip/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/dimas8xz-debug/lapflip/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Every lap, the circuit flips mirror-image — and your ghost from the last lap
races beside you. Pass your ghost to steal its boost.**

A complete kart racer with one twist: crossing the line doesn't just start the
next lap, it **mirrors the whole track**. Left-handers become right-handers,
item rows swap sides, the minimap flips, and the racing line you just learned
is now backwards. Your previous lap is recorded and replayed next to you as a
translucent ghost — catch and pass it and you steal a **Ghost Boost**. Lap 3
flips the world back, so no two laps are ever driven the same way twice.

## The numbers

- **12 named circuits** — Sunset Dunes, Neon Harbor, Pinewood Pass, Candy
  Volcano, Crystal Cavern, Sakura Circuit, Frostbite Ridge, Bamboo Hollow,
  Coral Coast, Ember Foundry, Moonlit Oasis, Prism Peaks — each with its own
  palette, sky, roadside cast (palms, crystals, lanterns, sakura…) and
  handling character (hill and curve profiles).
- **242 tracks validated, 0 failures** — a headless autotest generates 12
  circuits × 20 seeds plus daily-seed checks (218,130 segments, 4,359 item
  rows, 1,251 boost pads) and proves every loop closes, every corner is
  bounded, every item row is on-road, and **every LAP FLIP is a true mirror**
  (negated curves, identical corner severity).
- **8-kart grid**, 3 laps, live standings, lap counter, minimap that mirrors
  with the circuit, speedometer, best-lap tracking.
- **3 original items** — Pepper Turbo, Bubble Aegis shield, Grease Slick —
  with position-weighted roulette (trailing racers get better odds), plus
  cyan boost pads and drift mini-turbos (two charge levels).
- **4 modes**: single race on any circuit, **Grand Prix** (4 races, points
  table, final standings), **Daily Circuit** (date-seeded track, same for
  everyone that day), and best-time chasing per circuit (saved locally).

## Systems

- **LAP FLIP** — curve, scenery, item lanes, rival lines and minimap all
  mirror each lap, with banner, flash, particle burst and a pitch-diving
  synth sweep.
- **Ghost racing** — your last lap replayed beside you with a live delta chip
  ("GHOST +0.2s — CATCH IT!"); passing it steals a boost.
- **Rival AI** — 7 named racers with individual skill, corner braking,
  rubber-banding, lane wandering, item use (boosts, shields, dropped slicks)
  and collision bumps.
- **Driving model** — centrifugal cornering force, off-road slowdown with
  dust, drift charge sparks, spin-outs, shield blocks, countdown grid with
  camera pull-back, finish projection for unfinished rivals.
- **Synth audio** — engine pitch follows speed, drift/item/flip/fanfare SFX,
  all WebAudio, no audio files, persistent mute.
- **Android touch + PC**: on-screen steer/gas/brake/drift/item buttons,
  keyboard (arrows/WASD, Shift drift, Space item, Esc pause, R restart),
  mouse menus. **Offline, zero network, zero assets** — every kart, tree and
  crystal is drawn by code.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
node serve.ts        # http://localhost:8080
```

Verify the content yourself:

```sh
node autotest.mjs    # 242 tracks validated, 0 failures
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

MIT licensed. Built for the make.fun kart racer bounty
(best-kart-racer-game-20261222-1600).
