import { G } from '@/utils/constants'
import { clamp } from '@/utils/vec'

export type Outcome = 'merge' | 'accretion' | 'hitAndRun' | 'erosion' | 'destruction' | 'crater'

export interface CollisionInput { /** larger body */ M1: number; R1: number; /** smaller body */ M2: number; R2: number; /** impact speed, m/s */ v: number; /** impact angle, 0 = head-on */ theta: number; g?: number }
export interface CollisionResult {
  outcome: Outcome
  /** Share of the total mass in the largest remnant. */
  largest: number
  /** Speed relative to the mutual escape speed. */
  vOverEsc: number
  /** Kinetic energy in the centre-of-mass frame, J. */
  energy: number
  /** Specific energy and the catastrophic threshold (half the mass lost), J/kg. */
  Q: number; Qstar: number
}

/** Material constants of Leinhardt & Stewart (2012), planet-sized bodies. */
const CSTAR = 1.9, MU = 0.36, RHO1 = 1000

/**
 * Outcome of a collision between gravity-dominated bodies: scaling laws of Leinhardt & Stewart (2012, ApJ 745, 79)
 * with the hit-and-run boundary of Genda et al. (2012). Depends on mass ratio, speed, angle and (through the radii) density.
 */
export function collide({ M1, R1, M2, R2, v, theta, g = 1 }: CollisionInput): CollisionResult {
  const Mt = M1 + M2, gamma = M2 / M1, mu = (M1 * M2) / Mt, b = Math.sin(clamp(theta, 0, Math.PI / 2)), k = G * g
  // Share of the smaller body that actually meets the larger one.
  const l = Math.min((R1 + R2) * (1 - b), 2 * R2), alpha = R1 > b * (R1 + R2) + R2 ? 1 : clamp((3 * R2 * l * l - l ** 3) / (4 * R2 ** 3), 1e-6, 1)
  const Mi = M1 + alpha * M2, Ri = Math.cbrt(R1 ** 3 + alpha * R2 ** 3), vEscI = Math.sqrt((2 * k * Mi) / Ri), vEsc = Math.sqrt((2 * k * Mt) / (R1 + R2))
  const Rc = Math.cbrt((3 * Mt) / (4 * Math.PI * RHO1)), muA = (alpha * M1 * M2) / (M1 + alpha * M2)
  const Q1 = CSTAR * 0.8 * Math.PI * RHO1 * k * Rc * Rc
  const Qstar = Q1 * (((gamma + 1) ** 2) / (4 * gamma)) ** (2 / (3 * MU) - 1) * (mu / muA) ** (2 - 1.5 * MU)
  const energy = 0.5 * mu * v * v, Q = energy / Mt, q = Q / Qstar
  const largest = q < 1.8 ? 1 - 0.5 * q : 0.1 * (q / 1.8) ** -1.5
  const r = { vOverEsc: v / vEsc, energy, Q, Qstar }
  if (gamma < 2e-3 && largest > 0.98) return { ...r, outcome: 'crater', largest: Math.max(largest, 1 - gamma * 2) }
  if (v <= vEscI) return { ...r, outcome: 'merge', largest: 1 }
  const G2 = ((M1 - M2) / Mt) ** 2, w = (1 - b) ** 2.5, vHR = vEsc * (2.43 * G2 * w - 0.0408 * G2 + 1.86 * w + 1.08), grazing = b > R1 / (R1 + R2)
  if (grazing && v < vHR) return { ...r, outcome: 'merge', largest: 1 }
  const share1 = M1 / Mt
  if (grazing && largest > share1 * 0.98) return { ...r, outcome: 'hitAndRun', largest: share1 }
  if (largest < 0.1) return { ...r, outcome: 'destruction', largest: Math.max(largest, 1e-4) }
  if (largest < share1) return { ...r, outcome: 'erosion', largest }
  return { ...r, outcome: 'accretion', largest }
}

/** Final crater diameter, m: pi-group scaling (Collins et al. 2005) for a rocky surface. */
export function craterDiameter(impactorRadius: number, rhoI: number, rhoT: number, v: number, gravity: number, theta = Math.PI / 4): number {
  const L = impactorRadius * 2, D = 1.161 * Math.cbrt(rhoI / rhoT) * L ** 0.78 * v ** 0.44 * gravity ** -0.22 * Math.cbrt(Math.cos(theta) || 0.1)
  const simple = 1.25 * D, Dc = 3200 * (9.81 / gravity)
  return simple < Dc ? simple : (1.17 * D ** 1.13) / Dc ** 0.13
}
/** Moment magnitude of the quake an impact causes. */
export const impactMagnitude = (E: number) => 0.67 * Math.log10(E) - 5.87
export const megatons = (E: number) => E / 4.184e15
