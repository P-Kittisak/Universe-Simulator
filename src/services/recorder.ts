import { useSyncExternalStore } from 'react'
import { live } from '@/simulation/core/client'
import { stateToElements } from '@/simulation/orbital/orbits'
import { useObjects, useSelection, useSimulation } from '@/state/stores'
import { G } from '@/utils/constants'
import { len, sub } from '@/utils/vec'

export const SERIES = ['distance', 'speed', 'eccentricity', 'temperature', 'mass'] as const
export type Series = (typeof SERIES)[number]
export type Sample = { t: number } & Record<Series, number>
const MAX = 600
let id: number | null = null, rows: Sample[] = [], epoch = -1, version = 0
const subs = new Set<() => void>()

/** Writes down the values of the selected object as the simulation runs. When full, every second sample is dropped so that the whole time stays covered. */
export function startRecorder() {
  let every = 1, n = 0
  return useObjects.subscribe(s => {
    const sel = useSelection.getState().id
    if (sel !== id || epoch !== live.epochId) { id = sel; epoch = live.epochId; rows = []; every = 1; n = 0; bump() }
    const b = id === null ? undefined : s.bodies.get(id); if (!b) return
    const t = live.clock, last = rows.at(-1); if (last && t < last.t) { rows = rows.filter(r => r.t <= t); bump() } if (last && t === last.t) return
    if (n++ % every) return
    const p = s.bodies.get(s.parents.get(b.id) ?? -1), r = p ? sub(b.pos, p.pos) : null, v = p ? sub(b.vel, p.vel) : b.vel
    rows = [...rows, { t, distance: r ? len(r) : NaN, speed: len(v), eccentricity: r && p ? stateToElements(r, v, G * useSimulation.getState().settings.gravity * (b.mass + p.mass)).e : NaN, temperature: b.temperature + b.heat, mass: b.mass }]
    if (rows.length > MAX) { rows = rows.filter((_, i) => i % 2 === 0); every *= 2 }
    bump()
  })
}
function bump() { version++; subs.forEach(f => f()) }
export function useRecording(): Sample[] { useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => version); return rows }
