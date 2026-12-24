import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Matrix3, Matrix4, Mesh, Points, Vector2, Vector3, Vector4, type ShaderMaterial, type WebGLRenderer } from 'three'
import { live } from '@/simulation/core/client'
import { useSettings, useTimeline } from '@/state/stores'
import type { BodyData } from '@/types/body'
import { F, STRIDE } from '@/types/protocol'
import { L_SUN } from '@/utils/constants'
import { clamp, smoothstep, type Vec3 } from '@/utils/vec'
import { bodyMatrix, diskColour, gatherLights, lights, project, view, type Light } from '../view'
import { ADD, heatColour, linear, material, PREMUL } from '../materials/make'
import { bake, beginFrame, best, BLACK, GREY, HEIGHTS, levelFor, mapSteps, MID, noiseVolume, sweep, texture } from '../materials/textures'
import { airFrag, airVert, planetFrag, planetVert, ringFrag, ringVert } from '../shaders/planet'
import { beamFrag, beamVert, cometVert, coronaFrag, dotFrag, dotVert, glareFrag, nebulaFrag, nebulaVert, quadVert, softFrag, starFrag } from '../shaders/space'
import { beams, cometPoints, quad, ring, rock, sphere } from './geometry'
import { airOf, flattening, surfaceLook, tempRange } from './look'

export interface Entry { id: number; b: BodyData; p: Vec3; /** position in render units */ v: Vec3; R: number; mass: number; T: number; heat: number; angle: number; L: number; acc: number; px: number; d: number }
/** Bodies that exist only on screen: the object being placed and impactors sinking into their target. */
export const extras = new Map<number, { b: BodyData; pos: Vec3; radius: number; heat: number; angle: number }>()
/** Shock wave running over a surface: direction in the body frame and angle travelled. */
export const shocks = new Map<number, { d: Vec3; angle: number }>()
export const entries: Entry[] = []

/** Pulsars turn many times per frame when time runs fast; the beam then sweeps at a speed the eye can follow. */
const spinAngle = (e: Entry, P: number) => (P && Math.abs(useTimeline.getState().speed) / P > 1.5 ? view.fx * 5 : e.angle)
const OCC = 6, LIGHTS = 3, SCARS = 16
const vec3s = (n: number) => Array.from({ length: n }, () => new Vector3()), vec4s = (n: number) => Array.from({ length: n }, () => new Vector4())
const lightUniforms = () => ({ uLightDir: vec3s(LIGHTS), uLightCol: vec3s(LIGHTS), uLightSize: [0, 0, 0], uLightN: 0, uOcc: vec4s(OCC), uOccN: 0, uOccAir: [0, 0, 0, 0, 0, 0] })
const surfaceUniforms = () => ({ uBody: new Matrix3(), uCenter: new Vector3(), uRadius: 1, uFlat: 0, uMap: GREY, uHeight: MID, uNight: BLACK, uClouds: BLACK, uRing: GREY, uTexel: new Vector2(1 / 2048, 1 / 1024), uTint: new Vector3(1, 1, 1), uTime: 0, uRelief: 5000, uSea: -1e9, uOcean: 0, uBump: 0, uDetail: 0, uSeed: 0, uHeat: 0, uTemp: 0, uCloud: 0, uCity: 0, uAir: 0, uAmbient: 0, uEmit: 1, uFlash: 0, uDry: 0, uWarm: 0, uT: new Array(18).fill(200), uIce: new Array(18).fill(0), uScar: vec4s(SCARS), uScarHeat: Array.from({ length: SCARS }, () => new Vector2()), uScarN: 0, uShock: new Vector4(), uRingShape: new Vector4(), uAxis: new Vector3(0, 0, 1), uOverlay: 0, uRange: new Vector2(200, 320), ...lightUniforms() })

type U = Record<string, { value: any }>
const set3 = (u: { value: Vector3 }, a: ArrayLike<number>, k = 1) => u.value.set(a[0] * k, a[1] * k, a[2] * k)

/** Meshes are kept per shader variant and handed out again every frame, so nothing is compiled twice. */
class Pool { private all: Mesh[] = []; private n = 0
  constructor(private parent: Group, private make: () => Mesh) {}
  begin() { this.n = 0 }
  next(): Mesh { let m = this.all[this.n]; if (!m) { m = this.make(); m.frustumCulled = false; m.matrixAutoUpdate = false; this.all.push(m); this.parent.add(m) } this.n++; m.visible = true; return m }
  end() { for (let i = this.n; i < this.all.length; i++) this.all[i].visible = false }
  warm() { this.begin(); this.next() }
}

export class Bodies {
  object = new Group()
  private pools = new Map<string, Pool>()
  private dots: Points; private nDots = 0
  private near: Light[] = []; private flux: number[] = []
  private swept = 0

  constructor() {
    const g = new BufferGeometry(), a = (n: number, k: number) => { const x = new BufferAttribute(new Float32Array(n * k), k); x.setUsage(DynamicDrawUsage); return x }
    g.setAttribute('position', a(6000, 3)); g.setAttribute('aColor', a(6000, 4)); g.setAttribute('aSize', a(6000, 1))
    this.dots = new Points(g, material(dotVert, dotFrag, { uPx: 1 }, PREMUL)); this.dots.frustumCulled = false; this.dots.renderOrder = 4000; this.object.add(this.dots)
  }
  private pool(key: string, make: () => Mesh) { let p = this.pools.get(key); if (!p) this.pools.set(key, (p = new Pool(this.object, make))); return p }
  private surface = (defs: string) => this.pool(`p:${defs}`, () => new Mesh(sphere(0), material(planetVert, planetFrag, surfaceUniforms(), { defines: Object.fromEntries(defs.split(' ').filter(Boolean).map(d => [d, ''])) })))
  private air = () => this.pool('air', () => new Mesh(sphere(100), material(airVert, airFrag, { uCenter: new Vector3(), uScatter: new Vector3(), uGlow: new Vector3(), uRadius: 1, uTop: 1, uScale: 0.01, uMie: 0, uProj: new Matrix4(), uAxis: new Vector3(0, 0, 1), uFlat: 0, ...lightUniforms() }, { ...PREMUL, side: BackSide })))
  private rings = () => this.pool('ring', () => new Mesh(ring(1.2, 2.3), material(ringVert, ringFrag, { uBody: new Matrix3(), uCenter: new Vector3(), uRadius: 1, uRing: GREY, uRingShape: new Vector4(), uTint: new Vector3(), uAxis: new Vector3(), uSeed: 0, uAmbient: 0, ...lightUniforms() }, { transparent: true, depthWrite: false, side: DoubleSide })))
  private star = () => this.pool('star', () => new Mesh(sphere(0), material(planetVert, starFrag, { uBody: new Matrix3(), uCenter: new Vector3(), uRadius: 1, uFlat: 0, uTime: 0, uTemp: 5000, uSeed: 0, uPower: 1, uSpots: 1, uGiant: 0, uFlash: 0 })))
  private corona = () => this.pool('corona', () => new Mesh(quad(), material(quadVert, coronaFrag, { uCenter: new Vector3(), uSize: 1, uColor: new Vector3(), uExtent: 4, uTime: 0, uSeed: 0, uPower: 1, uFlare: 0, uNearW: 1, uFlat: new Vector3() }, ADD)))
  private glare = () => this.pool('glare', () => new Mesh(quad(), material(quadVert, glareFrag, { uCenter: new Vector3(), uSize: 1, uColor: new Vector3(), uPower: 1, uCore: 0.004, uNearW: 1 }, ADD)))
  private nebula = () => this.pool('nebula', () => new Mesh(sphere(100), material(nebulaVert, nebulaFrag, { uCenter: new Vector3(), uColor: new Vector3(), uRadius: 1, uShell: 0, uSeed: 0, uPower: 1, uTime: 0, uSteps: 40, uNoise: noiseVolume(), uProj: new Matrix4() }, { ...PREMUL, side: BackSide })))
  private beam = () => this.pool('beam', () => new Mesh(beams(), material(beamVert, beamFrag, { uCenter: new Vector3(), uBody: new Matrix3(), uRadius: 1, uColor: new Vector3(), uPower: 1, uTime: 0 }, { ...ADD, side: BackSide })))
  private tail = () => this.pool('tail', () => new Points(cometPoints(), material(cometVert, softFrag, { uCenter: new Vector3(), uAnti: new Vector3(), uBack: new Vector3(), uLen: 1, uComa: 1, uTime: 0, uPxRad: 1000, uPx: 1, uPower: 1 }, ADD)) as unknown as Mesh)

  /** Puts one mesh of every shader variant into the scene, to be compiled behind the loading screen. */
  prepare() { for (const d of ['BAKED', 'GAS BAKED', 'GAS', '', 'HEIGHTMAP', 'HEIGHTMAP NIGHT OCEANMAP']) this.surface(d).warm(); for (const p of [this.air(), this.rings(), this.star(), this.corona(), this.glare(), this.nebula(), this.beam(), this.tail()]) p.warm() }

  update(gl: WebGLRenderer) {
    const s = useSettings.getState(), d = live.data; beginFrame(); gatherLights(); for (const p of this.pools.values()) p.begin(); this.nDots = 0; entries.length = 0; view.px.clear(); view.holes.length = 0
    const add = (id: number, b: BodyData, p: Vec3, R: number, mass: number, T: number, heat: number, angle: number, L: number, acc: number) => { const v: Vec3 = [(p[0] - view.cam[0]) * view.inv, (p[1] - view.cam[1]) * view.inv, (p[2] - view.cam[2]) * view.inv], dist = Math.max(Math.hypot(...v), 1e-9), r = R * view.inv, px = (r / Math.sqrt(Math.max(dist * dist - r * r, r * r * 1e-3))) * view.pxRad; entries.push({ id, b, p, v, R, mass, T, heat, angle, L, acc, px, d: dist }) }
    for (const [id, row] of live.row) { const o = row * STRIDE, b = live.meta.get(id); if (b && !view.hidden.has(id)) add(id, b, [d[o + 1], d[o + 2], d[o + 3]], d[o + F.radius], d[o + F.mass], d[o + F.temperature], d[o + F.heat], d[o + F.angle], d[o + F.luminosity], d[o + F.accretion]) }
    for (const [id, x] of extras) add(id, x.b, x.pos, x.radius, x.b.mass, x.b.temperature, x.heat, x.angle, x.b.star?.luminosity ?? 0, x.b.accretion ?? 0)
    entries.sort((a, b) => b.px - a.px)
    let meshes = 0; const cap = s.quality === 'low' ? 24 : s.quality === 'medium' ? 40 : 70
    for (const e of entries) {
      view.px.set(e.id, e.px); const k = e.b.kind
      if (k === 'galaxy') { this.drawCore(e); continue } if (k === 'nebula') { this.drawNebula(e, s.quality); continue }
      if (k === 'star') { this.drawStar(e); continue } if (k === 'blackhole') { this.drawHole(e); continue }
      if (e.px > 1.1 && meshes < cap && this.inView(e)) { meshes++; this.drawSolid(e, gl) }
      if (e.px < 3 || meshes >= cap) this.dot(e)
      if (k === 'comet') this.drawTail(e)
    }
    // Far things first among the see-through layers.
    for (const p of this.pools.values()) p.end()
    const g = this.dots.geometry; g.setDrawRange(0, this.nDots); for (const n of ['position', 'aColor', 'aSize']) { const a = g.getAttribute(n) as BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.nDots * a.itemSize); a.needsUpdate = true } (this.dots.material as ShaderMaterial).uniforms.uPx.value = view.dpr
    if (view.time - this.swept > 3) { this.swept = view.time; sweep(view.time) }
  }

  /** False when the body lies completely outside the picture. */
  private inView(e: Entry) { const q = project(e.p), r = (e.px * (e.b.ring ? e.b.ring.outer : 1.3)) / view.dpr; return q.z > -e.R * view.inv * 2 && (e.d < e.R * view.inv * 3 || (q.x > -r && q.y > -r && q.x < view.w / view.dpr + r && q.y < view.h / view.dpr + r)) }
  private order = (e: Entry, k: number) => 1000 - Math.log2(e.d) * 8 + k * 0.01

  /** Up to three strongest lights at a point, with display brightness: the eye adapts, so flux enters with a small power. */
  private pickLights(p: Vec3, u: U, self: number): number {
    const n = this.near, f = this.flux; n.length = 0; f.length = 0
    for (const l of lights) { if (l.id === self) continue; const r2 = (l.pos[0] - p[0]) ** 2 + (l.pos[1] - p[1]) ** 2 + (l.pos[2] - p[2]) ** 2, q = l.L / (12.566 * Math.max(r2, 1)); let i = n.length; while (i > 0 && f[i - 1] < q) i--; if (i < LIGHTS) { n.splice(i, 0, l); f.splice(i, 0, q); if (n.length > LIGHTS) { n.length = LIGHTS; f.length = LIGHTS } } }
    const top = f[0] ?? 0, I = clamp((top / 1361) ** 0.18, 0.35, 2.4) * 1.75; let c = 0
    for (let i = 0; i < n.length; i++) { const share = Math.sqrt(f[i] / top); if (share < 0.03) break; const l = n[i], x = l.pos[0] - p[0], y = l.pos[1] - p[1], z = l.pos[2] - p[2], r = Math.hypot(x, y, z), h = heatColour(l.T), w = heatColour(5772), t = 0.75; u.uLightDir.value[c].set(x / r, y / r, z / r); u.uLightCol.value[c].set(I * share * (1 - t + (t * h[0]) / w[0]), I * share * (1 - t + (t * h[1]) / w[1]), I * share * (1 - t + (t * h[2]) / w[2])); u.uLightSize.value[c] = Math.min(0.9, Math.max(0.0005, l.radius / r)); c++ }
    if ((useSettings.getState().flashlight || c === 0) && c < LIGHTS) { const v = [view.cam[0] - p[0], view.cam[1] - p[1], view.cam[2] - p[2]], r = Math.hypot(...v) || 1; u.uLightDir.value[c].set(v[0] / r, v[1] / r, v[2] / r); u.uLightCol.value[c].setScalar(c === 0 ? 1.1 : 0.7); u.uLightSize.value[c] = 0.02; c++ }
    u.uLightN.value = c; return top
  }
  /** Spheres between this body and its lights. */
  private occluders(e: Entry, u: U, reach = 1) {
    let n = 0; const m = u.uLightN.value as number
    if (e.px > 4) for (const o of entries) {
      if (o.id === e.id || n >= OCC || o.R < e.R * 0.004 || o.b.kind === 'star' || o.b.kind === 'galaxy' || o.b.kind === 'nebula' || o.b.kind === 'blackhole' || o.id < 0) continue
      const x = o.p[0] - e.p[0], y = o.p[1] - e.p[1], z = o.p[2] - e.p[2]
      for (let i = 0; i < Math.min(m, this.near.length); i++) { const L = u.uLightDir.value[i] as Vector3, t = x * L.x + y * L.y + z * L.z; if (t <= 0) continue; const s = Math.hypot(x - L.x * t, y - L.y * t, z - L.z * t), size = u.uLightSize.value[i]; if (s > e.R * reach + o.R + t * size || o.R / t < size * 0.12) continue; u.uOcc.value[n].set(x / e.R, y / e.R, z / e.R, o.R / e.R); u.uOccAir.value[n] = Object.values(o.b.atmosphere).some(v => (v ?? 0) > 1e18) ? 1 : 0; n++; break }
    }
    u.uOccN.value = n
  }

  private drawSolid(e: Entry, gl: WebGLRenderer) {
    const { b, R, px } = e, s = useSettings.getState(), small = R < 3e5 || !!b.rubble, lumpy = R < 2.2e5 || (!!b.rubble && R < 7e5), giant = b.kind === 'planet' && b.composition.hydrogen + b.composition.helium > 0.02
    let name = b.visual.map; if (name === 'venus' && (b.atmosphere.CO2 ?? 0) < 5e19) name = 'venus_surface'
    const heightName = name ? HEIGHTS[name] : undefined, height = heightName && s.quality !== 'low' ? texture(heightName) : null, tex = name ? best(name, px, s.quality) : null, baked = name ? null : bake(gl, b, s.quality, small)
    const defs = giant ? (name ? 'GAS' : 'GAS BAKED') : name === 'earth' && height?.ready ? 'HEIGHTMAP NIGHT OCEANMAP' : height?.ready ? 'HEIGHTMAP' : name ? '' : 'BAKED'
    const mesh = this.surface(defs).next(), u = (mesh.material as ShaderMaterial).uniforms as U, r = R * view.inv
    mesh.geometry = lumpy ? rock(b.visual.seed, px) : sphere(px); mesh.renderOrder = -Math.log2(1 / e.d)
    bodyMatrix(b, e.angle, u.uBody.value); u.uCenter.value.set(...e.v); u.uRadius.value = r; u.uFlat.value = flattening(b, R, e.mass); u.uAxis.value.set(...b.spin.axis)
    const top = this.pickLights(e.p, u, e.id); this.occluders(e, u)
    const look = surfaceLook(b, e.T), relief = b.visual.relief ?? Math.min(9000, R * 0.004), size = tex ? (tex.tex.image as ImageBitmap).width : baked ? baked.rt.width : 2
    u.uMap.value = tex?.tex ?? baked?.rt.texture ?? GREY; u.uHeight.value = height?.ready ? height.tex : MID; const cell = height?.ready ? 4096 : Math.min(size, 2048); u.uTexel.value.set(1 / cell, 2 / cell)
    const missing = !tex && !baked; set3(u.uTint, missing ? linear(b.visual.color) : [1, 1, 1], missing ? 2.2 : 1)
    u.uTime.value = view.time; u.uSeed.value = (b.visual.seed % 977) * 0.61; u.uRelief.value = relief
    u.uBump.value = ((height?.ready ? (name === 'earth' ? 7 : 3.2) : baked ? (small ? 1.6 : 5) : 1.3) * (lumpy ? 0.28 : 1)) / R
    u.uDetail.value = s.quality === 'low' ? 0 : smoothstep(500, 1700, px) * (giant ? 1 : s.quality === 'medium' ? 0.5 : 1)
    u.uHeat.value = e.heat; u.uTemp.value = e.T; u.uAir.value = giant ? 0.8 : look.air; u.uAmbient.value = 0.006 + (s.flashlight ? 0.05 : 0); u.uEmit.value = 1; u.uFlash.value = 0
    if (!giant) {
      const c = b.climate, ice = c?.ice; for (let i = 0; i < 18; i++) { u.uT.value[i] = c ? c.T[i] : e.T; u.uIce.value[i] = ice ? ice[i] : 0 }
      u.uOcean.value = look.ocean; u.uDry.value = Math.min(1, look.dry); u.uWarm.value = look.warm; u.uCity.value = look.city; u.uSea.value = -1e9
      if (look.ocean > 0.001) { const steps = baked?.steps ?? (name ? mapSteps(name) : null); if (steps) { const q = levelFor(steps, look.ocean); u.uSea.value = baked ? (q - 0.5) * 2 * relief : heightName ? Math.sign(q * 2 - 1.0039) * (q * 2 - 1.0039) ** 2 * relief : q * relief; if (name === 'earth' && Math.abs(look.ocean - 0.71) < 0.02) u.uSea.value = 0 } }
      const cl = s.clouds && look.clouds > 0.02 && s.overlay !== 'elevation' ? best('earth_clouds', px, s.quality) : null; u.uCloud.value = cl ? look.clouds : 0; u.uClouds.value = cl?.tex ?? BLACK
      if (defs.includes('NIGHT')) u.uNight.value = best('earth_night', px, s.quality)?.tex ?? BLACK
      const list = b.impacts.length > SCARS ? [...b.impacts].sort((x, y) => y.r * (1 + y.t / 1e12) - x.r * (1 + x.t / 1e12)).slice(0, SCARS) : b.impacts; let n = 0
      for (const i of list) { const age = live.clock - i.t; if (age < 0) continue; const tau = Math.max(1800, (i.r * R) ** 2 * 1e-5); u.uScar.value[n].set(i.d[0], i.d[1], i.d[2], Math.min(i.r, 1.2)); u.uScarHeat.value[n].set(i.heat * Math.exp(-age / tau), 0); n++ } u.uScarN.value = n
      u.uOverlay.value = s.overlay === 'temperature' ? 1 : s.overlay === 'elevation' ? 2 : s.overlay === 'ice' ? 3 : 0; u.uRange.value.set(...tempRange(b))
    }
    const sh = shocks.get(e.id); if (sh) u.uShock.value.set(sh.d[0], sh.d[1], sh.d[2], sh.angle); else u.uShock.value.w = 0
    const g = b.ring, band = g?.map ? texture('saturn_ring') : null; if (g) { u.uRingShape.value.set(g.inner, g.outer, g.opacity, band?.ready ? 1 : 0); if (band?.ready) u.uRing.value = band.tex } else u.uRingShape.value.set(0, 0, 0, 0)

    const air = s.overlay === 'none' || s.overlay === 'ice' ? airOf(b, R, e.mass, e.T) : null
    if (air && px > 5) {
      const a = this.air().next(), w = (a.material as ShaderMaterial).uniforms as U; a.geometry = sphere(px * 0.9); a.renderOrder = this.order(e, 0); w.uCenter.value.set(...e.v); w.uRadius.value = r; w.uTop.value = 1 + air.scale * 8; w.uScale.value = air.scale; w.uMie.value = air.mie; set3(w.uScatter as any, air.scatter); w.uProj.value = view.camera.projectionMatrix; w.uAxis.value.set(...b.spin.axis); w.uFlat.value = u.uFlat.value
      const hot = smoothstep(900, 2600, e.T + e.heat); w.uGlow.value.set(hot * 3 / 1, hot * 0.7, hot * 0.12); this.pickLights(e.p, w, e.id); this.occluders(e, w, 1.05)
    }
    if (g && px * g.outer > 2) {
      const m = this.rings().next(), w = (m.material as ShaderMaterial).uniforms as U; m.geometry = ring(g.inner, g.outer); m.renderOrder = this.order(e, 1); w.uBody.value.copy(u.uBody.value); w.uCenter.value.set(...e.v); w.uRadius.value = r; w.uRingShape.value.copy(u.uRingShape.value); w.uAxis.value.set(...b.spin.axis); w.uSeed.value = b.visual.seed % 91; w.uAmbient.value = 0.01; if (band?.ready) w.uRing.value = band.tex; set3(w.uTint as any, linear(g.color), 1 / Math.max(...linear(g.color)) * 0.85); this.pickLights(e.p, w, e.id); this.occluders(e, w, g.outer)
    }
    void top
  }

  private visible(e: Entry) { // share of a distant light that is not hidden behind something nearer
    let v = 1; for (const o of entries) { if (o.px < 2) break; if (o === e || o.d >= e.d || o.b.kind === 'nebula' || o.b.kind === 'galaxy' || o.b.kind === 'star' || o.b.kind === 'blackhole') continue; const c = clamp((o.v[0] * e.v[0] + o.v[1] * e.v[1] + o.v[2] * e.v[2]) / (o.d * e.d), -1, 1), a = Math.acos(c) * view.pxRad; v *= smoothstep(o.px - e.px * 0.9 - 1, o.px + e.px * 0.9 + 1, a) } return v
  }
  private drawGlare(e: Entry, color: ArrayLike<number>, sizePx: number, power: number, core = 0.004) {
    if (power < 0.004 || sizePx < 1) return; const g = this.glare().next(), u = (g.material as ShaderMaterial).uniforms as U; g.renderOrder = 3000; u.uCenter.value.set(...e.v); const w = Math.max(-this.depth(e), 1e-3); u.uSize.value = (sizePx / view.pxRad) * w; set3(u.uColor as any, color); u.uPower.value = power; u.uCore.value = core; u.uNearW.value = Math.max(w - e.R * view.inv * 1.02, 1e-3)
  }
  /** z in view space (negative in front). */
  private depth(e: Entry) { const m = view.camera.matrixWorldInverse.elements; return m[2] * e.v[0] + m[6] * e.v[1] + m[10] * e.v[2] }

  private drawStar(e: Entry) {
    const st = e.b.star!, col = heatColour(e.T), soft: Vec3 = [col[0] ** 1.15, col[1] ** 1.15, col[2] ** 1.15], seed = (e.b.visual.seed % 89) * 0.77, compact = st.stage === 'whiteDwarf' || st.stage === 'neutronStar', giant = st.stage === 'redGiant' || st.stage === 'supergiant' || st.stage === 'protostar' ? 1 : 0, z = -this.depth(e), r = e.R * view.inv
    if (e.px > 0.8) { const m = this.star().next(), u = (m.material as ShaderMaterial).uniforms as U; m.geometry = sphere(e.px); m.renderOrder = -Math.log2(1 / e.d); bodyMatrix(e.b, e.angle, u.uBody.value); u.uCenter.value.set(...e.v); u.uRadius.value = r; u.uFlat.value = flattening(e.b, e.R, e.mass); u.uTime.value = view.time; u.uTemp.value = e.T; u.uSeed.value = seed; u.uPower.value = compact ? 2 : 1.05; u.uSpots.value = compact ? 0 : clamp((8500 - e.T) / 3000, 0, 1); u.uGiant.value = giant; u.uFlash.value = 0 }
    if (e.px > 2.5 && z > r * 0.5) { const m = this.corona().next(), u = (m.material as ShaderMaterial).uniforms as U, ext = compact ? 7 : 4.5; m.renderOrder = 2900; u.uCenter.value.set(...e.v); u.uExtent.value = ext; u.uSize.value = r * ext; const c = view.camera.matrixWorld.elements, a = e.b.spin.axis, ax = a[0] * c[0] + a[1] * c[1] + a[2] * c[2], ay = a[0] * c[4] + a[1] * c[5] + a[2] * c[6], al = Math.hypot(ax, ay); u.uFlat.value.set(al ? ax / al : 0, al ? ay / al : 1, flattening(e.b, e.R, e.mass) * al * al); set3(u.uColor as any, soft); u.uTime.value = view.time; u.uSeed.value = seed; u.uPower.value = (compact ? 0.4 : 0.42) * smoothstep(2.5, 14, e.px); u.uFlare.value = compact ? 0 : Math.max(0, Math.sin(view.time * 0.13 + seed) * 3 - 2.3); u.uNearW.value = Math.max(z, 1e-3) }
    // Apparent brightness sets the glare: about 1 for the Sun seen from the Earth.
    const dm = e.d / view.inv, bright = (e.L / L_SUN) * (1.496e11 / Math.max(dm, 1)) ** 2, v = z > 0 ? this.visible(e) : 0
    const size = clamp(150 * bright ** 0.11, 5, 420) * view.dpr + e.px * 1.6, close = smoothstep(150, 12, e.px / view.dpr)
    this.drawGlare(e, soft, size, v * clamp(1.5 * bright ** 0.09, 0.4, 3) * close, 0.0035 + 0.02 * smoothstep(0, 60, e.px))
    if (e.px < 2) this.put(e.v, soft, 5, 1.6 * v + 0.15)
    if (st.stage === 'neutronStar' && e.px > 0.02) { const P = Math.abs(e.b.spin.period), m = this.beam().next(), u = (m.material as ShaderMaterial).uniforms as U; m.renderOrder = 2950; bodyMatrix(e.b, spinAngle(e, P), u.uBody.value); const t = 0.42, M = u.uBody.value as Matrix3; M.multiply(new Matrix3().set(Math.cos(t), 0, Math.sin(t), 0, 1, 0, -Math.sin(t), 0, Math.cos(t))); u.uCenter.value.set(...e.v); u.uRadius.value = Math.max(e.R * 60, ((260 * view.dpr) / view.pxRad) * e.d / view.inv) * view.inv; u.uColor.value.set(0.42, 0.68, 1); u.uPower.value = P < 12 && P > 0 ? 0.42 : 0.1; u.uTime.value = view.time }
  }
  private drawHole(e: Entry) {
    const rs = e.R * view.inv, on = e.px > 0.35, feed = clamp(e.acc, 0, 1), outer = 14 + 8 * feed, T = diskColour(e.mass)
    if (on && -this.depth(e) > -rs * 90) view.holes.push({ id: e.id, center: e.v, rs, axis: e.b.spin.axis, disk: feed > 0.01 ? 0.35 + 0.9 * feed : 0, temp: T, outer })
    if (e.px < 1.5) { const far = smoothstep(1.5, 0.2, e.px); if (feed > 0.02) this.drawGlare(e, heatColour(T), (30 + 50 * feed) * view.dpr, 0.9 * feed * far); this.put(e.v, [0.9, 0.6, 0.35], 5, 0.8 * far) }
  }
  private drawCore(e: Entry) { const s = live.groups.size ? 1 : 1.6; this.drawGlare(e, [1, 0.78, 0.5], Math.max(6, e.px * 0.5), 0.13 * s * smoothstep(0.5, 30, e.px) * smoothstep(9000, 1500, e.px), 0.03); if (e.px < 6) this.put(e.v, [1, 0.85, 0.65], 6, 0.9) }
  private drawNebula(e: Entry, q: string) {
    if (e.px < 1.5) { this.put(e.v, linear(e.b.visual.color), 5, 0.7); return }
    const m = this.nebula().next(), u = (m.material as ShaderMaterial).uniforms as U; m.geometry = sphere(100); m.renderOrder = this.order(e, 2) - 400; u.uCenter.value.set(...e.v); u.uRadius.value = e.R * view.inv; set3(u.uColor as any, linear(e.b.visual.color)); u.uShell.value = e.b.expand !== undefined ? 1 : 0; u.uSeed.value = e.b.visual.seed % 53; u.uPower.value = e.b.visual.glow ?? 1; u.uTime.value = view.time; u.uSteps.value = q === 'low' ? 20 : q === 'medium' ? 32 : q === 'high' ? 48 : 72; u.uProj.value = view.camera.projectionMatrix
  }
  private drawTail(e: Entry) {
    if (!lights.length) return; const l = lights.reduce((a, b) => (b.L / Math.hypot(b.pos[0] - e.p[0], b.pos[1] - e.p[1], b.pos[2] - e.p[2]) ** 2 > a.L / Math.hypot(a.pos[0] - e.p[0], a.pos[1] - e.p[1], a.pos[2] - e.p[2]) ** 2 ? b : a)), x = e.p[0] - l.pos[0], y = e.p[1] - l.pos[1], z = e.p[2] - l.pos[2], r = Math.hypot(x, y, z), flux = l.L / (12.566 * r * r) / 1361, k = Math.min(1.6, flux ** 0.7) * Math.min(1, (e.R / 4000) ** 0.8); if (k < 0.012) return
    const v = live.vel(e.id), lv = live.vel(l.id), w = [v[0] - lv[0], v[1] - lv[1], v[2] - lv[2]], q = Math.hypot(...w) || 1, m = this.tail().next(), u = (m.material as ShaderMaterial).uniforms as U; m.renderOrder = 2800; u.uCenter.value.set(...e.v); u.uAnti.value.set(x / r, y / r, z / r); u.uBack.value.set(-w[0] / q, -w[1] / q, -w[2] / q); u.uLen.value = 2.6e10 * Math.sqrt(k) * view.inv; u.uComa.value = 7e7 * Math.sqrt(k) * view.inv; u.uTime.value = view.fx; u.uPxRad.value = view.pxRad; u.uPx.value = view.dpr; u.uPower.value = Math.min(0.9, k * 0.8)
  }
  private put(v: Vec3, c: ArrayLike<number>, size: number, a: number) { const g = this.dots.geometry, i = this.nDots; if (i >= 6000 || a <= 0) return; this.nDots++; (g.getAttribute('position') as BufferAttribute).setXYZ(i, ...v); (g.getAttribute('aColor') as BufferAttribute).setXYZW(i, c[0], c[1], c[2], a); (g.getAttribute('aSize') as BufferAttribute).setX(i, size) }
  private dot(e: Entry) {
    const c = linear(e.b.visual.color), m = Math.max(...c, 0.05), t: Vec3 = [0.25 + (0.75 * c[0]) / m, 0.25 + (0.75 * c[1]) / m, 0.25 + (0.75 * c[2]) / m], big = e.b.kind === 'planet' ? 1 : e.b.kind === 'moon' ? 0.7 : 0.5, glow = e.T + e.heat > 900 ? heatColour(e.T + e.heat) : t
    this.put(e.v, glow, e.b.kind === 'planet' ? 5 : 3.8, big * smoothstep(3, 1.3, e.px) * (e.b.rubble ? 0.5 + 0.5 * clamp(e.px, 0, 1) : 1))
  }
}
