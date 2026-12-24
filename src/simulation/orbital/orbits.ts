import { C, G } from '@/utils/constants'
import { clamp, cross, dot, len, mul, norm, sub, add, type Vec3 } from '@/utils/vec'

/** Keplerian elements; angles in radians, reference plane x-y (ecliptic). `a` is negative for hyperbolic orbits. */
export interface Elements { a: number; e: number; i: number; node: number; peri: number; /** true anomaly */ nu: number }
export interface OrbitInfo extends Elements { period: number; periapsis: number; apoapsis: number; energy: number; h: number }

export function stateToElements(pos: Vec3, vel: Vec3, mu: number): OrbitInfo {
  const r = len(pos), v2 = dot(vel, vel), h = cross(pos, vel), H = len(h), energy = v2 / 2 - mu / r, a = -mu / (2 * energy)
  const ev = sub(mul(cross(vel, h), 1 / mu), mul(pos, 1 / r)), e = len(ev), i = Math.acos(clamp(h[2] / (H || 1), -1, 1))
  const nd: Vec3 = [-h[1], h[0], 0], N = len(nd), flat = N < 1e-11 * H
  const nx: Vec3 = flat ? [1, 0, 0] : mul(nd, 1 / N), ny = cross(norm(h), nx), round = e < 1e-10
  const node = flat ? 0 : Math.atan2(nx[1], nx[0]), peri = round ? 0 : Math.atan2(dot(ev, ny), dot(ev, nx))
  const u = Math.atan2(dot(pos, ny), dot(pos, nx)), tau = 2 * Math.PI, w = (x: number) => ((x % tau) + tau) % tau
  return { a, e, i, node: w(node), peri: w(peri), nu: w(u - peri), period: e < 1 ? tau * Math.sqrt(a ** 3 / mu) : Infinity, periapsis: H ** 2 / mu / (1 + e), apoapsis: e < 1 ? a * (1 + e) : Infinity, energy, h: H }
}

/** Unit vectors of the orbit: P towards periapsis, Q 90 degrees ahead. */
export function orbitBasis(o: Elements): { P: Vec3; Q: Vec3 } {
  const [cO, sO, ci, si, cw, sw] = [Math.cos(o.node), Math.sin(o.node), Math.cos(o.i), Math.sin(o.i), Math.cos(o.peri), Math.sin(o.peri)]
  return { P: [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si], Q: [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si] }
}

export function elementsToState(o: Elements, mu: number): { pos: Vec3; vel: Vec3 } {
  const p = o.a * (1 - o.e * o.e), r = p / (1 + o.e * Math.cos(o.nu)), { P, Q } = orbitBasis(o), k = Math.sqrt(mu / p)
  return { pos: add(mul(P, r * Math.cos(o.nu)), mul(Q, r * Math.sin(o.nu))), vel: add(mul(P, -k * Math.sin(o.nu)), mul(Q, k * (o.e + Math.cos(o.nu)))) }
}

/** Solves Kepler's equation M = E - e sin E by Newton's method. */
export function eccentricAnomaly(M: number, e: number): number {
  const m = ((M % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI
  let E = e < 0.8 ? m : Math.PI * Math.sign(m || 1)
  for (let k = 0; k < 40; k++) { const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-14) break }
  return E
}
export const trueFromMean = (M: number, e: number) => { const E = eccentricAnomaly(M, e); return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)) }

export const circularSpeed = (mu: number, r: number) => Math.sqrt(mu / r)
export const escapeSpeed = (mass: number, r: number, g = 1) => Math.sqrt((2 * G * g * mass) / r)
export const surfaceGravity = (mass: number, r: number, g = 1) => (G * g * mass) / (r * r)
export const density = (mass: number, r: number) => mass / ((4 / 3) * Math.PI * r ** 3)
export const radiusFromDensity = (mass: number, rho: number) => Math.cbrt((3 * mass) / (4 * Math.PI * rho))
export const schwarzschild = (mass: number, g = 1) => (2 * G * g * mass) / (C * C)
/** Region where a body's own gravity wins over its parent's. */
export const hillRadius = (a: number, e: number, m: number, M: number) => a * (1 - Math.min(e, 0.99)) * Math.cbrt(m / (3 * M))
/** Distance at which tides pull a loose (fluid) or solid body apart. */
export const rocheLimit = (R: number, rhoM: number, rhom: number, fluid = true) => (fluid ? 2.44 : 1.26) * R * Math.cbrt(rhoM / rhom)
/** Speed for a circular orbit in the plane whose normal is `up`. */
export function circularVelocity(rel: Vec3, mu: number, up: Vec3 = [0, 0, 1]): Vec3 {
  let d = cross(up, rel); if (len(d) < 1e-9 * len(rel)) d = cross([0, 1, 0], rel)
  return mul(norm(d), circularSpeed(mu, len(rel)))
}
