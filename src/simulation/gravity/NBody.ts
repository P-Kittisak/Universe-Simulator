import { AU, G } from '@/utils/constants'
import { Octree } from './Octree'

/** Yoshida (1990) fourth-order composition weights. */
const W1 = 1 / (2 - Math.cbrt(2))
const W0 = -Math.cbrt(2) * W1

export interface GravityOptions { gravity: number; exponent: number; softening: number; theta: number; treeAbove: number; integrator: 'leapfrog' | 'yoshida4'; eta: number }

const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'ax', 'ay', 'az', 'm', 'r', 'rs', 'e2', 'thin'] as const

/**
 * Gravitational N-body system in flat 64-bit arrays.
 *
 * Forces: every pair once (Newton's third law holds to rounding), or a Barnes-Hut tree above `treeAbove` bodies.
 * Integration: kick-drift-kick leapfrog, or Yoshida's fourth-order composition of three such steps.
 * Both are symplectic and time reversible for a fixed step.
 */
export class NBody {
  n = 0
  cap = 0
  x!: Float64Array; y!: Float64Array; z!: Float64Array
  vx!: Float64Array; vy!: Float64Array; vz!: Float64Array
  ax!: Float64Array; ay!: Float64Array; az!: Float64Array
  /** mass, radius, Schwarzschild radius (0 unless a black hole), softening length squared */
  m!: Float64Array; r!: Float64Array; rs!: Float64Array; e2!: Float64Array
  /** 1 for rubble that tracer particles pass through */
  thin!: Float64Array
  /** Square of the fastest rate in the system, 1/s2. Sets the time step. */
  rate2 = 0
  /** Index pairs close enough to touch soon. */
  near: number[] = []
  private hasHole = false
  private tree = new Octree()

  constructor(public opt: GravityOptions, cap = 64) { this.reserve(cap) }

  reserve(cap: number) {
    if (cap <= this.cap) return
    const size = Math.max(cap, this.cap * 2)
    for (const f of FIELDS) { const a = new Float64Array(size); if (this[f]) a.set(this[f]); this[f] = a }
    this.cap = size
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, m: number, r: number, rs = 0, soft = 0) {
    this.reserve(this.n + 1)
    const i = this.n++
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz
    this.m[i] = m; this.r[i] = r; this.rs[i] = rs; this.e2[i] = soft * soft; this.thin[i] = 0
    return i
  }

  removeAt(i: number) {
    for (const f of FIELDS) this[f].copyWithin(i, i + 1, this.n)
    this.n--
  }

  copyFrom(o: NBody) {
    this.reserve(o.n); this.n = o.n
    for (const f of FIELDS) this[f].set(o[f].subarray(0, o.n))
    this.opt = o.opt
  }

  accel() {
    this.hasHole = false
    for (let i = 0; i < this.n; i++) if (this.rs[i] > 0) { this.hasHole = true; break }
    this.near.length = 0
    if (this.n > this.opt.treeAbove && this.opt.exponent === 2) this.rate2 = this.tree.accel(this, this.near)
    else this.direct()
  }

  private direct() {
    const { x, y, z, vx, vy, vz, ax, ay, az, m, r, rs, e2, n, near, hasHole } = this
    const g = G * this.opt.gravity, s2 = this.opt.softening ** 2, p = this.opt.exponent, newton = p === 2
    ax.fill(0, 0, n); ay.fill(0, 0, n); az.fill(0, 0, n)
    let rate2 = 0
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], zi = z[i], mi = m[i], ri = r[i], ei = e2[i] + s2, ui = vx[i], vi = vy[i], wi = vz[i]
      let sx = 0, sy = 0, sz = 0
      for (let j = i + 1; j < n; j++) {
        const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi
        const d2 = dx * dx + dy * dy + dz * dz
        const rj = r[j], sum = ri + rj
        let q = d2 + ei + e2[j]
        // Inside a body the pull falls off linearly, as in a uniform sphere, so overlapping bodies never see a singularity.
        const big = ri > rj ? ri : rj
        if (q < big * big) q = big * big
        const d = Math.sqrt(q)
        let k = g / (q * d)
        if (!newton) k = (g / (AU * AU)) * Math.pow(AU / d, p) / d
        // Paczynski-Wiita potential: reproduces the innermost stable orbit at 3 Schwarzschild radii.
        if (hasHole) { const h = rs[i] + rs[j]; if (h > 0) { const f = d > 1.5 * h ? d - h : 0.5 * h; k = g / (d * f * f) } }
        const kj = k * m[j], ki = k * mi
        sx += dx * kj; sy += dy * kj; sz += dz * kj
        ax[j] -= dx * ki; ay[j] -= dy * ki; az[j] -= dz * ki
        const du = vx[j] - ui, dv = vy[j] - vi, dw = vz[j] - wi
        const a = ki + kj, b = (du * du + dv * dv + dw * dw) / q, w = a > b ? a : b
        // Massless shells (nebulae) must not set the pace.
        if (w > rate2 && ki > 0 && kj > 0) rate2 = w
        if (d2 < 1.69 * sum * sum) near.push(i, j)
      }
      ax[i] += sx; ay[i] += sy; az[i] += sz
    }
    this.rate2 = rate2
  }

  /** Step that resolves the fastest motion. Rounded down to a power of sqrt(2) so it stays constant through regular motion. */
  suggestStep(): number {
    if (!(this.rate2 > 0)) return MAX_STEP
    const ideal = (this.opt.eta * (this.opt.integrator === 'yoshida4' ? 2 : 1)) / Math.sqrt(this.rate2)
    return Math.min(MAX_STEP, 2 ** (Math.floor(Math.log2(ideal) * 2) / 2))
  }

  private kdk(dt: number) {
    const { x, y, z, vx, vy, vz, ax, ay, az, n } = this, h = dt / 2
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * h; vy[i] += ay[i] * h; vz[i] += az[i] * h
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt
    }
    this.accel()
    const bx = this.ax, by = this.ay, bz = this.az
    for (let i = 0; i < n; i++) { vx[i] += bx[i] * h; vy[i] += by[i] * h; vz[i] += bz[i] * h }
  }

  /** Advances by dt. `accel()` must have been called since the last change to the bodies. */
  step(dt: number) {
    if (this.opt.integrator === 'yoshida4') { this.kdk(W1 * dt); this.kdk(W0 * dt); this.kdk(W1 * dt) } else this.kdk(dt)
  }

  /** Total energy, momentum, angular momentum and centre of mass. O(n2); for monitoring. */
  totals() {
    const { x, y, z, vx, vy, vz, m, e2, r, rs, n } = this, g = G * this.opt.gravity, s2 = this.opt.softening ** 2
    let M = 0, cx = 0, cy = 0, cz = 0, px = 0, py = 0, pz = 0
    for (let i = 0; i < n; i++) { M += m[i]; cx += m[i] * x[i]; cy += m[i] * y[i]; cz += m[i] * z[i]; px += m[i] * vx[i]; py += m[i] * vy[i]; pz += m[i] * vz[i] }
    cx /= M || 1; cy /= M || 1; cz /= M || 1
    const ux = px / (M || 1), uy = py / (M || 1), uz = pz / (M || 1)
    let kin = 0, pot = 0, lx = 0, ly = 0, lz = 0
    for (let i = 0; i < n; i++) {
      const a = x[i] - cx, b = y[i] - cy, c = z[i] - cz, u = vx[i] - ux, v = vy[i] - uy, w = vz[i] - uz
      kin += 0.5 * m[i] * (u * u + v * v + w * w)
      lx += m[i] * (b * w - c * v); ly += m[i] * (c * u - a * w); lz += m[i] * (a * v - b * u)
      for (let j = i + 1; j < n; j++) {
        const d = Math.sqrt((x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 + (z[j] - z[i]) ** 2 + e2[i] + e2[j] + s2), big = Math.max(r[i], r[j]), h = rs[i] + rs[j]
        const p = this.opt.exponent
        if (p !== 2) pot -= p > 1 ? (g * m[i] * m[j] / ((p - 1) * AU)) * (AU / d) ** (p - 1) : -g * m[i] * m[j] / AU * Math.log(d / AU)
        else pot -= d < big ? (g * m[i] * m[j] * (3 * big * big - d * d)) / (2 * big ** 3) : (g * m[i] * m[j]) / (d - (d > 1.5 * h ? h : 0))
      }
    }
    return { mass: M, energy: kin + pot, kinetic: kin, potential: pot, momentum: [px, py, pz] as [number, number, number], angular: [lx, ly, lz] as [number, number, number], com: [cx, cy, cz] as [number, number, number], comVel: [ux, uy, uz] as [number, number, number] }
  }
}

/** Upper limit for systems where nothing accelerates, about 4500 years. */
export const MAX_STEP = 2 ** 37
