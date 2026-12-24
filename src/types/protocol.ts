import type { Outcome } from '@/simulation/collision/outcome'
import type { Vec3 } from '@/utils/vec'
import type { BodyData, GroupData, GroupSpec, NewBody, SimSettings, SimState } from './body'

/** Values per body in the frame packet, 64-bit. */
export const STRIDE = 16
export const F = { id: 0, x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6, mass: 7, radius: 8, temperature: 9, heat: 10, luminosity: 11, angle: 12, parent: 13, accretion: 14, flux: 15 } as const
/** Values per trail sample: body, parent, position, parent position. */
export const TRAIL = 8

export type SimEvent =
  | { type: 'collision'; t: number; outcome: Outcome | 'swallow'; a: number; b: number; nameA: string; nameB: string; colorB: string; kindA: string; pos: Vec3; normal: Vec3; vel: Vec3; relVel: Vec3; speed: number; energy: number; angle: number; ra: number; rb: number; crater: number; fragments: number }
  | { type: 'disruption'; t: number; a: number; b: number; nameA: string; nameB: string; pos: Vec3; vel: Vec3; ra: number }
  | { type: 'supernova'; t: number; a: number; nameA: string; pos: Vec3; vel: Vec3; ra: number; energy: number; remnant: string }
  | { type: 'stage'; t: number; a: number; nameA: string; stage: string }
  | { type: 'explosion'; t: number; a: number; nameA: string; pos: Vec3; vel: Vec3; ra: number; energy: number }
  | { type: 'mergerWave'; t: number; a: number; pos: Vec3; energy: number }

export interface Stats { n: number; particles: number; physicsMs: number; steps: number; dt: number; limited: boolean; energy: number; drift: number; momentum: number; angular: number; mass: number; com: Vec3 }
export interface HistoryPoint { t: number; events: number }

/**
 * State of a reference body at the moment the user saw it. The simulation runs on while a click or a slider value travels to the
 * worker; positions and speeds that come with a `seen` are carried along with that body, so nothing is left behind.
 */
export interface Seen { id: number; pos: Vec3; vel: Vec3 }

export type Command =
  | { type: 'load'; state: SimState }
  | { type: 'frame'; dt: number; budget: number; focus: number; recycle: ArrayBuffer[] }
  | { type: 'step'; dt: number }
  | { type: 'add'; body: NewBody; id?: number; seen?: Seen }
  | { type: 'restore'; body: BodyData; seen?: Seen }
  | { type: 'remove'; id: number }
  | { type: 'patch'; id: number; patch: Partial<BodyData>; seen?: Seen }
  | { type: 'settings'; patch: Partial<SimSettings> }
  | { type: 'explode' | 'supernova' | 'circularise' | 'ringParticles'; id: number }
  | { type: 'heat'; id: number; amount: number }
  | { type: 'spawn'; spec: GroupSpec }
  | { type: 'clearParticles' }
  | { type: 'predict'; id: number; ghost?: NewBody; seen?: Seen }
  | { type: 'save' }
  | { type: 'rewindTo'; t: number }

/** Commands that expect an answer carry a sequence number. */
export type Request = Command & { seq?: number }

export interface FramePacket {
  type: 'frame'
  clock: number
  n: number
  bodies: Float64Array
  groups: { id: number; data: Float32Array; ref: Vec3 }[]
  trails: Float64Array
  meta: BodyData[]
  /** Groups that appeared since the last packet (static data only) and all living group ids. */
  newGroups: Pick<GroupData, 'id' | 'kind' | 'n' | 'look' | 'heat' | 'cool' | 'born'>[]
  groupIds: number[]
  events: SimEvent[]
  stats: Stats
  history: HistoryPoint[] | null
  /** Set when reverse play ran out of recorded past. */
  blocked: boolean
  epochId: number
}
export interface Prediction { id: number; parent: number; points: Float64Array; impact: number }
export type Reply = FramePacket | { type: 'reply'; seq: number; value: unknown }
