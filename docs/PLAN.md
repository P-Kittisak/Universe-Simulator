# Technical implementation plan

Written before the first line of code (brief §24). The brief is the approved specification.

## Decisions

| Topic | Decision | Reason |
|---|---|---|
| Name and look | "Universe Simulator", own interface, own code | The brief forbids copying Universe Sandbox. |
| Precision | SI units, 64-bit floats in the engine; camera-relative 32-bit data on the GPU; logarithmic depth | One scene must hold a 10 km asteroid and a galaxy. |
| Engine location | One Web Worker owns the whole state | The interface never waits for physics. |
| Time | The step size depends only on the state, rounded down to a power of two; the picture is interpolated between steps | The path is the same on slow and fast computers, so runs are deterministic. |
| Too fast to compute | The clock slows down and the interface says so | Accuracy is never traded for speed (brief §18). |
| Reverse | Negative step while the past is reversible; stored checkpoint before each collision, disruption or supernova | Brief §12. |
| Collisions | Leinhardt & Stewart (2012) scaling laws | Published, depends on mass ratio, speed, angle, density. |
| Climate | 18-band energy balance model with ice, vapour and CO2 feedback | Cheap, and right for Earth, Mars and Venus. |
| Shadows | Exact sphere-on-sphere shadows in the planet shader | Shadow maps cannot span 10 orders of magnitude; this also gives real eclipses. |
| Backend | None | Optional in the brief; saves live in IndexedDB. |

## Modules

`simulation/` never imports React or three.js. `rendering/` never changes state. `state/` holds the seven Zustand stores.
`editor/` turns every edit into a command with an undo. `storage/` is the only code that touches IndexedDB.

    UI -> editor commands -> engine client -> worker (Engine -> NBody, collisions, climate, stars, particles)
    worker -> frame packet -> live buffers -> renderer (every frame)   and -> stores (10 times a second) -> UI

## Backlog, in order

1. Engine core: gravity, integrators, orbits, tests against analytic cases and JPL.
2. Worker protocol, viewport, camera, planets, trails, selection, inspector, timeline (first playable).
3. Library, placement modes, editing, undo.
4. Collisions, debris, tides, climate, stellar evolution, black holes.
5. Scenarios, saves, history, sharing.
6. Mobile layout, Thai and English, quality levels, performance work, browser tests, documents.
