import { CHANDRASEKHAR, TOV, deathAge, degenerate, fate, remnantMass, starState } from '../stellar/evolution'
import { climateIsNew, hasSurface, settleClimate, stepClimate } from '../climate/climate'
import { collide, craterDiameter, type Outcome } from '../collision/outcome'
import { NBody } from '../gravity/NBody'
import { circularVelocity, density, escapeSpeed, hillRadius, radiusFromDensity, rocheLimit, schwarzschild } from '../orbital/orbits'
import { ParticleGroup, spawnGroup, type Hit } from '../particles/Particles'
import { comp, mk, toBodyFrame } from '@/objects/presets/make'
import { DEFAULT_SETTINGS, MATERIALS, type BodyData, type GroupData, type GroupSpec, type NewBody, type SimSettings, type SimState } from '@/types/body'
import { F, STRIDE, TRAIL, type HistoryPoint, type Prediction, type Seen, type SimEvent, type Stats } from '@/types/protocol'
import { C, G, M_SUN, SIGMA, YEAR } from '@/utils/constants'
import { add, clamp, cross, dot, len, mad, mul, norm, randDir, rng, sub, type Vec3 } from '@/utils/vec'

/** Bookkeeping that is not part of the saved state. */
interface Extra { spinT: number; climT: number; dirty: boolean; ghost: number; ghostEnd: number; internal4: number; flux: number; trailPhase: number; parent: number; /** time spent inside the Roche limit, in free-fall times */ strain: number }
interface Checkpoint { t: number; bodies: BodyData[]; groups: GroupData[]; nextId: number; bytes: number }
interface Prev { x: Float64Array; y: Float64Array; z: Float64Array; vx: Float64Array; vy: Float64Array; vz: Float64Array }

const HISTORY_BYTES = 96e6
const fresh = (t: number): Extra => ({ spinT: t, climT: t, dirty: true, ghost: 0, ghostEnd: 0, internal4: -1, flux: 0, trailPhase: 9, parent: -1, strain: 0 })
const pointLike = (b: BodyData) => b.kind === 'galaxy' || b.kind === 'nebula'

/**
 * The whole simulation. Runs in a worker, knows nothing about the screen.
 *
 * Physics time `t` runs in steps chosen from the state alone. The clock the user sees lies between the last two
 * steps and is interpolated, so the frame rate never changes the result.
 */
export class Engine {
  settings: SimSettings = { ...DEFAULT_SETTINGS }
  bodies: BodyData[] = []
  groups: ParticleGroup[] = []
  /** End of the last physics step, start of it, and the displayed time between them. */
  t = 0; t0 = 0; clock = 0
  events: SimEvent[] = []
  blocked = false
  stats: Stats = { n: 0, particles: 0, physicsMs: 0, steps: 0, dt: 0, limited: false, energy: 0, drift: 0, momentum: 0, angular: 0, mass: 0, com: [0, 0, 0] }
  name = ''; epoch: number | null = null
  /** Rises whenever the past was replaced (load, rewind), so that the picture drops its trails. */
  epochId = 0
  private sys!: NBody
  private prev!: Prev
  private ex: Extra[] = []
  private nextId = 1
  private stepCount = 0
  private procT = 0
  private trail: number[] = []
  private past: { t: number; pre: Checkpoint }[] = []
  private history: Checkpoint[] = []
  private lastSave = 0; private lastTotals = 0
  private energy0 = NaN
  private historyDirty = true
  private newGroups = new Set<number>()
  private tag = 1

  constructor() { this.reset() }

  // ---------------------------------------------------------------- state in and out

  private gravityOptions() { const s = this.settings; return { gravity: s.gravity, exponent: s.exponent, softening: s.softening, theta: s.theta, treeAbove: s.treeAbove, integrator: s.integrator, eta: s.eta } }

  private reset() {
    this.sys = new NBody(this.gravityOptions()); this.prev = this.prevArrays(this.sys.cap)
    this.bodies = []; this.ex = []; this.groups = []; this.trail = []; this.events = []; this.energy0 = NaN; this.newGroups.clear(); this.epochId++
  }
  private prevArrays(n: number): Prev { const a = () => new Float64Array(n); return { x: a(), y: a(), z: a(), vx: a(), vy: a(), vz: a() } }

  load(s: SimState) {
    this.settings = { ...DEFAULT_SETTINGS, ...s.settings }; this.reset()
    this.t = this.t0 = this.clock = this.procT = s.time; this.name = s.name; this.epoch = s.epoch; this.nextId = s.nextId
    for (const b of s.bodies) this.insert(structuredClone(b))
    for (const g of s.groups) { this.groups.push(new ParticleGroup(g, s.time)); this.newGroups.add(g.id) }
    for (const sp of s.spawn ?? []) this.spawn({ ...sp, anchor: this.bodies[sp.anchor]?.id ?? -1 })
    this.sys.accel(); this.past = []; this.history = []; this.process(0); this.checkpoint(); this.historyDirty = true; this.blocked = false
  }

  save(): Omit<SimState, 'speed' | 'camera'> {
    this.sync()
    return { version: 1, name: this.name, time: this.clock, epoch: this.epoch, settings: { ...this.settings }, bodies: this.bodies.map((_, i) => structuredClone(this.pull(i))), groups: this.copyGroups(), nextId: this.nextId }
  }
  private copyGroups(): GroupData[] { return this.groups.filter(g => g.living > 0).map(({ d }) => ({ ...d, pos: d.pos.slice(), vel: d.vel.slice(), look: d.look, alive: d.alive.slice() })) }

  private insert(b: BodyData): number {
    const s = this.sys, i = s.add(...b.pos, ...b.vel, b.mass, 0); this.bodies.push(b); this.ex.push(fresh(this.clock)); this.push(i)
    if (s.cap > this.prev.x.length) { const p = this.prevArrays(s.cap); for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) p[k].set(this.prev[k]); this.prev = p }
    this.prev.x[i] = b.pos[0] - b.vel[0] * (this.t - this.t0); this.prev.y[i] = b.pos[1] - b.vel[1] * (this.t - this.t0); this.prev.z[i] = b.pos[2] - b.vel[2] * (this.t - this.t0)
    this.prev.vx[i] = b.vel[0]; this.prev.vy[i] = b.vel[1]; this.prev.vz[i] = b.vel[2]
    return i
  }
  private drop(i: number) {
    // Particles that were described relative to this body go over to whatever pulls hardest at its place.
    const s = this.sys, id = this.bodies[i].id; if (this.groups.some(g => g.d.anchor === id)) { let best = -1, pull = 0; for (let k = 0; k < s.n; k++) if (k !== i) { const a = s.m[k] / ((s.x[k] - s.x[i]) ** 2 + (s.y[k] - s.y[i]) ** 2 + (s.z[k] - s.z[i]) ** 2 || 1); if (a > pull) { pull = a; best = this.bodies[k].id } } for (const g of this.groups) if (g.d.anchor === id) g.d.anchor = best }
    const n = this.sys.n; this.sys.removeAt(i); for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) this.prev[k].copyWithin(i, i + 1, n)
    this.bodies.splice(i, 1); this.ex.splice(i, 1); for (const g of this.groups) g.invalidate()
  }
  index(id: number) { return this.bodies.findIndex(b => b.id === id) }

  /** Copies the fast arrays into the body record. */
  private pull(i: number): BodyData {
    const b = this.bodies[i], s = this.sys; b.pos = [s.x[i], s.y[i], s.z[i]]; b.vel = [s.vx[i], s.vy[i], s.vz[i]]; this.settleSpin(i); return b
  }
  /** Copies mass, size and state of the record into the fast arrays. */
  private push(i: number) {
    const b = this.bodies[i], s = this.sys; s.x[i] = b.pos[0]; s.y[i] = b.pos[1]; s.z[i] = b.pos[2]; s.vx[i] = b.vel[0]; s.vy[i] = b.vel[1]; s.vz[i] = b.vel[2]
    if (b.kind === 'blackhole') b.radius = schwarzschild(b.mass, this.settings.gravity)
    s.m[i] = b.mass; s.r[i] = pointLike(b) ? 0 : b.radius; s.rs[i] = b.kind === 'blackhole' ? b.radius : 0; s.e2[i] = (b.soft ?? 0) ** 2; s.thin[i] = b.rubble ? 1 : 0; this.ex[i].dirty = true
  }
  private angleAt(i: number, t: number) { const { spin } = this.bodies[i]; return spin.period ? (spin.angle + (((t - this.ex[i].spinT) / spin.period) % 1) * 2 * Math.PI) % (2 * Math.PI) : spin.angle }
  private settleSpin(i: number) { this.bodies[i].spin.angle = this.angleAt(i, this.t); this.ex[i].spinT = this.t }

  /** Brings the physics state back to the displayed time. Needed before anything reads or edits it. */
  sync() {
    if (this.t !== this.clock) {
      const s = this.sys, p: Vec3 = [0, 0, 0], v: Vec3 = [0, 0, 0]
      for (let i = 0; i < s.n; i++) { this.interpolate(i, this.clock, p, v); const a = this.angleAt(i, this.clock); s.x[i] = p[0]; s.y[i] = p[1]; s.z[i] = p[2]; s.vx[i] = v[0]; s.vy[i] = v[1]; s.vz[i] = v[2]; this.bodies[i].spin.angle = a; this.ex[i].spinT = this.clock }
      this.t = this.clock
    }
    for (const g of this.groups) g.rewind(this.clock)
    this.t0 = this.t; this.remember(); this.sys.accel()
  }
  private remember() { const s = this.sys, p = this.prev, n = s.n; p.x.set(s.x.subarray(0, n)); p.y.set(s.y.subarray(0, n)); p.z.set(s.z.subarray(0, n)); p.vx.set(s.vx.subarray(0, n)); p.vy.set(s.vy.subarray(0, n)); p.vz.set(s.vz.subarray(0, n)) }

  /** Cubic Hermite interpolation between the last two steps. */
  private interpolate(i: number, t: number, p: Vec3, v?: Vec3) {
    const s = this.sys, q = this.prev, h = this.t - this.t0
    if (h === 0) { p[0] = s.x[i]; p[1] = s.y[i]; p[2] = s.z[i]; if (v) { v[0] = s.vx[i]; v[1] = s.vy[i]; v[2] = s.vz[i] } return }
    const u = (t - this.t0) / h, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = -2 * u3 + 3 * u2, d = (u3 - u2) * h
    p[0] = a * q.x[i] + b * q.vx[i] + c * s.x[i] + d * s.vx[i]; p[1] = a * q.y[i] + b * q.vy[i] + c * s.y[i] + d * s.vy[i]; p[2] = a * q.z[i] + b * q.vz[i] + c * s.z[i] + d * s.vz[i]
    if (v) { const e = (6 * u2 - 6 * u) / h, f = 3 * u2 - 4 * u + 1, g = 3 * u2 - 2 * u; v[0] = e * (q.x[i] - s.x[i]) + f * q.vx[i] + g * s.vx[i]; v[1] = e * (q.y[i] - s.y[i]) + f * q.vy[i] + g * s.vy[i]; v[2] = e * (q.z[i] - s.z[i]) + f * q.vz[i] + g * s.vz[i] }
  }

  // ---------------------------------------------------------------- time

  /** Moves the clock by dt seconds (negative: back), working for at most `budget` ms. */
  advance(dt: number, budget = 1e9) {
    const start = performance.now(), dir = Math.sign(dt); let steps = 0
    this.stats.limited = false; this.blocked = false
    if (dir) {
      if (this.t !== this.t0 && Math.sign(this.t - this.t0) !== dir) this.sync()
      const target = this.clock + dt
      while ((target - this.t) * dir > 0) {
        if (dir < 0 && !this.backward(target)) break
        if ((target - this.t) * dir <= 0) break
        this.stepOnce(dir); steps++
        if ((steps & 3) === 0 && performance.now() - start > budget) { this.stats.limited = (target - this.t) * dir > 0; break }
      }
      this.clock = (target - this.t) * dir > 0 ? this.t : target
      if (start - this.lastSave > 1500 && dir > 0) { this.lastSave = start; this.checkpoint() }
      if (this.groups.length) { const k = this.groups.length; this.groups = this.groups.filter(g => g.living > 0); if (k !== this.groups.length) for (const id of this.newGroups) if (!this.groups.some(g => g.d.id === id)) this.newGroups.delete(id) }
    }
    if (start - this.lastTotals > 500) { this.lastTotals = start; this.measure() }
    this.stats.steps = steps; this.stats.physicsMs = performance.now() - start
  }

  /** Reverse play: when an event that cannot be undone lies ahead, restore the state saved just before it. */
  private backward(target: number): boolean {
    const last = this.past.at(-1), floor = this.history[0]?.t ?? -Infinity
    if (last && target < last.pre.t && this.t <= last.pre.t + Math.abs(this.sys.suggestStep())) { this.restore(last.pre); this.past.pop(); this.clock = Math.min(this.clock, this.t); return true }
    if (!last && this.irreversibleLost && this.t <= floor) { this.blocked = true; return false }
    return true
  }
  private irreversibleLost = false

  private stepOnce(dir: number) {
    const s = this.sys; let dt = s.suggestStep(), due = false
    if (dir > 0) for (const b of this.bodies) {
      // Stars: never skip over a death, and follow fast phases closely.
      const st = b.star; if (!st?.auto || st.stage === 'whiteDwarf' || st.stage === 'neutronStar' || !(this.settings.stellarRate > 0)) continue
      const life = deathAge(st.m0), left = (life - st.age) / this.settings.stellarRate - (this.t - this.procT), fine = (2e-3 * life) / this.settings.stellarRate
      if (dt > fine) dt = fine
      if (dt >= left) { dt = Math.max(left, 1); due = true }
      if (this.t + dt - this.procT > fine) due = true
    }
    for (const g of this.groups) { if (g.want === 0) g.prepare(s, this.index(g.d.anchor)); dt = Math.min(dt, 16 * g.want) }
    this.remember(); this.t0 = this.t; s.step(dt * dir); this.t = this.t0 + dt * dir; this.stats.dt = dt; this.stepCount++
    if (this.groups.length) {
      const hits: Hit[] = []; for (const g of this.groups) g.advance(s, this.prev, this.t0, this.t, this.index(g.d.anchor), hits)
      if (hits.length && dir > 0) this.land(hits)
    }
    if (this.bodies.some(b => b.kind === 'galaxy')) this.dragGalaxies(dt * dir)
    this.sampleTrails(dt)
    if (dir < 0) return
    if (this.settings.collisions && s.near.length) this.contacts()
    if (this.settings.tides && (this.stepCount & 7) === 0) this.tides(8 * dt)
    if (due || this.t - this.procT >= 4 * dt) this.process(this.t - this.procT)
  }

  private sampleTrails(dt: number) {
    const s = this.sys
    for (let i = 0; i < s.n; i++) {
      const e = this.ex[i], p = e.parent; let w = 0
      if (p >= 0 && p < s.n) { const d2 = (s.x[i] - s.x[p]) ** 2 + (s.y[i] - s.y[p]) ** 2 + (s.z[i] - s.z[p]) ** 2, v2 = (s.vx[i] - s.vx[p]) ** 2 + (s.vy[i] - s.vy[p]) ** 2 + (s.vz[i] - s.vz[p]) ** 2; w = Math.sqrt(v2 / d2) }
      else w = Math.sqrt(s.rate2) * 0.2
      e.trailPhase += w * dt
      if (e.trailPhase < 0.06) continue
      e.trailPhase = 0
      if (this.trail.length > 60000) this.trail.splice(0, 20000 * TRAIL / 8)
      this.trail.push(this.bodies[i].id, p >= 0 && p < s.n ? this.bodies[p].id : -1, s.x[i], s.y[i], s.z[i], p >= 0 && p < s.n ? s.x[p] : 0, p >= 0 && p < s.n ? s.y[p] : 0, p >= 0 && p < s.n ? s.z[p] : 0)
    }
  }

  /**
   * Dynamical friction between overlapping galaxies. Tracer stars cannot take up orbital energy, so without this
   * simple drag two galaxies would swing through each other for ever. Momentum is conserved.
   */
  private dragGalaxies(dt: number) {
    const s = this.sys
    for (let i = 0; i < s.n; i++) for (let j = i + 1; j < s.n; j++) {
      const a = this.bodies[i], b = this.bodies[j]; if (a.kind !== 'galaxy' || b.kind !== 'galaxy') continue
      const M = s.m[i] + s.m[j], soft = Math.sqrt(s.e2[i] + s.e2[j]), d = Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j], s.z[i] - s.z[j]), w = Math.sqrt((G * this.settings.gravity * M) / (d * d + soft * soft) ** 1.5), k = 1 - Math.exp(-0.55 * w * dt * Math.exp(-d / (2.5 * soft)))
      for (const v of [s.vx, s.vy, s.vz]) { const u = (v[j] - v[i]) * k; v[i] += (u * s.m[j]) / M; v[j] -= (u * s.m[i]) / M }
      const u2 = (s.vx[i] - s.vx[j]) ** 2 + (s.vy[i] - s.vy[j]) ** 2 + (s.vz[i] - s.vz[j]) ** 2
      if (dt > 0 && d < 0.35 * soft && u2 < 0.12 * (d * d + soft * soft) * w * w) {
        this.irreversible(); const A = this.pull(i), B = this.pull(j), [p, q] = A.mass >= B.mass ? [A, B] : [B, A]
        const pos = mul(add(mul(p.pos, p.mass), mul(q.pos, q.mass)), 1 / M), vel = mul(add(mul(p.vel, p.mass), mul(q.vel, q.mass)), 1 / M); Object.assign(p, { mass: M, pos, vel, soft: Math.max(p.soft ?? 0, q.soft ?? 0) * 1.1, radius: Math.max(p.radius, q.radius) })
        this.push(this.index(p.id)); this.drop(this.index(q.id)); for (const g of this.groups) if (g.d.anchor === q.id) g.d.anchor = p.id
        this.sys.accel(); return
      }
    }
  }

  // ---------------------------------------------------------------- history

  private snapshot(): Checkpoint {
    const bodies = this.bodies.map((_, i) => structuredClone(this.pull(i))), groups = this.groups.map(g => { const c = { ...g.d, pos: g.d.pos.slice(), vel: g.d.vel.slice(), alive: g.d.alive.slice() }; const p = new ParticleGroup(c, g.t); p.acc.set(g.acc); p.rewind(this.t); return c })
    return { t: this.t, bodies, groups, nextId: this.nextId, bytes: bodies.length * 1500 + groups.reduce((a, g) => a + g.n * 49, 0) }
  }
  private checkpoint() {
    if (this.history.length && Math.abs(this.history.at(-1)!.t - this.t) < 1e-9 * Math.abs(this.t)) return
    this.history = this.history.filter(h => h.t < this.t); this.history.push(this.snapshot()); this.historyDirty = true
    let sum = this.history.reduce((a, c) => a + c.bytes, 0) + this.past.reduce((a, c) => a + c.pre.bytes, 0)
    // Thin out the older half rather than cutting the beginning off.
    while ((this.history.length > 240 || sum > HISTORY_BYTES) && this.history.length > 8) { const half = this.history.length >> 1; for (let i = half; i > 0; i -= 2) { sum -= this.history[i].bytes; this.history.splice(i, 1) } }
  }
  private restore(c: Checkpoint) {
    const keep = this.settings; this.reset(); this.settings = keep; this.sys.opt = this.gravityOptions()
    this.t = this.t0 = this.procT = c.t; this.clock = c.t; this.nextId = c.nextId
    for (const b of c.bodies) this.insert(structuredClone(b))
    for (const g of c.groups) { this.groups.push(new ParticleGroup({ ...g, pos: g.pos.slice(), vel: g.vel.slice(), alive: g.alive.slice() }, c.t)); this.newGroups.add(g.id) }
    this.sys.accel()
  }
  /** Remembers the state right before something that a negative step cannot undo. */
  private irreversible() {
    if (this.past.at(-1)?.t === this.t) return
    this.past.push({ t: this.t, pre: this.snapshot() }); this.historyDirty = true; this.energy0 = NaN
    if (this.past.length > 60) { this.past.shift(); this.irreversibleLost = true }
  }
  /** Goes to the recorded state closest to t. */
  rewindTo(t: number) {
    const all = [...this.history, ...this.past.map(p => p.pre)]; if (!all.length) return
    const c = all.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)); this.restore(c)
    this.past = this.past.filter(p => p.t < c.t); this.history = this.history.filter(h => h.t <= c.t); this.historyDirty = true
  }
  takeHistory(): HistoryPoint[] | null { if (!this.historyDirty) return null; this.historyDirty = false; return this.history.map(h => ({ t: h.t, events: 0 })).concat(this.past.map(p => ({ t: p.t, events: 1 }))).sort((a, b) => a.t - b.t) }

  // ---------------------------------------------------------------- collisions

  private contacts() {
    const s = this.sys, pairs: [BodyData, BodyData][] = []
    for (let k = 0; k < s.near.length; k += 2) {
      const i = s.near[k], j = s.near[k + 1], a = this.bodies[i], b = this.bodies[j]
      if (pointLike(a) || pointLike(b)) continue
      const e = this.ex[i], f = this.ex[j]; if (e.ghost && e.ghost === f.ghost && this.t < e.ghostEnd) continue
      const reach = a.kind === 'blackhole' || b.kind === 'blackhole' ? Math.max(3 * (s.rs[i] + s.rs[j]), 0.8 * (s.r[i] + s.r[j])) : s.r[i] + s.r[j]
      const d2 = (s.x[i] - s.x[j]) ** 2 + (s.y[i] - s.y[j]) ** 2 + (s.z[i] - s.z[j]) ** 2
      if (d2 < reach * reach) pairs.push([a, b])
    }
    let hit = false
    for (const [a, b] of pairs) { const i = this.index(a.id), j = this.index(b.id); if (i >= 0 && j >= 0) hit = this.resolve(i, j) || hit }
    if (hit) { for (const g of this.groups) if (g.want === 0) g.prepare(this.sys, this.index(g.d.anchor)); this.sys.accel() }
  }

  private mixInto(a: BodyData, b: BodyData, share = 1) {
    const m = b.mass * share, M = a.mass + m; if (M <= 0) return
    if (a.kind !== 'blackhole') { for (const k of MATERIALS) a.composition[k] = (a.composition[k] * a.mass + b.composition[k] * m) / M; for (const k in b.atmosphere) a.atmosphere[k as 'N2'] = (a.atmosphere[k as 'N2'] ?? 0) + (b.atmosphere[k as 'N2'] ?? 0) * share }
  }

  /** Inside the Roche limit of something heavier tides are stronger than the pull between two pieces, so they pass instead of growing together. */
  private torn(a: BodyData, b: BodyData): boolean {
    const s = this.sys, rho = density(a.mass + b.mass, Math.cbrt(a.radius ** 3 + b.radius ** 3)), i = this.index(a.id)
    for (let k = 0; k < s.n; k++) { if (s.m[k] < 100 * (a.mass + b.mass) || pointLike(this.bodies[k])) continue; if (Math.hypot(s.x[i] - s.x[k], s.y[i] - s.y[k], s.z[i] - s.z[k]) < rocheLimit(1, s.m[k] / ((4 / 3) * Math.PI), rho)) return true }
    return false
  }

  /** Resolves contact between bodies i and j. Total mass and momentum are conserved exactly. */
  private resolve(i: number, j: number): boolean {
    if (this.sys.m[i] < this.sys.m[j]) [i, j] = [j, i]
    const g = this.settings.gravity, A = this.pull(i), B = this.pull(j), d = sub(B.pos, A.pos), n = norm(d), rel = sub(B.vel, A.vel), speed = len(rel), approach = -dot(n, rel)
    const hole = A.kind === 'blackhole' || B.kind === 'blackhole'
    if (approach <= 0 && !hole) return false
    if (A.rubble && B.rubble && this.torn(A, B)) return false
    this.irreversible()
    const M = A.mass + B.mass, theta = Math.acos(clamp(approach / (speed || 1), 0, 1)), R1 = A.radius, R2 = B.radius
    const com = mul(add(mul(A.pos, A.mass), mul(B.pos, B.mass)), 1 / M), P = add(mul(A.vel, A.mass), mul(B.vel, B.mass)), vcm = mul(P, 1 / M), mu = (A.mass * B.mass) / M
    const L = add(mul(cross(d, rel), mu), add(this.spinL(A), this.spinL(B)))
    const event = (outcome: Outcome | 'swallow', energy: number, crater: number, fragments: number) => this.events.push({ type: 'collision', t: this.t, outcome, a: A.id, b: B.id, nameA: A.name, nameB: B.name, colorB: B.visual.color, kindA: A.kind, pos: mad(A.pos, n, R1), normal: n, vel: [...A.vel], relVel: rel, speed, energy, angle: theta, ra: R1, rb: R2, crater, fragments })

    if (hole) {
      const H = A.kind === 'blackhole' ? A : B, X = H === A ? B : A, both = X.kind === 'blackhole', lost = both ? 0.05 * mu : 0
      event('swallow', 0.5 * mu * speed ** 2, 0, 0); if (both) this.events.push({ type: 'mergerWave', t: this.t, a: H.id, pos: com, energy: lost * C * C })
      H.mass = M - lost; H.pos = com; H.vel = vcm; H.accretion = both ? H.accretion ?? 0 : clamp((H.accretion ?? 0) + 0.15 + 0.6 * Math.min(1, (X.mass / H.mass) * 1e3), 0, 1); H.spin.axis = norm(len(L) > 0 ? L : H.spin.axis)
      this.push(this.index(H.id)); this.drop(this.index(X.id)); return true
    }

    const r = collide({ M1: A.mass, R1, M2: B.mass, R2, v: speed, theta, g }), rho = density(B.mass, R2), surfaceG = (G * g * A.mass) / R1 ** 2
    let { outcome, largest } = r
    if (!this.settings.fragmentation && outcome !== 'crater') { outcome = 'merge'; largest = 1 }
    const solid = (b: BodyData) => b.composition.iron + b.composition.silicate + b.composition.water, stars = A.kind === 'star'
    const crater = outcome === 'crater' && !stars ? craterDiameter(R2, rho, density(A.mass, R1), speed, surfaceG, theta) : 0
    const spread = 0.5 * r.energy + 0.3 * (G * g * A.mass * B.mass) / (R1 + R2)

    if (outcome === 'hitAndRun') {
      // Both survive. Part of the closing speed and a little of the sideways speed is lost to heat.
      const vn = -approach, vt = mad(rel, n, approach), after = add(mul(n, -0.25 * vn), mul(vt, 0.88))
      A.vel = mad(vcm, after, -B.mass / M); B.vel = mad(vcm, after, A.mass / M)
      this.warm(A, spread * 0.5); this.warm(B, spread * 0.5); this.scar(A, n, R2 / R1, 2600); this.scar(B, mul(n, -1), Math.min(1.2, R1 / R2), 2600)
      const e = this.ex[i], f = this.ex[j]; e.ghost = f.ghost = this.tag++; e.ghostEnd = f.ghostEnd = this.t + (3 * (R1 + R2)) / Math.max(len(after), 1)
      this.push(i); this.push(j); event(outcome, r.energy, 0, 0)
      this.debris(mad(A.pos, n, R1), A.vel, n, 0, Math.min(R1, R2) * 0.5, escapeSpeed(A.mass, R1, g), 0.6, A.id, stars); return true
    }

    const keepsTarget = largest * M >= A.mass * 0.999, lost = (1 - largest) * M, old = { mass: A.mass, radius: R1, pos: A.pos }, contact = mad(A.pos, n, R1)
    this.mixInto(A, B, keepsTarget ? clamp((largest * M - A.mass) / B.mass, 0, 1) : 0)
    const vol = (4 / 3) * Math.PI * (R1 ** 3 * (keepsTarget ? 1 : (largest * M) / A.mass) + (keepsTarget ? R2 ** 3 * clamp((largest * M - A.mass) / B.mass, 0, 1) : 0))
    A.mass = largest * M; A.radius = Math.cbrt((3 * vol) / (4 * Math.PI)); if (outcome !== 'crater') A.pos = keepsTarget ? com : A.pos
    // Fragments: solids only, fewer and lighter when little mass is thrown out.
    const hard = (solid(A) * old.mass + solid(B) * B.mass) / M, big = lost * hard * 0.6, count = stars || big < 1e-5 * M || big < 1e9 ? 0 : Math.round(clamp(3 + this.settings.maxFragments * Math.sqrt(1 - largest), 3, this.settings.maxFragments)), rand = rng((this.t * 977 + A.id * 31 + B.id) >>> 0)
    const vEsc = escapeSpeed(M, Math.cbrt(R1 ** 3 + R2 ** 3), g), wild = largest < 0.5, throwSpeed = clamp(Math.sqrt(2 * r.Q) * 1.2, vEsc * 1.02, Math.max(vEsc * 1.05, speed))
    const tag = this.tag++, grace = this.t + (6 * R1) / vEsc, weights = Array.from({ length: count }, (_, k) => (k + 1.5) ** -1.1), W = weights.reduce((a, v) => a + v, 0) || 1, parts: NewBody[] = [], tang = mad(rel, n, approach)
    for (let k = 0; k < count; k++) {
      const m = (big * weights[k]) / W, dir = wild ? randDir(rand) : norm(add(add(n, mul(randDir(rand), 0.75)), mul(norm(tang), 0.5 * Math.sin(theta)))), rk = radiusFromDensity(m, 3300)
      const from = wild ? mad(com, dir, (R1 + R2) * (0.35 + 0.6 * rand())) : mad(A.pos, dir, A.radius * 1.12 + rk), v = add(mul(dir, throwSpeed * (wild ? 0.5 + 0.8 * rand() : 0.86 + 0.35 * rand())), mul(tang, wild ? 0.1 : 0.22))
      parts.push(mk({ name: `${old === undefined ? '' : A.name} ${String.fromCharCode(97 + (k % 26))}`, kind: 'asteroid', mass: m, radius: rk, pos: from, vel: add(vcm, v), composition: comp({ iron: 0.2, silicate: 0.8 }), temperature: A.temperature, heat: 1900 + 900 * rand(), albedo: 0.12, spin: { axis: randDir(rand), period: 1e4 + 3e4 * rand(), angle: 0 }, visual: { seed: Math.floor(rand() * 1e6), color: '#8d7b6b', relief: rk * 0.2 }, rubble: true }))
    }
    const dust = lost - parts.reduce((a, p) => a + p.mass, 0)
    A.vel = [...vcm]
    const groupV = outcome === 'crater' ? clamp(speed * 0.35, surfaceG * 40, vEsc * 1.3) : wild ? throwSpeed : vEsc
    const cloud = this.debris(outcome === 'crater' ? contact : wild ? com : contact, vcm, n, Math.max(dust, 0), outcome === 'crater' ? Math.max(R2 * 2, crater / 4) : wild ? (R1 + R2) * 0.8 : Math.max(R2, R1 * 0.2), groupV, wild ? 0 : 0.8, A.id, stars)
    // Shift everything by one common velocity so that the total momentum is exactly what it was.
    let sum = mul(A.vel, A.mass); for (const p of parts) sum = mad(sum, p.vel, p.mass)
    if (cloud && dust > 0) { const { vel, n: c, mass } = cloud; for (let q = 0; q < c * 3; q++) sum[q % 3] += vel[q] * mass } else if (dust > 0) A.mass += dust
    const dv = mul(sub(P, sum), 1 / M); A.vel = add(A.vel, dv); for (const p of parts) p.vel = add(p.vel, dv); if (cloud) for (let q = 0; q < cloud.n * 3; q++) cloud.vel[q] += dv[q % 3]
    this.setSpin(A, mul(L, largest)); this.warm(A, spread * Math.min(1, largest * 1.2))
    if (A.star) this.feedStar(A, old.mass)
    else if (outcome === 'crater') { if (crater / R1 > 0.002) this.scar(A, n, crater / 2 / R1, clamp(600 + speed / 12, 800, 3200)) } else this.scar(A, n, clamp(1.4 * (R2 / R1), 0.1, 1.4), 3000)
    if (A.kind === 'planet' && largest < 0.35) A.climate = undefined
    event(outcome, r.energy, crater, parts.length)
    this.push(i); const ea = this.ex[i]; if (parts.length) { ea.ghost = tag; ea.ghostEnd = grace }
    this.drop(j)
    for (const p of parts) { const k = this.insert({ ...p, id: this.nextId++ }), e = this.ex[k]; e.ghost = tag; e.ghostEnd = grace }
    if (A.star) this.checkCollapse(this.index(A.id))
    return true
  }

  private spinL(b: BodyData): Vec3 { return b.spin.period ? mul(b.spin.axis, (0.33 * b.mass * b.radius ** 2 * 2 * Math.PI) / b.spin.period) : [0, 0, 0] }
  /** Sets the rotation from an angular momentum, never faster than break-up. */
  private setSpin(b: BodyData, L: Vec3) {
    const l = len(L); if (!(l > 0)) return
    const w = Math.min(l / (0.33 * b.mass * b.radius ** 2), 0.8 * Math.sqrt((G * b.mass) / b.radius ** 3)); if (w > 1e-12) { b.spin.axis = norm(L); b.spin.period = (2 * Math.PI) / w }
  }
  /** Turns impact energy into surface heat: spread over the whole body, limited to rock vapour temperature. */
  private warm(b: BodyData, energy: number) { b.heat = clamp(b.heat + energy / (b.mass * 1000), 0, 6500) }
  private scar(b: BodyData, dir: Vec3, r: number, heat: number) { if (b.kind === 'star') return; b.impacts.push({ d: toBodyFrame(b, dir), r: clamp(r, 0.002, 1.5), t: this.t, heat }); if (b.impacts.length > 16) b.impacts.splice(b.impacts.reduce((m, x, k, a) => (x.r < a[m].r ? k : m), 0), 1) }

  /** Cloud of hot tracer particles. `focus` 0: in all directions, 1: a narrow cone along n. */
  private debris(pos: Vec3, vel: Vec3, n: Vec3, mass: number, size: number, speed: number, focus: number, anchor: number, gas: boolean, count = this.settings.debris): GroupData | null {
    const c = Math.round(count); if (c < 1) return null
    const r = rng((this.nextId * 7919 + this.stepCount) >>> 0), p = new Float64Array(c * 3), v = new Float64Array(c * 3), look = new Float32Array(c * 4)
    for (let i = 0; i < c; i++) {
      const u = randDir(r), dir = norm(add(mul(n, focus * 1.1), u)), s = speed * (0.55 + 0.75 * r() ** 1.6), q = size * Math.cbrt(r())
      for (let k = 0; k < 3; k++) { p[i * 3 + k] = pos[k] + dir[k] * q * (focus ? 0.6 : 1); v[i * 3 + k] = vel[k] + dir[k] * s }
      const w = 0.6 + 0.5 * r(); look.set(gas ? [1 * w, 0.62 * w, 0.32 * w] : [0.34 * w, 0.29 * w, 0.25 * w], i * 4); look[i * 4 + 3] = size * (gas ? 0.02 + 0.05 * r() ** 3 : 0.006 + 0.012 * r() + 0.06 * r() ** 9)
    }
    const d: GroupData = { id: this.nextId++, kind: gas ? 'gas' : 'debris', anchor, n: c, pos: p, vel: v, look, alive: new Uint8Array(c).fill(1), mass: mass / c, heat: gas ? 9000 : 3200, cool: gas ? 3e6 : clamp(size / 40, 900, 2e5), born: this.t }
    this.addGroup(d); return d
  }
  private addGroup(d: GroupData) {
    this.groups.push(new ParticleGroup(d, this.t)); this.newGroups.add(d.id)
    // Keep the number of clouds bounded: the oldest debris goes first. Its mass is dust far below the accuracy of the remnant.
    const old = this.groups.filter(g => g.d.kind === 'debris' || g.d.kind === 'gas'); if (old.length > 12) this.groups.splice(this.groups.indexOf(old[0]), 1)
  }

  /** Particles that reached a surface hand over mass and momentum. */
  private land(hits: Hit[]) {
    const sum = new Map<number, { m: number; p: Vec3; e: number; c: number }>(), s = this.sys
    for (const h of hits) { const k = sum.get(h.body) ?? { m: 0, p: [0, 0, 0] as Vec3, e: 0, c: 0 }, { vel, mass } = h.group.d, q = h.index * 3, v: Vec3 = [vel[q], vel[q + 1], vel[q + 2]]; k.m += mass; k.p = mad(k.p, v, mass); k.e += 0.5 * mass * len(sub(v, [s.vx[h.body], s.vy[h.body], s.vz[h.body]])) ** 2; k.c++; sum.set(h.body, k) }
    for (const [i, k] of sum) {
      const b = this.bodies[i]
      if (b.kind === 'blackhole' || b.star?.stage === 'whiteDwarf' || b.star?.stage === 'neutronStar') { b.accretion = Math.min(1, (b.accretion ?? 0) + 0.004 * k.c); this.ex[i].dirty = true }
      if (!k.m) continue
      this.pull(i); const old = b.mass, M = b.mass + k.m; b.vel = mul(add(mul(b.vel, b.mass), k.p), 1 / M); if (b.kind !== 'star') b.radius *= Math.cbrt(M / b.mass); b.mass = M; if (b.kind !== 'star' && b.kind !== 'blackhole') this.warm(b, k.e * 0.5)
      if (b.star) this.feedStar(b, old); this.push(i)
    }
  }

  // ---------------------------------------------------------------- tides

  /** A body breaks up only after spending about one of its own free-fall times inside the limit, so a fast impactor arrives whole. */
  private tides(span: number) {
    const s = this.sys
    for (let i = 0; i < s.n; i++) {
      const b = this.bodies[i]; if (pointLike(b) || b.kind === 'blackhole' || b.rubble || !(s.m[i] > 0)) continue
      if (b.star && (b.star.stage === 'whiteDwarf' || b.star.stage === 'neutronStar')) continue
      const rho = density(s.m[i], s.r[i]), fluid = s.r[i] > 3e5; let inside = false
      for (let j = 0; j < s.n; j++) {
        if (s.m[j] < 5 * s.m[i] || pointLike(this.bodies[j])) continue
        const d2 = (s.x[i] - s.x[j]) ** 2 + (s.y[i] - s.y[j]) ** 2 + (s.z[i] - s.z[j]) ** 2
        // Roche limit written with the masses, so that it also holds for black holes: 2.44 R (rho_M/rho_m)^(1/3).
        const lim = rocheLimit(1, s.m[j] / ((4 / 3) * Math.PI), rho, fluid) * (b.star ? 0.65 : 0.92)
        if (d2 < lim * lim && Math.sqrt(d2) > s.r[j] + 0.4 * s.r[i]) {
          inside = true; const e = this.ex[i]; e.strain += span * Math.sqrt(G * rho) * Math.min(4, (lim * lim) / d2)
          // A star holds until its closest approach (or until it is about to fall in): the pull across it there decides how far the stream spreads.
          const at: Vec3 = [s.x[i] - s.x[j], s.y[i] - s.y[j], s.z[i] - s.z[j]], v: Vec3 = [s.vx[i] - s.vx[j], s.vy[i] - s.vy[j], s.vz[i] - s.vz[j]], L = cross(at, v)
          const away = !b.star || dot(at, v) > 0 || e.strain > 60 || dot(L, L) / (2 * G * s.m[j]) < 5 * s.rs[j]
          if (e.strain > 1 && away) { this.disrupt(i, j); return }
          break
        }
      }
      if (!inside) this.ex[i].strain = 0
    }
  }

  /** Pulls body i apart: every piece keeps the orbital velocity of the place it had inside the body. */
  private disrupt(i: number, j: number) {
    this.irreversible()
    const b = this.pull(i), by = this.bodies[j], star = b.kind === 'star', r = rng((this.t + b.id * 131) >>> 0), tag = this.tag++
    this.events.push({ type: 'disruption', t: this.t, a: b.id, b: by.id, nameA: b.name, nameB: by.name, pos: b.pos, vel: b.vel, ra: b.radius })
    this.shatter(i, by.id, star ? 0 : clamp(Math.round(this.settings.maxFragments * 0.8), 4, 20), star, r, tag, 0.02)
  }

  /** Replaces a body by chunks and a cloud with its mass and momentum. `puff` is the outward speed in escape speeds. */
  private shatter(i: number, anchor: number, chunks: number, gas: boolean, r: () => number, tag: number, puff: number) {
    const b = this.bodies[i], ve = escapeSpeed(b.mass, b.radius, this.settings.gravity), P = mul(b.vel, b.mass), share = chunks ? 0.5 : 0, n = Math.round(this.settings.debris * (gas ? 2 : 1)), w = b.spin.period ? mul(b.spin.axis, (2 * Math.PI) / b.spin.period) : ([0, 0, 0] as Vec3), parts: NewBody[] = []
    const place = (): { p: Vec3; v: Vec3 } => { const u = randDir(r), q = mul(u, b.radius * Math.cbrt(r())); return { p: add(b.pos, q), v: add(add(b.vel, cross(w, q)), mul(q, (puff * ve * (0.6 + 0.8 * r())) / b.radius)) } }
    for (let k = 0; k < chunks; k++) { const m = (b.mass * share) / chunks * (0.6 + 0.8 * r()), { p, v } = place(), rk = radiusFromDensity(m, density(b.mass, b.radius) < 700 ? 2000 : density(b.mass, b.radius)); parts.push(mk({ name: `${b.name} ${String.fromCharCode(97 + (k % 26))}`, kind: 'asteroid', mass: m, radius: rk, pos: p, vel: v, temperature: b.temperature, heat: puff > 0.1 ? 2200 : 700, albedo: 0.15, rubble: true, spin: { axis: randDir(r), period: 2e4 + 4e4 * r(), angle: 0 }, visual: { seed: Math.floor(r() * 1e6), color: b.visual.color, relief: rk * 0.2 } })) }
    const pos = new Float64Array(n * 3), vel = new Float64Array(n * 3), look = new Float32Array(n * 4), rest = b.mass - parts.reduce((a, p) => a + p.mass, 0), tint = parseInt(b.visual.color.slice(1), 16), col = gas ? [1, 0.75, 0.5] : [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255].map((v, c) => 0.6 * (v / 255) + 0.4 * [0.5, 0.45, 0.4][c])
    let sum: Vec3 = [0, 0, 0]
    for (let k = 0; k < n; k++) { const { p, v } = place(); pos.set(p, k * 3); vel.set(v, k * 3); sum = mad(sum, v, rest / n); const q = 0.5 + 0.7 * r(); look.set([col[0] * q, col[1] * q, col[2] * q, b.radius * (gas ? 0.09 : 0.02) * (0.5 + r())], k * 4) }
    for (const p of parts) sum = mad(sum, p.vel, p.mass)
    const dv = mul(sub(P, sum), 1 / b.mass); for (let q = 0; q < n * 3; q++) vel[q] += dv[q % 3]; for (const p of parts) p.vel = add(p.vel, dv)
    if (n) this.addGroup({ id: this.nextId++, kind: gas ? 'gas' : 'debris', anchor, n, pos, vel, look, alive: new Uint8Array(n).fill(1), mass: rest / n, heat: gas ? 8000 : puff > 0.1 ? 3400 : 900, cool: gas ? 4e6 : clamp(b.radius / 40, 900, 3e5), born: this.t })
    if (b.ring) this.looseRing(b)
    this.drop(i)
    for (const p of parts) { const k = this.insert({ ...p, id: this.nextId++ }), e = this.ex[k]; e.ghost = tag; e.ghostEnd = this.t + (12 * b.radius) / ve }
    this.sys.accel()
  }
  private looseRing(b: BodyData) { if (b.ring) this.spawn({ kind: 'ring', anchor: b.id, n: 2500, inner: b.ring.inner * b.radius, outer: b.ring.outer * b.radius, thickness: 2e-4, axis: b.spin.axis, colors: [b.ring.color, '#ffffff'], size: b.radius * 0.004, seed: b.id }) }

  // ---------------------------------------------------------------- slow processes: heat, climate, stars

  private process(dt: number) {
    this.procT = this.t; const s = this.sys, stars: number[] = []
    for (let i = 0; i < s.n; i++) if (this.bodies[i].star) stars.push(i)
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i], e = this.ex[i]; if (!b) continue
      if (b.expand && dt > 0) { b.radius += b.expand * dt; e.dirty = true }
      if (b.accretion && dt > 0) { const floor = b.kind === 'blackhole' ? 0.02 : 0; b.accretion = floor + (b.accretion - floor) * Math.exp(-dt / Math.max(20 * dt, 3e3 * Math.sqrt(b.mass / M_SUN))); }
      if (b.star) { if (dt > 0) this.ageStar(i, dt); continue }
      if (b.kind === 'blackhole' || pointLike(b)) continue
      let flux = 0, sin = 0; const axis = b.spin.axis
      for (const j of stars) { if (j >= s.n) continue; const dx = s.x[j] - s.x[i], dy = s.y[j] - s.y[i], dz = s.z[j] - s.z[i], d2 = dx * dx + dy * dy + dz * dz, q = this.bodies[j]?.star?.luminosity ?? 0, w = q / (4 * Math.PI * Math.max(d2, s.r[j] ** 2)); flux += w; sin += (w * (dx * axis[0] + dy * axis[1] + dz * axis[2])) / Math.sqrt(d2 || 1) }
      e.flux = flux; if (flux) sin /= flux
      if (b.heat > 0 && dt > 0) this.cool(b, dt, e)
      if (!this.settings.climate && !(flux > 0 && b.kind === 'planet' && hasSurface(b) && climateIsNew(b))) continue
      const eq4 = (flux * (1 - b.albedo)) / (4 * SIGMA)
      if (hasSurface(b) && b.kind === 'planet') {
        const year = this.yearOf(i), wait = Math.max(4 * this.stats.dt, year / 48), age = this.t - e.climT
        if (flux > 0 && climateIsNew(b)) { settleClimate(b, flux, 0.09); e.climT = this.t; e.dirty = true } else if (age >= wait) { { stepClimate(b, Math.min(age, 1e13), flux, sin, wait > year / 6, 0.09); e.climT = this.t; e.dirty = true } }
      } else {
        if (e.internal4 < 0) e.internal4 = b.composition.hydrogen + b.composition.helium > 0.02 ? Math.max(0, b.temperature ** 4 - eq4) : 0
        const T = Math.max(2.7, (eq4 + e.internal4) ** 0.25); if (flux > 0 || e.internal4) b.temperature += (T - b.temperature) * (1 - Math.exp(-dt / 2e6))
      }
    }
  }
  private yearOf(i: number) { const p = this.ex[i].parent, s = this.sys; if (p < 0 || p >= s.n) return YEAR; let q = p, me = i; while (!this.bodies[q].star && this.ex[q].parent >= 0 && this.ex[q].parent < s.n && this.ex[q].parent !== q) { me = q; q = this.ex[q].parent; if (q === i) break } const d = Math.hypot(s.x[me] - s.x[q], s.y[me] - s.y[q], s.z[me] - s.z[q]); return 2 * Math.PI * Math.sqrt(d ** 3 / (G * (s.m[q] + s.m[me]))) || YEAR }

  /** Radiative cooling of a hot crust about 5 km thick. */
  private cool(b: BodyData, dt: number, e: Extra) {
    const cap = 3e6 * Math.min(5000, b.radius / 10), n = 4, before = b.heat
    for (let k = 0; k < n; k++) { const T = b.temperature, rate = (SIGMA * ((T + b.heat) ** 4 - T ** 4)) / (cap * b.heat); b.heat /= 1 + (rate * dt) / n }
    if (b.heat < 0.5) b.heat = 0
    if (Math.abs(before - b.heat) > 1) e.dirty = true
  }

  private ageStar(i: number, dt: number) {
    const b = this.bodies[i], st = b.star!
    st.age += dt * this.settings.stellarRate
    if (!st.auto) return
    if (st.stage === 'whiteDwarf' || st.stage === 'neutronStar') { const life = deathAge(st.m0), s = degenerate(b.mass, st.stage, Math.max(st.age - life, 1)); b.radius = s.R; b.temperature = s.T; st.luminosity = s.L; this.sys.r[i] = s.R; return }
    if (st.age >= deathAge(st.m0)) { this.die(i); return }
    const s = starState(st.m0, st.age), changed = Math.abs(s.R / b.radius - 1) > 1e-4 || s.stage !== st.stage
    if (s.stage !== st.stage) { st.stage = s.stage; this.events.push({ type: 'stage', t: this.t, a: b.id, nameA: b.name, stage: s.stage }) }
    if (changed) { this.settleSpin(i); b.spin.period *= (s.R / b.radius) ** 2; b.radius = s.R; b.temperature = s.T; st.luminosity = s.L; this.sys.r[i] = s.R; this.ex[i].dirty = true }
  }
  /** Keeps the evolution model consistent after a star gained mass. */
  private feedStar(b: BodyData, oldMass: number) {
    const st = b.star!; if (st.stage === 'whiteDwarf' || st.stage === 'neutronStar') { if (st.auto) b.radius = degenerate(b.mass, st.stage, 1).R; return }
    const f = st.age / deathAge(st.m0); st.m0 *= b.mass / oldMass; st.age = f * deathAge(st.m0); if (st.auto) { const s = starState(st.m0, st.age); b.radius = s.R; b.temperature = s.T; st.luminosity = s.L; st.stage = s.stage }
  }
  private checkCollapse(i: number) {
    const b = this.bodies[i]; if (!b?.star) return
    if (b.star.stage === 'whiteDwarf' && b.mass > CHANDRASEKHAR) this.supernova(i, 0)
    else if (b.star.stage === 'neutronStar' && b.mass > TOV) this.toHole(i)
  }
  private toHole(i: number) { const b = this.bodies[i]; this.pull(i); b.kind = 'blackhole'; b.star = undefined; b.composition = comp({}); b.temperature = 0; b.heat = 0; b.accretion = 0.5; b.impacts = []; this.push(i); this.events.push({ type: 'stage', t: this.t, a: b.id, nameA: b.name, stage: 'blackhole' }) }

  private die(i: number) {
    const b = this.pull(i), m0 = b.star!.m0 / M_SUN
    if (fate(m0) !== 'whiteDwarf') { this.supernova(i, remnantMass(m0) * M_SUN); return }
    // Planetary nebula: the envelope drifts away, the core stays behind as a white dwarf.
    this.irreversible(); const old = b.mass, r = b.radius, s = degenerate(Math.min(b.mass, remnantMass(m0) * M_SUN), 'whiteDwarf', 1e4 * YEAR)
    b.mass = s.mass; b.radius = s.R; b.temperature = 9e4; b.star!.stage = 'whiteDwarf'; b.star!.luminosity = s.L; b.visual.glow = 1; this.push(i)
    this.shell(b, `${b.name} nebula`, r * 1.5, 2.5e4, '#49d6b4', old - s.mass); this.events.push({ type: 'stage', t: this.t, a: b.id, nameA: b.name, stage: 'whiteDwarf' }); this.sys.accel()
  }
  /** Expanding gas shell. Its mass has left the star for good and no longer pulls on anything inside it. */
  private shell(b: BodyData, name: string, radius: number, speed: number, color: string, _mass: number) { this.insert({ ...mk({ name, kind: 'nebula', mass: 0, radius, pos: [...b.pos], vel: [...b.vel], temperature: 1e4, expand: speed, visual: { color, seed: b.id, glow: 1 }, composition: { hydrogen: 0.74, helium: 0.26 } }), id: this.nextId++ }) }

  /** Core collapse (remnant > 0) or thermonuclear (0) supernova. */
  supernova(i: number, remnant?: number) {
    this.irreversible()
    const b = this.pull(i), m0 = (b.star?.m0 ?? b.mass) / M_SUN, left = remnant ?? (m0 >= 8 ? remnantMass(m0) * M_SUN : 0), energy = 1e44, R = b.radius, ejecta = b.mass - Math.min(left, b.mass * 0.9), hole = left > TOV
    const speed = Math.min(3e7, Math.sqrt((2 * energy) / Math.max(ejecta, 1e28))), P = { ...b, pos: [...b.pos] as Vec3, vel: [...b.vel] as Vec3 }
    this.events.push({ type: 'supernova', t: this.t, a: b.id, nameA: b.name, pos: P.pos, vel: P.vel, ra: R, energy, remnant: left ? (hole ? 'blackhole' : 'neutronStar') : 'none' })
    if (left) {
      b.mass = Math.min(left, b.mass * 0.9)
      if (hole) { this.toHole(i) } else { const s = degenerate(b.mass, 'neutronStar', YEAR); b.radius = s.R; b.temperature = s.T; b.star = { ...b.star!, m0: Math.max(b.star?.m0 ?? 0, 8 * M_SUN), stage: 'neutronStar', luminosity: s.L, auto: true, age: deathAge(Math.max(b.star?.m0 ?? 0, 8 * M_SUN)) + YEAR }; b.spin.period = 0.05; this.settleSpin(i); this.push(i) }
    } else this.drop(i)
    this.debris(P.pos, P.vel, [0, 0, 1], 0, R, speed, 0, left ? b.id : -1, true, Math.round(this.settings.debris * 1.6))
    this.shell(P, `${P.name} remnant`, R * 1.2, speed, '#ff7a4d', ejecta)
    // Flash and blast on everything else: vaporised, melted or stripped of its air, by distance.
    for (let k = this.bodies.length - 1; k >= 0; k--) {
      const x = this.bodies[k]; if (x.id === b.id || x.star || x.kind === 'blackhole' || pointLike(x)) continue
      this.pull(k); const d = len(sub(x.pos, P.pos)), absorbed = ((energy * 0.02) / (4 * Math.PI * d * d)) * Math.PI * x.radius ** 2, binding = (0.6 * G * x.mass ** 2) / x.radius
      if (absorbed > binding) this.shatter(k, left ? b.id : -1, 0, false, rng(k + 5), this.tag++, 2)
      else { const dT = absorbed / (4 * Math.PI * x.radius ** 2 * 1.5e10); x.heat = clamp(x.heat + dT, 0, 6000); if (x.heat > 1500) x.atmosphere = {}; this.push(k) }
    }
    this.sys.accel()
  }

  // ---------------------------------------------------------------- edits (always at the displayed time)

  /** Moves the values of an edit along with the body they were chosen against. */
  follow(x: { pos?: Vec3; vel?: Vec3 }, seen?: Seen) { if (!seen) return; this.sync(); const i = this.index(seen.id); if (i < 0) return; const b = this.pull(i); if (x.pos) x.pos = add(x.pos, sub(b.pos, seen.pos)); if (x.vel) x.vel = add(x.vel, sub(b.vel, seen.vel)) }
  /** Present state of a body's parent (or of a given body), to be handed back later through `follow`. */
  anchorOf(id: number, anchor?: number): Seen | undefined { this.sync(); const i = anchor === undefined ? this.ex[this.index(id)]?.parent ?? -1 : this.index(anchor); if (i < 0) return undefined; const b = this.pull(i); return { id: b.id, pos: [...b.pos], vel: [...b.vel] } }
  add(body: NewBody, id = this.nextId++): number { this.sync(); this.nextId = Math.max(this.nextId, id + 1); this.insert({ ...structuredClone(body), id }); this.edited(); return id }
  remove(id: number): BodyData | null { this.sync(); const i = this.index(id); if (i < 0) return null; const b = structuredClone(this.pull(i)); this.drop(i); this.edited(); return b }
  /** Applies a partial change and returns the previous values of the same fields. */
  patch(id: number, patch: Partial<BodyData>): Partial<BodyData> | null {
    this.sync(); const i = this.index(id); if (i < 0) return null
    const b = this.pull(i), before: Record<string, unknown> = {}; for (const k in patch) before[k] = structuredClone(b[k as keyof BodyData])
    Object.assign(b, structuredClone(patch)); this.ex[i].internal4 = -1; this.ex[i].climT = this.t; this.push(i); if (b.star) this.checkCollapse(i); this.edited(); return before as Partial<BodyData>
  }
  private edited() { this.sys.accel(); this.energy0 = NaN; this.procT = Math.min(this.procT, this.t); this.process(0); this.parents() }
  setSettings(p: Partial<SimSettings>) { this.sync(); Object.assign(this.settings, p); this.sys.opt = this.gravityOptions(); for (let i = 0; i < this.bodies.length; i++) if (this.bodies[i].kind === 'blackhole') { this.pull(i); this.push(i) } this.edited() }
  heat(id: number, amount: number) { const i = this.index(id), b = this.bodies[i]; if (!b) return; this.sync(); if (b.star) return; if (amount >= 0) b.heat = clamp(b.heat + amount, 0, 6000); else if (b.heat > 0) b.heat = Math.max(0, b.heat + amount); else { b.temperature = Math.max(3, b.temperature + amount); if (b.climate) b.climate.T = b.climate.T.map(T => Math.max(3, T + amount)) } this.ex[i].dirty = true }
  explode(id: number) {
    this.sync(); const i = this.index(id); if (i < 0) return; const b = this.pull(i)
    if (b.star || b.kind === 'blackhole') { if (b.star) this.supernova(i); return }
    if (pointLike(b)) { this.remove(id); return }
    this.irreversible(); this.events.push({ type: 'explosion', t: this.t, a: id, nameA: b.name, pos: b.pos, vel: b.vel, ra: b.radius, energy: (1.2 * G * b.mass ** 2) / b.radius })
    this.shatter(i, this.ex[i].parent >= 0 ? this.bodies[this.ex[i].parent]?.id ?? -1 : -1, this.settings.maxFragments, false, rng(id * 17), this.tag++, 1.25); this.edited()
  }
  /** Puts a body on a circular orbit around its parent, in its present plane. */
  circularise(id: number): Vec3 | null {
    this.sync(); this.parents(); const i = this.index(id), p = this.ex[i]?.parent ?? -1; if (i < 0 || p < 0) return null
    const b = this.pull(i), q = this.pull(p), r = sub(b.pos, q.pos), h = cross(r, sub(b.vel, q.vel)), old = b.vel; b.vel = add(q.vel, circularVelocity(r, G * this.settings.gravity * (b.mass + q.mass), len(h) > 0 ? norm(h) : [0, 0, 1])); this.push(i); this.edited(); return old
  }
  spawn(spec: GroupSpec) {
    const i = this.index(spec.anchor); if (i < 0) return; this.pull(i); const b = this.bodies[i]
    this.addGroup(spawnGroup(this.nextId++, spec, { id: b.id, pos: b.pos, vel: b.vel, mass: b.mass, axis: b.spin.axis, soft: b.soft ?? 0 }, 0, this.t, this.settings.gravity))
  }
  ringParticles(id: number) { this.sync(); const i = this.index(id), b = this.bodies[i]; if (!b) return; if (!b.ring) b.ring = { inner: 1.5, outer: 2.6, opacity: 0.8, color: '#d8c7a6' }; const v = b.ring; this.pull(i); this.spawn({ kind: 'ring', anchor: id, n: 5000, inner: v.inner * b.radius, outer: v.outer * b.radius, thickness: 2e-4, axis: b.spin.axis, colors: [v.color, '#ffffff'], size: b.radius * 0.004, seed: id }); this.ex[i].dirty = true }
  clearParticles() { this.groups = [] }

  // ---------------------------------------------------------------- output

  /** Parent of every body: the one whose sphere of influence contains it, else the heaviest attractor. */
  parents() {
    const s = this.sys, n = s.n, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => s.m[b] - s.m[a]), soi = new Float64Array(n).fill(Infinity)
    for (let a = 0; a < n; a++) {
      const i = order[a]; let best = -1, bs = Infinity
      for (let c = 0; c < a; c++) { const j = order[c]; if (!(s.m[j] > 0) || s.m[j] < s.m[i] * 1.0000001 && c > 0 && s.m[i] > 0 && s.m[j] === s.m[i]) continue; const d = Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j], s.z[i] - s.z[j]); if (d < soi[j] && soi[j] < bs) { bs = soi[j]; best = j } else if (best < 0) best = j }
      this.ex[i].parent = best
      if (best >= 0) { const d = Math.hypot(s.x[i] - s.x[best], s.y[i] - s.y[best], s.z[i] - s.z[best]); soi[i] = s.m[i] > 0 ? hillRadius(d, 0, s.m[i], s.m[best]) : 0 }
    }
  }
  parentId(i: number) { const p = this.ex[i].parent; return p >= 0 && p < this.bodies.length ? this.bodies[p].id : -1 }

  writeBodies(out: Float64Array) {
    if (this.bodies.length < 400 || (this.stepCount & 15) === 0) this.parents()
    const p: Vec3 = [0, 0, 0], v: Vec3 = [0, 0, 0]
    this.bodies.forEach((b, i) => {
      const o = i * STRIDE; this.interpolate(i, this.clock, p, v)
      out[o] = b.id; out[o + F.x] = p[0]; out[o + F.y] = p[1]; out[o + F.z] = p[2]; out[o + F.vx] = v[0]; out[o + F.vy] = v[1]; out[o + F.vz] = v[2]
      out[o + F.mass] = b.mass; out[o + F.radius] = b.radius; out[o + F.temperature] = b.temperature; out[o + F.heat] = b.heat; out[o + F.luminosity] = b.star?.luminosity ?? 0
      out[o + F.angle] = this.angleAt(i, this.clock); out[o + F.parent] = this.parentId(i); out[o + F.accretion] = b.accretion ?? 0; out[o + F.flux] = this.ex[i].flux
    })
  }
  position(id: number): Vec3 { const i = this.index(id), p: Vec3 = [0, 0, 0]; if (i >= 0) this.interpolate(i, this.clock, p); return p }
  takeMeta(all = false): BodyData[] { const out: BodyData[] = []; this.ex.forEach((e, i) => { if (e.dirty || all) { e.dirty = false; out.push(this.bodies[i]) } }); return out }
  takeTrails(): Float64Array { const a = Float64Array.from(this.trail); this.trail.length = 0; return a }
  takeEvents() { const e = this.events; this.events = []; return e }
  takeNewGroups(): GroupData[] { const g = this.groups.filter(x => this.newGroups.has(x.d.id)).map(x => x.d); this.newGroups.clear(); return g }

  private measure() {
    const a = this.sys.totals(); if (!Number.isFinite(this.energy0) && Number.isFinite(a.energy)) this.energy0 = a.energy
    Object.assign(this.stats, { n: this.bodies.length, energy: a.energy, drift: this.energy0 ? Math.abs((a.energy - this.energy0) / this.energy0) : 0, momentum: len(a.momentum), angular: len(a.angular), mass: a.mass, com: a.com })
  }
  get particles() { return this.groups.reduce((a, g) => a + g.living, 0) }
  totals() { return this.sys.totals() }

  /** Runs a copy of the relevant bodies ahead to show where one body, or a new one, will go. */
  predict(id: number, ghost?: NewBody): Prediction | null {
    this.parents(); const s = this.sys, n = s.n; let me: number, parent: number; const p: Vec3 = [0, 0, 0], v: Vec3 = [0, 0, 0], at = (i: number): [Vec3, Vec3] => { this.interpolate(i, this.clock, p, v); return [[...p], [...v]] }
    let gp: Vec3 = [0, 0, 0], gv: Vec3 = [0, 0, 0], gm = 0, gr = 1
    if (ghost) {
      me = -1; gp = ghost.pos; gv = ghost.vel; gm = ghost.mass; gr = ghost.radius; parent = -1; let bs = Infinity
      for (let i = 0; i < n; i++) { if (s.m[i] <= 0) continue; const [q] = at(i), d = len(sub(q, gp)), k = this.ex[i].parent, soi = k < 0 ? 1e300 : hillRadius(len(sub(q, at(k)[0])), 0, s.m[i], s.m[k]); if (d < soi && soi < bs) { bs = soi; parent = i } }
    } else { me = this.index(id); if (me < 0) return null; parent = this.ex[me].parent;[gp, gv] = at(me); gm = s.m[me]; gr = s.r[me] }
    if (parent < 0) return null
    // Keep the body, its ancestors and their direct companions; moons of companions are merged into them.
    const chain = new Set<number>(); for (let k = parent; k >= 0 && !chain.has(k); k = this.ex[k].parent) chain.add(k)
    const sim = new NBody({ ...this.gravityOptions(), integrator: 'yoshida4', eta: 0.035, treeAbove: 1e9 }, 32), map = new Map<number, number>()
    sim.add(...gp, ...gv, gm, gr)
    const extra = new Map<number, number>()
    for (let i = 0; i < n; i++) { if (i === me || chain.has(i) || s.m[i] <= 0) continue; const k = this.ex[i].parent; if (k >= 0 && !chain.has(k) && k !== me) extra.set(k, (extra.get(k) ?? 0) + s.m[i]) }
    for (let i = 0; i < n; i++) { if (i === me || s.m[i] <= 0 || sim.n > 40) continue; const k = this.ex[i].parent; if (chain.has(i) || (chain.has(k) && s.m[i] > 1e-9 * s.m[k])) { const [q, w] = at(i); map.set(i, sim.add(...q, ...w, s.m[i] + (extra.get(i) ?? 0), s.r[i], s.rs[i], Math.sqrt(s.e2[i]))) } }
    const pi = map.get(parent)!, r0 = Math.hypot(sim.x[0] - sim.x[pi], sim.y[0] - sim.y[pi], sim.z[0] - sim.z[pi]), rel = Math.hypot(sim.vx[0] - sim.vx[pi], sim.vy[0] - sim.vy[pi], sim.vz[0] - sim.vz[pi]), mu = G * this.settings.gravity * (sim.m[pi] + gm), E = rel ** 2 / 2 - mu / r0
    const T = E < 0 ? 1.02 * 2 * Math.PI * Math.sqrt((-mu / (2 * E)) ** 3 / mu) : (8 * r0) / rel, pts: number[] = [], limit = performance.now() + 14
    sim.accel(); let t = 0, phase = 1, impact = 0
    for (let k = 0; k < 40000 && t < T; k++) {
      if (phase >= 0.03) { phase = 0; pts.push(sim.x[0] - sim.x[pi], sim.y[0] - sim.y[pi], sim.z[0] - sim.z[pi]); if (pts.length > 3000) break }
      const dt = Math.min(sim.suggestStep(), T / 200); sim.step(dt); t += dt
      const dx = sim.x[0] - sim.x[pi], dy = sim.y[0] - sim.y[pi], dz = sim.z[0] - sim.z[pi], d2 = dx * dx + dy * dy + dz * dz; phase += dt * Math.sqrt(((sim.vx[0] - sim.vx[pi]) ** 2 + (sim.vy[0] - sim.vy[pi]) ** 2 + (sim.vz[0] - sim.vz[pi]) ** 2) / d2)
      let hit = false; for (let q = 0; q < sim.near.length; q += 2) if (sim.near[q] === 0) { const o = sim.near[q + 1]; if (Math.hypot(sim.x[0] - sim.x[o], sim.y[0] - sim.y[o], sim.z[0] - sim.z[o]) < sim.r[0] + sim.r[o]) { hit = true; impact = t } }
      if (hit) { pts.push(dx, dy, dz); break }
      if ((k & 15) === 0 && performance.now() > limit) break
    }
    return { id, parent: this.bodies[parent].id, points: Float64Array.from(pts), impact }
  }
}

