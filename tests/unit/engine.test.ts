import { describe, expect, it } from 'vitest'
import { Engine } from '@/simulation/core/Engine'
import { mk, mkHole, mkStar } from '@/objects/presets/make'
import { solarBody } from '@/objects/presets/solar'
import { circularSpeed, escapeSpeed } from '@/simulation/orbital/orbits'
import { deathAge } from '@/simulation/stellar/evolution'
import { DEFAULT_SETTINGS, type NewBody, type SimState } from '@/types/body'
import { F, STRIDE } from '@/types/protocol'
import { AU, DAY, G, HOUR, M_EARTH, M_SUN, R_EARTH, YEAR } from '@/utils/constants'
import { len, sub, type Vec3 } from '@/utils/vec'

const state = (bodies: NewBody[], o: Partial<SimState['settings']> = {}): SimState => ({ version: 1, name: 't', time: 0, epoch: null, settings: { ...DEFAULT_SETTINGS, debris: 200, ...o }, bodies: bodies.map((b, i) => ({ ...b, id: i + 1 })), groups: [], nextId: bodies.length + 1, speed: 1 })
const make = (b: NewBody[], o = {}) => { const e = new Engine(); e.load(state(b, o)); return e }
const rock = (name: string, mass: number, radius: number, pos: Vec3, vel: Vec3 = [0, 0, 0], p: Partial<NewBody> = {}) => mk({ name, kind: 'planet', mass, radius, pos, vel, ...p })
const total = (e: Engine) => { const t = e.totals(); let m = t.mass; const p = [...t.momentum] as Vec3; for (const g of e.groups) for (let i = 0; i < g.d.n; i++) if (g.d.alive[i]) { m += g.d.mass; for (let c = 0; c < 3; c++) p[c] += g.d.mass * g.d.vel[i * 3 + c] } return { m, p } }
const impact = (k: number, offset: number, m2 = 0.1, o = {}) => { const v = k * escapeSpeed(M_EARTH * (1 + m2), R_EARTH * (1 + Math.cbrt(m2))); return make([rock('A', M_EARTH, R_EARTH, [0, 0, 0]), rock('B', M_EARTH * m2, R_EARTH * Math.cbrt(m2), [4e7, offset * R_EARTH, 0], [-v, 0, 0])], o) }
const frame = (e: Engine) => { const a = new Float64Array(e.bodies.length * STRIDE); e.writeBodies(a); return a }

describe('engine time', () => {
  it('gives the same result whatever the frame rate', () => {
    const bodies = () => [solarBody('Sun'), { ...solarBody('Earth'), pos: [AU, 0, 0] as Vec3, vel: [0, 29780, 0] as Vec3 }, { ...solarBody('Moon'), pos: [AU + 3.844e8, 0, 0] as Vec3, vel: [0, 29780 + 1022, 0] as Vec3 }]
    const a = make(bodies()), b = make(bodies()); for (let i = 0; i < 50; i++) a.advance(2 * DAY); for (let i = 0; i < 1000; i++) b.advance(0.1 * DAY)
    const p = frame(a), q = frame(b); for (let i = 0; i < 3; i++) expect(Math.hypot(p[i * STRIDE + 1] - q[i * STRIDE + 1], p[i * STRIDE + 2] - q[i * STRIDE + 2])).toBeLessThan(1)
    expect(a.clock).toBeCloseTo(100 * DAY, 3)
  })
  it('runs backwards to where it came from', () => {
    const e = make([solarBody('Sun'), { ...solarBody('Earth'), pos: [AU, 0, 0], vel: [0, 29780, 0] }], { climate: false }); for (let i = 0; i < 40; i++) e.advance(5 * DAY); for (let i = 0; i < 40; i++) e.advance(-5 * DAY)
    expect(Math.abs(e.clock)).toBeLessThan(1); expect(len(sub(e.position(2), [AU, 0, 0])) / AU).toBeLessThan(1e-4)
  })
  it('runs backwards through a collision and restores both bodies', () => {
    const e = impact(1, 0.2); for (let i = 0; i < 80 && !e.events.length; i++) e.advance(200); expect(e.events[0].type).toBe('collision'); e.advance(2000); expect(e.bodies.some(b => b.name === 'B')).toBe(false)
    for (let i = 0; i < 40; i++) e.advance(-200); expect(e.bodies.map(b => b.name)).toEqual(['A', 'B']); expect(e.position(2)[0]).toBeGreaterThan(1.2e7)
  })
  it('saves and loads without a change', () => {
    const e = make([solarBody('Sun'), { ...solarBody('Earth'), pos: [AU, 0, 0], vel: [0, 29780, 0] }]); e.advance(37.3 * DAY); const s = JSON.parse(JSON.stringify(e.save())) as SimState, f = new Engine(); f.load({ ...s, speed: 1 }); expect(f.clock).toBe(e.clock); expect(f.position(2)).toEqual(e.position(2)); e.advance(20 * DAY); f.advance(20 * DAY); expect(len(sub(f.position(2), e.position(2)))).toBeLessThan(10)
  })
})

describe('engine collisions', () => {
  it.each([[1, 0.3, 0.1], [2.5, 0.2, 0.5], [6, 0.1, 0.9], [2, 1.4, 0.5], [12, 0, 1]])('speed %d x escape, offset %d, mass ratio %d: mass and momentum are conserved', (k, off, m2) => {
    const e = impact(k, off, m2), a = total(e); let seen = ''
    for (let i = 0; i < 300; i++) { e.advance(60); for (const v of e.takeEvents()) if (v.type === 'collision' && !seen) seen = `${v.outcome} fragments ${v.fragments}` }
    const b = total(e); if (process.env.SHOW) console.log(k, off, m2, seen, 'bodies', e.bodies.length)
    expect(seen).not.toBe(''); expect(Math.abs(b.m / a.m - 1)).toBeLessThan(1e-9); expect(len(sub(b.p, a.p)) / len(a.p)).toBeLessThan(2e-3)
  })
  it('a giant impact melts the surface and leaves a scar', () => { const e = impact(1.1, 0.5); for (let i = 0; i < 100; i++) e.advance(60); const A = e.bodies.find(b => b.id === 1)!; expect(A.heat).toBeGreaterThan(500); expect(A.impacts.length).toBeGreaterThan(0) })
  it('an asteroid leaves a crater but hardly changes the planet', () => { const e = make([rock('A', M_EARTH, R_EARTH, [0, 0, 0]), mk({ name: 'x', kind: 'asteroid', mass: 1.4e15, radius: 5e3, pos: [2e7, 0, 0], vel: [-2e4, 0, 0] })]); for (let i = 0; i < 100; i++) e.advance(20); const v = e.takeEvents().find(x => x.type === 'collision'); expect(v && v.type === 'collision' && v.crater).toBeGreaterThan(5e4); expect(e.bodies.length).toBe(1); expect(e.bodies[0].heat).toBeLessThan(5) })
})

describe('extreme objects', () => {
  it('a moon inside the Roche limit breaks up', () => { const r = 1.2e7, e = make([rock('A', M_EARTH, R_EARTH, [0, 0, 0]), mk({ name: 'm', kind: 'moon', mass: 7.3e22, radius: 1.737e6, pos: [r, 0, 0], vel: [0, circularSpeed(G * M_EARTH, r), 0] })]); const a = total(e); for (let i = 0; i < 40; i++) e.advance(60); expect(e.takeEvents()[0].type).toBe('disruption'); expect(e.bodies.length).toBeGreaterThan(4); expect(total(e).m / a.m).toBeCloseTo(1, 9) })
  it('a black hole tears a star apart and swallows part of it', () => { const e = make([mkHole('H', 1e6), { ...mkStar('S', 1, 4e9), pos: [6e10, 0, 0], vel: [0, 2e7, 0] }], { debris: 400 }); for (let i = 0; i < 200 && !e.events.length; i++) e.advance(20); expect(e.takeEvents()[0].type).toBe('disruption'); const n = e.particles, m = e.bodies[0].mass; for (let i = 0; i < 300; i++) e.advance(20); expect(e.particles).toBeLessThan(n); expect(e.bodies[0].mass).toBeGreaterThan(m) })
  it('a massive star explodes, unbinds its planets and leaves a compact remnant', () => {
    const s = mkStar('S', 12, 1e6); s.star!.age = deathAge(12 * M_SUN) - 20 * DAY; const r = 30 * AU, e = make([s, rock('P', M_EARTH * 300, 7e7, [r, 0, 0], [0, circularSpeed(G * 12 * M_SUN, r), 0])])
    for (let i = 0; i < 40; i++) e.advance(DAY); const ev = e.takeEvents(); expect(ev.some(x => x.type === 'supernova')).toBe(true); expect(e.bodies.find(b => b.id === 1)!.star!.stage).toBe('neutronStar'); expect(e.bodies.some(b => b.kind === 'nebula')).toBe(true); expect(e.bodies.find(b => b.id === 2)!.heat).toBeGreaterThan(100)
  })
  it('the Sun becomes a white dwarf with a nebula', () => { const s = mkStar('S', 1, 4.57e9); s.star!.age = deathAge(M_SUN) - YEAR; const e = make([s]); for (let i = 0; i < 30; i++) e.advance(0.1 * YEAR); expect(e.bodies[0].star!.stage).toBe('whiteDwarf'); expect(e.bodies[1].kind).toBe('nebula') })
})

describe('editing', () => {
  it('adds, patches and removes while time is between steps', () => {
    const e = make([solarBody('Sun')]); e.advance(HOUR); const id = e.add(rock('N', M_EARTH, R_EARTH, [AU, 0, 0], [0, 29784, 0])); e.advance(10 * DAY); const before = e.patch(id, { mass: 5 * M_EARTH, name: 'Big' }); expect(before).toEqual({ mass: M_EARTH, name: 'N' }); expect(len(e.position(id)) / AU).toBeCloseTo(1, 2)
    expect(e.remove(id)!.name).toBe('Big'); expect(e.bodies.length).toBe(1)
  })
  it('carries an edit along with the body it was chosen against', () => {
    const e = make([solarBody('Sun'), rock('N', M_EARTH, R_EARTH, [AU, 0, 0], [0, 29784, 0])]), id = e.bodies[1].id, seen = e.anchorOf(-1, id)!; e.advance(DAY)
    const m = rock('M', 1e20, 1e5, [AU + 4e8, 0, 0], [0, 30782, 0]); e.follow(m, seen); const k = e.add(m), d = e.position(k), p = e.position(id); expect(Math.hypot(d[0] - p[0], d[1] - p[1]) / 4e8).toBeCloseTo(1, 6); expect(e.anchorOf(k)!.id).toBe(id)
  })
  it('finds parents: Moon - Earth - Sun', () => { const e = make([solarBody('Moon'), solarBody('Sun'), solarBody('Earth')]); e.patch(3, { pos: [AU, 0, 0], vel: [0, 29784, 0] }); e.patch(1, { pos: [AU + 3.84e8, 0, 0], vel: [0, 30800, 0] }); const f = frame(e); expect([f[F.parent], f[STRIDE + F.parent], f[2 * STRIDE + F.parent]]).toEqual([3, -1, 2]) })
  it('predicts a closed orbit and an impact', () => { const e = make([solarBody('Sun')]); const p = e.predict(-1, rock('N', M_EARTH, R_EARTH, [AU, 0, 0], [0, 29784, 0]))!; const n = p.points.length; expect(Math.hypot(p.points[n - 3] / AU, p.points[n - 2] / AU)).toBeCloseTo(1, 1); expect(p.impact).toBe(0); expect(e.predict(-1, rock('N', M_EARTH, R_EARTH, [AU, 0, 0], [0, 100, 0]))!.impact).toBeGreaterThan(0) })
})
