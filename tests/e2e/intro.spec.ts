import { devices, expect, test, type Page } from '@playwright/test'
import { clean } from './helpers'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const universe: any
const { defaultBrowserType: _b, ...pixel } = devices['Pixel 7']

/** Opens the app as somebody who has never been here. */
async function first(page: Page, lang = 'en', settings: object = {}) {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.addInitScript(s => { if (!localStorage.getItem('universe-simulator.settings')) localStorage.setItem('universe-simulator.settings', s) }, JSON.stringify({ lang, autoQuality: false, autosave: false, ...settings })); await page.goto('/?scenario=earthMoon'); return errors
}
const film = (page: Page) => page.evaluate(() => { const v = document.querySelector('video'); return v && { src: v.currentSrc.split('/').pop(), t: v.currentTime, paused: v.paused, muted: v.muted, sec: v.duration, wide: v.videoWidth > v.videoHeight } }), ready = (page: Page) => page.waitForFunction(() => universe?.view.ready), clock = (page: Page) => page.evaluate(() => universe.live.clock as number)

test('the film opens on the first visit only; the simulation waits; it can be skipped and watched again', async ({ page }) => {
  const errors = await first(page), box = page.getByRole('dialog', { name: 'Opening film' }); await expect(box).toBeVisible(); await expect.poll(async () => (await film(page))!.t).toBeGreaterThan(0.3); expect(await film(page)).toMatchObject({ src: 'wide-en.mp4', paused: false, wide: true }); expect((await film(page))!.sec).toBeGreaterThan(59)
  await ready(page); await page.waitForTimeout(400); const a = await clock(page); await page.keyboard.press('l'); await page.waitForTimeout(500); expect(await clock(page)).toBe(a); expect(await page.evaluate(() => universe.stores.useEditor.getState().left)).toBeNull()
  await page.keyboard.press('Space'); await expect.poll(async () => (await film(page))!.paused).toBe(true); await page.keyboard.press('Space'); await expect.poll(async () => (await film(page))!.paused).toBe(false)
  await page.getByRole('button', { name: 'Skip', exact: true }).click(); await expect(box).toBeHidden(); await expect.poll(() => clock(page)).toBeGreaterThan(a)
  await page.reload(); await ready(page); await expect(box).toBeHidden(); await page.waitForFunction(() => !document.querySelector('.loading')); await page.getByRole('button', { name: 'Watch the opening film' }).click(); await expect.poll(async () => (await film(page))!.t).toBeGreaterThan(0.3); expect((await film(page))!.muted).toBe(false)
  await page.evaluate(() => { document.querySelector('video')!.currentTime = 59.3 }); await page.getByRole('button', { name: 'Watch again' }).click(); await expect.poll(async () => { const f = (await film(page))!; return !f.paused && f.t < 5 }).toBe(true)
  await page.evaluate(() => { document.querySelector('video')!.currentTime = 59.3 }); await page.getByRole('button', { name: 'Start playing' }).click(); await expect(box).toBeHidden(); clean(errors)
})
test('without permission for sound it plays silently and one tap turns the sound on', async ({ page }) => {
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; let asked = false; addEventListener('pointerdown', () => { asked = true }, true); HTMLMediaElement.prototype.play = function () { return this.muted || asked ? play.call(this) : Promise.reject(new DOMException('', 'NotAllowedError')) } })
  const errors = await first(page); await expect.poll(async () => (await film(page))!.t).toBeGreaterThan(0.5); expect((await film(page))!.muted).toBe(true); await page.getByRole('button', { name: 'Tap for sound' }).click(); await expect.poll(async () => (await film(page))!.muted).toBe(false); expect((await film(page))!.paused).toBe(false); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeHidden(); clean(errors)
})
test('a film that cannot be loaded never blocks the way into the game', async ({ page }) => { await page.route('**/intro/*.mp4', r => r.fulfill({ status: 404, body: '' })); await first(page); await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 }); await ready(page) })
test.describe('phone', () => {
  test.use(pixel)
  test('gets the upright film in its own language and a button in the menu', async ({ page }) => {
    const errors = await first(page, 'th'); await expect.poll(async () => (await film(page))!.t).toBeGreaterThan(0.2); expect(await film(page)).toMatchObject({ src: 'tall-th.mp4', wide: false }); for (const b of await page.locator('.intro button').all()) { const s = (await b.boundingBox())!; expect(s.height).toBeGreaterThanOrEqual(44); expect(s.x + s.width).toBeLessThanOrEqual(412) }
    await page.getByRole('button', { name: 'ข้าม', exact: true }).tap(); await ready(page); await page.waitForFunction(() => !document.querySelector('.loading')); await page.locator('.topbar .menu > button').tap(); await page.getByRole('button', { name: 'ดูคลิปเปิดเกม' }).tap(); await expect.poll(async () => (await film(page))!.t).toBeGreaterThan(0.2); clean(errors)
  })
})
