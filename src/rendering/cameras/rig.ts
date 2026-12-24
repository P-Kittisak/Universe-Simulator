import { Matrix4, Vector3, type PerspectiveCamera } from 'three'
import { live } from '@/simulation/core/client'
import { F } from '@/types/protocol'
import type { CameraState } from '@/types/body'
import { useCamera, useSettings } from '@/state/stores'
import { AU } from '@/utils/constants'
import { clamp, len, mix, rotate, sub, type Vec3 } from '@/utils/vec'
import { view } from '../view'

const FOV = 45
export const direction = (yaw: number, pitch: number): Vec3 => [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)]

/** Orbiting camera with a floating origin: it is always at 0 and the universe moves around it. */
class Rig {
  yaw = 0; pitch = 0.3; distance = 3e7
  goal = { yaw: 0, pitch: 0.3, distance: 3e7 }
  offset: Vec3 = [0, 0, 0]
  target = -1
  /** Free pixels left and right that panels cover; the picture is centred in between. */
  inset = { left: 0, right: 0, bottom: 0 }
  private shift = { x: 0, y: 0 }
  private last: Vec3 = [0, 0, 0]
  private flight: { from: Vec3; t: number; d0: number; d1: number } | null = null
  private angle = 0
  /** Direction of travel seen last in chase mode; null outside of it. */
  private heading: number | null = null
  private m = new Matrix4()

  set(c: CameraState) {
    this.target = c.target; this.yaw = this.goal.yaw = c.yaw; this.pitch = this.goal.pitch = c.pitch; this.distance = this.goal.distance = c.distance; this.offset = [...c.offset]; this.flight = null; useCamera.setState({ target: c.target })
  }
  state(): CameraState { return { target: this.target, yaw: this.yaw, pitch: this.pitch, distance: this.distance, offset: [...this.offset] } }

  /** Comfortable distance for looking at a body. */
  idealDistance(id: number): number {
    const b = live.meta.get(id), R = live.get(id, F.radius); if (!b) return this.distance
    const k = b.kind === 'galaxy' ? 2.8 : b.kind === 'nebula' ? 3 : b.kind === 'blackhole' ? 34 : b.kind === 'star' ? 7 : b.kind === 'comet' ? 5e4 : b.ring && b.ring.opacity > 0.5 ? 7.5 : 4.6
    return R * k
  }
  /** Flies to a body. The point looked at slides over while the camera pulls back and closes in again. */
  focus(id: number, distance = this.idealDistance(id)) {
    if (!live.has(id)) return
    this.flight = { from: [...this.last], t: 0, d0: this.distance, d1: Math.max(distance, this.minimum(id)) }; this.target = id; this.offset = [0, 0, 0]; useCamera.setState({ target: id }); this.angle = live.get(id, F.angle)
  }
  minimum(id = this.target) { const b = live.meta.get(id), R = live.get(id, F.radius); return b ? R * (b.kind === 'star' ? 1.25 : b.kind === 'blackhole' ? 2.2 : b.kind === 'galaxy' || b.kind === 'nebula' ? 0.02 : 1.03) : 1e3 }

  rotate(dx: number, dy: number) {
    // Slower close to a surface so that the ground moves with the finger.
    const R = live.get(this.target, F.radius), k = R && live.meta.get(this.target)?.kind !== 'galaxy' ? clamp((this.distance - R) / this.distance * 1.6, 0.03, 1) : 1
    this.goal.yaw -= dx * 0.0055 * k; this.goal.pitch = clamp(this.goal.pitch + dy * 0.0055 * k, -1.55, 1.55)
  }
  zoom(factor: number) {
    if (this.flight) return
    const R = this.minimum() / 1.03, solid = R > 1e3 && this.goal.distance < R * 40
    // Near a body the height above ground shrinks, not the distance to the centre.
    this.goal.distance = clamp(solid ? R + (this.goal.distance - R) * factor : this.goal.distance * factor, this.minimum(), 5e24)
  }
  pan(dx: number, dy: number) {
    const k = this.distance / (view.pxRad / view.dpr), e = view.camera.matrixWorld.elements
    for (let c = 0; c < 3; c++) this.offset[c] += (-e[c] * dx + e[4 + c] * dy) * k
  }

  update(camera: PerspectiveCamera, w: number, h: number, dpr: number, dt: number) {
    const anchor: Vec3 = live.has(this.target) ? live.pos(this.target) : [...this.last]
    for (let c = 0; c < 3; c++) anchor[c] += this.offset[c]
    if (useCamera.getState().follow === 'surface' && live.has(this.target)) {
      const a = live.get(this.target, F.angle), axis = live.meta.get(this.target)!.spin.axis, turn = a - this.angle
      if (turn) for (const s of [this, this.goal]) { const d = rotate(direction(s.yaw, s.pitch), axis, turn), y = Math.atan2(d[1], d[0]); s.yaw += Math.atan2(Math.sin(y - s.yaw), Math.cos(y - s.yaw)); s.pitch = Math.asin(clamp(d[2], -1, 1)) }
    }
    if (useCamera.getState().follow === 'chase' && live.has(this.target) && !this.flight) {
      const p = live.get(this.target, F.parent), v = sub(live.vel(this.target), live.has(p) ? live.vel(p) : [0, 0, 0]), l = len(v)
      if (l > 0) { const h = Math.atan2(-v[1], -v[0]); if (this.heading !== null) { const turn = Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)); this.yaw += turn; this.goal.yaw += turn } else { this.goal.yaw = this.yaw + Math.atan2(Math.sin(h - this.yaw), Math.cos(h - this.yaw)); this.goal.pitch = 0.18 } this.heading = h }
    } else this.heading = null
    this.angle = live.get(this.target, F.angle)
    if (useSettings.getState().cinematic) this.goal.yaw += dt * 0.05
    const k = 1 - Math.exp(-dt * 14)
    this.yaw += (this.goal.yaw - this.yaw) * k; this.pitch += (this.goal.pitch - this.pitch) * k
    if (this.flight) {
      const f = this.flight; f.t = Math.min(1, f.t + dt / 1.5); const s = f.t * f.t * f.t * (f.t * (6 * f.t - 15) + 10), hop = len(sub(anchor, f.from))
      this.distance = Math.exp(mix(Math.log(f.d0), Math.log(f.d1), s)) + hop * 1.4 * s * (1 - s); const left = (1 - s) ** 3
      for (let c = 0; c < 3; c++) anchor[c] += (f.from[c] - anchor[c]) * left
      this.goal.distance = f.d1; if (f.t >= 1) this.flight = null
    } else this.distance = Math.exp(mix(Math.log(this.distance), Math.log(Math.max(this.goal.distance, this.minimum())), k))
    this.last = anchor
    const d = direction(this.yaw, this.pitch)
    view.distance = this.distance; view.inv = 10 / this.distance; view.cam = [anchor[0] + d[0] * this.distance, anchor[1] + d[1] * this.distance, anchor[2] + d[2] * this.distance]
    view.w = w * dpr; view.h = h * dpr; view.dpr = dpr; view.camera = camera
    // Narrow (portrait) screens get a wider vertical angle so that a planet still fits across.
    const fov = w < h ? 2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * Math.min(1.45, Math.sqrt(h / w))) : (FOV * Math.PI) / 180; view.pxRad = view.h / (2 * Math.tan(fov / 2))
    camera.fov = (fov * 180) / Math.PI; camera.aspect = w / h; camera.near = 1e-3; camera.far = 1e16
    const tx = (this.inset.right - this.inset.left) / 2, ty = this.inset.bottom / 2, e = 1 - Math.exp(-dt * 8); this.shift.x += (tx - this.shift.x) * e; this.shift.y += (ty - this.shift.y) * e
    camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h)
    this.m.lookAt(new Vector3(0, 0, 0), new Vector3(-d[0], -d[1], -d[2]), new Vector3(0, 0, 1)); camera.position.set(0, 0, 0); camera.quaternion.setFromRotationMatrix(this.m); camera.updateMatrixWorld(true)
  }
}
export const rig = new Rig()
export const homeDistance = 5 * AU
