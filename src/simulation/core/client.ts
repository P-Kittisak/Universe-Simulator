import type { BodyData, GroupData, SimState } from '@/types/body'
import { F, STRIDE, TRAIL, type Command, type FramePacket, type HistoryPoint, type Prediction, type Reply, type SimEvent, type Stats } from '@/types/protocol'
import type { Vec3 } from '@/utils/vec'

export const TRAIL_POINTS = 220
/** Ring buffer of the last positions of one body; six numbers per point: position, parent position. */
export interface Trail { data: Float64Array; head: number; count: number; parent: number }
export interface LiveGroup { id: number; kind: GroupData['kind']; n: number; look: Float32Array; heat: number; cool: number; born: number; data: Float32Array; ref: Vec3; version: number }

/**
 * Latest state from the worker in plain mutable form. The renderer reads it every frame;
 * React components must not (they use the stores, which are refreshed ten times a second).
 */
class Live {
  clock = 0; n = 0
  data: Float64Array = new Float64Array(0)
  /** id -> row in `data` */
  row = new Map<number, number>()
  meta = new Map<number, BodyData>()
  trails = new Map<number, Trail>()
  groups = new Map<number, LiveGroup>()
  stats: Stats | null = null
  epochId = -1
  /** Counts packets; lets the renderer skip work when nothing arrived. */
  version = 0
  /** Counts changes to the set of bodies. */
  structure = 0
  prediction: Prediction | null = null

  get(id: number, f: number) { const r = this.row.get(id); return r === undefined ? 0 : this.data[r * STRIDE + f] }
  pos(id: number, out: Vec3 = [0, 0, 0]): Vec3 { const r = this.row.get(id); if (r === undefined) return out; const o = r * STRIDE; out[0] = this.data[o + 1]; out[1] = this.data[o + 2]; out[2] = this.data[o + 3]; return out }
  vel(id: number): Vec3 { const r = this.row.get(id); if (r === undefined) return [0, 0, 0]; const o = r * STRIDE; return [this.data[o + F.vx], this.data[o + F.vy], this.data[o + F.vz]] }
  has(id: number) { return this.row.has(id) }
  /** Body record with the current position, speed and other fast values filled in. */
  body(id: number): BodyData | null {
    const m = this.meta.get(id), r = this.row.get(id); if (!m || r === undefined) return null; const o = r * STRIDE, d = this.data
    return { ...m, pos: this.pos(id), vel: this.vel(id), mass: d[o + F.mass], radius: d[o + F.radius], temperature: d[o + F.temperature], heat: d[o + F.heat], spin: { ...m.spin, angle: d[o + F.angle] }, star: m.star && { ...m.star, luminosity: d[o + F.luminosity] } }
  }

  apply(p: FramePacket): boolean {
    const reset = p.epochId !== this.epochId
    if (reset) { this.trails.clear(); this.groups.clear(); this.meta.clear(); this.epochId = p.epochId }
    this.clock = p.clock; this.n = p.n; this.data = p.bodies; this.stats = p.stats; this.version++
    for (const m of p.meta) this.meta.set(m.id, m)
    let changed = reset || p.n !== this.row.size
    if (!changed) for (let i = 0; i < p.n; i++) if (this.row.get(p.bodies[i * STRIDE]) !== i) { changed = true; break }
    if (changed) { this.row.clear(); for (let i = 0; i < p.n; i++) this.row.set(p.bodies[i * STRIDE], i); for (const m of [this.meta, this.trails]) for (const id of m.keys()) if (!this.row.has(id)) m.delete(id); this.structure++ }
    for (let k = 0; k < p.trails.length; k += TRAIL) {
      const id = p.trails[k]; if (!this.row.has(id)) continue
      let t = this.trails.get(id); if (!t) this.trails.set(id, (t = { data: new Float64Array(TRAIL_POINTS * 6), head: 0, count: 0, parent: p.trails[k + 1] }))
      if (t.parent !== p.trails[k + 1]) { t.parent = p.trails[k + 1]; t.count = 0; t.head = 0 }
      t.data.set(p.trails.subarray(k + 2, k + 8), t.head * 6); t.head = (t.head + 1) % TRAIL_POINTS; if (t.count < TRAIL_POINTS) t.count++
    }
    for (const g of p.newGroups) this.groups.set(g.id, { ...g, data: new Float32Array(0), ref: [0, 0, 0], version: 0 })
    for (const g of p.groups) { const q = this.groups.get(g.id); if (q) { q.data = g.data; q.ref = g.ref; q.version++ } }
    for (const id of this.groups.keys()) if (!p.groupIds.includes(id)) this.groups.delete(id)
    return changed
  }
}
export const live = new Live()

type Listener = { events: (e: SimEvent[]) => void; structure: () => void; meta: (b: BodyData[]) => void; history: (h: HistoryPoint[]) => void; blocked: () => void }
export const listeners: { [K in keyof Listener]: Set<Listener[K]> } = { events: new Set(), structure: new Set(), meta: new Set(), history: new Set(), blocked: new Set() }

let worker: Worker | null = null, seq = 0, busy = false, owed = 0
const waiting = new Map<number, (v: unknown) => void>()
const used: ArrayBuffer[] = []

export function startWorker() {
  if (worker) return
  worker = new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'reply') { waiting.get(data.seq)?.(data.value); waiting.delete(data.seq); return }
    busy = false
    if (live.data.buffer.byteLength) used.push(live.data.buffer as ArrayBuffer)
    for (const g of live.groups.values()) if (g.data.byteLength) used.push(g.data.buffer as ArrayBuffer)
    const changed = live.apply(data)
    if (changed) listeners.structure.forEach(f => f())
    if (data.meta.length) listeners.meta.forEach(f => f(data.meta))
    if (data.events.length) listeners.events.forEach(f => f(data.events))
    if (data.history) { const h = data.history; listeners.history.forEach(f => f(h)) }
    if (data.blocked) listeners.blocked.forEach(f => f())
  }
  worker.onerror = e => console.error('simulation worker', e.message)
}

/**
 * Asks for the next state. `dt` is simulated time; when the worker is still busy the time is added to the next
 * request, so the simulation keeps pace without queueing up work.
 */
export function requestFrame(dt: number, realMs: number) {
  owed += dt
  if (busy || !worker) return
  busy = true
  const recycle = used.splice(0), cmd: Command = { type: 'frame', dt: owed, budget: Math.min(24, Math.max(4, realMs * 0.75)), focus: 0, recycle }
  owed = 0; worker.postMessage(cmd, recycle)
}
export const dropOwed = () => { owed = 0 }

export function call<T = unknown>(c: Command): Promise<T> {
  const id = ++seq
  return new Promise(res => { waiting.set(id, v => res(v as T)); worker?.postMessage({ ...c, seq: id }) })
}
export const send = (c: Command) => { worker?.postMessage(c) }
export const loadState = (state: SimState) => { dropOwed(); return call({ type: 'load', state }) }
