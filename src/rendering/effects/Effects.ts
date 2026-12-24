import { Group, Mesh, Vector3, type ShaderMaterial } from 'three'
import { listeners, live } from '@/simulation/core/client'
import { useSettings, useTimeline } from '@/state/stores'
import type { BodyData } from '@/types/body'
import type { SimEvent } from '@/types/protocol'
import { toBodyFrame } from '@/objects/presets/make'
import { clamp, norm, mul, type Vec3 } from '@/utils/vec'
import { toView, view } from '../view'
import { ADD, heatColour, material } from '../materials/make'
import { blastFrag, quadVert } from '../shaders/space'
import { extras, shocks } from '../objects/Bodies'
import { quad } from '../objects/geometry'

interface Blast { at: Vec3; body: number; off: Vec3; size: number; life: number; t: number; color: [number, number, number]; power: number; seed: number }
interface Sinker { key: number; into: number; off: Vec3; vel: Vec3; life: number; t: number; R: number }
let key = -10

/** Flashes, shock fronts and impactors that sink into their target. Timed in real seconds so that they can be seen at any simulation speed. */
export class Effects {
  object = new Group()
  private blasts: Blast[] = []; private meshes: Mesh[] = []; private sinkers: Sinker[] = []; private waves = new Map<number, { d: Vec3; t: number; life: number; reach: number }>(); private last = new Map<number, BodyData>()
  constructor() {
    this.make() // so that the shader is compiled with the others
    listeners.events.add(e => e.forEach(x => this.on(x)))
    listeners.structure.add(() => { if (live.epochId !== this.epoch) { this.epoch = live.epochId; this.blasts.length = 0; for (const s of this.sinkers) extras.delete(s.key); this.sinkers.length = 0; this.waves.clear(); shocks.clear() } })
  }
  private epoch = -1
  private make() { const m = new Mesh(quad(), material(quadVert, blastFrag, { uCenter: new Vector3(), uSize: 1, uColor: new Vector3(), uPhase: 0, uPower: 1, uSeed: 0, uNearW: 1 }, ADD)); m.frustumCulled = false; m.renderOrder = 3100; this.meshes.push(m); this.object.add(m); return m }
  private blast(at: Vec3, body: number, size: number, life: number, T: number, power: number) { if (this.blasts.length > 23) this.blasts.shift(); const c = live.has(body) ? live.pos(body) : [0, 0, 0]; this.blasts.push({ at, body: live.has(body) ? body : -1, off: [at[0] - c[0], at[1] - c[1], at[2] - c[2]], size, life, t: 0, color: heatColour(T), power, seed: Math.random() * 50 }) }
  /** Bodies are remembered for one frame longer so that a vanished impactor can still be drawn. */
  remember() { this.last.clear(); for (const [id, b] of live.meta) this.last.set(id, b) }
  private on(e: SimEvent) {
    if (!useSettings.getState().effects) return; const fast = Math.abs(useTimeline.getState().speed)
    if (e.type === 'collision') {
      if (e.outcome === 'swallow') { this.blast(e.pos, e.a, Math.max(e.ra * 14, e.rb * 3), 1.6, 9000, 0.8); return }
      const v = clamp(e.speed / 12000, 0.35, 3), big = e.rb / e.ra, star = e.kindA === 'star'
      this.blast(e.pos, e.a, e.rb * (3.2 + 2.2 * v) + e.ra * 0.12 * Math.min(1, big * 4), 1.3 + 1.2 * Math.min(1, big * 2), star ? 9000 : 3600 + 1400 * v, clamp(0.55 + v * 0.45, 0.5, 1.7))
      const b = live.body(e.a) ?? undefined; if (b && !star && big > 0.012) this.waves.set(e.a, { d: toBodyFrame(b, e.normal), t: 0, life: 2.2 + 1.6 * big, reach: clamp(0.35 + big * 9, 0.4, 3.1) })
      const old = this.last.get(e.b); if (old && big > 0.02 && (e.outcome === 'merge' || e.outcome === 'accretion' || e.outcome === 'crater')) { const life = clamp((2 * e.rb) / (0.45 * e.speed) / Math.max(fast, 1), 0.22, 1.6), k = key--; this.sinkers.push({ key: k, into: e.a, off: mul(norm(e.normal), e.ra + e.rb * 0.75), vel: mul(norm(e.relVel), (e.rb * 2.2) / life), life, t: 0, R: e.rb }); extras.set(k, { b: { ...old, impacts: [], ring: undefined }, pos: e.pos, radius: e.rb, heat: 900, angle: old.spin.angle }) }
    } else if (e.type === 'supernova') { this.blast(e.pos, e.a, Math.max(e.ra * 60, 3e11), 5.5, 16000, 3.2); this.blast(e.pos, e.a, Math.max(e.ra * 14, 5e10), 2.4, 30000, 3) }
    else if (e.type === 'explosion') this.blast(e.pos, e.a, e.ra * 9, 2.6, 5200, 1.7)
    else if (e.type === 'disruption') this.blast(e.pos, e.b, e.ra * 5, 1.8, 3000, 0.45)
    else if (e.type === 'mergerWave') this.blast(e.pos, e.a, live.get(e.a, 8) * 160, 3.2, 20000, 0.8)
  }
  update() {
    const dt = view.dt; let n = 0; view.fx += useTimeline.getState().playing ? dt : 0
    for (const b of this.blasts) { b.t += dt / b.life; if (b.t >= 1) continue; const c = b.body >= 0 && live.has(b.body) ? live.pos(b.body) : null, p = c ? ([c[0] + b.off[0], c[1] + b.off[1], c[2] + b.off[2]] as Vec3) : b.at
      const m = this.meshes[n] ?? this.make(); n++; m.visible = true
      const u = (m.material as ShaderMaterial).uniforms, v = toView(...p), e = view.camera.matrixWorldInverse.elements, w = -(e[2] * v[0] + e[6] * v[1] + e[10] * v[2]), px = ((b.size * view.inv) / Math.max(w, 1e-3)) * view.pxRad, min = 26 * view.dpr, k = Math.max(1, min / Math.max(px, 1e-6)); m.visible = w > 0
      u.uCenter.value.set(...v); u.uSize.value = b.size * view.inv * k; u.uColor.value.set(...b.color); u.uPhase.value = 1 - (1 - b.t) ** 2; u.uPower.value = b.power / Math.sqrt(k); u.uSeed.value = b.seed; u.uNearW.value = Math.max(w - b.size * view.inv * 0.6, w * 0.3) }
    for (let i = n; i < this.meshes.length; i++) this.meshes[i].visible = false
    if (this.blasts.length && this.blasts[0].t >= 1) this.blasts = this.blasts.filter(b => b.t < 1)
    this.sinkers = this.sinkers.filter(s => { s.t += dt; const x = extras.get(s.key); if (s.t >= s.life || !x || !live.has(s.into)) { extras.delete(s.key); return false } const c = live.pos(s.into); x.pos = [c[0] + s.off[0] + s.vel[0] * s.t, c[1] + s.off[1] + s.vel[1] * s.t, c[2] + s.off[2] + s.vel[2] * s.t]; x.heat = 900 + 1800 * (s.t / s.life); return true })
    shocks.clear(); for (const [id, w] of this.waves) { w.t += dt / w.life; if (w.t >= 1 || !live.has(id)) this.waves.delete(id); else shocks.set(id, { d: w.d, angle: w.reach * (1 - (1 - w.t) ** 1.7) + 0.02 }) }
    this.remember()
  }
}
