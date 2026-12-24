import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, DynamicDrawUsage, Group, Points, Vector3, type ShaderMaterial } from 'three'
import { live, type LiveGroup } from '@/simulation/core/client'
import { useSettings } from '@/state/stores'
import { clamp, type Vec3 } from '@/utils/vec'
import { lights, toView, view } from '../view'
import { heatColour, material, PREMUL } from '../materials/make'
import { particleFrag, particleVert } from '../shaders/space'

const KIND = { ring: 0, belt: 0, debris: 1, gas: 2, galaxy: 3 } as const
/** Typical distance between neighbouring particles, from a few probes. Gas puffs grow with it, so that an expanding cloud stays a cloud instead of falling apart into dots. */
function gap(d: Float32Array, n: number): number {
  const out: number[] = [], step = Math.max(1, Math.floor(n / 24)), skip = n > 3000 ? 2 : 1
  for (let i = 0; i < n; i += step) { if (d[i * 4 + 3] < 0.5) continue; let m = Infinity; for (let k = i % skip; k < n; k += skip) { if (k === i || d[k * 4 + 3] < 0.5) continue; const x = d[k * 4] - d[i * 4], y = d[k * 4 + 1] - d[i * 4 + 1], z = d[k * 4 + 2] - d[i * 4 + 2], q = x * x + y * y + z * z; if (q < m) m = q } if (m < Infinity) out.push(m) }
  return out.length ? Math.sqrt(out.sort((a, b) => a - b)[out.length >> 1]) : 0
}
/** Swarms of tracer particles: rings, belts, debris, hot gas and the stars of galaxies. */
export class Clouds {
  object = new Group()
  count = 0
  private pts = new Map<number, { p: Points; version: number; look: Float32Array; age: number }>()
  /** One invisible point that keeps the particle shader compiled from the start. */
  private spare = this.make({ kind: 'debris', n: 1, look: new Float32Array(4) }).p
  update() {
    this.spare.visible = false
    this.count = 0; const q = useSettings.getState().quality, share = q === 'low' ? 0.4 : q === 'medium' ? 0.7 : 1
    for (const id of [...this.pts.keys()]) if (!live.groups.has(id)) this.drop(id)
    for (const g of live.groups.values()) {
      if (g.data.length < g.n * 4) continue
      let x = this.pts.get(g.id); if (x && x.look !== g.look) { this.drop(g.id); x = undefined } if (!x) { x = this.make(g); this.pts.set(g.id, x) }
      if (x.version !== g.version) { const a = x.p.geometry.getAttribute('aData') as BufferAttribute; (a.array as Float32Array).set(g.data.length === g.n * 4 ? g.data : g.data.subarray(0, g.n * 4)); a.needsUpdate = true; x.version = g.version }
      const n = Math.round(g.n * share); x.p.geometry.setDrawRange(0, n); if (g.kind === 'galaxy') (x.p.geometry as InstancedBufferGeometry).instanceCount = q === 'low' ? 3 : q === 'medium' ? 5 : q === 'high' ? 8 : 12; this.count += n
      const u = (x.p.material as ShaderMaterial).uniforms, c = toView(...g.ref); u.uRef.value.set(...c); u.uInv.value = view.inv; u.uPxRad.value = view.pxRad; u.uPx.value = view.dpr; u.uT.value = g.heat * Math.exp(-Math.max(0, live.clock - g.born) / g.cool)
      if (g.kind === 'gas' && x.age++ % 20 === 0) u.uGap.value = 0.85 * gap(g.data, n)
      if (g.kind === 'galaxy') u.uGain.value = 0.62 * clamp((Math.hypot(...c) / 10) ** -0.35, 0.5, 2) * (8000 / Math.max(2000, n)) ** 0.5
      else if (g.kind === 'gas') u.uGain.value = clamp((u.uT.value / 6000) ** 0.6, 0.04, 1.4) * Math.sqrt(1500 / Math.max(200, n))
      else { u.uGain.value = 1; if (g.kind === 'ring') u.uKind.value = [...live.meta.values()].some(b => b.ring && Math.hypot(live.get(b.id, 1) - g.ref[0], live.get(b.id, 2) - g.ref[1], live.get(b.id, 3) - g.ref[2]) < b.radius) ? -1 : 0 }
      let flux = 0, col: Vec3 = [1, 1, 1]; for (const l of lights) { const r2 = (l.pos[0] - g.ref[0]) ** 2 + (l.pos[1] - g.ref[1]) ** 2 + (l.pos[2] - g.ref[2]) ** 2, f = l.L / (12.566 * Math.max(r2, l.radius ** 2 * 16)); if (f > flux) { flux = f; col = heatColour(l.T) } }
      const I = flux ? clamp((flux / 1361) ** 0.18, 0.35, 2) * 1.3 : 0.7; u.uLight.value.set(I * (0.4 + 0.6 * col[0]), I * (0.4 + 0.6 * col[1]), I * (0.4 + 0.6 * col[2]))
    }
  }
  private make(g: Pick<LiveGroup, 'kind' | 'n' | 'look'>) {
    const many = g.kind === 'galaxy', o = many ? new InstancedBufferGeometry() : new BufferGeometry(), a = new BufferAttribute(new Float32Array(g.n * 4), 4); a.setUsage(DynamicDrawUsage); o.setAttribute('position', new BufferAttribute(new Float32Array(g.n * 3), 3)); o.setAttribute('aData', a); const look = new Float32Array(g.look); for (let i = 0; i < g.n; i++) for (let c = 0; c < 3; c++) look[i * 4 + c] **= 2.2; o.setAttribute('aLook', new BufferAttribute(look, 4))
    const p = new Points(o, material(particleVert, particleFrag, { uRef: new Vector3(), uLight: new Vector3(1, 1, 1), uInv: 1, uPxRad: 1000, uPx: 1, uKind: KIND[g.kind], uT: 0, uGain: 1, uGap: 0 }, PREMUL)); p.frustumCulled = false; p.renderOrder = g.kind === 'galaxy' ? 500 : 1500; this.object.add(p); return { p, version: -1, look: g.look, age: 0 }
  }
  private drop(id: number) { const x = this.pts.get(id)!; x.p.geometry.dispose(); (x.p.material as ShaderMaterial).dispose(); this.object.remove(x.p); this.pts.delete(id) }
}
