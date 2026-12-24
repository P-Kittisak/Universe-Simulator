import type { Vec3 } from '@/utils/vec'

export const KINDS = ['star', 'planet', 'moon', 'asteroid', 'comet', 'blackhole', 'galaxy', 'nebula'] as const
export type Kind = (typeof KINDS)[number]

export const MATERIALS = ['iron', 'silicate', 'water', 'hydrogen', 'helium'] as const
export type Material = (typeof MATERIALS)[number]
export type Composition = Record<Material, number>

export const GASES = ['N2', 'O2', 'Ar', 'CO2', 'CH4', 'H2O', 'H2', 'He', 'H2S'] as const
export type Gas = (typeof GASES)[number]

export const STAGES = ['protostar', 'mainSequence', 'subgiant', 'redGiant', 'supergiant', 'whiteDwarf', 'neutronStar'] as const
export type Stage = (typeof STAGES)[number]

export interface StarData {
  /** Mass at birth in kg. Decides the whole life of the star. */
  m0: number
  /** Age in seconds. */
  age: number
  stage: Stage
  /** Watts. */
  luminosity: number
  /** When false the user has overridden radius or temperature and the model leaves them alone. */
  auto: boolean
}

export const BANDS = 18
export interface ClimateData {
  /** Surface temperature per latitude band, south to north, K. */
  T: number[]
  /** Ice cover per band, 0..1. */
  ice: number[]
  /** Fraction of the surface covered by liquid or frozen ocean. */
  ocean: number
  /** Global means. */
  mean: number; min: number; max: number; albedo: number
  /** Absorbed sunlight averaged over the sphere, W/m2, and grey infrared optical depth. */
  flux: number; tau: number
  /** Water vapour at the surface, Pa. */
  vapour: number
  habitability: number
}

/** A crater or molten scar. Direction is in the body-fixed frame. */
export interface Impact { d: Vec3; /** angular radius, rad */ r: number; /** simulation time of the impact */ t: number; /** excess temperature, K */ heat: number }

export interface RingData { /** in body radii */ inner: number; outer: number; opacity: number; color: string; map?: string }

export interface Visual {
  seed: number
  color: string
  /** Name of a texture set in public/textures. Without one the surface is generated from the seed. */
  map?: string
  clouds?: number
  /** Elevation range of the generated or measured surface, m. */
  relief?: number
  /** Multiplier for lamps on the night side, 0..1. */
  city?: number
  trail?: string
  glow?: number
}

export interface BodyData {
  id: number
  name: string
  kind: Kind
  mass: number
  radius: number
  pos: Vec3
  vel: Vec3
  spin: { axis: Vec3; /** s; negative is retrograde; 0 is not rotating */ period: number; angle: number }
  /** Mean surface temperature (planets) or effective temperature (stars), K. */
  temperature: number
  /** Extra surface temperature left by impacts, K. */
  heat: number
  /** Bulk composition as mass fractions. */
  composition: Composition
  /** Atmosphere by gas, kg. */
  atmosphere: Partial<Record<Gas, number>>
  /** Bond albedo of the bare, ice-free surface. */
  albedo: number
  star?: StarData
  climate?: ClimateData
  ring?: RingData
  impacts: Impact[]
  visual: Visual
  /** Size of an extended mass distribution (galaxies), m. */
  soft?: number
  /** Gas reaching a compact object right now, 0..1. Brightness of the accretion disk. */
  accretion?: number
  /** Piece of a broken body: too weak to break again. */
  rubble?: boolean
  /** Growth of an expanding gas shell (nebula), m/s. */
  expand?: number
}

export type NewBody = Omit<BodyData, 'id'>

export type GroupKind = 'ring' | 'belt' | 'debris' | 'gas' | 'galaxy'
/** Massless tracer particles: they feel gravity but do not cause it. */
export interface GroupData {
  id: number
  kind: GroupKind
  /** Body the particles are drawn relative to; -1 for none. */
  anchor: number
  n: number
  /** Absolute xyz per particle, m. */
  pos: Float64Array
  vel: Float64Array
  /** Per particle: r, g, b, size in m. */
  look: Float32Array
  /** 1 alive, 0 gone. */
  alive: Uint8Array
  /** Mass each particle hands over when it lands, kg. */
  mass: number
  /** Start temperature and cooling time of hot debris. */
  heat: number
  cool: number
  /** Simulation time of birth. */
  born: number
}

export interface GroupSpec {
  kind: 'ring' | 'belt' | 'galaxy'
  /** Index into the scenario's body list, or a body id at run time. */
  anchor: number
  n: number
  inner: number
  outer: number
  /** Thickness or height relative to radius. */
  thickness: number
  axis?: Vec3
  colors: string[]
  size: number
  seed: number
  arms?: number
  /** Radial brightness profile taken from a ring texture. */
  gaps?: [number, number][]
}

export interface SimSettings {
  /** Multiplies G. */
  gravity: number
  /** Force falls with 1/r^p; 2 is Newton. */
  exponent: number
  integrator: 'leapfrog' | 'yoshida4'
  /** Accuracy: step = eta x shortest dynamical time. */
  eta: number
  /** Extra softening length, m. */
  softening: number
  collisions: boolean
  fragmentation: boolean
  tides: boolean
  climate: boolean
  /** Years of stellar ageing per simulated year. */
  stellarRate: number
  maxFragments: number
  debris: number
  /** Barnes-Hut opening angle and the body count at which the tree replaces the direct sum. */
  theta: number
  treeAbove: number
}

export const DEFAULT_SETTINGS: SimSettings = {
  gravity: 1, exponent: 2, integrator: 'yoshida4', eta: 0.02, softening: 0, collisions: true, fragmentation: true, tides: true, climate: true,
  stellarRate: 1, maxFragments: 14, debris: 1500, theta: 0.5, treeAbove: 300,
}

export interface CameraState { target: number; yaw: number; pitch: number; distance: number; /** offset from the target, m */ offset: Vec3 }

/** Everything needed to continue a simulation. Also the file format (see docs/STORAGE.md). */
export interface SimState {
  version: 1
  name: string
  /** Seconds since the start. */
  time: number
  /** Calendar date at time 0 (ms since 1970) or null when a calendar makes no sense. */
  epoch: number | null
  settings: SimSettings
  bodies: BodyData[]
  groups: GroupData[]
  /** Particle groups to generate on load. */
  spawn?: GroupSpec[]
  nextId: number
  /** Simulated seconds per real second. */
  speed: number
  camera?: CameraState
}
