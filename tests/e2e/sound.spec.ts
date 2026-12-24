import { expect, test } from '@playwright/test'
import { clean, id, open } from './helpers'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const universe: any

test('sound starts with the first touch, follows events and tools, and can be muted', async ({ page }) => {
  const errors = await open(page, '?scenario=earthMoon'), state = () => page.evaluate(() => universe.sound.soundState().state as string), heard = () => page.evaluate(() => universe.sound.heard.join() as string)
  expect(await state()).toBe('off'); await page.keyboard.press('Space'); await expect.poll(state).toBe('running'); await page.waitForTimeout(100); await page.keyboard.press('Space'); await expect.poll(heard).toContain('play')
  const moon = await id(page, 'Moon'); await page.evaluate(i => universe.commands.act('explode', i), moon); await expect.poll(heard).toContain('explosion')
  await page.evaluate(i => universe.commands.removeBody(i), await id(page, 'Earth')); await expect.poll(heard).toContain('remove')
  await page.getByRole('button', { name: 'Mute', exact: true }).click(); await expect.poll(state).toBe('suspended'); const n = (await heard()).length; await page.evaluate(() => universe.commands.undo()); await page.waitForTimeout(300); expect((await heard()).length).toBe(n)
  await page.reload(); await page.waitForFunction(() => (globalThis as any).universe?.view.ready); await page.getByRole('button', { name: 'Turn sound on', exact: true }).click(); await expect.poll(state).toBe('running')
  await page.keyboard.press('m'); await expect(page.getByRole('button', { name: 'Turn sound on', exact: true })).toBeVisible(); clean(errors)
})
test('works without any audio support', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { AudioContext: undefined, webkitAudioContext: undefined }) }); const errors = await open(page, '?scenario=earthMoon'); await page.keyboard.press('Space'); await page.keyboard.press('m'); await page.keyboard.press('m'); await page.waitForTimeout(300); expect(await page.evaluate(() => universe.sound.soundState().state)).toBe('off'); clean(errors)
})
test('every sound is audible, ends, and never distorts, even many at once', async ({ page }) => {
  const errors = await open(page), r = await page.evaluate(async () => {
    const names: string[] = universe.sound.SOUNDS, look = (a: Float32Array[]) => { let peak = 0, bad = 0, tail = 0; for (const c of a) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (!(v <= 1)) bad++; if (v > peak) peak = v; if (i > c.length - 4410 && v > tail) tail = v } return { peak, bad, tail } }
    const one = await Promise.all(names.map(async name => ({ name, ...look(await universe.sound.render(11, [{ name, gain: 1, size: 0.6, pan: 0, at: 0.02 }])) }))), all = look(await universe.sound.render(4, names.map((name, i) => ({ name, gain: 1, size: 0.8, pan: i % 2 ? 0.8 : -0.8, at: 0.02 + 0.01 * i }))))
    return { one, all }
  })
  for (const s of r.one) { expect(s.peak, s.name).toBeGreaterThan(0.05); expect(s.bad, s.name).toBe(0); expect(s.tail, s.name).toBeLessThan(0.01) } expect(r.all.bad).toBe(0); expect(r.all.peak).toBeLessThan(0.96); clean(errors)
})
