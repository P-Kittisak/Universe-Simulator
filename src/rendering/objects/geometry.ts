import { BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, RingGeometry, SphereGeometry } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gauss, randDir, rng } from '@/utils/vec'

const spheres = [[24, 12], [48, 24], [96, 48], [256, 128]].map(([w, h]) => () => { const g = new SphereGeometry(1, w, h); g.rotateX(Math.PI / 2); return g })
const made = new Map<string, BufferGeometry>()
const once = (k: string, f: () => BufferGeometry) => { let g = made.get(k); if (!g) made.set(k, (g = f())); return g }

/** Unit sphere, z up, with detail to match its size on screen. */
export const sphere = (px: number) => { const i = px < 10 ? 0 : px < 60 ? 1 : px < 260 ? 2 : 3; return once(`s${i}`, spheres[i]) }

/** Lumpy rock: a sphere pressed in by random planes and dented by craters. */
export const rock = (seed: number, px: number) => {
  const k = ((seed % 6) + 6) % 6, d = px < 25 ? 4 : px < 160 ? 12 : 32
  return once(`r${k}:${d}`, () => {
    const g = mergeVertices(new IcosahedronGeometry(1, d).deleteAttribute('normal').deleteAttribute('uv')), p = g.getAttribute('position') as BufferAttribute, r = rng(k * 91 + 5)
    const cuts = Array.from({ length: 13 }, () => ({ n: randDir(r), h: 0.66 + 0.28 * r() })), pits = Array.from({ length: 34 }, () => ({ n: randDir(r), a: 0.06 + 0.36 * r() ** 3 })), waves = Array.from({ length: 10 }, () => ({ n: randDir(r), f: 2 + 9 * r(), p: r() * 7, a: 0.012 * (1 + Math.abs(gauss(r))) }))
    const ax = [1, 0.78 + 0.16 * r(), 0.66 + 0.16 * r()]
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let R = 1.12
      for (const c of cuts) { const t = x * c.n[0] + y * c.n[1] + z * c.n[2]; if (t > 0.05) { const q = c.h / t, e = 0.05; R = -e * Math.log(Math.exp(-R / e) + Math.exp(-q / e)) } }
      for (const c of pits) { const a = Math.acos(Math.min(1, x * c.n[0] + y * c.n[1] + z * c.n[2])) / c.a; if (a < 1.5) R += c.a * (a < 1 ? (a * a - 0.8) * 0.26 : 0.052 * (1.5 - a) * 2) }
      for (const w of waves) R += w.a * Math.sin((x * w.n[0] + y * w.n[1] + z * w.n[2]) * w.f + w.p)
      p.setXYZ(i, x * R * ax[0], y * R * ax[1], z * R * ax[2])
    }
    g.computeVertexNormals(); return g
  })
}
export const quad = () => once('q', () => new PlaneGeometry(1, 1))
export const ring = (inner: number, outer: number) => { const k = `ring${inner.toFixed(3)}:${outer.toFixed(3)}`; return once(k, () => new RingGeometry(inner, outer, 320, 1)) }
/** Two unit cones, tip to tip, along z. */
export const beams = () => once('b', () => {
  const g = new CylinderGeometry(0.34, 0.03, 1, 40, 24, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2)
  const h = g.clone().rotateX(Math.PI), a = g.getAttribute('position').array, b = h.getAttribute('position').array, i = g.index!.array, n = a.length / 3, o = new BufferGeometry()
  o.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b]), 3)); o.setIndex([...i, ...Array.from(i, v => v + n)]); return o
})
export const cometPoints = () => once('c', () => { const n = 9000, r = rng(77), g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aRnd', new BufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); return g })
