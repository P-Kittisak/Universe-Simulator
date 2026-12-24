import { C, G, M_SUN, R_SUN } from '@/utils/constants'
export { schwarzschild } from '../orbital/orbits'
/** Innermost stable circular orbit of a hole that does not rotate. */
export const isco = (rs: number) => 3 * rs
/** Peak temperature of a thin accretion disk (Shakura-Sunyaev) for an accretion rate given as a share of the Eddington rate, K. */
export const diskTemperature = (mass: number, edd: number) => 6.3e7 * Math.max(edd, 1e-6) ** 0.25 * (mass / M_SUN) ** -0.25
/** Distance at which a hole tears a star or planet apart. */
export const tidalRadius = (radius: number, mass: number, hole: number) => radius * Math.cbrt(hole / mass)
/** Hawking temperature, K. Shown for interest; it is far below anything measurable. */
export const hawking = (mass: number) => 1.0545718e-34 * C ** 3 / (8 * Math.PI * G * mass * 1.380649e-23)
export const sunRadius = R_SUN
