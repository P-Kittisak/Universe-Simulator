import type { GroupData, GroupSpec } from '@/types/body'
import { G } from '@/utils/constants'
import { gauss, rng, type Vec3 } from '@/utils/vec'
import { frame } from '@/objects/presets/make'
import type { NBody } from '../gravity/NBody'

export interface Hit { body: number; group: ParticleGroup; index: number }
const MAX_SOURCES = 12

/** Massless tracers. They feel the heaviest bodies, take their own (longer or shorter) steps and land on bodies they touch. */
export class ParticleGroup {
  /** Time the positions belong to. */
  t: number
  acc: Float64Array
  private rate2 = 0
  private ready = false
  living: number
  /** Bodies used by the last force sum and the summed acceleration each one caused, for the reaction on them. */
  private src: number[] = []
  private pull = new Float64Array(MAX_SOURCES * 3 + 3)

  constructor(public d: GroupData, t: number) {
    this.t = t; this.acc = new Float64Array(d.n * 3)
    this.living = d.alive.reduce((a, v) => a + v, 0)
  }

  private sources(s: NBody, anchor: number): number[] {
    const idx = Array.from({ length: s.n }, (_, i) => i).filter(i => !s.thin[i] && s.m[i] > 0)
    if (idx.length > MAX_SOURCES) { idx.sort((a, b) => s.m[b] - s.m[a]); idx.length = MAX_SOURCES; if (anchor >= 0 && !idx.includes(anchor)) idx.push(anchor) }
    return idx
  }

  /** Accelerations with body positions blended between the previous and the current step (f = 1: current). */
  private accel(s: NBody, px: Float64Array, py: Float64Array, pz: Float64Array, f: number, src: number[], hits: Hit[] | null) {
    const { pos, alive, n } = this.d, a = this.acc, g = G * s.opt.gravity
    let rate2 = 0, u = 0
    a.fill(0); this.src = src
    for (const j of src) {
      let rx = 0, ry = 0, rz = 0
      const bx = px[j] + (s.x[j] - px[j]) * f, by = py[j] + (s.y[j] - py[j]) * f, bz = pz[j] + (s.z[j] - pz[j]) * f
      const gm = g * s.m[j], R = s.r[j], e2 = s.e2[j], solid = e2 === 0, h = s.rs[j]
      // Compact objects take particles in at the inner edge of a disk: following them to the surface would need steps of microseconds.
      const compact = h > 0 || s.m[j] > 4e9 * R ** 3, edge = compact ? Math.max(R, 3 * h, 2e8 * Math.cbrt(s.m[j] / 1.98847e30)) : R, reach = edge * edge, floor = reach
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        if (!alive[i]) continue
        const dx = bx - pos[k], dy = by - pos[k + 1], dz = bz - pos[k + 2], d2 = dx * dx + dy * dy + dz * dz
        if (solid && d2 < reach) { if (hits) { hits.push({ body: j, group: this, index: i }); alive[i] = 0; this.living-- } continue }
        const q = Math.max(d2 + e2, floor), r = Math.sqrt(q), w = h > 0 ? gm / ((r - h) ** 2 * r) : gm / (q * r) // black holes: the same Paczynski-Wiita force the bodies feel
        a[k] += dx * w; a[k + 1] += dy * w; a[k + 2] += dz * w; rx += dx * w; ry += dy * w; rz += dz * w
        if (w > rate2) rate2 = w
      }
      this.pull[u++] = rx; this.pull[u++] = ry; this.pull[u++] = rz
    }
    this.rate2 = rate2
  }

  /** Debris that carries mass pulls back on the bodies, so total momentum stays constant. */
  private react(s: NBody, h: number) {
    const m = this.d.mass; if (!m) return
    this.src.forEach((j, k) => { const q = (m / s.m[j]) * h; if (s.m[j] > 0) { s.vx[j] -= this.pull[k * 3] * q; s.vy[j] -= this.pull[k * 3 + 1] * q; s.vz[j] -= this.pull[k * 3 + 2] * q } })
  }
  /** Body indices changed. */
  invalidate() { this.ready = false }

  /**
   * Catches up with the bodies, which have just moved from t0 to t1. Slow groups wait and take one long step,
   * fast groups take several short ones.
   */
  advance(s: NBody, prev: { x: Float64Array; y: Float64Array; z: Float64Array }, t0: number, t1: number, anchor: number, hits: Hit[]) {
    if (this.living === 0) { this.t = t1; return }
    const src = this.sources(s, anchor)
    if (!this.ready) { this.accel(s, prev.x, prev.y, prev.z, 0, src, null); this.ready = true }
    const span = t1 - this.t, want = Math.min(0.06 / Math.sqrt(this.rate2 || 1e-60), 1e30)
    const next = Math.abs(t1 - t0)
    if (Math.abs(span) + next < want) return
    const steps = Math.min(24, Math.max(1, Math.ceil(Math.abs(span) / want))), dt = span / steps, { pos, vel, alive, n } = this.d, a = this.acc, h = dt / 2, begin = this.t
    for (let k = 1; k <= steps; k++) {
      this.react(s, h)
      for (let i = 0, q = 0; i < n; i++, q += 3) if (alive[i]) for (let c = q; c < q + 3; c++) { vel[c] += a[c] * h; pos[c] += vel[c] * dt }
      const time = begin + dt * k, f = t1 === t0 ? 1 : (time - t0) / (t1 - t0)
      this.accel(s, prev.x, prev.y, prev.z, f, src, hits); this.react(s, h)
      for (let i = 0, q = 0; i < n; i++, q += 3) if (alive[i]) for (let c = q; c < q + 3; c++) vel[c] += a[c] * h
    }
    this.t = t1
  }

  /** Longest step the group can take, s. */
  get want() { return this.living === 0 ? Infinity : this.ready ? 0.06 / Math.sqrt(this.rate2 || 1e-60) : 0 }
  prepare(s: NBody, anchor: number) { if (!this.ready) { this.accel(s, s.x, s.y, s.z, 1, this.sources(s, anchor), null); this.ready = true } }

  /** Moves every particle to time t along its current arc (small offsets only). */
  rewind(t: number) {
    const { pos, vel, alive, n } = this.d, a = this.acc, u = t - this.t
    if (u) for (let i = 0, q = 0; i < n; i++, q += 3) if (alive[i]) for (let c = q; c < q + 3; c++) { pos[c] += vel[c] * u + 0.5 * a[c] * u * u; vel[c] += a[c] * u }
    this.t = t; this.ready = false
  }

  /** Writes xyz relative to `ref` and an alive flag at time t. */
  write(out: Float32Array, t: number, ref: Vec3) {
    const { pos, vel, alive, n } = this.d, a = this.acc, u = t - this.t, [ox, oy, oz] = ref, w = 0.5 * u * u
    for (let i = 0, q = 0, o = 0; i < n; i++, q += 3, o += 4) {
      out[o] = pos[q] + vel[q] * u + a[q] * w - ox; out[o + 1] = pos[q + 1] + vel[q + 1] * u + a[q + 1] * w - oy; out[o + 2] = pos[q + 2] + vel[q + 2] * u + a[q + 2] * w - oz; out[o + 3] = alive[i]
    }
  }
}

const hex = (c: string): Vec3 => { const v = parseInt(c.slice(1), 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255].map(x => x ** 2.2) as Vec3 }

/** Rings, belts and galaxy disks on near-circular orbits around their anchor. */
export function spawnGroup(id: number, spec: GroupSpec, anchor: { id: number; pos: Vec3; vel: Vec3; mass: number; axis: Vec3; soft: number }, others: number, t: number, gravity = 1): GroupData {
  const r = rng(spec.seed), { n } = spec, pos = new Float64Array(n * 3), vel = new Float64Array(n * 3), look = new Float32Array(n * 4), axis = spec.axis ?? anchor.axis, { X, Y } = frame(axis), cols = spec.colors.map(hex), mu = G * gravity * (anchor.mass + others)
  for (let i = 0; i < n; i++) {
    let R: number, a = r() * 2 * Math.PI, h = gauss(r) * spec.thickness, tone = r()
    if (spec.kind === 'galaxy') {
      const bulge = r() < 0.24
      if (bulge) { R = spec.outer * 0.16 * Math.abs(gauss(r)) + spec.inner; h = gauss(r) * 0.55; tone = r() * 0.34 }
      else {
        R = spec.outer * Math.min(1.25, 0.12 - 0.3 * Math.log(1 - r() * 0.96)); const arms = spec.arms ?? 2, wind = 3.4 * Math.log(R / spec.outer * 6 + 1), arm = (Math.floor(r() * arms) / arms) * 2 * Math.PI
        a = r() < 0.72 ? arm + wind + gauss(r) * 0.27 : a; tone = 0.3 + 0.7 * r() * Math.min(1, R / spec.outer + 0.45)
      }
    } else {
      R = Math.sqrt(spec.inner ** 2 + r() * (spec.outer ** 2 - spec.inner ** 2))
      for (let k = 0; k < 6 && spec.gaps?.some(([p, q]) => R > p && R < q); k++) R = Math.sqrt(spec.inner ** 2 + r() * (spec.outer ** 2 - spec.inner ** 2))
    }
    const z = h * R, s2 = R * R + z * z + anchor.soft ** 2, v = Math.sqrt((mu * R * R) / (s2 * Math.sqrt(s2))) * (spec.kind === 'ring' ? 1 : 1 + 0.03 * gauss(r)), ca = Math.cos(a), sa = Math.sin(a)
    for (let c = 0; c < 3; c++) { pos[i * 3 + c] = (X[c] * ca + Y[c] * sa) * R + axis[c] * z + anchor.pos[c]; vel[i * 3 + c] = (-X[c] * sa + Y[c] * ca) * v + anchor.vel[c] }
    const f = tone * (cols.length - 1), q = Math.min(cols.length - 2, Math.floor(f)), b = 0.55 + 0.7 * r(), A = cols[Math.max(0, q)], B = cols[Math.max(0, q) + (cols.length > 1 ? 1 : 0)]
    for (let c = 0; c < 3; c++) look[i * 4 + c] = (A[c] + (B[c] - A[c]) * (f - q)) * b
    look[i * 4 + 3] = spec.size * (spec.kind === 'galaxy' ? 0.5 + 1.3 * r() ** 4 + (r() < 0.03 ? 1.3 : 0) : 0.6 + 0.9 * r())
  }
  return { id, kind: spec.kind, anchor: anchor.id, n, pos, vel, look, alive: new Uint8Array(n).fill(1), mass: 0, heat: 0, cool: 0, born: t }
}
