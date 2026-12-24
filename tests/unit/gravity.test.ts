import { describe, expect, it } from 'vitest'
import eph from '@/data/ephemeris.json'
import { NBody, type GravityOptions } from '@/simulation/gravity/NBody'
import { elementsToState, rocheLimit, stateToElements, escapeSpeed, trueFromMean } from '@/simulation/orbital/orbits'
import { AU, DAY, G, M_EARTH, M_MOON, M_SUN, R_EARTH, YEAR } from '@/utils/constants'
import { len, rng, sub, type Vec3 } from '@/utils/vec'
import { MASSES } from '@/objects/presets/facts'

const opt = (o: Partial<GravityOptions> = {}): GravityOptions => ({ gravity: 1, exponent: 2, softening: 0, theta: 0.5, treeAbove: 1e9, integrator: 'yoshida4', eta: 0.02, ...o })
const run = (s: NBody, T: number, fixed = 0) => { s.accel(); let t = 0; while (t < T) { const dt = Math.min(fixed || s.suggestStep(), T - t); s.step(dt); t += dt } }
const two = (m1: number, m2: number, a: number, e: number, o = opt()) => {
  const st = elementsToState({ a, e, i: 0.3, node: 1, peri: 2, nu: 0 }, G * (m1 + m2)), f = m2 / (m1 + m2), s = new NBody(o)
  s.add(...(st.pos.map(v => -v * f) as Vec3), ...(st.vel.map(v => -v * f) as Vec3), m1, 1); s.add(...(st.pos.map(v => v * (1 - f)) as Vec3), ...(st.vel.map(v => v * (1 - f)) as Vec3), m2, 1); return s
}
const rel = (s: NBody): Vec3 => [s.x[1] - s.x[0], s.y[1] - s.y[0], s.z[1] - s.z[0]]
const relV = (s: NBody): Vec3 => [s.vx[1] - s.vx[0], s.vy[1] - s.vy[0], s.vz[1] - s.vz[0]]

describe('gravity', () => {
  it('matches F = G m1 m2 / r2', () => {
    const s = new NBody(opt()); s.add(0, 0, 0, 0, 0, 0, M_EARTH, 1); s.add(3.844e8, 0, 0, 0, 0, 0, M_MOON, 1); s.accel()
    expect(s.ax[1] * M_MOON).toBeCloseTo(-G * M_EARTH * M_MOON / 3.844e8 ** 2, -14); expect(s.ax[0] * M_EARTH + s.ax[1] * M_MOON).toBeCloseTo(0, 0)
  })
  it.each(['leapfrog', 'yoshida4'] as const)('%s: circular orbit closes after one year', i => {
    const s = two(M_SUN, M_EARTH, AU, 0, opt({ integrator: i })), a = rel(s); run(s, 2 * Math.PI * Math.sqrt(AU ** 3 / (G * (M_SUN + M_EARTH))))
    expect(len(sub(rel(s), a)) / AU).toBeLessThan(i === 'leapfrog' ? 2e-3 : 1e-4)
  })
  it.each(['leapfrog', 'yoshida4'] as const)('%s: ellipse e=0.6 keeps energy, momentum and shape for 100 orbits', i => {
    const s = two(M_SUN, 1e27, AU, 0.6, opt({ integrator: i })); const A = s.totals(); run(s, 100 * YEAR); const B = s.totals()
    expect(Math.abs(B.energy / A.energy - 1)).toBeLessThan(2e-4); expect(Math.abs(len(B.angular) / len(A.angular) - 1)).toBeLessThan(1e-11)
    expect(len(sub(B.momentum, A.momentum)) / (1e27 * 3e4)).toBeLessThan(1e-10); expect(stateToElements(rel(s), relV(s), G * (M_SUN + 1e27)).e).toBeCloseTo(0.6, 3)
  })
  it('equal binary stars keep their separation', () => { const s = two(M_SUN, M_SUN, AU, 0); run(s, 20 * YEAR); expect(len(rel(s)) / AU).toBeCloseTo(1, 4) })
  it('three-body figure eight stays periodic', () => {
    const k = Math.sqrt(G * M_SUN / AU), s = new NBody(opt({ eta: 0.01 })), T = 6.32591398 * AU / k, p = [0.97000436, -0.24308753], v = [0.93240737, 0.86473146]
    s.add(p[0] * AU, p[1] * AU, 0, v[0] / 2 * k, v[1] / 2 * k, 0, M_SUN, 1); s.add(-p[0] * AU, -p[1] * AU, 0, v[0] / 2 * k, v[1] / 2 * k, 0, M_SUN, 1); s.add(0, 0, 0, -v[0] * k, -v[1] * k, 0, M_SUN, 1)
    run(s, T * 5); expect(Math.hypot(s.x[2], s.y[2]) / AU).toBeLessThan(0.01)
  })
  it('is reversible with a fixed step and deterministic', () => {
    const s = two(M_SUN, 1e27, AU, 0.5), a = rel(s); s.accel(); for (let i = 0; i < 500; i++) s.step(DAY); for (let i = 0; i < 500; i++) s.step(-DAY); expect(len(sub(rel(s), a)) / AU).toBeLessThan(1e-10)
    const p = two(M_SUN, 1e27, AU, 0.5), q = two(M_SUN, 1e27, AU, 0.5); run(p, YEAR); run(q, YEAR); expect(rel(p)).toEqual(rel(q))
  })
  it('Barnes-Hut agrees with the direct sum', () => {
    const r = rng(7), A = new NBody(opt()), B = new NBody(opt({ treeAbove: 10 })); for (let i = 0; i < 800; i++) { const p = [r() * AU, r() * AU, r() * AU * 0.1, 0, 0, 0, 1e24 * (0.1 + r()), 1e5] as const; A.add(...p); B.add(...p) }
    A.accel(); B.accel(); let err = 0, sum = 0; for (let i = 0; i < 800; i++) { err += Math.hypot(A.ax[i] - B.ax[i], A.ay[i] - B.ay[i], A.az[i] - B.az[i]); sum += Math.hypot(A.ax[i], A.ay[i], A.az[i]) }
    expect(err / sum).toBeLessThan(0.015)
  })
})

describe('orbits', () => {
  it('round-trips elements', () => { const o = { a: 2 * AU, e: 0.3, i: 0.5, node: 1.2, peri: 2.1, nu: 0.7 }, s = elementsToState(o, G * M_SUN), q = stateToElements(s.pos, s.vel, G * M_SUN); for (const k of ['e', 'i', 'node', 'peri', 'nu'] as const) expect(q[k]).toBeCloseTo(o[k], 9); expect(q.a / o.a).toBeCloseTo(1, 10) })
  it('handles hyperbolic orbits', () => { const s = elementsToState({ a: -AU, e: 1.5, i: 0.1, node: 0, peri: 0, nu: 0.5 }, G * M_SUN), q = stateToElements(s.pos, s.vel, G * M_SUN); expect(q.e).toBeCloseTo(1.5, 9); expect(q.period).toBe(Infinity) })
  it('knows textbook values', () => { expect(escapeSpeed(M_EARTH, R_EARTH)).toBeCloseTo(11186, -1); expect(rocheLimit(R_EARTH, 5514, 3344) / 1e6).toBeCloseTo(18.4, 0); expect(Math.cos(trueFromMean(Math.PI, 0.2))).toBeCloseTo(-1, 9) })
})

describe('against NASA/JPL Horizons', () => {
  it('predicts the planets one year ahead', () => {
    const names = Object.keys(MASSES).filter(n => n in eph.bodies && !['Phobos', 'Deimos', 'Mimas', 'Miranda', 'Halley'].includes(n)) as (keyof typeof eph.bodies)[], s = new NBody(opt())
    for (const n of names) { const b = eph.bodies[n]; s.add(...(b.p as Vec3), ...(b.v as Vec3), MASSES[n as keyof typeof MASSES], 1) }
    run(s, 365 * DAY); const err: Record<string, number> = {}
    names.forEach((n, i) => { const p = eph.checkBodies[n].p; err[n] = Math.hypot(s.x[i] - p[0], s.y[i] - p[1], s.z[i] - p[2]) / 1e3 })
    if (process.env.SHOW) console.table(err)
    for (const [n, max] of Object.entries({ Mercury: 500, Venus: 500, Earth: 1000, Mars: 500, Jupiter: 1000, Saturn: 2000, Uranus: 2000, Neptune: 2000 })) expect(err[n], n).toBeLessThan(max)
    expect(err.Moon).toBeLessThan(3000)
  })
})
