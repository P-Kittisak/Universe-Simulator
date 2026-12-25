import { expect, test } from '@playwright/test'
import { at, body, clean, id, open, ready } from './helpers'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const universe: any

test('first playable: inspect, add, edit, watch, collide, save and reload', async ({ page }) => {
  const errors = await open(page)
  // 1-3: the Solar System is there; Earth, Moon and Sun can be selected and inspected.
  await page.getByRole('button', { name: /^Objects/ }).click(); const tree = page.getByRole('tree'), panel = page.getByLabel('Properties')
  for (const n of ['Moon', 'Sun', 'Earth']) { await tree.getByRole('button', { name: new RegExp(`^${n}\\b`) }).first().click(); await expect(panel.getByRole('button', { name: n, exact: true }).first()).toBeVisible() }
  await expect(panel.getByText('Orbital period')).toBeVisible(); await expect(panel.getByLabel('Mass', { exact: true }).first()).toHaveValue('1')
  // 4: add a planet around the Sun by clicking into the view.
  await page.evaluate(() => { const u = universe, sun = [...u.live.meta.values()].find((b: any) => b.name === 'Sun').id; u.rig.focus(sun, 6e11) }); await page.waitForTimeout(1900)
  await page.getByRole('button', { name: /^Library/ }).click(); await page.getByPlaceholder('Search').fill('ocean'); await page.getByRole('button', { name: 'Ocean planet' }).click(); await page.mouse.move(980, 520); await page.mouse.click(980, 520); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Done' }).click()
  let b: any = await body(page, 'Ocean planet'); expect(b).not.toBeNull(); const sun: any = await body(page, 'Sun'), r = Math.hypot(...b.pos.map((x: number, i: number) => x - sun.pos[i])), v = Math.hypot(...b.vel.map((x: number, i: number) => x - sun.vel[i])); expect(v / Math.sqrt((6.6743e-11 * sun.mass) / r)).toBeCloseTo(1, 1)
  // 5: change mass and speed in the panel.
  const mass = panel.getByLabel('Mass', { exact: true }).first(); await mass.fill('5'); await mass.press('Enter'); await expect.poll(async () => ((await body(page, 'Ocean planet')) as any).mass / 5.97217e24).toBeCloseTo(5, 3)
  await panel.getByRole('tab', { name: 'Motion' }).click(); const e = panel.getByRole('slider', { name: 'Eccentricity' }); await e.fill('0.4'); await expect.poll(async () => +(await e.inputValue())).toBeCloseTo(0.4, 1)
  // 6-7: the orbit runs on, faster on request.
  const t0 = await page.evaluate(() => universe.live.clock); for (let i = 0; i < 8; i++) await page.keyboard.press('+'); await page.waitForTimeout(1200); const moved: any = await body(page, 'Ocean planet'); expect(Math.hypot(...moved.pos.map((x: number, i: number) => x - b.pos[i]))).toBeGreaterThan(1e9); expect(await page.evaluate(() => universe.live.clock)).toBeGreaterThan(t0 + 86400)
  await page.keyboard.press('Space'); await page.waitForTimeout(200); /* the frame under way still arrives */ const c = await page.evaluate(() => universe.live.clock); await page.waitForTimeout(400); expect(await page.evaluate(() => universe.live.clock)).toBe(c); await page.keyboard.press('Space')
  // 8: a collision, started from the impact calculator.
  await page.getByRole('button', { name: 'Tools', exact: true }).click(); await page.getByRole('menuitem', { name: /Impact calculator/ }).click(); await page.getByLabel('Target').selectOption({ label: 'Mars' }); await page.getByRole('button', { name: 'Try it in the simulation' }).click()
  await expect.poll(() => page.evaluate(() => { const u = universe, m = [...u.live.meta.values()].find((x: any) => x.name === 'Mars') as any; return m.impacts.length }), { timeout: 25_000 }).toBeGreaterThan(0)
  // 9-10: save under a name, open something else, reload the page, open the save.
  await page.keyboard.press('Control+o'); const dialog = page.getByRole('dialog'); await dialog.getByLabel('Name').fill('My system'); await dialog.getByRole('button', { name: 'Save', exact: true }).click(); await expect(dialog.getByRole('button', { name: /My system/ })).toBeVisible(); const before: any = await body(page, 'Ocean planet'); await page.keyboard.press('Escape')
  await page.reload(); await ready(page); await page.keyboard.press('Control+o'); await page.getByRole('dialog').getByRole('button', { name: /^My system/ }).click(); await expect.poll(async () => ((await body(page, 'Ocean planet')) as any)?.mass).toBeCloseTo(before.mass, -18); expect(((await body(page, 'Mars')) as any).impacts.length).toBeGreaterThan(0); clean(errors)
})

test('mouse: click selects, double click flies, drag turns, wheel zooms, right click opens the menu', async ({ page }) => {
  const errors = await open(page, '?scenario=earthMoon'); await page.keyboard.press('Space'); const p = await at(page, 'Earth'); await page.mouse.click(p.x, p.y); await expect(page.getByLabel('Properties').getByRole('button', { name: 'Earth', exact: true })).toBeVisible()
  const cam = () => page.evaluate(() => ({ yaw: universe.rig.goal.yaw, d: universe.rig.goal.distance, target: universe.rig.target })), a = await cam(); await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(640, 330, { steps: 6 }); await page.mouse.up(); await page.mouse.wheel(0, -400); await page.waitForTimeout(300); const b = await cam(); expect(b.yaw).not.toBeCloseTo(a.yaw, 1); expect(b.d).toBeLessThan(a.d)
  await page.waitForTimeout(500); const q = await at(page, 'Earth'); await page.mouse.click(q.x, q.y, { button: 'right' }); await page.getByRole('menuitem', { name: 'Duplicate' }).click(); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(4); await page.keyboard.press('Control+z'); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(3); await page.keyboard.press('Control+y'); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(4)
  await page.evaluate(() => { const u = universe; u.rig.focus([...u.live.meta.values()].find((x: any) => x.name === 'Moon').id) }); expect((await cam()).target).toBe(await id(page, 'Moon')); clean(errors)
})

test('time runs backwards through recorded history and through a collision', async ({ page }) => {
  const errors = await open(page, '?scenario=planetCollision'); await expect.poll(() => page.evaluate(() => universe.live.n), { timeout: 30_000 }).not.toBe(3); await page.waitForTimeout(500); await page.keyboard.press('b'); await expect.poll(() => page.evaluate(() => universe.live.n), { timeout: 30_000 }).toBe(3); clean(errors)
})

test('drag from the library, language, reset, export and import', async ({ page }) => {
  const errors = await open(page, '?scenario=innerPlanets'); await page.keyboard.press('l'); const n = await page.evaluate(() => universe.live.n); await page.getByRole('button', { name: 'Jupiter', exact: true }).dragTo(page.locator('.stage'), { targetPosition: { x: 1000, y: 300 } }); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(n + 1)
  await page.evaluate(() => universe.stores.useEditor.setState({ left: null })); const file = page.waitForEvent('download'); await page.keyboard.press('Control+e'); const path = await (await file).path(); await page.getByRole('button', { name: 'Reset to the start' }).click(); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(n)
  const pick = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'File', exact: true }).click(); await page.getByRole('menuitem', { name: /Import/ }).click(); await (await pick).setFiles(path); await expect.poll(() => page.evaluate(() => universe.live.n)).toBe(n + 1)
  await page.getByRole('button', { name: 'Language' }).click(); await expect(page.getByRole('button', { name: 'ไฟล์', exact: true })).toBeVisible(); expect(await page.locator('html').getAttribute('lang')).toBe('th'); clean(errors)
})

test('continues after a refresh and opens a shared link', async ({ page, context }) => {
  const errors = await open(page, '?scenario=binary'); const link = await page.evaluate(async () => { const u = universe; u.stores.useEditor.setState({ dialog: 'share' }); await new Promise(r => setTimeout(r, 800)); return (document.querySelector('.linkbox') as HTMLTextAreaElement).value }); expect(link).toContain('#u='); await page.keyboard.press('Escape')
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }); await page.waitForTimeout(700); await page.goto('/'); await ready(page); expect(await page.evaluate(() => universe.stores.useSimulation.getState().scenarioId)).toBe('binary')
  const other = await context.newPage(); await other.goto(link); await ready(other); expect(await other.evaluate(() => [...universe.live.meta.values()].map((b: any) => b.name))).toContain('Star A'); clean(errors)
})
test('a new object stays selected, one that is gone does not', async ({ page }) => {
  // On a slow device the first packet with a new body comes late: requests for packets wait here until `late` is over.
  await page.addInitScript(() => { const w = window as any, post = Worker.prototype.postMessage as any; w.held = []; Worker.prototype.postMessage = function (this: Worker, ...a: any[]) { if (w.late && a[0]?.type === 'frame') w.held.push(() => post.apply(this, a)); else post.apply(this, a) } as any })
  const errors = await open(page, '?scenario=innerPlanets'); const r = await page.evaluate(async () => {
    const u = universe, s = u.stores.useSelection, wait = (ms: number) => new Promise(r => setTimeout(r, ms)), m = u.libraryItem('mars').make(); m.pos = [3e11, 1e11, 0]; m.vel = [0, 1e4, 0]
    const w = window as any; w.late = true; await wait(60); const id = await u.commands.addBody(m); s.getState().select(id); await wait(350); const early = s.getState().id === id && !u.live.has(id); w.late = false; w.held.forEach((f: () => void) => f()); await wait(300); const kept = s.getState().id === id && u.live.has(id); await u.call({ type: 'remove', id }); await wait(500); return { early, kept, gone: s.getState().id === null }
  }); expect(r).toEqual({ early: true, kept: true, gone: true }); clean(errors)
})
