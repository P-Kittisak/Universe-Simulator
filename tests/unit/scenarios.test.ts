import { describe, expect, it } from 'vitest'
import { Engine } from '@/simulation/core/Engine'
import { LIBRARY } from '@/objects/presets/library'
import { SCENARIOS } from '@/objects/presets/scenarios'
import { classify } from '@/objects/classify'

describe('scenarios', () => {
  it.each(SCENARIOS.map(s => [s.id, s] as const))('%s loads and runs 10 s of play without breaking', (_, s) => {
    const e = new Engine(), st = s.build(); e.load(st); const t0 = performance.now(); let steps = 0, limited = 0, work = 0
    for (let i = 0; i < 100; i++) { e.advance(st.speed / 10, 60); steps += e.stats.steps; work += e.stats.physicsMs; if (e.stats.limited) limited++; if (performance.now() - t0 > 4000) break }
    const ev: Record<string, number> = {}; for (const x of e.takeEvents()) { const k = x.type === 'collision' ? x.outcome : x.type === 'stage' ? x.stage : x.type; ev[k] = (ev[k] ?? 0) + 1 }
    if (process.env.SHOW) console.log(s.id.padEnd(18), 'bodies', String(e.bodies.length).padStart(4), 'particles', String(e.particles).padStart(6), 'steps', String(steps).padStart(6), 'ms/s', (work / 10).toFixed(1).padStart(6), 'limited', limited, JSON.stringify(ev))
    for (const b of e.bodies) { expect(Number.isFinite(b.radius) && b.mass >= 0, b.name).toBe(true); expect(e.position(b.id).every(Number.isFinite), b.name).toBe(true); expect(Number.isFinite(b.temperature), b.name).toBe(true) }
  })
  it('every library object is valid and classified', () => { for (const i of LIBRARY) { const b = i.make(); expect(b.radius, i.id).toBeGreaterThan(0); expect(classify({ ...b, id: 1 })).toBeTruthy() } expect(new Set(LIBRARY.map(i => i.id)).size).toBe(LIBRARY.length) })
})
