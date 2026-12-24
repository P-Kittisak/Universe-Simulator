import type { Gas, NewBody, Visual } from '@/types/body'
import { DAY, HOUR, M_SUN, YEAR } from '@/utils/constants'
import { MASSES } from './facts'
import { GAS, ICY, mk, mkStar, pole, tilted, withClimate } from './make'

type Moon = { r: number; T: number; days: number; map: string; ice?: number; albedo?: number; color?: string }
/** Mean radii (km), IAU poles, rotation periods and atmospheres: NASA planetary fact sheets and IAU WGCCRE 2015. */
const SAT: Partial<Record<keyof typeof MASSES, Moon>> = {
  Phobos: { r: 11.27, T: 233, days: 0.31891, map: 'phobos', albedo: 0.07 }, Deimos: { r: 6.2, T: 233, days: 1.26244, map: 'deimos', albedo: 0.07 },
  Io: { r: 1821.6, T: 110, days: 1.769138, map: 'io', albedo: 0.6, color: '#e2cf72' }, Europa: { r: 1560.8, T: 102, days: 3.551181, map: 'europa', ice: 0.08, albedo: 0.67, color: '#d9cdb8' },
  Ganymede: { r: 2634.1, T: 110, days: 7.154553, map: 'ganymede', ice: 0.45, albedo: 0.43, color: '#a99b8a' }, Callisto: { r: 2410.3, T: 134, days: 16.689017, map: 'callisto', ice: 0.45, albedo: 0.17, color: '#7d7164' },
  Mimas: { r: 198.2, T: 64, days: 0.942422, map: 'mimas', ice: 0.8, albedo: 0.96 }, Enceladus: { r: 252.1, T: 75, days: 1.370218, map: 'enceladus', ice: 0.4, albedo: 0.99, color: '#e9eff5' },
  Tethys: { r: 531.1, T: 86, days: 1.887802, map: 'tethys', ice: 0.95, albedo: 0.8 }, Dione: { r: 561.4, T: 87, days: 2.736915, map: 'dione', ice: 0.54, albedo: 0.7 },
  Rhea: { r: 763.8, T: 76, days: 4.518212, map: 'rhea', ice: 0.75, albedo: 0.6 }, Titan: { r: 2574.7, T: 94, days: 15.945421, map: 'titan', ice: 0.4, albedo: 0.22, color: '#d9a441' },
  Iapetus: { r: 734.5, T: 110, days: 79.3215, map: 'iapetus', ice: 0.8, albedo: 0.25 },
  Miranda: { r: 235.8, T: 60, days: 1.413479, map: 'miranda', ice: 0.6, albedo: 0.32 }, Ariel: { r: 578.9, T: 60, days: 2.520379, map: 'ariel', ice: 0.5, albedo: 0.39 }, Umbriel: { r: 584.7, T: 75, days: 4.144177, map: 'umbriel', ice: 0.5, albedo: 0.21 },
  Titania: { r: 788.4, T: 70, days: 8.705872, map: 'titania', ice: 0.5, albedo: 0.27 }, Oberon: { r: 761.4, T: 75, days: 13.463234, map: 'oberon', ice: 0.5, albedo: 0.23 },
  Triton: { r: 1353.4, T: 38, days: -5.876854, map: 'triton', ice: 0.35, albedo: 0.76, color: '#d8c8bd' }, Charon: { r: 606, T: 53, days: 6.387221, map: 'charon', ice: 0.5, albedo: 0.35, color: '#a39a92' },
}
const POLE: Record<string, [number, number]> = { Sun: [286.13, 63.87], Mercury: [281.01, 61.414], Venus: [272.76, 67.16], Earth: [0, 90], Moon: [269.99, 66.54], Mars: [317.269, 54.432], Jupiter: [268.057, 64.495], Saturn: [40.589, 83.537], Uranus: [257.311, -15.175], Neptune: [299.36, 43.46], Pluto: [132.993, -6.163] }
export const MOON_OF: Partial<Record<keyof typeof MASSES, keyof typeof MASSES>> = { Moon: 'Earth', Phobos: 'Mars', Deimos: 'Mars', Io: 'Jupiter', Europa: 'Jupiter', Ganymede: 'Jupiter', Callisto: 'Jupiter', Mimas: 'Saturn', Enceladus: 'Saturn', Tethys: 'Saturn', Dione: 'Saturn', Rhea: 'Saturn', Titan: 'Saturn', Iapetus: 'Saturn', Miranda: 'Uranus', Ariel: 'Uranus', Umbriel: 'Uranus', Titania: 'Uranus', Oberon: 'Uranus', Triton: 'Neptune', Charon: 'Pluto' }
export type SolarName = keyof typeof MASSES

const planet = (name: SolarName, km: number, T: number, hours: number, albedo: number, o: { comp?: NewBody['composition']; air?: Partial<Record<Gas, number>>; visual: Partial<Visual>; ring?: NewBody['ring'] }): NewBody =>
  mk({ name, kind: 'planet', mass: MASSES[name], radius: km * 1e3, temperature: T, albedo, spin: { axis: POLE[name] ? pole(...POLE[name]) : tilted(3), period: hours * HOUR, angle: 0 }, composition: o.comp, atmosphere: o.air ?? {}, visual: o.visual, ...(o.ring ? { ring: o.ring } : {}) })
const dwarf = (name: SolarName, km: number, T: number, hours: number, albedo: number, water: number, color: string, kind: 'planet' | 'asteroid' = 'planet') =>
  mk({ name, kind, mass: MASSES[name], radius: km * 1e3, temperature: T, albedo, spin: { axis: name === 'Pluto' ? pole(...POLE.Pluto) : tilted(4), period: hours * HOUR, angle: 0 }, composition: { iron: 0.15, silicate: 0.85 - water, water }, visual: { map: name.toLowerCase(), color, relief: 4000, seed: 5 } })

/** A Solar System body at rest at the origin. Positions come from the ephemeris (scenarios) or from the user. */
export function solarBody(name: SolarName): NewBody {
  switch (name) {
    case 'Sun': { const s = mkStar('Sun', MASSES.Sun / M_SUN, 4.57e9); s.spin = { axis: pole(...POLE.Sun), period: 25.38 * DAY, angle: 0 }; s.visual.color = '#ffd9a0'; return s }
    case 'Mercury': return withClimate(planet(name, 2439.4, 440, 1407.6, 0.09, { comp: { iron: 0.7, silicate: 0.3, water: 0, hydrogen: 0, helium: 0 }, visual: { map: 'mercury', color: '#9c8b7a', relief: 4500 } }))
    case 'Venus': return withClimate(planet(name, 6051.8, 737, -5832.5, 0.15, { air: { CO2: 4.65e20, N2: 1.1e19 }, visual: { map: 'venus', color: '#e3c58c', relief: 6000 } }))
    case 'Earth': return withClimate(planet(name, 6371, 288, 23.9344696, 0.17, { comp: { iron: 0.32, silicate: 0.679761, water: 0.000239, hydrogen: 0, helium: 0 }, air: { N2: 3.89e18, O2: 1.19e18, Ar: 6.6e16, CO2: 3.3e15, CH4: 5.2e12 }, visual: { map: 'earth', color: '#4d7fc0', clouds: 1, city: 1, relief: 9000 } }))
    case 'Moon': return mk({ name, kind: 'moon', mass: MASSES.Moon, radius: 1.7374e6, temperature: 250, albedo: 0.11, spin: { axis: pole(...POLE.Moon), period: 27.321661 * DAY, angle: 0 }, composition: { iron: 0.03, silicate: 0.97 }, visual: { map: 'moon', color: '#a7a39c', relief: 9000 } })
    case 'Mars': return withClimate(planet(name, 3389.5, 210, 24.6229, 0.23, { comp: { iron: 0.25, silicate: 0.749994, water: 6e-6, hydrogen: 0, helium: 0 }, air: { CO2: 2.4e16, N2: 4.5e14, Ar: 4.8e14 }, visual: { map: 'mars', color: '#c1693f', relief: 21000 } }))
    case 'Jupiter': return planet(name, 69911, 165, 9.925, 0.5, { comp: GAS, visual: { map: 'jupiter', color: '#c9a27c' }, ring: { inner: 1.72, outer: 1.81, opacity: 0.06, color: '#a08a70' } })
    case 'Saturn': return planet(name, 58232, 134, 10.656, 0.34, { comp: GAS, visual: { map: 'saturn', color: '#e0c58f' }, ring: { inner: 1.239, outer: 2.349, opacity: 1, color: '#e6d5b0', map: 'saturn_ring' } })
    case 'Uranus': return planet(name, 25362, 76, -17.24, 0.3, { comp: ICY, visual: { map: 'uranus', color: '#a6dde4' }, ring: { inner: 1.64, outer: 2.02, opacity: 0.1, color: '#8a93a0' } })
    case 'Neptune': return planet(name, 24622, 72, 16.11, 0.29, { comp: ICY, visual: { map: 'neptune', color: '#4a74d8' }, ring: { inner: 2.15, outer: 2.56, opacity: 0.05, color: '#8a93a0' } })
    case 'Pluto': return dwarf(name, 1188.3, 44, -153.2935, 0.52, 0.3, '#c9ad92')
    case 'Ceres': return dwarf(name, 469.7, 168, 9.074, 0.09, 0.25, '#8d8a86', 'asteroid')
    case 'Vesta': return dwarf(name, 262.7, 170, 5.342, 0.42, 0, '#a39d93', 'asteroid')
    case 'Haumea': return dwarf(name, 780, 50, 3.9155, 0.66, 0.2, '#cfcac4')
    case 'Makemake': return dwarf(name, 715, 40, 22.83, 0.8, 0.3, '#c98f6b')
    case 'Eris': return dwarf(name, 1163, 42, 378.9, 0.96, 0.2, '#d9d6d1')
    case 'Halley': return mk({ name: 'Halley', kind: 'comet', mass: MASSES.Halley, radius: 5.5e3, temperature: 170, albedo: 0.04, spin: { axis: tilted(20), period: 52.8 * HOUR, angle: 0 }, composition: { silicate: 0.35, water: 0.65 }, visual: { color: '#9fc7d8', seed: 77, relief: 900 } })
  }
  const s = SAT[name]!, p = POLE[MOON_OF[name]!] ?? [0, 90]
  return mk({ name, kind: 'moon', mass: MASSES[name], radius: s.r * 1e3, temperature: s.T, albedo: s.albedo ?? 0.3, spin: { axis: pole(...p), period: s.days * DAY, angle: 0 }, composition: { iron: 0.2 * (1 - (s.ice ?? 0)), silicate: 0.8 * (1 - (s.ice ?? 0)), water: s.ice ?? 0 }, atmosphere: name === 'Titan' ? { N2: 8.6e18, CH4: 4.4e17 } : {}, visual: { map: s.map, color: s.color ?? '#b8b4ae', relief: s.r < 50 ? 2000 : 3500, seed: 9 } })
}
export const HALLEY_PERIOD = 75.3 * YEAR
