import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, Vector2, type ShaderMaterial } from 'three'
import { live, TRAIL_POINTS } from '@/simulation/core/client'
import { rocheLimit, stateToElements, orbitBasis, hillRadius, density } from '@/simulation/orbital/orbits'
import { habitableZone } from '@/simulation/stellar/evolution'
import { useEditor, useSelection, useSettings, useSimulation } from '@/state/stores'
import { F } from '@/types/protocol'
import { G } from '@/utils/constants'
import { add, cross, len, mul, norm, perp, smoothstep, sub, type Vec3 } from '@/utils/vec'
import { lights, view } from '../view'
import { linear, material, PREMUL } from '../materials/make'
import { lineFrag, lineVert } from '../shaders/space'
import { entries } from './Bodies'
import { rig } from '../cameras/rig'

const MAX = 48000
/** Extra lines drawn by tools (launch arrow, ruler). World metres; cleared by their owner. */
export const guides = new Map<string, { a: Vec3; b: Vec3; color: string; alpha?: number }[]>()

/** All thin lines of the scene (trails, orbits, predictions, grid, zones, vectors) in one draw call. */
export class Lines {
  object: Mesh
  private g = new InstancedBufferGeometry(); private A: Float32Array; private B: Float32Array; private C: Float32Array; private D: Float32Array; private n = 0
  constructor() {
    this.g.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0], 3))
    const mk = (name: string, k: number) => { const a = new InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(DynamicDrawUsage); this.g.setAttribute(name, a); return a.array as Float32Array }
    this.A = mk('aA', 3); this.B = mk('aB', 3); this.C = mk('aColor', 4); this.D = mk('aAlpha', 2)
    this.object = new Mesh(this.g, material(lineVert, lineFrag, { uView: new Vector2(1, 1), uWidth: 1 }, { ...PREMUL, side: 2 })); this.object.frustumCulled = false; this.object.renderOrder = 2000
  }
  /** Points in metres relative to the camera would lose nothing: the subtraction happens in 64 bit. */
  private seg(ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: ArrayLike<number>, a0: number, a1: number, w = 1) {
    if (this.n >= MAX) return; const i = this.n++ * 3, k = view.inv, C = view.cam, j = (i / 3) * 4, d = (i / 3) * 2
    this.A[i] = (ax - C[0]) * k; this.A[i + 1] = (ay - C[1]) * k; this.A[i + 2] = (az - C[2]) * k; this.B[i] = (bx - C[0]) * k; this.B[i + 1] = (by - C[1]) * k; this.B[i + 2] = (bz - C[2]) * k
    this.C[j] = c[0]; this.C[j + 1] = c[1]; this.C[j + 2] = c[2]; this.C[j + 3] = w; this.D[d] = a0; this.D[d + 1] = a1
  }
  private circle(o: Vec3, X: Vec3, Y: Vec3, r: number, c: ArrayLike<number>, a: number, n = 160, w = 1) { let px = 0, py = 0, pz = 0; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI, u = Math.cos(t) * r, v = Math.sin(t) * r, x = o[0] + X[0] * u + Y[0] * v, y = o[1] + X[1] * u + Y[1] * v, z = o[2] + X[2] * u + Y[2] * v; if (i) this.seg(px, py, pz, x, y, z, c, a, a, w); px = x; py = y; pz = z } }
  private arrow(a: Vec3, b: Vec3, c: ArrayLike<number>, al = 0.9) { this.seg(...a, ...b, c, al, al, 1.6); const d = sub(b, a), l = len(d); if (!l) return; const n = mul(d, 1 / l), s = perp(n), t = cross(n, s), h = l * 0.09; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.seg(...b, ...add(sub(b, mul(n, h)), add(mul(s, p * h * 0.4), mul(t, q * h * 0.4))), c, al, al, 1.6) }

  update() {
    this.n = 0; const s = useSettings.getState(), sel = useSelection.getState().id, ed = useEditor.getState(), grav = G * useSimulation.getState().settings.gravity
    if (s.trails !== 'off') this.trails(s.trails === 'relative', sel)
    if (s.orbits) for (const e of entries.slice(0, 120)) this.orbit(e.id, grav, e.id === sel ? 0.85 : 0.4)
    else if (sel !== null && !ed.place) this.orbit(sel, grav, 0.4)
    if (s.grid || ed.place) this.grid(ed.place ? 0.16 : 0.12)
    if (s.zones) this.zones(sel)
    if (s.velocity) for (const e of entries.slice(0, 60)) this.vectors(e.id)
    const p = live.prediction; if (p && p.points.length > 5) { const o = live.has(p.parent) ? live.pos(p.parent) : [0, 0, 0], q = p.points, c = p.impact > 0 ? [1, 0.32, 0.2] : [0.45, 0.85, 1], m = q.length / 3; for (let i = 0; i < m - 1; i++) { const a = 0.85 * (1 - (i / m) * 0.75); this.seg(o[0] + q[i * 3], o[1] + q[i * 3 + 1], o[2] + q[i * 3 + 2], o[0] + q[i * 3 + 3], o[1] + q[i * 3 + 4], o[2] + q[i * 3 + 5], c, i % 2 ? a * 0.45 : a, i % 2 ? a * 0.45 : a, 1.3) } }
    for (const l of guides.values()) for (const g of l) this.arrow(g.a, g.b, linear(g.color), g.alpha)
    this.g.instanceCount = this.n; for (const k of ['aA', 'aB', 'aColor', 'aAlpha']) { const a = this.g.getAttribute(k) as InstancedBufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true }
    const u = (this.object.material as ShaderMaterial).uniforms; u.uView.value.set(view.w / 2, view.h / 2); u.uWidth.value = 0.75 * view.dpr; this.object.visible = this.n > 0
  }
  private colour(id: number) { const v = live.meta.get(id)?.visual, c = linear(v?.trail ?? v?.color ?? '#8899aa'), m = Math.max(...c, 0.02), k = 0.62 / m; return [c[0] * k + 0.05, c[1] * k + 0.05, c[2] * k + 0.05] }
  private trails(relative: boolean, sel: number | null) {
    for (const [id, t] of live.trails) {
      if (t.count < 2 || !live.has(id) || view.hidden.has(id)) continue; const b = live.meta.get(id)!; if (b.kind === 'nebula' || b.kind === 'galaxy') continue
      const rel = relative && live.has(t.parent), o = rel ? live.pos(t.parent) : [0, 0, 0], me = live.pos(id), c = this.colour(id), D = t.data, n = t.count, top = (id === sel ? 0.95 : 0.6) * (b.rubble ? 0.45 : 1) * (1 - 0.8 * smoothstep(30, 200, (view.px.get(id) ?? 0) / view.dpr)), w = id === sel ? 1.5 : 1; let px = 0, py = 0, pz = 0, pa = 0
      for (let k = 0; k <= n; k++) { let x: number, y: number, z: number; if (k === n) [x, y, z] = me; else { const i = ((t.head - n + k + TRAIL_POINTS * 2) % TRAIL_POINTS) * 6; x = D[i]; y = D[i + 1]; z = D[i + 2]; if (rel) { x += o[0] - D[i + 3]; y += o[1] - D[i + 4]; z += o[2] - D[i + 5] } } const a = top * (k / n) ** 1.5; if (k) this.seg(px, py, pz, x, y, z, c, pa, a, w); px = x; py = y; pz = z; pa = a }
    }
  }
  private orbit(id: number, g: number, alpha: number) {
    const p = live.get(id, F.parent); if (!live.has(p) || p === id) return; const o = live.pos(p), r = sub(live.pos(id), o), v = sub(live.vel(id), live.vel(p)), e = stateToElements(r, v, g * (live.get(p, F.mass) + live.get(id, F.mass))); if (!Number.isFinite(e.a)) return
    const { P, Q } = orbitBasis(e), q = e.h ** 2 / (g * (live.get(p, F.mass) + live.get(id, F.mass))), lim = e.e < 1 ? Math.PI : Math.min(Math.acos(-1 / e.e) - 0.02, Math.acos(Math.max(-1, (q / (len(r) * 6) - 1) / e.e))), n = 180, c = this.colour(id); let l: Vec3 | null = null
    // Anomaly measured from the body, so that a point of the ellipse always lies on it.
    for (let i = 0; i <= n; i++) { const f = e.e < 1 ? e.nu + (i / n) * 2 * Math.PI : -lim + (i / n) * 2 * lim, R = q / (1 + e.e * Math.cos(f)), a = R * Math.cos(f), b = R * Math.sin(f), w: Vec3 = [o[0] + P[0] * a + Q[0] * b, o[1] + P[1] * a + Q[1] * b, o[2] + P[2] * a + Q[2] * b]; if (l) this.seg(...l, ...w, c, alpha, alpha); l = w }
  }
  private grid(a: number) {
    const o = live.has(rig.target) ? live.pos(rig.target) : ([0, 0, 0] as Vec3), e = Math.log10(view.distance), k = Math.floor(e), f = e - k, c = [0.35, 0.5, 0.75], X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0]
    for (const [q, w] of [[k - 1, 1 - f], [k, 1]] as const) for (let i = 1; i < 10; i++) this.circle(o, X, Y, i * 10 ** q, c, a * w * (i === 1 ? 1.6 : 1), 120)
    const R = 9 * 10 ** k; for (let i = 0; i < 24; i++) { const t = (i / 24) * 2 * Math.PI, x = Math.cos(t), y = Math.sin(t), r0 = R * 0.0111; this.seg(o[0] + x * r0, o[1] + y * r0, o[2], o[0] + x * R, o[1] + y * R, o[2], c, a * 1.2, 0, 1) }
  }
  private zones(sel: number | null) {
    const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0]
    for (const l of lights) { if (live.meta.get(l.id)?.kind !== 'star') continue; const [a, b] = habitableZone(l.L); for (let i = 0; i <= 16; i++) this.circle(l.pos, X, Y, a + ((b - a) * i) / 16, [0.15, 0.8, 0.35], i === 0 || i === 16 ? 0.7 : 0.13, 200) }
    if (sel === null || !live.has(sel)) return; const b = live.meta.get(sel)!, R = live.get(sel, F.radius), m = live.get(sel, F.mass), o = live.pos(sel); if (b.kind === 'galaxy' || b.kind === 'nebula') return
    const Z = b.spin.axis, U = perp(Z), V = norm(cross(Z, U)); this.circle(o, U, V, b.kind === 'blackhole' ? R * 3 : rocheLimit(R, density(m, R), 3000), [1, 0.35, 0.2], 0.7)
    const p = live.get(sel, F.parent); if (live.has(p)) this.circle(o, X, Y, hillRadius(len(sub(o, live.pos(p))), 0, m, live.get(p, F.mass)), [0.4, 0.6, 1], 0.6)
  }
  private vectors(id: number) { const v = live.vel(id), p = live.get(id, F.parent), w = live.has(p) ? sub(v, live.vel(p)) : v, l = len(w); if (!l) return; const o = live.pos(id), d = len(sub(o, view.cam)), k = (d * 0.075 * Math.min(1.8, 0.5 + Math.log10(1 + l / 1000) * 0.45)) / l, r = (live.get(id, F.radius) * 1.05) / l; this.arrow(add(o, mul(w, r)), add(o, mul(w, r + k)), [0.25, 0.85, 1]) }
}
