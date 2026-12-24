import { describe, expect, it } from 'vitest'
import { starPitch } from '@/audio/ambience'
import { energySize, hear, nearness } from '@/audio/hear'
import type { SimEvent } from '@/types/protocol'

type Hit = Extract<SimEvent, { type: 'collision' }>
const EARTH = 6.371e6, hit = (o: Partial<Hit>): Hit => ({ type: 'collision', t: 0, outcome: 'crater', a: 1, b: 2, nameA: '', nameB: '', colorB: '', kindA: 'planet', pos: [0, 0, 0], normal: [1, 0, 0], vel: [0, 0, 0], relVel: [0, 0, 0], speed: 2e4, energy: 3e23, angle: 0, ra: EARTH, rb: 5e3, crater: 9e4, fragments: 0, ...o })
describe('what is heard', () => {
  it('fades with distance and is full from close by', () => { expect(nearness(1, 1)).toBe(1); expect(nearness(1, 0)).toBe(1); expect(nearness(1, 30)).toBeGreaterThan(nearness(1, 300)); expect(nearness(1, 1e4)).toBe(0); expect(nearness(0, 1)).toBe(0) })
  it('makes heavy events deeper', () => { expect(energySize(1e15)).toBe(0); expect(energySize(4e32)).toBeGreaterThan(energySize(3e23)); expect(energySize(0)).toBe(0); expect(energySize(1e60)).toBe(1) })
  it('drops pebbles seen from afar but never two colliding planets', () => {
    expect(hear(hit({ rb: 5, crater: 60, energy: 2e14 }), EARTH * 400)).toBeNull(); expect(hear(hit({ rb: 1200, crater: 3.6e4, ra: 6.99e7, energy: 5.5e21 }), 3.4e8)!.gain).toBeGreaterThan(0.15); expect(hear(hit({}), EARTH * 4)!.gain).toBeGreaterThan(0.15)
    const giant = hear(hit({ outcome: 'merge', rb: 3.4e6, crater: 0, energy: 4e31 }), 1e13)!; expect(giant.name).toBe('merge'); expect(giant.gain).toBeGreaterThanOrEqual(0.2)
  })
  it('has a sound for every event, always within range', () => {
    const p = { t: 0, a: 1, pos: [0, 0, 0] as [number, number, number] }, body = { nameA: '', vel: [0, 0, 0] as [number, number, number], ra: 7e8 }
    const all: SimEvent[] = [...(['crater', 'merge', 'accretion', 'erosion', 'destruction', 'hitAndRun', 'swallow'] as const).map(outcome => hit({ outcome, rb: 4e6 })), { type: 'disruption', b: 2, nameB: '', ...p, ...body }, { type: 'supernova', energy: 1e44, remnant: 'none', ...p, ...body }, { type: 'explosion', energy: 1e32, ...p, ...body }, { type: 'mergerWave', energy: 5e47, ...p }, { type: 'stage', t: 0, a: 1, nameA: '', stage: 'redGiant' }]
    for (const e of all) for (const d of [0, 1e7, 1e12, 1e22]) { const h = hear(e, d, 0.3); if (d === 0) expect(h, e.type).not.toBeNull(); if (h) { expect(h.gain).toBeGreaterThan(0); expect(h.gain).toBeLessThanOrEqual(1); expect(h.size).toBeGreaterThanOrEqual(0); expect(h.size).toBeLessThanOrEqual(1); expect(h.pan).toBe(0.3) } }
  })
  it('gives dense stars a higher hum and keeps it audible', () => { expect(starPitch(1)).toBeCloseTo(96); expect(starPitch(50)).toBeGreaterThan(starPitch(1)); for (const d of [1e-9, 1e15]) { expect(starPitch(d)).toBeGreaterThanOrEqual(48); expect(starPitch(d)).toBeLessThanOrEqual(220) } })
})
