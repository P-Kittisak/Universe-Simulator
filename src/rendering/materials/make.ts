import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform, type ShaderMaterialParameters } from 'three'

/** Colour already multiplied by alpha: alpha 0 adds light, alpha 1 covers. */
export const PREMUL: ShaderMaterialParameters = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor }
/** Pure light. */
export const ADD: ShaderMaterialParameters = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor }

export const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, unknown>, rest: ShaderMaterialParameters = {}) =>
  new ShaderMaterial({ vertexShader, fragmentShader, uniforms: Object.fromEntries(Object.entries({ uLoop: 9, ...uniforms }).map(([k, value]) => [k, { value } as IUniform])), ...rest })

const cache = new Map<string, [number, number, number]>()
/** Linear RGB of a CSS hex colour. */
export function linear(hex: string): [number, number, number] {
  let c = cache.get(hex); if (!c) { const n = parseInt(hex.slice(1), 16); cache.set(hex, (c = [16, 8, 0].map(s => (((n >> s) & 255) / 255) ** 2.2) as [number, number, number])) } return c
}
/** Same fit as blackbody() in the shaders. */
export function heatColour(T: number): [number, number, number] {
  const t = Math.min(4e4, Math.max(700, T)) / 100, c = (x: number) => Math.min(1, Math.max(0, x)) ** 2.2
  return [t <= 66 ? 1 : c(1.2929 * (t - 60) ** -0.1332), t <= 66 ? c(0.39008 * Math.log(t) - 0.63184) : c(1.1299 * (t - 60) ** -0.0755), t >= 66 ? 1 : t <= 19 ? 0 : c(0.54321 * Math.log(t - 10) - 1.19625)]
}
