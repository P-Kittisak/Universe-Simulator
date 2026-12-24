import { Matrix3, Matrix4, PerspectiveCamera, type Mesh } from 'three'
import { live } from '@/simulation/core/client'
import { F, STRIDE } from '@/types/protocol'
import type { BodyData } from '@/types/body'
import { frame } from '@/objects/presets/make'
import type { Vec3 } from '@/utils/vec'
import { AU } from '@/utils/constants'

export interface Hole { id: number; center: Vec3; rs: number; axis: Vec3; disk: number; temp: number; outer: number }
/** State shared by everything that draws one frame. Lengths marked "units" are metres times `inv`; the camera sits at 0. */
export const view = {
  /** Camera position, m. */
  cam: [0, 0, 0] as Vec3,
  /** Render units per metre: ten units between the camera and what it looks at. */
  inv: 1,
  w: 1, h: 1, dpr: 1,
  /** Device pixels per radian at the centre of the picture. */
  pxRad: 1000,
  camera: new PerspectiveCamera(),
  /** Real time that drives surface animation, and a clock for effects that stops while paused. */
  time: 0, fx: 0, dt: 0,
  /** Distance from camera to target, m. */
  distance: 1,
  holes: [] as Hole[],
  /** Bodies drawn with a visible disk this frame: apparent radius in device pixels. */
  px: new Map<number, number>(),
  hidden: new Set<number>(),
  /** Set to receive the canvas right after the next frame was drawn. */
  capture: null as ((c: HTMLCanvasElement) => void) | null,
  /** First picture was drawn. */
  ready: false,
  renderMs: 0, fps: 60, calls: 0,
}
export const toView = (x: number, y: number, z: number): Vec3 => [(x - view.cam[0]) * view.inv, (y - view.cam[1]) * view.inv, (z - view.cam[2]) * view.inv]

/** Projects a point given in metres to CSS pixels; z is the distance along the view direction in units, negative behind. */
export function project(p: Vec3): { x: number; y: number; z: number } {
  const [a, b, c] = toView(...p), e = view.camera.matrixWorldInverse.elements, q = view.camera.projectionMatrix.elements
  const x = e[0] * a + e[4] * b + e[8] * c, y = e[1] * a + e[5] * b + e[9] * c, z = e[2] * a + e[6] * b + e[10] * c, w = -z || 1e-9
  return { x: ((x * q[0] + z * q[8]) / w * 0.5 + 0.5) * (view.w / view.dpr), y: (0.5 - ((y * q[5] + z * q[9]) / w) * 0.5) * (view.h / view.dpr), z: -z }
}
/** Matrix that turns (x, y, 1, 1) in clip space into a view ray. Inverting the projection itself fails in 32 bit because of the far plane. */
export function rayMatrix(out: Matrix4): Matrix4 { const q = view.camera.projectionMatrix.elements; out.set(1 / q[0], 0, q[8] / q[0], 0, 0, 1 / q[5], q[9] / q[5], 0, 0, 0, -1, 0, 0, 0, 0, 1); return out.premultiply(view.camera.matrixWorld) }
/** Direction of the ray through a CSS pixel. */
export function rayAt(x: number, y: number): Vec3 {
  const q = view.camera.projectionMatrix.elements, nx = (x / (view.w / view.dpr)) * 2 - 1, ny = 1 - (y / (view.h / view.dpr)) * 2, e = view.camera.matrixWorld.elements
  const a = (nx + q[8]) / q[0], b = (ny + q[9]) / q[5], d: Vec3 = [e[0] * a + e[4] * b - e[8], e[1] * a + e[5] * b - e[9], e[2] * a + e[6] * b - e[10]], l = Math.hypot(...d)
  return [d[0] / l, d[1] / l, d[2] / l]
}

/** Rotation from the body-fixed frame to space. */
export function bodyMatrix(b: Pick<BodyData, 'spin'>, angle: number, out: Matrix3): Matrix3 {
  const { X, Y } = frame(b.spin.axis), c = Math.cos(angle), s = Math.sin(angle), Z = b.spin.axis
  return out.set(X[0] * c + Y[0] * s, Y[0] * c - X[0] * s, Z[0], X[1] * c + Y[1] * s, Y[1] * c - X[1] * s, Z[1], X[2] * c + Y[2] * s, Y[2] * c - X[2] * s, Z[2])
}

export interface Light { id: number; pos: Vec3; L: number; T: number; radius: number }
export const lights: Light[] = []
/** Stars and feeding black holes (a tenth of the Eddington luminosity at full accretion). */
export function gatherLights() {
  lights.length = 0
  for (const [id, r] of live.row) {
    const o = r * STRIDE, d = live.data, m = live.meta.get(id); if (!m) continue; const L = d[o + F.luminosity]
    if (m.kind === 'star' && L > 0) lights.push({ id, pos: [d[o + 1], d[o + 2], d[o + 3]], L, T: d[o + F.temperature], radius: d[o + F.radius] })
    else if (m.kind === 'blackhole' && d[o + F.accretion] > 0.05) lights.push({ id, pos: [d[o + 1], d[o + 2], d[o + 3]], L: 0.634 * d[o + F.mass] * d[o + F.accretion], T: diskColour(d[o + F.mass]), radius: d[o + F.radius] * 6 })
  }
}
/** Colour temperature used to paint an accretion disk. The real inner disk of a stellar hole shines in X-rays; this keeps its order (small holes are hotter). */
export const diskColour = (mass: number) => 2.2e4 * (mass / 1.989e30) ** -0.08
export const SUN_AT_EARTH = 3.828e26 / (4 * Math.PI * AU * AU)
export type AnyMesh = Mesh
