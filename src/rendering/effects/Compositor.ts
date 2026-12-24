import { type Camera, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, Scene, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type ShaderMaterial, type WebGLRenderer } from 'three'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { useSettings } from '@/state/stores'
import { rayMatrix, view } from '../view'
import { material } from '../materials/make'
import { baker, BLACK } from '../materials/textures'
import { gradeFrag, holeFrag } from '../shaders/space'
import { quad } from '../objects/geometry'
import type { Sky } from '../objects/Sky'

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy + 0.5; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }', FLAT = { depthTest: false, depthWrite: false }
/** Scene in high dynamic range -> black holes bend it -> bloom -> tone curve -> screen. */
export class Compositor {
  private scene?: WebGLRenderTarget; private a!: WebGLRenderTarget; private b!: WebGLRenderTarget; private samples = -1
  private cam = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1); private stage = new Scene(); private mesh = new Mesh(quad())
  private hole = material(VERT, holeFrag, { uScene: null, uDepth: null, uViewProj: new Matrix4(), uInv: new Matrix4(), uCenter: new Vector3(), uAxis: new Vector3(), uRs: 1, uDisk: 1, uTemp: 8000, uTime: 0, uSteps: 140, uDist: 70, uOuter: 20, uSky: BLACK, uSkyGain: 1 }, FLAT)
  private grade = material(VERT, gradeFrag, { tDiffuse: null, uExposure: 1, uTime: 0, uVignette: 0.32 }, FLAT)
  private copy = material(VERT, 'varying vec2 vUv; uniform sampler2D tDiffuse; void main() { gl_FragColor = vec4(min(texture2D(tDiffuse, vUv).rgb, vec3(200.0)), 1.0); }', { tDiffuse: null }, FLAT)
  private bloom = new UnrealBloomPass(new Vector2(256, 256), 0.5, 0.62, 1)
  constructor(private sky: Sky) { this.mesh.frustumCulled = false; this.stage.add(this.mesh) }
  private pass(gl: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null) { this.mesh.material = m; gl.setRenderTarget(to); gl.render(this.stage, this.cam) }
  private size(w: number, h: number, samples: number) {
    if (this.scene && this.scene.width === w && this.scene.height === h && this.samples === samples) return
    for (const t of [this.scene, this.a, this.b]) { t?.depthTexture?.dispose(); t?.dispose() } this.samples = samples
    const o = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false } as const; this.scene = new WebGLRenderTarget(w, h, { ...o, samples, depthBuffer: true }); const d = new DepthTexture(w, h, FloatType); d.minFilter = d.magFilter = NearestFilter; this.scene.depthTexture = d; this.a = new WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); this.b = new WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); this.bloom.setSize(w, h)
  }
  /**
   * Compiles every shader behind the loading screen, all at once so that the driver can use several threads. A program belongs to the
   * kind of picture it draws into, therefore the real target must be set; otherwise everything would be compiled again on first use.
   */
  async warm(gl: WebGLRenderer, world: Scene, camera: Camera) {
    this.size(4, 4, 4); const jobs: Promise<unknown>[] = [], go = (s: Scene, c: Camera, to: WebGLRenderTarget | null) => { gl.setRenderTarget(to); jobs.push(gl.compileAsync(s, c)) }
    const b = baker(); go(world, camera, this.scene!); go(b.scene, b.cam, this.a); for (const m of [this.hole, this.copy, this.grade]) { this.mesh.material = m; go(this.stage, this.cam, m === this.grade ? null : this.a) }
    gl.setRenderTarget(null); await Promise.allSettled(jobs)
    gl.setRenderTarget(this.scene!); gl.render(world, camera); this.pass(gl, this.hole, this.a); gl.render(b.scene, b.cam); gl.setRenderTarget(null) // some drivers finish their work only at the first draw
  }
  render(gl: WebGLRenderer, world: Scene, camera: PerspectiveCamera) {
    const s = useSettings.getState(), w = Math.max(2, Math.round(view.w)), h = Math.max(2, Math.round(view.h)); this.size(w, h, s.quality === 'low' ? 0 : s.quality === 'ultra' ? 8 : 4)
    gl.autoClear = true; gl.setClearColor(0, 1); gl.setRenderTarget(this.scene!); gl.render(world, camera); view.calls = gl.info.render.calls
    this.copy.uniforms.tDiffuse.value = this.scene!.texture; this.pass(gl, this.copy, this.a); let from = this.a, to = this.b
    const u = this.hole.uniforms; u.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); rayMatrix(u.uInv.value); u.uSky.value = this.sky.map; u.uSkyGain.value = this.sky.gain; u.uDepth.value = this.scene!.depthTexture
    for (const k of [...view.holes].sort((p, q) => Math.hypot(...q.center) - Math.hypot(...p.center)).slice(0, 4)) { u.uScene.value = from.texture; u.uCenter.value.set(...k.center); u.uAxis.value.set(...k.axis); u.uRs.value = k.rs; u.uDisk.value = k.disk; u.uTemp.value = k.temp; u.uOuter.value = k.outer; u.uTime.value = view.fx; u.uSteps.value = s.quality === 'low' ? 90 : s.quality === 'medium' ? 130 : 200; this.pass(gl, this.hole, to); [from, to] = [to, from] }
    if (s.bloom > 0.01) { this.bloom.strength = 0.42 * s.bloom; this.bloom.threshold = 1.25; this.bloom.render(gl, to, from, 0, false) }
    const g = this.grade.uniforms; g.tDiffuse.value = from.texture; g.uExposure.value = s.exposure; g.uTime.value = view.time; this.pass(gl, this.grade, null)
    if (view.capture) { const f = view.capture; view.capture = null; f(gl.domElement) }
  }
}
