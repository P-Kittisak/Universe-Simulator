import type { BodyData } from '@/types/body'
import { airMass, hasSurface, pressure } from '@/simulation/climate/climate'
import { clamp, smoothstep, type Vec3 } from '@/utils/vec'

/** Flattening of a rotating body; the factor lies between a uniform and a centrally condensed interior. */
export const flattening = (b: BodyData, R: number, mass: number) => { const P = Math.abs(b.spin.period); if (!P || b.kind === 'asteroid' || b.kind === 'comet') return 0; const w = (2 * Math.PI) / P; return Math.min(0.3, (0.75 * w * w * R ** 3) / (6.6743e-11 * mass)) }

export interface Air { scatter: Vec3; mie: number; scale: number; amount: number }
/**
 * Optical properties of the air per planet radius. Rayleigh depth grows with the column of gas. Two things are
 * approximations: the scale height is drawn at least 0.25 % of the radius thick so that the rim stays visible, and
 * very dense air is capped because the maps of such worlds already show their cloud tops.
 */
export function airOf(b: BodyData, R: number, mass: number, T: number): Air | null {
  const giant = b.composition.hydrogen + b.composition.helium > 0.02 && b.kind === 'planet'
  if (giant) return { scatter: b.composition.water > 0.2 ? [6, 11, 17] : [6, 8, 10], mie: 2, scale: 0.0035, amount: 1 }
  const M = airMass(b); if (M <= 0) return null
  const column = M / (4 * Math.PI * R * R) / 10330; if (column < 2e-6) return null
  const a = b.atmosphere, mu = (2 * (a.H2 ?? 0) + 4 * (a.He ?? 0) + 16 * (a.CH4 ?? 0) + 18 * (a.H2O ?? 0) + 28 * (a.N2 ?? 0) + 32 * (a.O2 ?? 0) + 34 * (a.H2S ?? 0) + 40 * (a.Ar ?? 0) + 44 * (a.CO2 ?? 0)) / M
  const H = (8.314 * Math.max(T, 40)) / ((mu / 1000) * ((6.6743e-11 * mass) / (R * R))), scale = clamp((H / R) * 1.7, 0.0025, 0.035), k = Math.min(1.7, column)
  const depth: Vec3 = [0.05 * k, 0.115 * k, 0.27 * k]; let mie = 0.03 * Math.min(1, column)
  const co2 = (a.CO2 ?? 0) / M, ch4 = (a.CH4 ?? 0) / M
  if (co2 > 0.5 && column < 0.4) { const d = Math.min(1, column / 0.012); depth[0] += 0.085 * d; depth[1] += 0.055 * d; depth[2] += 0.03 * d } // dust
  if (ch4 > 0.01 && column > 0.05) { depth[0] = 0.32; depth[1] = 0.2; depth[2] = 0.09; mie = 0.1 } // organic haze
  if (co2 > 0.5 && column > 5) { depth[0] = 0.24; depth[1] = 0.2; depth[2] = 0.13; mie = 0.08 } // sulphuric haze
  return { scatter: [depth[0] / scale, depth[1] / scale, depth[2] / scale], mie: mie / scale, scale, amount: smoothstep(0, 0.4, column) }
}
/** Range of the temperature overlay, K. */
export function tempRange(b: BodyData): [number, number] { const m = b.climate?.mean ?? b.temperature; return m > 225 && m < 315 ? [205, 320] : [Math.max(3, m - Math.max(45, m * 0.25)), m + Math.max(45, m * 0.25)] }

/** Values derived from the climate that change how a solid surface looks. */
export function surfaceLook(b: BodyData, T: number) {
  const c = b.climate, solid = hasSurface(b), P = solid ? pressure(b) : 0
  // A little water on a cold world stays in polar caps, which the maps already show, instead of filling basins.
  // Maps of icy worlds already show their ice, so water is only drawn there once it melts.
  const mean = c?.mean ?? T, ocean = (c?.ocean ?? 0) * (c && (c.ocean < 0.4 || (b.visual.map && b.visual.map !== 'earth')) ? smoothstep(242, 262, c.max) : 1)
  return { ocean, dry: smoothstep(306, 335, mean) + (c && ocean < 0.02 ? 0.6 : 0), warm: smoothstep(289.5, 297, mean), air: clamp(P / 1e5, 0, 1), city: (b.visual.city ?? 0) * smoothstep(245, 268, mean) * smoothstep(330, 312, mean) * smoothstep(250, 30, b.heat), clouds: (b.visual.clouds ?? 0) * clamp(0.25 + (c?.vapour ?? 1000) / 1700, 0.15, 2) * smoothstep(100, 5000, P) }
}
