import type { BodyData, Composition, Kind, NewBody, Visual } from '@/types/body'
import { schwarzschild } from '@/simulation/orbital/orbits'
import { starState } from '@/simulation/stellar/evolution'
import { newClimate } from '@/simulation/climate/climate'
import { M_SUN, R_SUN, OBLIQUITY, YEAR } from '@/utils/constants'
import { cross, dot, norm, type Vec3 } from '@/utils/vec'

export const comp = (c: Partial<Composition>): Composition => ({ iron: 0, silicate: 0, water: 0, hydrogen: 0, helium: 0, ...c })
export const ROCK = comp({ iron: 0.32, silicate: 0.68 })
export const GAS = comp({ iron: 0.02, silicate: 0.04, water: 0.04, hydrogen: 0.68, helium: 0.22 })
export const ICY = comp({ iron: 0.08, silicate: 0.27, water: 0.5, hydrogen: 0.11, helium: 0.04 })
export const STAR = comp({ hydrogen: 0.74, helium: 0.26 })

type Part = Partial<Omit<BodyData, 'visual' | 'composition' | 'id'>> & { name: string; kind: Kind; mass: number; visual?: Partial<Visual>; composition?: Partial<Composition> }

export function mk(p: Part): NewBody {
  const { visual, composition, ...rest } = p
  return {
    radius: 1, pos: [0, 0, 0], vel: [0, 0, 0], spin: { axis: [0, 0, 1], period: 86400, angle: 0 }, temperature: 250, heat: 0, atmosphere: {}, albedo: 0.2, impacts: [], ...rest,
    composition: composition ? comp(composition) : { ...ROCK }, visual: { seed: 1, color: '#9a8f86', ...visual },
  }
}

/** Star of m0 solar masses at the given age (years); size, colour and brightness come from the evolution model. */
export function mkStar(name: string, m0: number, ageYears: number, seed = 1, extra: Partial<NewBody> = {}): NewBody {
  const age = ageYears * YEAR, s = starState(m0 * M_SUN, age)
  return mk({ name, kind: 'star', mass: s.mass, radius: s.R, temperature: s.T, composition: STAR, star: { m0: m0 * M_SUN, age, stage: s.stage, luminosity: s.L, auto: true }, spin: { axis: [0, 0, 1], period: 25 * 86400 * Math.max(1, (s.R / R_SUN) ** 2 / (s.mass / M_SUN)), angle: 0 }, visual: { seed, color: '#fff2d8' }, ...extra })
}
export const mkHole = (name: string, suns: number): NewBody => mk({ name, kind: 'blackhole', mass: suns * M_SUN, radius: schwarzschild(suns * M_SUN), temperature: 0, composition: {}, albedo: 0, visual: { color: '#ffb066', seed: 3 }, accretion: 0.25, spin: { axis: norm([0.12, 0.2, 1]), period: 0, angle: 0 } })

export function withClimate(b: NewBody): NewBody { b.climate = newClimate(b.temperature); return b }

/** Pole given as right ascension and declination (degrees, J2000) in ecliptic coordinates. */
export function pole(ra: number, dec: number): Vec3 {
  const a = (ra * Math.PI) / 180, d = (dec * Math.PI) / 180, x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a), z = Math.sin(d), c = Math.cos(OBLIQUITY), s = Math.sin(OBLIQUITY)
  return [x, y * c + z * s, -y * s + z * c]
}

/** Body-fixed frame at spin angle 0: X is the prime meridian before rotation, Z the north pole. */
export function frame(axis: Vec3): { X: Vec3; Y: Vec3 } {
  // Shortest rotation that carries the z axis to `axis`, applied to x and y.
  const [x, y, z] = axis
  if (z < -0.999999) return { X: [1, 0, 0], Y: [0, -1, 0] }
  const k = 1 / (1 + z)
  return { X: [1 - x * x * k, -x * y * k, -x], Y: [-x * y * k, 1 - y * y * k, -y] }
}
/** Spin angle that turns longitude `lon` (radians) towards direction `dir`. */
export function facing(axis: Vec3, dir: Vec3, lon = 0): number { const { X, Y } = frame(axis); return Math.atan2(dot(dir, Y), dot(dir, X)) - lon }
/** Direction in the body-fixed frame. */
export function toBodyFrame(b: Pick<BodyData, 'spin'>, dir: Vec3): Vec3 {
  const { X, Y } = frame(b.spin.axis), c = Math.cos(b.spin.angle), s = Math.sin(b.spin.angle), x = dot(dir, X), y = dot(dir, Y)
  return norm([x * c + y * s, -x * s + y * c, dot(dir, b.spin.axis)])
}
/** Axis with the given tilt (degrees) from the normal of an orbit. */
export const tilted = (deg: number, towards = 0): Vec3 => { const t = (deg * Math.PI) / 180, a = (towards * Math.PI) / 180; return [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)] }
export const orbitNormal = (r: Vec3, v: Vec3) => norm(cross(r, v))
