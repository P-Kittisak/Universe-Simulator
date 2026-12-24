import { live } from '@/simulation/core/client'
import { entries } from '@/rendering/objects/Bodies'
import { project, rayAt, view } from '@/rendering/view'
import { rig } from '@/rendering/cameras/rig'
import { F } from '@/types/protocol'
import { hillRadius } from '@/simulation/orbital/orbits'
import { add, len, mul, sub, type Vec3 } from '@/utils/vec'

/** Body under a CSS pixel: the nearest globe that covers it, else the closest small one within reach. */
export function pick(x: number, y: number, reach = 14): number | null {
  let best: number | null = null, near = Infinity, edge = Infinity
  for (const e of entries) {
    if (e.id < 0) continue; const q = project(e.p); if (q.z <= 0) continue
    const r = e.px / view.dpr, d = Math.hypot(q.x - x, q.y - y), hazy = e.b.kind === 'nebula' || e.b.kind === 'galaxy'
    if (d < r && !hazy) { if (e.d < near) { near = e.d; best = e.id; edge = -1 } } else if (edge >= 0) { const gap = hazy ? Math.max(6, d * 0.4) : d - r - (e.b.rubble ? 0 : 3); if (gap < Math.min(reach, edge) || (hazy && d < r * 0.4 && edge === Infinity)) { edge = gap; best = e.id } }
  }
  return best
}
/** Point under a pixel on the ecliptic plane through `through`; when the plane is seen edge-on, on the plane facing the camera. */
export function pointAt(x: number, y: number, through: Vec3): Vec3 {
  const d = rayAt(x, y), o = sub(through, view.cam); let n: Vec3 = [0, 0, 1]
  if (Math.abs(d[2]) < 0.13 || o[2] / d[2] <= 0) n = [-view.camera.matrixWorld.elements[8], -view.camera.matrixWorld.elements[9], -view.camera.matrixWorld.elements[10]]
  const t = (o[0] * n[0] + o[1] * n[1] + o[2] * n[2]) / (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]); return add(view.cam, mul(d, Math.abs(t)))
}
/** Body whose gravity rules at a point: the smallest sphere of influence that contains it. */
export function dominant(p: Vec3, skip = -1): number {
  let best = -1, size = Infinity
  for (const id of live.row.keys()) { if (id === skip) continue; const m = live.get(id, F.mass); if (m <= 0) continue; const up = live.get(id, F.parent), soi = live.has(up) && up !== id ? hillRadius(len(sub(live.pos(id), live.pos(up))), 0, m, live.get(up, F.mass)) : 1e200 / m, d = len(sub(live.pos(id), p)); if (d < soi && soi < size) { size = soi; best = id } }
  return best
}
export const focusPoint = (): Vec3 => (live.has(rig.target) ? live.pos(rig.target) : [0, 0, 0])
