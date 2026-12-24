import { L_SUN, M_SUN, R_SUN, SIGMA, T_SUN, YEAR } from '@/utils/constants'
import { mix, smoothstep } from '@/utils/vec'
import type { Stage } from '@/types/body'

/**
 * Simplified single-star evolution for solar metallicity.
 *
 * Main sequence: mass-luminosity and mass-radius power laws, with the slow brightening of Gough (1981).
 * Giant phases: smooth ramps between published landmark values, not a stellar structure solution.
 * Ages and end states follow the initial mass; metallicity, rotation, winds and binary mass transfer are ignored.
 */
const GYR = 1e9 * YEAR

/** Luminosity in Suns of a middle-aged main sequence star of m solar masses. */
export function lumMS(m: number) { return m < 0.43 ? 0.23 * m ** 2.3 : m < 2 ? m ** 4 : m < 55 ? 1.4 * m ** 3.5 : 32000 * m }
export const radMS = (m: number) => (m < 1 ? m ** 0.8 : m ** 0.57)
/** Main sequence lifetime, s. */
export const lifetime = (m: number) => Math.max(3e-3 * GYR, (10 * GYR * m) / lumMS(m))
export const luminosity = (R: number, T: number) => 4 * Math.PI * R * R * SIGMA * T ** 4
export const effectiveTemperature = (L: number, R: number) => (L / (4 * Math.PI * R * R * SIGMA)) ** 0.25

export type Fate = 'whiteDwarf' | 'neutronStar' | 'blackhole'
export const fate = (m0: number): Fate => (m0 < 8 ? 'whiteDwarf' : m0 < 20 ? 'neutronStar' : 'blackhole')
/** Mass left behind, solar masses. White dwarfs: Kalirai et al. (2008) initial-final mass relation. */
export const remnantMass = (m0: number) => (m0 < 0.45 ? m0 : m0 < 8 ? Math.min(0.109 * m0 + 0.394, m0) : m0 < 20 ? 1.3 + 0.035 * (m0 - 8) : 0.35 * m0)

export interface StarState { stage: Stage; /** W */ L: number; /** m */ R: number; /** K */ T: number; /** current mass, kg */ mass: number; /** share of the current stage already passed */ progress: number }

/** Radii of degenerate stars, m. m in solar masses. */
export const whiteDwarfRadius = (m: number) => R_SUN * 0.0114 * Math.sqrt(Math.max(1e-3, (m / 1.44) ** (-2 / 3) - (m / 1.44) ** (2 / 3)))
export const neutronStarRadius = () => 1.16e4
export const CHANDRASEKHAR = 1.44 * M_SUN
export const TOV = 2.2 * M_SUN

/** Relative ends of the stages in main sequence lifetimes. */
export const STAGE_END = { low: { subgiant: 1.05, rgb: 1.13, clump: 1.24, agb: 1.26 }, high: { supergiant: 1.12 } }
/** Age at which the star dies, s. */
export const deathAge = (m0kg: number) => { const m = m0kg / M_SUN; return lifetime(m) * (m < 8 ? STAGE_END.low.agb : STAGE_END.high.supergiant) }
export const contractionTime = (m: number) => 5e7 * YEAR * Math.max(m, 0.1) ** -2.5

/** State of a star that has not died yet, or of the white dwarf or neutron star it left. Black holes are handled by the engine. */
export function starState(m0kg: number, age: number): StarState {
  const m = m0kg / M_SUN, t = lifetime(m), Lm = lumMS(m), x = age / t
  const make = (stage: Stage, L: number, T: number, progress: number, mass = m0kg): StarState => { const l = L * L_SUN; return { stage, L: l, T, R: Math.sqrt(l / (4 * Math.PI * SIGMA * T ** 4)), mass, progress } }
  const ms = (u: number) => { const L = Lm / (1 + 0.4 * (1 - u / 0.457)), R = radMS(m) * (0.89 + 0.2407 * u); return { L, T: T_SUN * (L / (R * R)) ** 0.25 } }
  const pms = Math.min(contractionTime(m), 0.02 * t)
  if (age < pms) { const u = Math.max(age / pms, 1e-3), z = ms(0), T = mix(Math.min(3900, z.T), z.T, smoothstep(0.35, 1, u)); return make('protostar', z.L * mix(12, 1, u ** 0.35), T, u) }
  if (x < 1) { const s = ms(x); return make('mainSequence', s.L, s.T, x) }
  const e = ms(1), lo = STAGE_END.low
  const ramp = (a: number, b: number, u: number) => a * (b / a) ** u
  if (m >= 8) {
    const u = (x - 1) / (STAGE_END.high.supergiant - 1)
    if (u < 1) { const L = e.L * mix(1.1, 1.6, u); return make('supergiant', L, ramp(e.T, 3600, smoothstep(0.15, 0.6, u)), u) }
    return make('neutronStar', 1e-3, 6e5, 0, remnantMass(m) * M_SUN)
  }
  const tip = Math.max(2500, e.L * 25), warm = Math.min(e.T, 5000)
  if (x < lo.subgiant) { const u = (x - 1) / (lo.subgiant - 1); return make('subgiant', e.L * mix(1, 1.6, u), mix(e.T, warm, smoothstep(0, 1, u)), u) }
  if (x < lo.rgb) { const u = (x - lo.subgiant) / (lo.rgb - lo.subgiant); return make('redGiant', ramp(e.L * 1.6, tip, u ** 1.8), ramp(warm, 3100, u), u) }
  if (x < lo.clump) { const u = (x - lo.rgb) / (lo.clump - lo.rgb), z = smoothstep(0, 0.06, u); return make('redGiant', ramp(tip, Math.max(50, e.L * 2), z), mix(3100, 4750, z), u) }
  if (x < lo.agb) { const u = (x - lo.clump) / (lo.agb - lo.clump); return make('redGiant', ramp(Math.max(50, e.L * 2), tip * 2, u), mix(4750, 2900, u), u) }
  return degenerate(remnantMass(m) * M_SUN, 'whiteDwarf', age - lo.agb * t)
}

/** White dwarf (Mestel cooling) or neutron star of the given mass, cooling for `t` seconds. */
export function degenerate(mass: number, stage: 'whiteDwarf' | 'neutronStar', t: number): StarState {
  const R = stage === 'whiteDwarf' ? whiteDwarfRadius(mass / M_SUN) : neutronStarRadius()
  const T = stage === 'whiteDwarf' ? Math.min(1.2e5, 2.5e4 * (Math.max(t, 1) / (3e7 * YEAR)) ** -0.35) : Math.min(2e6, 1e6 * (Math.max(t, 1) / (1e4 * YEAR)) ** -0.12)
  return { stage, R, T, L: luminosity(R, T), mass, progress: 0 }
}

/** Habitable zone after Kopparapu et al. (2013), scaled with luminosity, m. */
export const habitableZone = (L: number): [number, number] => { const s = Math.sqrt(L / L_SUN) * 1.495978707e11; return [0.95 * s, 1.67 * s] }

/** Approximate colour of a black body, linear RGB, brightest channel 1. */
export function blackbody(T: number): [number, number, number] {
  const t = Math.min(40000, Math.max(800, T)) / 100
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755, b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  const c = [r, g, b].map(v => (Math.min(255, Math.max(0, v)) / 255) ** 2.2), m = Math.max(...c, 1e-6)
  return [c[0] / m, c[1] / m, c[2] / m]
}
