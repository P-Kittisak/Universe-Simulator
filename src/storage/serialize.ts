import { BANDS, DEFAULT_SETTINGS, GASES, KINDS, MATERIALS, STAGES, type BodyData, type GroupData, type SimState } from '@/types/body'

export const FORMAT = 'universe-simulator'
type Json = Record<string, any>

const pack = (a: Float64Array | Float32Array | Uint8Array): string => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
const unpack = (s: string): ArrayBuffer => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer }

/** Plain JSON of a simulation. Particle arrays become base64; positions are stored in 32 bit relative to the first particle's group centre. */
export function toJson(s: SimState): Json {
  const groups = s.groups.map(g => { const c = [0, 0, 0], n = g.n; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += g.pos[i * 3 + k] / n; const p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = g.pos[i] - c[i % 3]; return { ...g, centre: c, pos: pack(p), vel: pack(Float32Array.from(g.vel)), look: pack(g.look), alive: pack(g.alive) } })
  return { format: FORMAT, ...s, groups }
}
export const exportText = (s: SimState) => JSON.stringify(toJson(s), null, 1)

class Bad extends Error {}
const fail = (m: string): never => { throw new Bad(m) }
const num = (v: unknown, name: string, lo = -Infinity, hi = Infinity): number => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : fail(name))
const opt = (v: unknown, d: number, lo = -Infinity, hi = Infinity): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const vec = (v: unknown, name: string): [number, number, number] => (Array.isArray(v) && v.length === 3 ? [num(v[0], name), num(v[1], name), num(v[2], name)] : fail(name))
const text = (v: unknown, d: string, max = 80) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : d)
const colour = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d)

function readBody(b: Json, k: number): BodyData {
  const at = `bodies[${k}]`, kind = KINDS.includes(b.kind) ? b.kind : fail(`${at}.kind`), axis = Array.isArray(b.spin?.axis) ? vec(b.spin.axis, `${at}.spin`) : ([0, 0, 1] as [number, number, number]), q = Math.hypot(...axis) || 1, l = Math.abs(q - 1) < 1e-12 ? 1 : q
  const o: BodyData = {
    id: num(b.id, `${at}.id`, 0), name: text(b.name, 'Object'), kind, mass: num(b.mass, `${at}.mass`, 0, 1e48), radius: num(b.radius, `${at}.radius`, 1e-3, 1e24), pos: vec(b.pos, `${at}.pos`), vel: vec(b.vel, `${at}.vel`),
    spin: { axis: [axis[0] / l, axis[1] / l, axis[2] / l], period: opt(b.spin?.period, 0), angle: opt(b.spin?.angle, 0) }, temperature: opt(b.temperature, 250, 0, 1e12), heat: opt(b.heat, 0, 0, 1e4), composition: Object.fromEntries(MATERIALS.map(m => [m, opt(b.composition?.[m], 0, 0, 1)])) as BodyData['composition'],
    atmosphere: Object.fromEntries(GASES.filter(g => opt(b.atmosphere?.[g], 0) > 0).map(g => [g, opt(b.atmosphere[g], 0, 0, 1e30)])), albedo: opt(b.albedo, 0.2, 0, 1),
    impacts: (Array.isArray(b.impacts) ? b.impacts : []).slice(0, 16).map((i: Json) => ({ d: vec(i.d, `${at}.impacts`), r: opt(i.r, 0.01, 0, 3), t: opt(i.t, 0), heat: opt(i.heat, 0) })),
    visual: { seed: opt(b.visual?.seed, 1), color: colour(b.visual?.color, '#9a8f86') },
  }
  const v = b.visual ?? {}; for (const p of ['clouds', 'relief', 'city', 'glow'] as const) if (typeof v[p] === 'number') o.visual[p] = opt(v[p], 0, 0, 1e9); if (typeof v.map === 'string' && /^[a-z_0-9]{2,30}$/.test(v.map)) o.visual.map = v.map; if (v.trail) o.visual.trail = colour(v.trail, '#8899aa')
  if (b.star) o.star = { m0: num(b.star.m0, `${at}.star.m0`, 1e26), age: opt(b.star.age, 0, 0), stage: STAGES.includes(b.star.stage) ? b.star.stage : 'mainSequence', luminosity: opt(b.star.luminosity, 0, 0), auto: b.star.auto !== false }
  if (kind === 'star' && !o.star) fail(`${at}.star`)
  const c = b.climate; if (c && Array.isArray(c.T) && c.T.length === BANDS && Array.isArray(c.ice) && c.ice.length === BANDS) o.climate = { ...Object.fromEntries(['ocean', 'mean', 'min', 'max', 'albedo', 'flux', 'tau', 'vapour', 'habitability'].map(k => [k, opt(c[k], 0)])), T: c.T.map((x: unknown) => opt(x, 200, 2, 1e4)), ice: c.ice.map((x: unknown) => opt(x, 0, 0, 1)) } as BodyData['climate']
  if (b.ring) o.ring = { inner: opt(b.ring.inner, 1.3, 1.01, 1e3), outer: opt(b.ring.outer, 2.2, 1.02, 1e3), opacity: opt(b.ring.opacity, 0.7, 0, 1), color: colour(b.ring.color, '#cdbd9c'), ...(b.ring.map === 'saturn' || typeof b.ring.map === 'string' ? { map: String(b.ring.map).slice(0, 30) } : {}) }
  for (const p of ['soft', 'accretion', 'expand'] as const) if (typeof b[p] === 'number' && Number.isFinite(b[p])) o[p] = b[p]; if (b.rubble) o.rubble = true
  return o
}
function readGroup(g: Json, k: number): GroupData {
  const n = num(g.n, `groups[${k}].n`, 0, 2e5), p = new Float32Array(unpack(g.pos)), v = new Float32Array(unpack(g.vel)), look = new Float32Array(unpack(g.look)), alive = new Uint8Array(unpack(g.alive)), c = vec(g.centre, `groups[${k}].centre`)
  if (p.length !== n * 3 || v.length !== n * 3 || look.length !== n * 4 || alive.length !== n || !['ring', 'belt', 'debris', 'gas', 'galaxy'].includes(g.kind)) fail(`groups[${k}]`)
  const pos = new Float64Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = p[i] + c[i % 3]
  return { id: num(g.id, `groups[${k}].id`), kind: g.kind, anchor: opt(g.anchor, -1), n, pos, vel: Float64Array.from(v), look, alive, mass: opt(g.mass, 0, 0), heat: opt(g.heat, 0), cool: opt(g.cool, 1, 1e-6), born: opt(g.born, 0) }
}
/** Checks foreign data field by field. Throws with the name of the first wrong field. */
export function fromJson(j: unknown): SimState {
  if (!j || typeof j !== 'object') fail('JSON'); const s = j as Json; if (s.format !== FORMAT) fail('format'); if (s.version !== 1) fail(`version ${s.version}`); if (!Array.isArray(s.bodies) || s.bodies.length > 5000) fail('bodies')
  const bodies = s.bodies.map(readBody), ids = new Set(bodies.map((b: BodyData) => b.id)); if (ids.size !== bodies.length) fail('bodies.id')
  const D = DEFAULT_SETTINGS as unknown as Json, q = s.settings ?? {}, settings = Object.fromEntries(Object.keys(D).map(k => [k, typeof q[k] === typeof D[k] && (typeof q[k] !== 'number' || Number.isFinite(q[k])) ? q[k] : D[k]])) as unknown as SimState['settings']; if (!['leapfrog', 'yoshida4'].includes(settings.integrator)) settings.integrator = 'yoshida4'
  settings.eta = Math.min(0.2, Math.max(0.001, settings.eta)); settings.debris = Math.min(2e4, Math.max(0, settings.debris)); settings.maxFragments = Math.min(60, Math.max(0, settings.maxFragments))
  const groups = (Array.isArray(s.groups) ? s.groups : []).slice(0, 200).map(readGroup), c = s.camera
  return { version: 1, name: text(s.name, 'Simulation'), time: opt(s.time, 0), epoch: typeof s.epoch === 'number' && Number.isFinite(s.epoch) ? s.epoch : null, settings, bodies, groups, nextId: Math.max(opt(s.nextId, 1), 1, ...bodies.map((b: BodyData) => b.id + 1), ...groups.map((g: GroupData) => g.id + 1)), speed: opt(s.speed, 3600), camera: c ? { target: opt(c.target, -1), yaw: opt(c.yaw, 0), pitch: opt(c.pitch, 0.3, -1.55, 1.55), distance: opt(c.distance, 1e9, 1, 1e25), offset: Array.isArray(c.offset) ? vec(c.offset, 'camera') : [0, 0, 0] } : undefined }
}
export function importText(t: string): SimState { let j: unknown; try { j = JSON.parse(t) } catch { return fail('JSON') } return fromJson(j) }

// ---------------------------------------------------------------- links

const stream = async (b: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t)).arrayBuffer())
const round = (_: string, v: unknown) => (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v) ? +v.toPrecision(12) : v)
/** Whole simulation without particles, compressed into text that fits behind the # of an address. */
export async function toLink(s: SimState): Promise<string> { const b = await stream(new TextEncoder().encode(JSON.stringify(toJson({ ...s, groups: [], bodies: s.bodies.map(b => ({ ...b, impacts: b.impacts.slice(-6) })) }), round)), new CompressionStream('deflate-raw')); return pack(b).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') }
export async function fromLink(h: string): Promise<SimState> { if (h.length > 4e6) fail('link'); let t: string; try { t = new TextDecoder().decode(await stream(new Uint8Array(unpack(h.replaceAll('-', '+').replaceAll('_', '/'))), new DecompressionStream('deflate-raw'))) } catch { return fail('link') } return importText(t) }
