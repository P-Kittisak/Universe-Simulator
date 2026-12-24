import { G } from '@/utils/constants'
import type { NBody } from './NBody'

/** Barnes-Hut octree with monopole cells. Used for hundreds to thousands of bodies: O(n log n) instead of O(n2). */
export class Octree {
  private child = new Int32Array(0) // 8 per cell: -1 empty, >=0 cell, <=-2 body -(i+2)
  private mass = new Float64Array(0)
  private cx = new Float64Array(0); private cy = new Float64Array(0); private cz = new Float64Array(0)
  private hx = new Float64Array(0); private hy = new Float64Array(0); private hz = new Float64Array(0)
  private half = new Float64Array(0)
  private rmax = new Float64Array(0)
  private count = 0
  private next = new Int32Array(0) // chain of bodies that share one deepest cell
  private stack = new Int32Array(4096)

  private grow(cells: number) {
    if (this.half.length >= cells) return
    const f = (a: Float64Array) => { const b = new Float64Array(cells); b.set(a); return b }
    const c = new Int32Array(cells * 8); c.set(this.child); this.child = c
    this.mass = f(this.mass); this.cx = f(this.cx); this.cy = f(this.cy); this.cz = f(this.cz); this.hx = f(this.hx); this.hy = f(this.hy); this.hz = f(this.hz); this.half = f(this.half); this.rmax = f(this.rmax)
  }

  private cell(x: number, y: number, z: number, h: number) {
    if (this.count + 1 >= this.half.length) this.grow(Math.max(64, this.half.length * 2))
    const c = this.count++
    this.child.fill(-1, c * 8, c * 8 + 8); this.hx[c] = x; this.hy[c] = y; this.hz[c] = z; this.half[c] = h
    this.mass[c] = 0; this.cx[c] = 0; this.cy[c] = 0; this.cz[c] = 0; this.rmax[c] = 0
    return c
  }

  private build(b: NBody) {
    const { x, y, z, n } = b
    if (this.next.length < n) this.next = new Int32Array(n * 2)
    this.next.fill(-1, 0, n); this.count = 0; this.grow(n * 2 + 64)
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < n; i++) { lo = Math.min(lo, x[i], y[i], z[i]); hi = Math.max(hi, x[i], y[i], z[i]) }
    const mid = (lo + hi) / 2, h0 = ((hi - lo) / 2) * 1.0001 + 1
    this.cell(mid, mid, mid, h0)
    for (let i = 0; i < n; i++) {
      let c = 0
      for (let depth = 0; ; depth++) {
        this.mass[c] += b.m[i]; this.cx[c] += b.m[i] * x[i]; this.cy[c] += b.m[i] * y[i]; this.cz[c] += b.m[i] * z[i]; if (b.r[i] > this.rmax[c]) this.rmax[c] = b.r[i]
        const o = (x[i] > this.hx[c] ? 1 : 0) | (y[i] > this.hy[c] ? 2 : 0) | (z[i] > this.hz[c] ? 4 : 0), s = c * 8 + o, k = this.child[s]
        if (k === -1) { this.child[s] = -(i + 2); break }
        if (k >= 0) { c = k; continue }
        const j = -k - 2
        if (depth > 48) { this.next[i] = j; this.child[s] = -(i + 2); break }
        const q = this.half[c] / 2, d = this.cell(this.hx[c] + (o & 1 ? q : -q), this.hy[c] + (o & 2 ? q : -q), this.hz[c] + (o & 4 ? q : -q), q)
        this.child[s] = d
        // Move the earlier body down one level; the loop then places the new one.
        this.mass[d] = b.m[j]; this.cx[d] = b.m[j] * x[j]; this.cy[d] = b.m[j] * y[j]; this.cz[d] = b.m[j] * z[j]; this.rmax[d] = b.r[j]
        this.child[d * 8 + ((x[j] > this.hx[d] ? 1 : 0) | (y[j] > this.hy[d] ? 2 : 0) | (z[j] > this.hz[d] ? 4 : 0))] = k
        c = d
      }
    }
    for (let c = 0; c < this.count; c++) { const m = this.mass[c] || 1; this.cx[c] /= m; this.cy[c] /= m; this.cz[c] /= m }
  }

  /** Fills b.ax.. and `near`; returns the largest squared rate. */
  accel(b: NBody, near: number[]): number {
    this.build(b)
    const { x, y, z, vx, vy, vz, m, r, rs, e2, n } = b, g = G * b.opt.gravity, s2 = b.opt.softening ** 2, th2 = b.opt.theta ** 2, { child, mass, cx, cy, cz, half, rmax, next, stack } = this
    let rate2 = 0
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], zi = z[i], ri = r[i], ei = e2[i] + s2
      let sx = 0, sy = 0, sz = 0, top = 0
      stack[top++] = 0
      while (top > 0) {
        const c = stack[--top]
        for (let s = c * 8, e = s + 8; s < e; s++) {
          const k = child[s]
          if (k === -1) continue
          if (k >= 0) {
            const dx = cx[k] - xi, dy = cy[k] - yi, dz = cz[k] - zi, d2 = dx * dx + dy * dy + dz * dz, w = 2 * half[k], reach = 1.3 * (ri + rmax[k]) + 1.75 * w
            if (w * w < th2 * d2 && d2 > reach * reach) {
              const q = d2 + ei, f = (g * mass[k]) / (q * Math.sqrt(q))
              sx += dx * f; sy += dy * f; sz += dz * f
              if (f > rate2) rate2 = f
            } else stack[top++] = k
            continue
          }
          for (let j = -k - 2; j >= 0; j = next[j]) {
            if (j === i) continue
            const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi, d2 = dx * dx + dy * dy + dz * dz, sum = ri + r[j], big = Math.max(ri, r[j])
            let q = d2 + ei + e2[j]
            if (q < big * big) q = big * big
            const d = Math.sqrt(q), h = rs[i] + rs[j]
            let f = g / (q * d)
            if (h > 0) { const t = d > 1.5 * h ? d - h : 0.5 * h; f = g / (d * t * t) }
            sx += dx * f * m[j]; sy += dy * f * m[j]; sz += dz * f * m[j]
            const du = vx[j] - vx[i], dv = vy[j] - vy[i], dw = vz[j] - vz[i], a = f * (m[i] + m[j]), v2 = (du * du + dv * dv + dw * dw) / q
            if (m[i] > 0 && m[j] > 0) { if (a > rate2) rate2 = a; if (v2 > rate2) rate2 = v2 }
            if (i < j && d2 < 1.69 * sum * sum) near.push(i, j)
          }
        }
      }
      b.ax[i] = sx; b.ay[i] = sy; b.az[i] = sz
    }
    return rate2
  }
}
