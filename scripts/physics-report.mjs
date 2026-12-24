// Prints the accuracy and speed of the physics as Markdown. node scripts/physics-report.mjs
import { createServer } from 'vite'
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } }), load = p => vite.ssrLoadModule('/src/' + p)
const [{ NBody }, { Engine }, { SCENARIOS }, { MASSES }, { AU, DAY, YEAR, M_SUN, G }, eph] = await Promise.all([load('simulation/gravity/NBody.ts'), load('simulation/core/Engine.ts'), load('objects/presets/scenarios.ts'), load('objects/presets/facts.ts'), load('utils/constants.ts'), load('data/ephemeris.json')])
const opt = o => ({ gravity: 1, exponent: 2, softening: 0, theta: 0.5, treeAbove: 1e9, integrator: 'yoshida4', eta: 0.02, ...o }), run = (s, T) => { s.accel(); let t = 0, n = 0; while (t < T) { const dt = Math.min(s.suggestStep(), T - t); s.step(dt); t += dt; n++ } return n }

const names = Object.keys(MASSES).filter(n => n in eph.bodies && !['Phobos', 'Deimos', 'Mimas', 'Miranda', 'Halley'].includes(n)), s = new NBody(opt()); for (const n of names) s.add(...eph.bodies[n].p, ...eph.bodies[n].v, MASSES[n], 1); run(s, 365 * DAY)
console.log('## Positions after 365 days against JPL Horizons\n\n| Body | Error | Share of the distance travelled |\n|---|---|---|')
for (const n of ['Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) { const i = names.indexOf(n), p = eph.checkBodies[n].p, e = Math.hypot(s.x[i] - p[0], s.y[i] - p[1], s.z[i] - p[2]); console.log(`| ${n} | ${(e / 1e3).toFixed(0)} km | ${(e / (Math.hypot(...eph.bodies[n].v) * 365 * DAY) * 1e6).toFixed(2)} per million |`) }

console.log('\n## Conservation\n\n| Case | Time | Energy change | Angular momentum change |\n|---|---|---|---|')
const keep = (label, sys, T, text) => { sys.accel(); const a = sys.totals(), L = Math.hypot(...a.angular); run(sys, T); const b = sys.totals(), d = Math.hypot(...b.angular.map((x, i) => x - a.angular[i])); console.log(`| ${label} | ${text} | ${Math.abs((b.energy - a.energy) / a.energy).toExponential(1)} | ${(d / L).toExponential(1)} |`) }
for (const e of [0.0167, 0.5, 0.9]) { const q = new NBody(opt()), v = Math.sqrt((G * M_SUN * (1 + e)) / (AU * (1 - e))); q.add(0, 0, 0, 0, 0, 0, M_SUN, 1); q.add(AU * (1 - e), 0, 0, 0, v, 0, 6e24, 1); keep(`Two bodies, eccentricity ${e}`, q, 100 * YEAR, '100 orbits') }
const sol = new NBody(opt()); for (const n of ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) sol.add(...eph.bodies[n].p, ...eph.bodies[n].v, MASSES[n], 1); keep('Sun and planets', sol, 100 * YEAR, '100 years')

console.log('\n## Cost of one force calculation\n\n| Bodies | Every pair | Barnes-Hut (0.5) |\n|---|---|---|')
let r = 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647
for (const n of [30, 100, 300, 1000, 3000]) { const t = [1e9, 1].map(treeAbove => { const q = new NBody(opt({ treeAbove })); for (let i = 0; i < n; i++) q.add(rnd() * AU, rnd() * AU, rnd() * AU * 0.1, 0, 0, 0, 1e22, 1e5); for (let i = 0; i < 40; i++) q.accel(); const t0 = performance.now(); let k = 0; while (performance.now() - t0 < 500) { q.accel(); k++ } return ((performance.now() - t0) / k).toFixed(3) }); console.log(`| ${n} | ${t[0]} ms | ${t[1]} ms |`) }

console.log('\n## Fastest time rate that keeps up with 60 frames per second\n\n| Scenario | Bodies | Simulated time per second |\n|---|---|---|')
for (const id of ['solarSystem', 'innerPlanets', 'earthMoon', 'jupiter', 'planetCollision', 'galaxyCollision']) { const e = new Engine(); e.load(SCENARIOS.find(x => x.id === id).build()); const c0 = e.clock, t0 = performance.now(); while (performance.now() - t0 < 1500) e.advance(id.startsWith('galaxy') ? 1e6 * YEAR : DAY * 3, 8); const rate = (e.clock - c0) / ((performance.now() - t0) / 1e3); console.log(`| ${id} | ${e.bodies.length} | ${rate > 1e6 * YEAR ? (rate / YEAR / 1e6).toFixed(0) + ' million years' : rate > YEAR ? (rate / YEAR).toFixed(1) + ' years' : (rate / DAY).toFixed(1) + ' days'} |`) }
await vite.close(); process.exit(0)
