import type { GroupSpec, NewBody } from '@/types/body'
import { deathAge, degenerate, lifetime, starState } from '@/simulation/stellar/evolution'
import { DAY, HOUR, M_EARTH, M_JUP, M_SUN, PC, R_EARTH, R_JUP, YEAR } from '@/utils/constants'
import { GAS, ICY, mk, mkHole, mkStar, tilted, withClimate } from './make'
import { MASSES } from './facts'
import { solarBody, type SolarName } from './solar'

export const CATEGORIES = ['star', 'planet', 'moon', 'small', 'exotic', 'galaxy'] as const
export type Category = (typeof CATEGORIES)[number]
export interface LibraryItem { id: string; name: string; category: Category; make: () => NewBody; /** particle cloud added together with the body */ cloud?: Omit<GroupSpec, 'anchor'> }

const seed = () => Math.floor(Math.random() * 1e6)
type World = { m: number; r: number; T: number; hours?: number; tilt?: number; color: string; albedo?: number; comp?: Partial<NewBody['composition']>; air?: NewBody['atmosphere']; s?: number; relief?: number; clouds?: number; heat?: number; ring?: NewBody['ring'] }
const rocky = (name: string, w: World) => withClimate(mk({ name, kind: 'planet', mass: w.m * M_EARTH, radius: w.r * R_EARTH, temperature: w.T, albedo: w.albedo ?? 0.2, heat: w.heat ?? 0, composition: { iron: 0.32, silicate: 0.68, ...w.comp }, atmosphere: w.air ?? {}, spin: { axis: tilted(w.tilt ?? 12, 40), period: (w.hours ?? 28) * HOUR, angle: 0 }, visual: { color: w.color, seed: w.s ?? seed(), relief: w.relief ?? 7000, clouds: w.clouds } }))
const giant = (name: string, mj: number, rj: number, T: number, color: string, s?: number, ice = false, ring?: NewBody['ring']) => mk({ name, kind: 'planet', mass: mj * M_JUP, radius: rj * R_JUP, temperature: T, albedo: 0.35, composition: ice ? ICY : GAS, spin: { axis: tilted(8), period: 11 * HOUR, angle: 0 }, visual: { color, seed: s ?? seed() }, ...(ring ? { ring } : {}) })
const AIR = { N2: 3.89e18, O2: 1.19e18, Ar: 6.6e16, CO2: 3.3e15 }

export const mkWhiteDwarf = (name: string, m: number, coolYears = 2e8): NewBody => { const s = degenerate(m * M_SUN, 'whiteDwarf', coolYears * YEAR), m0 = 2.2 * M_SUN; return { ...mkStar(name, 2.2, 1), mass: m * M_SUN, radius: s.R, temperature: s.T, star: { m0, age: deathAge(m0) + coolYears * YEAR, stage: 'whiteDwarf', luminosity: s.L, auto: true }, spin: { axis: [0, 0, 1], period: 3 * HOUR, angle: 0 } } }
export const mkNeutron = (name: string, m: number, period: number, ageYears = 1000): NewBody => { const s = degenerate(m * M_SUN, 'neutronStar', ageYears * YEAR), m0 = 12 * M_SUN; return { ...mkStar(name, 12, 1), mass: m * M_SUN, radius: s.R, temperature: s.T, star: { m0, age: deathAge(m0) + ageYears * YEAR, stage: 'neutronStar', luminosity: s.L, auto: true }, spin: { axis: tilted(18), period, angle: 0 } } }
/** Star at a share of its main sequence life; above 1 it is a giant. */
const at = (name: string, m: number, u: number, s = 1) => mkStar(name, m, (lifetime(m) / YEAR) * u, s)
const protostar = () => { const b = mkStar('Protostar', 1, 2e6, 9), s = starState(M_SUN, 2e6 * YEAR); b.radius = s.R; return b }

export const mkGalaxy = (name: string, suns: number, kpc: number, tilt = 25, towards = 0, soft = 0.28): NewBody => mk({ name, kind: 'galaxy', mass: suns * M_SUN, radius: kpc * 1e3 * PC, soft: soft * kpc * 1e3 * PC, temperature: 0, composition: { hydrogen: 0.74, helium: 0.26 }, spin: { axis: tilted(tilt, towards), period: 0, angle: 0 }, visual: { color: '#cfdcff', seed: seed() } })
export const cloudFor = (b: NewBody, n: number, arms: number, colors = ['#ffd9a0', '#ffe9c8', '#dfe6ff', '#9db8ff', '#7f9dff']): Omit<GroupSpec, 'anchor'> => ({ kind: 'galaxy', n, inner: b.radius * 0.004, outer: b.radius, thickness: 0.035, colors, size: b.radius * 0.0125, seed: b.visual.seed, arms })

const items: LibraryItem[] = []
const put = (category: Category, id: string, make: () => NewBody, cloud?: LibraryItem['cloud']) => items.push({ id, name: make().name, category, make, cloud })
const real = (category: Category, ...names: SolarName[]) => names.forEach(n => put(category, n.toLowerCase(), () => solarBody(n)))

real('star', 'Sun')
put('star', 'protostar', protostar); put('star', 'red-dwarf', () => mkStar('Red dwarf', 0.2, 5e9, 2)); put('star', 'orange-dwarf', () => mkStar('Orange dwarf', 0.7, 6e9, 3))
put('star', 'main-sequence', () => mkStar('Main sequence star', 1.3, 2e9, 4)); put('star', 'red-giant', () => at('Red giant', 1, 1.122, 5)); put('star', 'blue-giant', () => at('Blue giant', 18, 0.4, 6)); put('star', 'red-supergiant', () => at('Red supergiant', 15, 1.1, 7))
put('star', 'proxima', () => mkStar('Proxima Centauri', 0.122, 4.85e9, 8)); put('star', 'sirius-a', () => mkStar('Sirius A', 2.06, 2.4e8, 9)); put('star', 'vega', () => mkStar('Vega', 2.13, 4.5e8, 10)); put('star', 'rigel', () => at('Rigel', 21, 1.025, 11)); put('star', 'betelgeuse', () => at('Betelgeuse', 17, 1.115, 12)); put('star', 'r136a1', () => mkStar('R136a1', 200, 1e6, 13))
put('star', 'white-dwarf', () => mkWhiteDwarf('White dwarf', 0.6)); put('star', 'sirius-b', () => mkWhiteDwarf('Sirius B', 1.018, 1.2e8))

real('planet', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Haumea', 'Makemake', 'Eris')
put('planet', 'terrestrial', () => rocky('Terrestrial planet', { m: 0.8, r: 0.94, T: 260, color: '#a8907a', air: { N2: 1e18, CO2: 2e17 }, comp: { water: 1e-5 } }))
put('planet', 'habitable', () => rocky('Habitable planet', { m: 1.1, r: 1.03, T: 288, color: '#4f8a5b', air: AIR, comp: { water: 0.00022 }, clouds: 1, tilt: 20, albedo: 0.17 }))
put('planet', 'ocean', () => rocky('Ocean planet', { m: 1.6, r: 1.25, T: 292, color: '#2f6fb0', air: AIR, comp: { water: 0.02 }, clouds: 1, albedo: 0.15 }))
put('planet', 'desert', () => rocky('Desert planet', { m: 0.7, r: 0.9, T: 310, color: '#d2a064', air: { N2: 1.5e18, CO2: 1e17 }, albedo: 0.3 }))
put('planet', 'frozen', () => rocky('Frozen planet', { m: 0.6, r: 0.9, T: 160, color: '#cfe0ec', air: { N2: 4e17 }, comp: { water: 0.01 }, albedo: 0.45 }))
put('planet', 'lava', () => rocky('Lava planet', { m: 1.4, r: 1.1, T: 1900, color: '#5a3a30', albedo: 0.1, heat: 600 }))
put('planet', 'gas-giant', () => giant('Gas giant', 1.2, 1.05, 150, '#c89f78')); put('planet', 'ringed-giant', () => giant('Ringed giant', 0.5, 0.95, 120, '#d9c08c', undefined, false, { inner: 1.3, outer: 2.6, opacity: 0.85, color: '#d9c7a4' })); put('planet', 'ice-giant', () => giant('Ice giant', 0.05, 0.36, 65, '#6fb4d8', undefined, true)); put('planet', 'hot-jupiter', () => giant('Hot Jupiter', 0.9, 1.35, 1500, '#6d4a42'))
put('planet', 'peg51b', () => giant('51 Pegasi b', 0.46, 1.3, 1284, '#d98a3a', 51)); put('planet', 'hd189733b', () => giant('HD 189733 b', 1.13, 1.13, 1200, '#2f5fc4', 189)); put('planet', 'corot7b', () => rocky('CoRoT-7b', { m: 6.06, r: 1.53, T: 1900, color: '#6a3f2c', s: 7, heat: 300 })); put('planet', 'cnc55e', () => rocky('55 Cancri e', { m: 7.99, r: 1.88, T: 2350, color: '#4d3028', s: 55, heat: 500 }))
put('planet', 'kepler62f', () => rocky('Kepler-62f', { m: 2.8, r: 1.41, T: 284, color: '#7d9a6a', s: 62, air: { N2: 8e18, CO2: 4e18 }, comp: { water: 0.0004 }, clouds: 1 })); put('planet', 'trappist1e', () => rocky('TRAPPIST-1e', { m: 0.692, r: 0.92, T: 251, color: '#8a9a78', s: 11, hours: 146.4, air: AIR, comp: { water: 0.0003 }, clouds: 1 })); put('planet', 'proximab', () => rocky('Proxima b', { m: 1.07, r: 1.03, T: 234, color: '#a07a5e', s: 23, hours: 268, air: { N2: 3e18, CO2: 1e16 }, comp: { water: 0.0001 } }))

real('moon', 'Moon', 'Phobos', 'Deimos', 'Io', 'Europa', 'Ganymede', 'Callisto', 'Mimas', 'Enceladus', 'Tethys', 'Dione', 'Rhea', 'Titan', 'Iapetus', 'Miranda', 'Ariel', 'Umbriel', 'Titania', 'Oberon', 'Triton', 'Charon')
put('moon', 'rocky-moon', () => mk({ name: 'Rocky moon', kind: 'moon', mass: 5e22, radius: 1.5e6, temperature: 220, albedo: 0.15, visual: { color: '#9b948c', seed: seed(), relief: 6000 }, spin: { axis: tilted(3), period: 20 * DAY, angle: 0 } })); put('moon', 'icy-moon', () => mk({ name: 'Icy moon', kind: 'moon', mass: 3e22, radius: 1.5e6, temperature: 100, albedo: 0.6, composition: { silicate: 0.5, water: 0.5 }, visual: { color: '#d4dde4', seed: seed(), relief: 3000 }, spin: { axis: tilted(3), period: 10 * DAY, angle: 0 } }))

const rock = (name: string, r: number, rho = 2600, color = '#7f766c') => () => mk({ name, kind: 'asteroid', mass: rho * (4 / 3) * Math.PI * r ** 3, radius: r, temperature: 200, albedo: 0.12, spin: { axis: tilted(50, 80), period: 9 * HOUR, angle: 0 }, visual: { color, seed: seed(), relief: r * 0.25 } })
real('small', 'Ceres', 'Vesta', 'Halley')
put('small', 'comet', () => mk({ name: 'Comet', kind: 'comet', mass: 5e13, radius: 3e3, temperature: 150, albedo: 0.04, composition: { silicate: 0.4, water: 0.6 }, visual: { color: '#a8d4e6', seed: seed(), relief: 600 } }))
put('small', 'asteroid', rock('Asteroid', 5e4)); put('small', 'metal-asteroid', rock('Metal asteroid', 1.1e5, 4000, '#8f8a86')); put('small', 'chicxulub', rock('Chicxulub impactor', 6e3)); put('small', 'apophis', rock('Apophis', 170, 2700, '#8b7b68')); put('small', 'meteor', rock('Meteor', 10, 3300, '#6b625a'))

put('exotic', 'black-hole', () => mkHole('Black hole', 10)); put('exotic', 'cygnus-x1', () => mkHole('Cygnus X-1', 21.2)); put('exotic', 'intermediate-hole', () => mkHole('Intermediate black hole', 1e4)); put('exotic', 'sgr-a', () => mkHole('Sagittarius A*', 4.3e6)); put('exotic', 'm87', () => mkHole('M87*', 6.5e9))
put('exotic', 'neutron-star', () => mkNeutron('Neutron star', 1.4, 40, 1e6)); put('exotic', 'pulsar', () => mkNeutron('Pulsar', 1.4, 1.2)); put('exotic', 'crab', () => mkNeutron('Crab Pulsar', 1.4, 0.0334, 970))
put('exotic', 'nebula', () => mk({ name: 'Nebula', kind: 'nebula', mass: 0, radius: 2e16, temperature: 1e4, composition: { hydrogen: 0.74, helium: 0.26 }, visual: { color: '#d8587a', seed: seed(), glow: 1 } })); put('exotic', 'planetary-nebula', () => mk({ name: 'Planetary nebula', kind: 'nebula', mass: 0, radius: 3e15, temperature: 1e4, expand: 2e4, composition: { hydrogen: 0.74, helium: 0.26 }, visual: { color: '#46cfae', seed: seed(), glow: 1 } }))

const gal = (id: string, name: string, suns: number, kpc: number, n: number, arms: number, colors?: string[]) => { const b = () => mkGalaxy(name, suns, kpc); put('galaxy', id, b, cloudFor(b(), n, arms, colors)) }
gal('milky-way', 'Milky Way', 1.1e12, 16, 14000, 4); gal('andromeda', 'Andromeda', 1.4e12, 22, 16000, 2); gal('spiral', 'Spiral galaxy', 6e11, 12, 10000, 2); gal('dwarf-galaxy', 'Dwarf galaxy', 3e10, 4, 3500, 1, ['#cfe0ff', '#9db8ff', '#ff9fb8']); gal('elliptical', 'Elliptical galaxy', 2e12, 18, 10000, 9, ['#ffd2a0', '#ffe3bd', '#fff0d8'])

export const LIBRARY = items
export const libraryItem = (id: string) => items.find(i => i.id === id)
void MASSES
