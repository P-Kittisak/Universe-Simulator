// Takes pictures of scenes with the real GPU. node scripts/shot.mjs <outDir> name=scenario[:js] ...   (dev server must run)
import { chromium } from '@playwright/test'
const [out, ...jobs] = process.argv.slice(2), url = process.env.URL ?? 'http://127.0.0.1:4111/', W = +(process.env.W ?? 1600), H = +(process.env.H ?? 900)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, isMobile: false }), seen = new Set()
page.on('console', m => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t)) { seen.add(t); console.log(`[${m.type()}]`, t.slice(0, 1800)) } }); page.on('pageerror', e => console.log('[pageerror]', e.message))
const t0 = Date.now(); await page.addInitScript(() => localStorage.setItem('universe-simulator.intro', '1')); await page.goto(url); await page.waitForFunction(() => globalThis.universe?.view.ready, null, { timeout: 60000 }); console.log('ready', Date.now() - t0, 'ms')
await page.waitForTimeout(+(process.env.WAIT ?? 2500))
if (process.env.PRE) await page.evaluate(process.env.PRE)
for (const j of jobs) {
  const [, name, id, js, wait] = /^([^=]+)=([^:@]*)(?::(.*?))?(?:@(\d+))?$/s.exec(j)
  if (id) { await page.evaluate(i => universe.session.openScenario(i), id); await page.waitForTimeout(350) }
  if (js) await page.evaluate(js); await page.waitForTimeout(+(wait ?? 2200)); await page.screenshot({ path: `${out}/${name}.png` })
  console.log(name, JSON.stringify(await page.evaluate(() => ({ fps: Math.round(universe.view.fps), calls: universe.view.calls, ms: +universe.view.renderMs.toFixed(2), n: universe.live.n }))))
}
console.log(await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return e && g.getParameter(e.UNMASKED_RENDERER_WEBGL) }))
await browser.close()
