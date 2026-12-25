// Measures the production build on this computer's graphics card. npm run build, then: node scripts/perf.mjs [W H]
// Prints a Markdown table. Frame rate is not capped by the display (vertical sync is off).
import { chromium } from '@playwright/test'
import { preview } from 'vite'
const [W, H] = [+(process.argv[2] ?? 1920), +(process.argv[3] ?? 1080)], server = await preview({ preview: { port: 4119, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-precise-memory-info'] })
const page = await browser.newPage({ viewport: { width: W, height: H } }); await page.addInitScript(() => localStorage.setItem('universe-simulator.intro', '1') ?? localStorage.setItem('universe-simulator.settings', JSON.stringify({ lang: 'en', autoQuality: false })))
const t0 = Date.now(); await page.goto('http://localhost:4119/'); await page.waitForFunction(() => globalThis.universe?.view.ready && !document.querySelector('.loading'), null, { timeout: 60000 }); console.log(`Ready to use after ${Date.now() - t0} ms (local server, empty cache). Window ${W} x ${H}.\n`)
const measure = () => page.evaluate(() => new Promise(done => { const g = [], s = [], r = []; let last = performance.now(); const end = last + 2500, f = now => { g.push(now - last); last = now; const q = universe.live.stats; if (q) s.push(q.physicsMs); r.push(universe.view.renderMs); if (now < end) requestAnimationFrame(f); else { g.sort((a, b) => a - b); done({ fps: Math.round((1000 * g.length) / g.reduce((a, b) => a + b)), low: Math.round(1000 / g[Math.floor(g.length * 0.99)]), ms: r.sort((a, b) => a - b)[r.length >> 1].toFixed(2), phys: (s.reduce((a, b) => a + b, 0) / s.length).toFixed(2), n: universe.live.n, particles: universe.live.stats.particles, calls: universe.view.calls }) } }; requestAnimationFrame(f) }))
const heap = async () => { const c = await page.context().newCDPSession(page); await c.send('HeapProfiler.collectGarbage'); const m = await c.send('Runtime.getHeapUsage'); await c.detach(); return Math.round(m.usedSize / 1e6) }
console.log('| Scene | Quality | Frames per second | Slowest 1% | CPU per frame | Physics per request | Bodies | Particles | Draw calls |\n|---|---|---|---|---|---|---|---|---|')
const row = async (id, q) => { await page.evaluate(q => universe.stores.useSettings.getState().set({ quality: q }), q); if (id) await page.evaluate(i => universe.session.openScenario(i), id); await page.waitForTimeout(1300); const r = await measure(); console.log(`| ${id} | ${q} | ${r.fps} | ${r.low} | ${r.ms} ms | ${r.phys} ms | ${r.n} | ${r.particles.toLocaleString('en')} | ${r.calls} |`) }
for (const id of ['solarSystem', 'saturn', 'planetCollision', 'galaxy', 'galaxyCollision', 'gargantua']) await row(id, 'high')
for (const q of ['low', 'medium', 'ultra']) await row('galaxyCollision', q)
await page.evaluate(() => universe.stores.useSettings.getState().set({ quality: 'high' })); const ids = await page.evaluate(() => universe.scenarios()), used = []
for (let k = 0; k < 3; k++) { for (const id of ids) { await page.evaluate(i => universe.session.openScenario(i), id); await page.waitForTimeout(110) } used.push(await heap()) }
console.log(`\nJavaScript memory after opening all ${ids.length} scenarios once, twice, three times: ${used.join(', ')} MB.`)
await browser.close(); await server.close(); process.exit(0)
