# Performance report

Measured on 24 December 2026: AMD Radeon RX 9060 XT, Windows 11, Chrome, production build, 1920 × 1080, frame rate not capped by the display. Repeat with `node scripts/perf.mjs` and `node scripts/physics-report.mjs`.

The goal is 60 frames per second on capable desktop hardware.

| Scene | Quality | Frames per second | Slowest 1% | CPU per frame | Physics per request | Bodies | Particles | Draw calls |
|---|---|---|---|---|---|---|---|---|
| solarSystem | high | 922 | 196 | 0.75 ms | 0.00 ms | 28 | 4,400 | 8 |
| saturn | high | 847 | 417 | 0.84 ms | 0.01 ms | 8 | 9,000 | 9 |
| planetCollision | high | 1786 | 357 | 0.40 ms | 0.00 ms | 3 | 0 | 7 |
| galaxy | high | 299 | 208 | 2.89 ms | 0.04 ms | 2 | 17,500 | 7 |
| galaxyCollision | high | 448 | 263 | 1.77 ms | 0.07 ms | 2 | 26,000 | 7 |
| gargantua | high | 388 | 58 | 2.36 ms | 0.00 ms | 2 | 0 | 3 |
| galaxyCollision | low | 1445 | 333 | 0.31 ms | 0.02 ms | 2 | 26,000 | 7 |
| galaxyCollision | medium | 581 | 333 | 1.40 ms | 0.05 ms | 2 | 26,000 | 7 |
| galaxyCollision | ultra | 316 | 213 | 2.75 ms | 0.08 ms | 2 | 26,000 | 7 |

JavaScript memory after opening all 34 scenarios once, twice, three times: 10, 10, 10 MB.

"Slowest 1%" is the frame rate during the slowest hundredth of the frames.

## Start

| | |
|---|---|
| First visit (shaders compiled by the graphics driver) | 5–8 s |
| Later visits | about 1.2 s |
| Program code | 426 kB compressed, plus 54 kB for the physics worker |
| Pictures for the first view | about 9 MB; the others load when needed |

## Physics

### Cost of one force calculation

| Bodies | Every pair | Barnes-Hut (0.5) |
|---|---|---|
| 30 | 0.006 ms | 0.014 ms |
| 100 | 0.055 ms | 0.084 ms |
| 300 | 0.511 ms | 0.448 ms |
| 1000 | 5.473 ms | 2.642 ms |
| 3000 | 43.238 ms | 11.659 ms |

### Fastest time rate that keeps up with 60 frames per second

| Scenario | Bodies | Simulated time per second |
|---|---|---|
| solarSystem | 28 | 301.0 days |
| innerPlanets | 7 | 100.2 years |
| earthMoon | 3 | 206.8 years |
| jupiter | 6 | 9.4 years |
| planetCollision | 7 | 40.3 days |
| galaxyCollision | 1 | 353 million years |

`planetCollision` is measured right after the impact, while debris has to be followed closely. `solarSystem` is limited by the fast orbit of Io and by the asteroid belt's particles.

## What was improved after measuring

| Problem | Change | Result |
|---|---|---|
| Every shader was compiled twice, the second time in the middle of play | compile for the real render target, all in parallel, and draw once behind the loading screen | no frame longer than 60 ms when opening any of the 34 scenarios for the first time (before: up to 0.9 s) |
| Galaxies at 69 frames per second | one wide haze patch for every sixth star instead of each | 299 frames per second, same look |

## Not measured

Phones and weak laptops were not available. Phone layouts and touch were tested in an emulated browser on this computer, which says nothing about the speed of a real phone. Phones start with medium quality, and the level drops by itself when the frame rate stays below 40.
