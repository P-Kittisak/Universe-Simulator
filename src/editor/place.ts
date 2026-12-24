import { call, live } from '@/simulation/core/client'
import { libraryItem } from '@/objects/presets/library'
import { extras } from '@/rendering/objects/Bodies'
import { guides } from '@/rendering/objects/Lines'
import { view } from '@/rendering/view'
import { cue } from '@/audio/sound'
import { circularVelocity } from '@/simulation/orbital/orbits'
import { useEditor, useSelection, useSimulation, notify } from '@/state/stores'
import type { NewBody } from '@/types/body'
import { F, type Prediction } from '@/types/protocol'
import { G } from '@/utils/constants'
import { add, clamp, len, mul, norm, sub, type Vec3 } from '@/utils/vec'
import { addBody, patchBody, seenNow } from './commands'
import { dominant, focusPoint, pick, pointAt } from './pick'

const GHOST = -1
/** Large bodies sound deeper: 1 m .. 1e10 m. */
const bodySize = (b: NewBody) => clamp(Math.log10(b.radius) / 10, 0, 1)
let cursor: [number, number] | null = null, at: Vec3 | null = null, press: { x: number; y: number; at: Vec3 } | null = null, aim: Vec3 | null = null, asked = 0, serial = 0

export function startPlacing(itemId: string) { const i = libraryItem(itemId); if (!i) return; stopPlacing(); useEditor.setState({ place: { itemId, body: i.make() }, tool: 'select' }) }
export function placeBody(body: NewBody) { stopPlacing(); useEditor.setState({ place: { itemId: '', body }, tool: 'select' }) }
export function stopPlacing() { extras.delete(GHOST); guides.delete('aim'); live.prediction = null; at = press = aim = cursor = null; serial++; if (useEditor.getState().place) useEditor.setState({ place: null }) }

const mu = (id: number, extra = 0) => G * useSimulation.getState().settings.gravity * (live.get(id, F.mass) + extra)
/** Velocity the new body gets at `p` in the chosen mode. */
function velocityAt(p: Vec3, body: NewBody): Vec3 {
  const { mode, launchSpeed } = useEditor.getState(), par = dominant(p), base = live.has(par) ? live.vel(par) : ([0, 0, 0] as Vec3)
  if (mode === 'still' || (!live.has(par) && mode !== 'launch')) return base
  if (mode === 'launch') { if (aim && press) return add(base, aim); const to = sub(focusPoint(), p), l = len(to); return l > 0 ? add(live.has(par) ? live.vel(par) : [0, 0, 0], mul(to, launchSpeed / l)) : base }
  const rel = sub(p, live.pos(par)); if (mode === 'binary') { const v = circularVelocity(rel, mu(par, body.mass)), M = live.get(par, F.mass) + body.mass; return add(base, mul(v, live.get(par, F.mass) / M)) }
  return add(base, circularVelocity(rel, mu(par, body.mass)))
}
/** Keeps a new body out of the ones already there. */
function clear(p: Vec3, R: number): Vec3 { for (const id of live.row.keys()) { const b = live.meta.get(id)!; if (b.kind === 'galaxy' || b.kind === 'nebula') continue; const o = live.pos(id), d = sub(p, o), l = len(d), min = (live.get(id, F.radius) + R) * 1.3; if (l < min) return add(o, mul(l > 0 ? norm(d) : [1, 0, 0], min)) } return p }

export function hover(x: number, y: number) {
  const pl = useEditor.getState().place; if (!pl) return; cursor = [x, y]
  if (press) { const p = pointAt(x, y, press.at), k = view.distance / 1e3, d = sub(p, press.at), l = len(d), px = Math.hypot(x - press.x, y - press.y); void k; aim = px > 6 && l > 0 ? mul(d, launchScale(px) / l) : null } else at = clear(pointAt(x, y, focusPoint()), pl.body.radius)
  show(pl.body)
}
/** Longer drags give much more speed: 10 px about 1/8, 100 px about 3 times the speed in the box. */
const launchScale = (px: number) => useEditor.getState().launchSpeed * (px / 48) ** 1.5
function show(body: NewBody) {
  if (!at) return; const v = velocityAt(at, body); extras.set(GHOST, { b: { ...body, id: GHOST, pos: at, vel: v }, pos: at, radius: body.radius, heat: body.heat, angle: 0 })
  if (press && aim) guides.set('aim', [{ a: at, b: add(at, mul(norm(aim), (Math.min(260, 48 * (len(aim) / useEditor.getState().launchSpeed) ** (2 / 3)) * view.distance) / (view.pxRad / view.dpr))), color: '#ffc46b' }]); else guides.delete('aim')
  const now = performance.now(); if (now - asked > 90) { asked = now; const s = ++serial; void call<Prediction | null>({ type: 'predict', id: GHOST, ghost: { ...body, pos: at, vel: v }, seen: seenNow(dominant(at)) }).then(p => { if (s === serial) live.prediction = p }) }
}
export function down(x: number, y: number) { hover(x, y); if (useEditor.getState().mode === 'launch' && at) press = { x, y, at } }
export async function up() {
  if (!press && cursor) hover(...cursor) // the view may have moved on since the pointer last did
  const { place, mode } = useEditor.getState(); if (!place || !at) return; const p = at, body = structuredClone(place.body); body.pos = p; body.vel = velocityAt(p, body); press = null; aim = null; guides.delete('aim')
  const par = dominant(p), seen = seenNow(par); if (mode === 'binary') { if (par < 0) { notify('notice.noTarget', {}, 'warn'); return } const M = live.get(par, F.mass) + body.mass, rel = sub(p, live.pos(par)), v = circularVelocity(rel, mu(par, body.mass)); await patchBody(par, { vel: add(live.vel(par), mul(v, -body.mass / M)) }, 'binary') }
  serial++; live.prediction = null; cue(mode === 'launch' ? 'launch' : 'place', bodySize(body)); const id = await addBody(body, place.itemId || undefined, seen); useSelection.getState().select(id)
  const next = place.itemId ? libraryItem(place.itemId)!.make() : structuredClone(place.body); if (useEditor.getState().place) useEditor.setState({ place: { itemId: place.itemId, body: next } })
}
/** Meteor gun: right on a body, launch mode without dragging shoots from the camera. */
export async function shoot(x: number, y: number): Promise<boolean> {
  const { place, launchSpeed } = useEditor.getState(), id = pick(x, y, 4); if (!place || id === null || place.body.radius > live.get(id, F.radius)) return false
  const R = live.get(id, F.radius), c = live.pos(id), hit = pointAt(x, y, c), d = norm(sub(hit, view.cam)), oc = sub(view.cam, c), b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], h = b * b - (len(oc) ** 2 - R * R); if (h < 0) return false
  const s = add(view.cam, mul(d, -b - Math.sqrt(h))), start = add(s, mul(d, -Math.min(-b - Math.sqrt(h), Math.max(R * 1.5, launchSpeed * 30, place.body.radius * 6)) * 0.85)), body = structuredClone(place.body); body.pos = start; body.vel = add(live.vel(id), mul(d, launchSpeed)); press = null; aim = null; serial++; live.prediction = null; cue('launch', bodySize(body))
  await addBody(body, place.itemId || undefined, seenNow(id)); if (place.itemId) useEditor.setState({ place: { itemId: place.itemId, body: libraryItem(place.itemId)!.make() } }); return true
}
export const aiming = () => aim !== null
/** Library item dropped onto the view with the mouse. */
export async function dropItem(id: string, x: number, y: number) { startPlacing(id); const m = useEditor.getState().mode; if (m === 'launch') useEditor.setState({ mode: 'orbit' }); hover(x, y); await up(); stopPlacing(); useEditor.setState({ mode: m }) }
