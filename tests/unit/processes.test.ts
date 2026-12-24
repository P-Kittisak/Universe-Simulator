import { describe, expect, it } from 'vitest'
import { solarBody } from '@/objects/presets/solar'
import { pressure, stepClimate } from '@/simulation/climate/climate'
import { collide, craterDiameter } from '@/simulation/collision/outcome'
import { schwarzschild } from '@/simulation/orbital/orbits'
import { blackbody, deathAge, fate, lifetime, remnantMass, starState } from '@/simulation/stellar/evolution'
import { DAY, G, L_SUN, M_EARTH, M_SUN, R_EARTH, R_SUN, YEAR } from '@/utils/constants'

const settle = (b: ReturnType<typeof solarBody>, flux: number, years = 60) => { const body = { ...b, id: 1 }; for (let i = 0; i < years * 24; i++) stepClimate(body, YEAR / 24, flux, Math.sin(Math.acos(Math.abs(b.spin.axis[2]))) * Math.sin((i / 24) * 2 * Math.PI)); return body }

describe('climate', () => {
  const E = settle(solarBody('Earth'), 1361)
  if (process.env.SHOW) for (const [n, f] of [['Earth', 1361], ['Mars', 586], ['Venus', 2601], ['Mercury', 9083]] as const) { const b = settle(solarBody(n), f), c = b.climate!; console.log(n, 'mean', c.mean.toFixed(1), 'min', c.min.toFixed(1), 'max', c.max.toFixed(1), 'alb', c.albedo.toFixed(3), 'tau', c.tau.toFixed(3), 'P', pressure(b).toFixed(0), 'ocean', c.ocean.toFixed(2), 'hab', c.habitability.toFixed(2)) }
  it('Earth is about 288 K, 1 bar, 71% ocean, with polar ice only', () => { const c = E.climate!; expect(Math.abs(c.mean - 288)).toBeLessThan(4); expect(pressure(E) / 101325).toBeCloseTo(1, 1); expect(c.ocean).toBeCloseTo(0.71, 1); expect(c.ice[9]).toBeLessThan(0.02); expect(Math.max(c.ice[0], c.ice[17])).toBeGreaterThan(0.2); expect(c.habitability).toBeGreaterThan(0.6) })
  it('Mars and Venus are right too', () => { expect(Math.abs(settle(solarBody('Mars'), 586).climate!.mean - 212)).toBeLessThan(10); expect(Math.abs(settle(solarBody('Venus'), 2601).climate!.mean - 737)).toBeLessThan(40) })
  it('doubling CO2 warms Earth by 1.5 to 5 K', () => { const b = solarBody('Earth'); b.atmosphere.CO2! *= 2; const d = settle(b, 1361).climate!.mean - E.climate!.mean; if (process.env.SHOW) console.log('2xCO2', d); expect(d).toBeGreaterThan(1.5); expect(d).toBeLessThan(5) })
  it('freezes over far out and boils close in', () => { const cold = settle(solarBody('Earth'), 700, 200).climate!, hot = settle(solarBody('Earth'), 3500, 200).climate!; if (process.env.SHOW) console.log(cold.mean, hot.mean); expect(cold.mean).toBeLessThan(240); expect(cold.ice[9]).toBeGreaterThan(0.9); expect(hot.mean).toBeGreaterThan(370) })
})

describe('stars', () => {
  it('gives the present Sun', () => { const s = starState(M_SUN, 4.57e9 * YEAR); expect(s.L / L_SUN).toBeCloseTo(1, 2); expect(s.R / R_SUN).toBeCloseTo(1, 2); expect(Math.abs(s.T - 5772)).toBeLessThan(30); expect(lifetime(1) / YEAR / 1e9).toBeCloseTo(10, 5) })
  it('swells into a red giant and ends as a white dwarf of Earth size', () => { const g = starState(M_SUN, lifetime(1) * 1.128); expect(g.stage).toBe('redGiant'); expect(g.R / R_SUN).toBeGreaterThan(100); const w = starState(M_SUN, deathAge(M_SUN) * 1.01); expect(w.stage).toBe('whiteDwarf'); expect(w.R / R_EARTH).toBeGreaterThan(0.8); expect(w.R / R_EARTH).toBeLessThan(2.2) })
  it('changes smoothly and always stays finite', () => { for (const m of [0.1, 0.5, 1, 3, 7.9, 8.1, 15, 30, 80]) { let p = 0; for (let u = 0.001; u < 0.999; u += 0.0005) { const s = starState(m * M_SUN, deathAge(m * M_SUN) * u); expect(Number.isFinite(s.R) && s.R > 0 && s.T > 2000 && s.L > 0, `${m} ${u}`).toBe(true); if (p) expect(Math.abs(Math.log(s.L / p)), `${m} ${u} ${s.stage}`).toBeLessThan(1); p = s.L } } })
  it('decides the end by mass', () => { expect([fate(1), fate(12), fate(30)]).toEqual(['whiteDwarf', 'neutronStar', 'blackhole']); expect(remnantMass(1)).toBeCloseTo(0.5, 1); expect(schwarzschild(M_SUN)).toBeCloseTo(2953, -1) })
  it('colours: cool stars are red, hot stars blue', () => { const a = blackbody(3000), b = blackbody(20000); expect(a[0]).toBe(1); expect(a[2]).toBeLessThan(0.4); expect(b[2]).toBe(1); expect(b[0]).toBeLessThan(0.6) })
})

describe('collisions', () => {
  const vesc = Math.sqrt(2 * G * 2 * M_EARTH / (2 * R_EARTH)), pair = (k: number, deg: number, m = 1) => collide({ M1: M_EARTH, R1: R_EARTH, M2: M_EARTH * m, R2: R_EARTH * Math.cbrt(m), v: vesc * k, theta: deg * Math.PI / 180 })
  it('slow impacts merge', () => expect(pair(1, 20).outcome).toBe('merge'))
  it('fast grazing impacts are hit and run', () => expect(pair(2, 60).outcome).toBe('hitAndRun'))
  it('faster impacts strip more mass', () => { const a = [1.5, 2, 3, 4, 6, 10].map(k => pair(k, 10).largest); for (let i = 1; i < a.length; i++) expect(a[i]).toBeLessThan(a[i - 1]); expect(pair(10, 10).outcome).toBe('destruction') })
  it('oblique impacts do less damage than head-on ones', () => expect(pair(3, 60).largest).toBeGreaterThan(pair(3, 5).largest))
  it('small impactors only leave craters', () => expect(collide({ M1: M_EARTH, R1: R_EARTH, M2: 1.5e15, R2: 5e3, v: 2e4, theta: 0.8 }).outcome).toBe('crater'))
  it('Chicxulub: a 10-14 km rock makes a 150-250 km crater', () => { const D = craterDiameter(6.5e3, 2600, 2700, 2e4, 9.81) / 1e3; expect(D).toBeGreaterThan(130); expect(D).toBeLessThan(260) })
  it('threshold for losing half the mass matches the definition', () => { const r = collide({ M1: M_EARTH, R1: R_EARTH, M2: M_EARTH, R2: R_EARTH, v: 1, theta: 0 }), v = Math.sqrt(r.Qstar * 8); expect(collide({ M1: M_EARTH, R1: R_EARTH, M2: M_EARTH, R2: R_EARTH, v, theta: 0 }).largest).toBeCloseTo(0.5, 6) })
})
void DAY
