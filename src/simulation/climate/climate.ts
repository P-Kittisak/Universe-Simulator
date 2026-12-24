import { BANDS, type BodyData, type ClimateData } from '@/types/body'
import { BAR, G, SIGMA } from '@/utils/constants'
import { clamp, smoothstep } from '@/utils/vec'

/**
 * One-dimensional energy balance climate (North 1975 type) on 18 equal-area latitude bands:
 *
 *   C dT/dt = S(lat, t) (1 - albedo) - sigma T^4 / (1 + 0.75 tau) + D d/dx[(1 - x^2) dT/dx],   x = sin(lat)
 *
 * tau is a grey infrared optical depth fitted to Earth, Mars and Venus. Clouds, weather, winds, ocean currents,
 * chemistry and continents are not simulated: results are estimates, not forecasts.
 */
export const BAND_X = Array.from({ length: BANDS }, (_, i) => -1 + (2 * (i + 0.5)) / BANDS)
const DX = 2 / BANDS
const FREEZE = 263.15 // sea ice forms below 271 K and is complete near 256 K

export const airMass = (b: BodyData) => { let s = 0; for (const k in b.atmosphere) s += b.atmosphere[k as 'N2'] ?? 0; return s }
/** Surface pressure, Pa. */
export const pressure = (b: BodyData) => { const s = airMass(b); return s > 0 ? (s * G * b.mass) / (b.radius ** 4 * 4 * Math.PI) : 0 }
const partial = (b: BodyData, g: 'CO2' | 'CH4' | 'H2' | 'H2S') => ((b.atmosphere[g] ?? 0) * G * b.mass) / (b.radius ** 4 * 4 * Math.PI)

/** Saturation vapour pressure of water, Pa (Clausius-Clapeyron). */
export const saturation = (T: number) => 611.2 * Math.exp(clamp(5423 * (1 / 273.15 - 1 / T), -60, 13.2))

/** Grey infrared optical depth. */
export function opticalDepth(b: BodyData, vapour: number): number {
  const P = pressure(b) / BAR
  if (P + vapour <= 0) return 0
  const co2 = 4.66 * (partial(b, 'CO2') / BAR) ** 0.405 * Math.max(P, 1e-9) ** 0.346
  const ch4 = 28 * (partial(b, 'CH4') / BAR) ** 0.5 * Math.max(P, 1e-9) ** 0.3 * 1e-0, h2 = 0.12 * (partial(b, 'H2') / BAR) ** 0.8
  return co2 + Math.min(ch4 * 0.03, 3) + h2 + 0.65 * (vapour / 1190) ** 0.22 + 0.02 * (vapour / 1190)
}

/** Share of the surface under water for a given amount of water: a fit to Earth's basins, scaled by surface area. */
export function oceanCover(waterMass: number, R: number): number {
  if (waterMass <= 0) return 0
  const depth = waterMass / (1000 * 4 * Math.PI * R * R) // mean depth in m if spread evenly; Earth: 2700 m
  return clamp(1 - Math.exp(-((depth / 2350) ** 0.62) * 1.13), 0, 1) ** 0.95
}

export const hasSurface = (b: BodyData) => (b.kind === 'planet' || b.kind === 'moon') && b.composition.hydrogen + b.composition.helium < 0.02

export function newClimate(T: number): ClimateData {
  return { T: Array(BANDS).fill(T), ice: Array(BANDS).fill(0), ocean: 0, mean: T, min: T, max: T, albedo: 0.3, flux: 0, tau: 0, vapour: 0, habitability: 0 }
}

/** Daily mean sunlight factor on a band: Q = S/pi (H sin sin + cos cos sin H). delta is the sub-stellar latitude. */
export function insolation(x: number, sinDelta: number): number {
  const s = clamp(sinDelta, -0.9999, 0.9999), cd = Math.sqrt(1 - s * s), cl = Math.sqrt(1 - x * x), a = (-x * s) / (cl * cd), H = a >= 1 ? 0 : a <= -1 ? Math.PI : Math.acos(a)
  return (H * x * s + cl * cd * Math.sin(H)) / Math.PI
}

const lower = new Float64Array(BANDS), diag = new Float64Array(BANDS), upper = new Float64Array(BANDS), rhs = new Float64Array(BANDS)

/**
 * Advances the climate by dt seconds. `flux` is the starlight at the planet in W/m2 and `sinDelta` the sine of the
 * sub-stellar latitude; `annual` averages over the seasons when dt is not short against the year.
 * Implicit in the radiation and transport terms, so any dt is stable.
 */
export function stepClimate(b: BodyData, dt: number, flux: number, sinDelta: number, annual = false, internal = 0) {
  const c = (b.climate ??= newClimate(b.temperature)), P = pressure(b), R = b.radius, area = 4 * Math.PI * R * R, water = b.composition.water * b.mass
  c.ocean = oceanCover(water, R)
  const limit = (water * G * b.mass) / (area * R * R) // vapour cannot exceed all the water there is
  // Humidity falls when little of the surface is open water.
  let vap = 0; for (let i = 0; i < BANDS; i++) vap += saturation(c.T[i]); vap = Math.min((vap / BANDS) * 0.6 * Math.sqrt(c.ocean), limit)
  c.vapour += (vap - c.vapour) * (1 - Math.exp(-dt / (30 * 86400)))
  c.tau = opticalDepth(b, c.vapour)
  const trap = 1 / (1 + 0.75 * c.tau)
  // Heat stored by a mixed ocean layer, soil and air, J/m2/K; transport grows with air pressure and slows on fast rotators.
  const C = 2.0e8 * c.ocean + 6e6 + (1000 * (P + c.vapour)) / Math.max(0.1, (G * b.mass) / (R * R)), D = 0.4 * Math.max((P + c.vapour) / 1.013e5, 1e-4) ** 0.75 * clamp(Math.abs(b.spin.period || 1e9) / 86164, 0.4, 20) ** 0.35
  const Dm = Math.min(D, 60), cloud = 0.185 * Math.min(1, (c.vapour / 900) ** 0.25) + 0.4 * smoothstep(3e4, 3e6, c.vapour), haze = 0.7 * smoothstep(5e5, 6e6, P)
  let absorbed = 0, alb = 0
  for (let i = 0; i < BANDS; i++) {
    const T = c.T[i], target = c.ocean > 0 ? smoothstep(FREEZE + 9.5, FREEZE - 8, T) : 0
    c.ice[i] += (target - c.ice[i]) * (1 - Math.exp(-dt / (60 * 86400)))
    const cover = c.ice[i] * Math.min(1, c.ocean * 1.3 + 0.1), ground = b.albedo * (1 - 0.45 * c.ocean) + 0.03 * c.ocean, bare = ground * (1 - cover) + 0.47 * cover, a = 1 - (1 - bare) * (1 - Math.min(0.75, cloud + haze))
    let q = 0
    if (annual) { const st = Math.sin(Math.acos(clamp(Math.abs(b.spin.axis[2]), 0, 1))); for (let k = 0; k < 8; k++) q += insolation(BAND_X[i], st * Math.sin(((k + 0.5) * Math.PI) / 4)) / 8 } else q = insolation(BAND_X[i], sinDelta)
    const heat = flux * q * (1 - a) + internal, k3 = 4 * SIGMA * trap * T ** 3
    const lo = i > 0 ? (Dm * (1 - (BAND_X[i] - DX / 2) ** 2)) / DX ** 2 : 0, hi = i < BANDS - 1 ? (Dm * (1 - (BAND_X[i] + DX / 2) ** 2)) / DX ** 2 : 0
    lower[i] = -lo; upper[i] = -hi; diag[i] = C / dt + k3 + lo + hi; rhs[i] = (C / dt) * T + heat + 3 * SIGMA * trap * T ** 4
    absorbed += (flux * q * (1 - a)) / BANDS; alb += a / BANDS
  }
  for (let i = 1; i < BANDS; i++) { const w = lower[i] / diag[i - 1]; diag[i] -= w * upper[i - 1]; rhs[i] -= w * rhs[i - 1] }
  for (let i = BANDS - 1; i >= 0; i--) c.T[i] = clamp((rhs[i] - (i < BANDS - 1 ? upper[i] * c.T[i + 1] : 0)) / diag[i], 2.7, 6000)
  c.flux = absorbed; c.albedo = alb; c.mean = c.T.reduce((a, v) => a + v, 0) / BANDS; c.min = Math.min(...c.T); c.max = Math.max(...c.T)
  b.temperature = c.mean
  c.habitability = habitability(b)
}

/**
 * First climate of a planet: finds the pattern of warm and cold bands, ice, ocean and humidity that belongs to its
 * current mean temperature. The mean itself is kept, so a planet put into a new place starts as it was and then changes.
 */
export function settleClimate(b: BodyData, flux: number, internal = 0) {
  const mean = b.climate?.mean ?? b.temperature, c = (b.climate = newClimate(mean))
  for (let k = 0; k < 60; k++) { stepClimate(b, 5e6, flux, 0, true, internal); const shift = mean - c.mean; for (let i = 0; i < BANDS; i++) c.T[i] = Math.max(2.7, c.T[i] + shift) }
  c.mean = b.temperature = mean; c.min = Math.min(...c.T); c.max = Math.max(...c.T); c.habitability = habitability(b)
}
const isNew = (c?: ClimateData) => !c || (c.flux === 0 && c.tau === 0 && c.vapour === 0)
export const climateIsNew = (b: BodyData) => isNew(b.climate)

/** 0..1 estimate for Earth-like life: temperature, liquid water, pressure, gravity. Not a prediction that life exists. */
export function habitability(b: BodyData): number {
  const c = b.climate; if (!c) return 0
  let warm = 0; for (let i = 0; i < BANDS; i++) warm += smoothstep(262, 283, c.T[i]) * smoothstep(338, 308, c.T[i]) / BANDS
  const P = (pressure(b) + c.vapour) / 1.013e5, g = (G * b.mass) / b.radius ** 2 / 9.81
  const press = smoothstep(0.006, 0.4, P) * smoothstep(90, 6, P), wet = smoothstep(0, 0.35, c.ocean), grav = smoothstep(0.1, 0.45, g) * smoothstep(3.2, 1.6, g), hot = smoothstep(250, 40, b.heat)
  return warm * press * wet * grav * hot
}
