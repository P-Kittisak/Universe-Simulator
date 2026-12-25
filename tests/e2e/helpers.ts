import { expect, type Page } from '@playwright/test'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const universe: any
/** Opens the app in English and collects everything that goes wrong on the page. */
export async function open(page: Page, query = '', settings: object = {}) {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.addInitScript(s => { localStorage.setItem('universe-simulator.intro', '1'); if (!localStorage.getItem('universe-simulator.settings')) localStorage.setItem('universe-simulator.settings', s) }, JSON.stringify({ lang: 'en', autoQuality: false, ...settings }))
  await page.goto('/' + query); await ready(page); return errors
}
export async function ready(page: Page) { await page.waitForFunction(() => (globalThis as any).universe?.view.ready && !document.querySelector('.loading'), null, { timeout: 45_000 }) }
export const id = (page: Page, name: string) => page.evaluate(n => [...universe.live.meta.values()].find((b: any) => b.name === n)?.id as number | undefined, name)
/** Screen position of a body in CSS pixels. */
export const at = (page: Page, name: string) => page.evaluate(n => { const u = universe, b = [...u.live.meta.values()].find((x: any) => x.name === n), v = u.live.pos(b.id).map((x: number, i: number) => (x - u.view.cam[i]) * u.view.inv), P = u.view.camera, m = P.projectionMatrix.elements, w = P.matrixWorldInverse.elements, c = [0, 1, 2].map(r => w[r] * v[0] + w[4 + r] * v[1] + w[8 + r] * v[2]); return { x: ((m[0] * c[0] + m[8] * c[2]) / -c[2] / 2 + 0.5) * innerWidth, y: (0.5 - (m[5] * c[1] + m[9] * c[2]) / -c[2] / 2) * innerHeight } }, name)
export const body = (page: Page, name: string) => page.evaluate(n => { const u = universe, b = [...u.live.meta.values()].find((x: any) => x.name === n); return b ? u.live.body(b.id) : null }, name)
export const clean = (errors: string[]) => expect(errors.filter(e => !/favicon/.test(e))).toEqual([])
