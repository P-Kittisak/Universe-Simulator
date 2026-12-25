// Renders the library and scenario pictures through the real app (the dev server must run).
// node scripts/previews.mjs thumbs|previews [part/parts] [id ...]
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
const [what, part = '1/1', ...only] = process.argv.slice(2), [k, of] = part.split('/').map(Number), thumbs = what === 'thumbs', dir = `public/${what}`
mkdirSync(dir, { recursive: true })
/** Milliseconds to wait before the picture, and script to run first, where the opening moment is not the interesting one. */
const SPECIAL = JSON.parse(process.env.SPECIAL ?? 'null') ?? (await import('./previews.config.mjs')).default
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const at = Date.now(), page = await browser.newPage({ viewport: thumbs ? { width: 420, height: 420 } : { width: 960, height: 540 }, deviceScaleFactor: 1 }); page.on('pageerror', e => console.log('[pageerror]', e.message))
await page.addInitScript(() => localStorage.setItem('universe-simulator.intro', '1') ?? localStorage.setItem('universe-simulator.settings', JSON.stringify({ lang: 'en', labels: false, autosave: false, autoQuality: false, quality: 'ultra' })))
await page.goto(process.env.URL ?? 'http://127.0.0.1:4111/'); await page.waitForFunction(() => globalThis.universe?.view.ready, null, { timeout: 60000 })
await page.addStyleTag({ content: '.unhide, .loading, .overlay { display: none !important }' }); await page.evaluate(() => universe.stores.useEditor.setState({ hidden: true }))
const ids = (await page.evaluate(t => (t ? universe.library() : universe.scenarios()), thumbs)).filter(i => (only.length ? only.includes(i) : true)).filter((_, i) => i % of === k - 1)
for (const id of ids) {
  if (thumbs) await page.evaluate(async id => {
    const u = universe, b = u.libraryItem(id).make(), settings = { ...u.stores.useSimulation.getState().settings }, own = ['star', 'blackhole', 'galaxy', 'nebula'].includes(b.kind)
    u.stores.useSettings.getState().set({ trails: 'off' }); u.stores.useTimeline.setState({ playing: !own }); b.visual.seed = b.visual.seed % 1000 || 7
    // Sunlit side, and for rings the side of the ring plane that the Sun shines on.
    const look = b => { let v = [-0.75, -0.6, 0.25]; if (b.ring) { const a = b.spin.axis, k = a[0] < 0 ? 0.42 : -0.42; v = [-0.72 + a[0] * k, -0.5 + a[1] * k, a[2] * k] } const l = Math.hypot(...v); return { yaw: Math.atan2(v[1], v[0]), pitch: Math.asin(v[2] / l) } }
    if (own) { await u.session.openScenario('empty'); const n = await u.commands.addBody(b, id); await new Promise(r => setTimeout(r, 200)); u.rig.set({ target: n, yaw: 0.6, pitch: b.kind === 'galaxy' ? 0.75 : 0.22, distance: u.rig.idealDistance(n) * (b.kind === 'star' ? 0.62 : b.kind === 'blackhole' ? 0.75 : 0.8), offset: [0, 0, 0] }) }
    else { const d = b.climate && b.temperature > 900 ? 2e10 : 1.6e11; b.pos = [d, 0, 0]; b.vel = [0, Math.sqrt(1.327e20 / d), 0]; await u.session.openState({ version: 1, name: 't', time: 0, epoch: null, settings, bodies: [{ ...u.libraryItem('sun').make(), id: 1 }, { ...b, id: 2 }], groups: [], nextId: 3, speed: 1, camera: { target: 2, ...look(b), distance: b.kind === 'comet' ? 3e10 : b.radius * (b.ring?.opacity > 0.5 ? 6.6 : 3.15), offset: [0, 0, 0] } }) }
  }, id)
  else { await page.evaluate(id => { universe.stores.useTimeline.setState({ playing: true }); universe.stores.useSettings.getState().set({ trails: 'relative', orbits: false }); return universe.session.openScenario(id) }, id); await page.waitForTimeout(500); const s = SPECIAL[id]; if (s?.js) await page.evaluate(s.js); if (s?.event) await page.waitForFunction(() => universe.stores.useTimeline.getState().history.some(p => p.events), null, { timeout: 30000 }).catch(() => console.log('no event', id)); if (s?.then) await page.evaluate(s.then) }
  await page.waitForTimeout(thumbs ? 1500 : (SPECIAL[id]?.wait ?? 3500))
  const png = await page.screenshot(); await sharp(png).resize(thumbs ? 160 : 576).webp({ quality: thumbs ? 84 : 80 }).toFile(`${dir}/${id}.webp`)
}
console.log(what, part, ids.length, Math.round((Date.now() - at) / 1000), 's'); await browser.close()
