import { ClampToEdgeWrapping, Data3DTexture, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RedFormat, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SRGBColorSpace, Texture, UnsignedByteType, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'
import type { BodyData } from '@/types/body'
import type { Quality } from '@/state/stores'
import { bakeFrag } from '../shaders/planet'

export type Size = '2k' | '4k' | '8k'
const SIZES: Record<string, Size[]> = { mercury: ['2k', '4k'], venus: ['2k', '4k'], venus_surface: ['2k', '4k'], earth: ['2k', '4k', '8k'], earth_night: ['2k', '4k'], earth_clouds: ['2k', '4k'], moon: ['2k', '4k', '8k'], mars: ['2k', '4k', '8k'], jupiter: ['2k', '4k'], saturn: ['2k', '4k'], milkyway: ['2k', '4k'] }
const PLAIN = new Set(['saturn_ring', 'earth_h', 'moon_h', 'mars_h'])
export const HEIGHTS: Record<string, string> = { earth: 'earth_h', moon: 'moon_h', mars: 'mars_h' }

interface Entry { tex: Texture; ready: boolean; used: number; big: boolean }
const cache = new Map<string, Entry>()
let maxSize = 8192, aniso = 4, now = 0
export function initTextures(gl: WebGLRenderer) { maxSize = gl.capabilities.maxTextureSize; aniso = Math.min(8, gl.capabilities.getMaxAnisotropy()) }

const solid = (r: number, g: number, b: number, a = 255) => { const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1, RGBAFormat); t.needsUpdate = true; return t }
export const GREY = solid(110, 105, 100, 128), BLACK = solid(0, 0, 0), MID = solid(128, 128, 128)

/** Texture from public/textures. Decoded off the main thread; `ready` turns true when it can be shown. */
export function texture(name: string, size?: Size): Entry {
  const key = size ? `${name}_${size}` : name, old = cache.get(key); if (old) { old.used = now; return old }
  const data = name.endsWith('_h') || name.endsWith('clouds'), t = new Texture(); t.wrapS = name === 'saturn_ring' ? ClampToEdgeWrapping : RepeatWrapping; t.colorSpace = data || name === 'milkyway' ? NoColorSpace : SRGBColorSpace; t.flipY = false; t.generateMipmaps = name !== 'milkyway'; t.minFilter = name === 'milkyway' ? LinearFilter : LinearMipmapLinearFilter; t.anisotropy = aniso
  const e: Entry = { tex: t, ready: false, used: now, big: size === '4k' || size === '8k' }; cache.set(key, e)
  fetch(`${import.meta.env.BASE_URL}textures/${key}.webp`).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.blob() }).then(b => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(img => { t.image = img; t.needsUpdate = true; e.ready = true }).catch(x => console.warn('texture', key, x))
  return e
}
/** Best loaded version of a map for a body that covers `px` pixels in radius; asks for the next better one. */
export function best(name: string, px: number, q: Quality): Entry | null {
  if (PLAIN.has(name)) return texture(name)
  const all = (SIZES[name] ?? ['2k']).filter(s => (s === '8k' ? maxSize >= 8192 && (q === 'ultra' || q === 'high') && px > 620 : s === '4k' ? maxSize >= 4096 && q !== 'low' && px > (q === 'medium' ? 420 : 260) : true))
  const want = texture(name, all.at(-1)); if (want.ready) return want
  for (let i = all.length - 2; i >= 0; i--) { const e = cache.get(`${name}_${all[i]}`); if (e?.ready) { e.used = now; return e } }
  const base = texture(name, '2k'); return base.ready ? base : null
}
/** Frees large maps that were not on screen for a while. */
export function sweep(time: number) {
  now = time
  for (const [k, e] of cache) if (e.ready && time - e.used > (e.big ? 12 : 60) && !k.startsWith('milkyway')) { (e.tex.image as ImageBitmap | null)?.close?.(); e.tex.dispose(); cache.delete(k) }
  for (const [k, e] of baked) if (time - e.used > 40) { e.rt.dispose(); baked.delete(k) }
}

// ------------------------------------------------------------------ generated surfaces

export interface Baked { rt: WebGLRenderTarget; used: number; /** elevation at each 1/64 of the surface area, lowest first, 0..1 */ steps: Float32Array; /** albedo and elevation, 256 x 128 RGBA */ grid: Uint8Array }
const baked = new Map<string, Baked>()
let bakeScene: { scene: Scene; cam: OrthographicCamera; mat: ShaderMaterial } | null = null, bakedThisFrame = 0
export const beginFrame = () => { bakedThisFrame = 0 }

export const surfaceType = (b: BodyData) => { const gas = b.composition.hydrogen + b.composition.helium > 0.02, lush = b.kind === 'planet' && !!b.climate && b.climate.ocean > 0.15 && (b.atmosphere.O2 ?? 0) > 1e17; return { gas, lush, craters: b.kind === 'planet' ? (Object.values(b.atmosphere).some(v => (v ?? 0) > 1e17) ? 0.15 : 0.8) : 1, ice: b.composition.water > 0.004 && b.kind !== 'comet' && !lush ? Math.min(1, b.composition.water * 3 + 0.25) : 0 } }

/** Scene that paints generated surfaces. */
export function baker() {
  if (bakeScene) return bakeScene
  const mat = new ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: bakeFrag, uniforms: { uLoop: { value: 9 }, uColor: { value: new Vector3() }, uSeed: { value: 0 }, uType: { value: 0 }, uCraters: { value: 0 }, uGreen: { value: 0 }, uIceTone: { value: 0 } }, depthTest: false, depthWrite: false, blending: NoBlending }), scene = new Scene(); const m = new Mesh(new PlaneGeometry(2, 2), mat); m.frustumCulled = false; scene.add(m)
  return (bakeScene = { scene, mat, cam: new OrthographicCamera() })
}

/** Albedo and elevation of a world that has no real map. At most one per frame to keep the picture smooth. */
export function bake(gl: WebGLRenderer, b: BodyData, q: Quality, small: boolean): Baked | null {
  const t = surfaceType(b), seed = small ? b.visual.seed % 5 : b.visual.seed, w = small ? 512 : q === 'low' ? 1024 : 2048
  const key = `${seed}|${b.visual.color}|${t.gas}|${t.lush}|${t.craters}|${t.ice.toFixed(1)}|${w}`, old = baked.get(key); if (old) { old.used = now; return old }
  if (bakedThisFrame++ > 0) return null
  const stage = baker()
  const c = parseInt(b.visual.color.slice(1), 16), u = stage.mat.uniforms; (u.uColor.value as Vector3).set(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255); for (const k of ['x', 'y', 'z'] as const) u.uColor.value[k] **= 2.2
  u.uSeed.value = (seed % 997) * 0.731 + 1.3; u.uType.value = t.gas ? 1 : 0; u.uCraters.value = t.craters; u.uGreen.value = t.lush ? 1 : 0; u.uIceTone.value = t.ice
  const before = gl.getRenderTarget(), rt = new WebGLRenderTarget(w, w / 2, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, anisotropy: aniso })
  gl.setRenderTarget(rt); gl.render(stage.scene, stage.cam)
  const probe = new WebGLRenderTarget(256, 128, { type: UnsignedByteType, depthBuffer: false }), px = new Uint8Array(256 * 128 * 4); gl.setRenderTarget(probe); gl.render(stage.scene, stage.cam); gl.readRenderTargetPixels(probe, 0, 0, 256, 128, px); gl.setRenderTarget(before); probe.dispose()
  const e: Baked = { rt, used: now, grid: px, steps: areaSteps((x, y) => px[(y * 256 + x) * 4 + 3] / 255, 256, 128) }; baked.set(key, e); grids.set(b.id, px); return e
}

function areaSteps(at: (x: number, y: number) => number, w: number, h: number): Float32Array {
  const all: [number, number][] = []; let sum = 0
  for (let y = 0; y < h; y++) { const a = Math.sin(((y + 0.5) / h) * Math.PI); for (let x = 0; x < w; x++) { all.push([at(x, y), a]); sum += a } }
  all.sort((p, q) => p[0] - q[0]); const out = new Float32Array(65); let acc = 0, k = 0
  for (const [v, a] of all) { acc += a / sum; while (k < 64 && acc >= (k + 1) / 64) out[++k] = v } out[0] = all[0][0]; for (; k < 64;) out[++k] = all.at(-1)![0]
  return out
}
/** Low resolution copies of generated surfaces by body id, for the 2D maps. */
const grids = new Map<number, Uint8Array>()
const pixels = new Map<string, Uint8ClampedArray>()
function sample(key: string, img: ImageBitmap): Uint8ClampedArray { let d = pixels.get(key); if (!d) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 256, 128); d = x.getImageData(0, 0, 256, 128).data; pixels.set(key, d) } return d }
/** Colour (sRGB) and elevation (m) of a body on a 256 x 128 grid, north up. Null until its maps are loaded. */
export function surfaceGrid(b: BodyData, relief: number): { rgb: Uint8ClampedArray; h: Float32Array } | null {
  const rgb = new Uint8ClampedArray(256 * 128 * 4), h = new Float32Array(256 * 128), name = b.visual.map
  if (name) { const e = best(name, 0, 'low'), hn = HEIGHTS[name], eh = hn ? texture(hn) : null; if (!e?.ready || (eh && !eh.ready)) return null; const c = sample(name, e.tex.image as ImageBitmap), q = eh ? sample(hn, eh.tex.image as ImageBitmap) : null
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const s = (y * 256 + x) * 4, t = ((127 - y) * 256 + x) * 4; rgb[t] = c[s]; rgb[t + 1] = c[s + 1]; rgb[t + 2] = c[s + 2]; rgb[t + 3] = 255; const v = q ? (q[s] / 255) * 2 - 1.0039 : 0; h[t / 4] = q ? Math.sign(v) * v * v * relief : (((c[s] / 255) ** 2.2 + (c[s + 1] / 255) ** 2.2 + (c[s + 2] / 255) ** 2.2) * 0.4 - 0.35) * relief } return { rgb, h } }
  const g = grids.get(b.id); if (!g) return null
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const s = (y * 256 + x) * 4, t = ((127 - y) * 256 + x) * 4; for (let k = 0; k < 3; k++) rgb[t + k] = 255 * ((g[s + k] / 255) ** 2) ** (1 / 2.2); rgb[t + 3] = 255; h[t / 4] = (g[s + 3] / 255 - 0.5) * 2 * relief } return { rgb, h }
}
const measured = new Map<string, Float32Array>()
/** The same area table for a real map (elevation file, or brightness when none exists). */
export function mapSteps(name: string): Float32Array | null {
  const old = measured.get(name); if (old) return old
  const h = HEIGHTS[name], e = h ? texture(h) : best(name, 0, 'low'); if (!e?.ready) return null
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(e.tex.image as ImageBitmap, 0, 0, 256, 128); const d = x.getImageData(0, 0, 256, 128).data
  const s = areaSteps((i, j) => { const o = (j * 256 + i) * 4; return h ? d[o] / 255 : (((d[o] / 255) ** 2.2 + (d[o + 1] / 255) ** 2.2 + (d[o + 2] / 255) ** 2.2) * 0.4 - 0.35) }, 256, 128); measured.set(name, s); return s
}
/** Height below which the given share of the surface lies. */
export function levelFor(steps: Float32Array, share: number) { const f = Math.min(64, Math.max(0, share * 64)), i = Math.min(63, Math.floor(f)); return steps[i] + (steps[i + 1] - steps[i]) * (f - i) }

let noise3: Data3DTexture | null = null
/** Tiling 64-cubed noise for nebulae. */
export function noiseVolume(): Data3DTexture {
  if (noise3) return noise3
  const n = 64, d = new Uint8Array(n ** 3), lat = (s: number) => { const g = new Float32Array(s ** 3); let a = s * 7919 + 17; for (let i = 0; i < g.length; i++) { a = (a * 1664525 + 1013904223) >>> 0; g[i] = a / 4294967296 } return g }
  const O = [4, 8, 16, 32].map(s => ({ s, g: lat(s) }))
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, amp = 0.5
    for (const { s, g } of O) { const f = s / n, X = x * f, Y = y * f, Z = z * f, i = X | 0, j = Y | 0, k = Z | 0, q = (t: number) => t * t * (3 - 2 * t), a = q(X - i), b = q(Y - j), c = q(Z - k), at = (p: number, r: number, t: number) => g[(((k + t) % s) * s + ((j + r) % s)) * s + ((i + p) % s)], L = (p: number, r: number, t: number) => p + (r - p) * t; v += amp * L(L(L(at(0, 0, 0), at(1, 0, 0), a), L(at(0, 1, 0), at(1, 1, 0), a), b), L(L(at(0, 0, 1), at(1, 0, 1), a), L(at(0, 1, 1), at(1, 1, 1), a), b), c); amp *= 0.5 }
    d[(z * n + y) * n + x] = Math.min(255, (v / 0.94) * 255)
  }
  noise3 = new Data3DTexture(d, n, n, n); noise3.format = RedFormat; noise3.type = UnsignedByteType; noise3.wrapS = noise3.wrapT = noise3.wrapR = RepeatWrapping; noise3.minFilter = noise3.magFilter = LinearFilter; noise3.unpackAlignment = 1; noise3.needsUpdate = true; return noise3
}
