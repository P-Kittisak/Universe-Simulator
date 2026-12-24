# Development guide

Node.js 22.12 or newer. `npm install`, then:

| Command | Purpose |
|---|---|
| `npm run dev` | development server, http://localhost:4111 |
| `npm run typecheck` | TypeScript, strict |
| `npm test` | unit tests (about 2 s) |
| `npm run build` | type check and production build into `dist/` |
| `npm run test:e2e` | browser tests against `dist/`; needs `npm run build` first and an installed Google Chrome |
| `node scripts/serve.mjs 4174 phone` | serves `dist/` to phones in the same network (`start-phone.cmd`) |
| `node scripts/perf.mjs` | frame rates, memory; needs a build |
| `node scripts/physics-report.mjs` | accuracy and speed of the physics |
| `node scripts/previews.mjs previews 1/1 [ids]` | renders scenario pictures (`thumbs` for the library); the development server must run |
| `node scripts/shot.mjs <folder> name=scenario` | screenshots with the real graphics card |
| `node scripts/fetch-ephemeris.mjs` | new start positions from JPL Horizons |
| `bash scripts/fetch-assets.sh`, `node scripts/build-assets.mjs` | rebuild the textures |

## Tests

- `tests/unit/gravity`: force law, circular, elliptic and binary orbits, figure eight, reversibility, Barnes-Hut, elements, JPL.
- `tests/unit/engine`: frame-rate independence, reverse play, save and continue, conservation in collisions, Roche limit, supernova, editing.
- `tests/unit/processes`: climate, stars, collision laws. `scenarios`: every scenario runs and keeps its promise. `storage`, `i18n`.
- `tests/e2e`: the ten steps of "first playable" from the brief, mouse, touch, reverse, import and export, refresh and links, layout at five sizes, every scenario without console errors.

Physics changes: run `npm test` and compare `physics-report` with [PHYSICS.md](PHYSICS.md).

## How to add

**A library object**: one line in [library.ts](../src/objects/presets/library.ts), its Thai name in [names.ts](../src/localization/names.ts), then render its picture with `previews.mjs thumbs 1/1 <id>`.

**A scenario**: an entry in [scenarios.ts](../src/objects/presets/scenarios.ts), title and description in [scenarioText.ts](../src/localization/scenarioText.ts), then its preview. The tests fail until all of these exist.

**A text**: `key: [English, Thai]` in [dict.ts](../src/localization/dict.ts), used as `t('key')`.

**A property of bodies**: `BodyData` in [body.ts](../src/types/body.ts), reading and limits in [serialize.ts](../src/storage/serialize.ts), a control in [Inspector.tsx](../src/components/panels/Inspector.tsx) through `patchBody`.

## Publishing

Every push to `main` runs the unit tests, builds, and republishes GitHub Pages ([pages.yml](../.github/workflows/pages.yml)), so a push is a public release. `dist/` is a static site with relative paths; any other web server will do too. HTTPS (or localhost) is needed for share links and clipboard. Keep the credits in the About dialog: the planet textures require it ([ASSETS.md](ASSETS.md)).
