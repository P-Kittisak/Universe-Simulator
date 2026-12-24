import { devices, expect, test } from '@playwright/test'
import { at, clean, open } from './helpers'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const universe: any
const { defaultBrowserType: _b, ...pixel } = devices['Pixel 7']

test.describe('phone', () => {
  test.use(pixel)
  test('tap, sheets, adding a planet by touch and no page scrolling', async ({ page }) => {
    const errors = await open(page, '?scenario=earthMoon'); await page.evaluate(() => universe.stores.useTimeline.setState({ playing: false })); const p = await at(page, 'Earth'); await page.touchscreen.tap(p.x, p.y); await page.getByRole('button', { name: 'Properties', exact: true }).tap(); const sheet = page.getByRole('complementary', { name: 'Properties' }); await expect(sheet).toBeVisible(); const box = (await sheet.boundingBox())!; expect(box.width).toBeGreaterThan(380); expect(box.y).toBeGreaterThan(200)
    for (const b of await page.locator('.bottomnav button, .transport button').all()) { const s = (await b.boundingBox())!; expect(Math.min(s.width, s.height)).toBeGreaterThanOrEqual(40) }
    await page.getByRole('button', { name: 'Library', exact: true }).tap(); await page.getByRole('button', { name: 'Mars', exact: true }).tap(); await page.getByRole('complementary', { name: 'Library' }).getByRole('button', { name: 'Close' }).tap().catch(() => {}); const n = await page.evaluate(() => universe.live.n); await page.touchscreen.tap(90, 260); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(n + 1)
    expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight, scrollY])).toEqual([true, true, 0]); clean(errors)
  })
  test('full screen button, and advice where the browser has no full screen', async ({ page }) => {
    const errors = await open(page), on = () => page.evaluate(() => !!document.fullscreenElement); await page.getByRole('button', { name: 'Full screen', exact: true }).tap(); await expect.poll(on).toBe(true); await page.getByRole('button', { name: 'Leave full screen' }).tap(); await expect.poll(on).toBe(false)
    await page.evaluate(() => { const p = Element.prototype as any; p.requestFullscreen = undefined; p.webkitRequestFullscreen = undefined }); await page.getByRole('button', { name: 'Full screen', exact: true }).tap(); await expect(page.getByText(/Add to Home Screen/)).toBeVisible(); clean(errors)
  })
  test('saving works over plain http, where some browser functions are missing', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined }) }); const errors = await open(page); await page.evaluate(() => universe.stores.useEditor.setState({ dialog: 'saves' })); const d = page.getByRole('dialog'); await d.getByLabel('Name').fill('From the phone'); await d.getByRole('button', { name: 'Save', exact: true }).tap(); await expect(d.getByRole('button', { name: /From the phone/ }).first()).toBeVisible(); clean(errors)
  })
  test('two fingers zoom, a long press opens the menu', async ({ page }) => {
    const errors = await open(page, '?scenario=earthMoon'); const c = await page.context().newCDPSession(page), d = () => page.evaluate(() => universe.rig.goal.distance), a = await d(), touch = (type: string, pts: number[][]) => c.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
    await touch('touchStart', [[170, 400]]); await touch('touchStart', [[170, 400], [240, 400]]); for (let i = 1; i < 8; i++) await touch('touchMove', [[170 - i * 12, 400], [240 + i * 12, 400]]); await touch('touchEnd', []); expect(await d()).toBeLessThan(a * 0.6)
    await page.waitForTimeout(500); const p = await at(page, 'Earth'); await touch('touchStart', [[p.x, p.y]]); await page.waitForTimeout(700); await touch('touchEnd', []); await expect(page.getByRole('menuitem', { name: 'Focus camera' })).toBeVisible(); clean(errors)
  })
})
for (const [name, width, height] of [['tablet', 1024, 768], ['small phone', 360, 640], ['phone sideways', 844, 390], ['desktop', 1920, 1080]] as const) test(`nothing leaves the screen: ${name}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); for (const lang of ['en', 'th']) {
    if (lang === 'en') await open(page, '?scenario=innerPlanets'); else await page.evaluate(() => universe.stores.useSettings.getState().set({ lang: 'th' }))
    await page.evaluate(() => universe.stores.useSelection.getState().select(universe.live.row.keys().next().value)); for (const left of [null, 'library']) { await page.evaluate(l => universe.stores.useEditor.setState({ left: l, sheet: false }), left); await page.waitForTimeout(150); const out = await page.evaluate(() => [...document.querySelectorAll('.ui button, .ui input, .ui h2')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('.scroll, .toolbar, .tabs') && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) }).map(e => (e as HTMLElement).outerHTML.slice(0, 110))); expect(out, `${lang} ${left}`).toEqual([]) }
  }
})
for (const [i, part] of [0, 1, 2].entries()) test(`every scenario opens and runs without errors (${i + 1}/3)`, async ({ page }) => {
  const errors = await open(page), ids: string[] = (await page.evaluate(() => universe.scenarios())).filter((_: string, k: number) => k % 3 === part); for (const s of ids) { await page.evaluate(x => universe.session.openScenario(x), s); await page.waitForTimeout(900); const r = await page.evaluate(() => ({ bad: [...universe.live.row.keys()].filter(k => !universe.live.pos(k).every(Number.isFinite)).length, fps: universe.view.fps })); expect(r.bad, s).toBe(0) } clean(errors)
})
