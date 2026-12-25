# Architecture

## Data flow

```
React UI ──> editor/commands (undo) ──> simulation/core/client ──message──> sim.worker ──> Engine
   ^                                                                                        │
   │ stores, 10 times a second                                                              │ gravity, collisions, tides,
   └────────────── live buffers <──────── frame packet (transferred, not copied) <──────────┘ climate, stars, particles
                        │
                        └──> rendering (every frame, reads the buffers directly, never through React)
```

- The worker owns the state. The page never computes physics; the picture never waits for it.
- Each animation frame asks the worker to advance by `speed × dt`. If it is still busy, the time is added to the next request, so requests never pile up.
- `live` holds the latest packet in plain arrays. Stores are refreshed ten times a second, which is all that text and sliders need.

## Layers

| Folder | Task | Rule |
|---|---|---|
| `simulation/` | engine, gravity, collision, climate, stellar, blackhole, particles, orbital, worker | imports neither React nor three.js; runs in Node for the tests |
| `rendering/` | materials, shaders, bodies, particles, lines, camera, post-processing | reads `live` and settings, never changes the simulation |
| `editor/` | commands with undo, placing, picking, pointer and touch | the only way the UI changes bodies |
| `state/` | seven Zustand stores: simulation, objects, selection, camera, timeline, editor, settings | no logic |
| `storage/`, `services/` | IndexedDB, file format, links; saves, autosave, pictures, recorder | the only code that touches IndexedDB |
| `objects/` | library, solar system, 34 scenarios, classification | plain data and builders |
| `audio/` | `hear.ts` decides what is heard of an event, `synth.ts` holds the recipes, `ambience.ts` the continuous sounds, `sound.ts` connects them to events, settings and tools, `probe.ts` renders sounds for the tests | everything is generated with Web Audio, no files; starts at the first touch or key, sleeps while muted or hidden |
| `components/`, `app/`, `hooks/` | user interface, start-up, actions, shortcuts | no physics |
| `localization/` | Thai and English | every visible text; a test finds untranslated strings |

## Decisions worth knowing

**Precision.** Positions are 64 bit in the worker. For the GPU everything is made relative to the camera and scaled, then converted to 32 bit; depth is logarithmic. One scene can hold a 10 m meteor and a galaxy.

**Edits while time runs.** A click arrives in the worker later than the moment the user saw. Edits therefore carry `Seen`, the state of a reference body at that moment, and the engine moves the new values along with it. Without this, a moon placed at 10 days per second would be left behind by its planet. Undo uses the same mechanism.

**Shaders.** One planet shader with a few compile-time variants (map, generated surface, gas, height map). All programs are compiled in parallel behind the loading screen into the real render target and drawn once, so nothing stutters later. Planets without a photograph get a surface painted once on the GPU from their seed.

**Shadows.** The planet shader computes sphere-on-sphere shadows directly, with half-shadow, for up to six nearby bodies. This gives correct eclipses and ring shadows at any scale, which a shadow map cannot.

**Level of detail.** Spheres have several resolutions by size on screen; textures load as 2k, 4k or 8k by need and are freed after a while; far bodies become points. Quality levels change antialiasing, texture size, particle share, and ray steps. The level drops by itself after two seconds below 40 frames per second.

**Drei** was named in the brief but is not a dependency: its controls and helpers assume ordinary scene scales, and nothing in it was used in the end.

**Backend.** None. It was optional; sharing works through links and files.

`window.universe` exposes the live state, stores and commands. The browser tests and measuring scripts use it; the app itself does not.

**Opening film.** `components/Intro.tsx` shows it while `useIntro.open` is true: at first when `universe-simulator.intro` is missing from localStorage, later from the menu. Meanwhile the canvas loop, autosave and sound rest, and keys go to the film. Tests and scripts set that key to skip it.
