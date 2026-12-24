import type { BodyData } from '@/types/body'
import { G, L_SUN, M_EARTH, M_SUN } from '@/utils/constants'

export const CLASSES = ['protostar', 'redDwarf', 'mainSequence', 'subgiant', 'redGiant', 'blueGiant', 'supergiant', 'whiteDwarf', 'neutronStar', 'pulsar', 'terrestrial', 'gasGiant', 'iceGiant', 'lava', 'ocean', 'desert', 'frozen', 'habitable', 'moon', 'asteroid', 'comet', 'meteor', 'fragment', 'blackhole', 'galaxy', 'nebula'] as const
export type BodyClass = (typeof CLASSES)[number]

/** Class shown to the user, derived from physical state so that it changes when the body does. */
export function classify(b: BodyData): BodyClass {
  if (b.kind === 'star' && b.star) {
    const s = b.star.stage
    if (s === 'neutronStar') return Math.abs(b.spin.period) < 12 ? 'pulsar' : s
    if (s === 'mainSequence') return b.mass < 0.6 * M_SUN ? 'redDwarf' : b.star.luminosity > 5e3 * L_SUN && b.temperature > 1.5e4 ? 'blueGiant' : s
    return s
  }
  if (b.kind === 'planet') {
    const c = b.composition, gas = c.hydrogen + c.helium
    if (gas > 0.4) return 'gasGiant'
    if (gas > 0.02) return 'iceGiant'
    const T = b.temperature + b.heat, k = b.climate
    if (T > 1100) return 'lava'
    if (k && k.habitability > 0.35) return 'habitable'
    if (k && k.ocean > 0.9 && T > 262) return 'ocean'
    if (T < 235 && (c.water > 1e-4 || T < 130)) return 'frozen'
    if (T > 240 && T < 480 && c.water < 1e-4) return 'desert'
    return 'terrestrial'
  }
  if (b.kind === 'asteroid') return b.rubble ? 'fragment' : b.radius < 25 ? 'meteor' : 'asteroid'
  return b.kind as BodyClass
}
export const gravityOf = (b: BodyData) => (G * b.mass) / b.radius ** 2
export const isGiant = (b: BodyData) => b.kind === 'planet' && b.composition.hydrogen + b.composition.helium > 0.02
export const earths = (kg: number) => kg / M_EARTH
