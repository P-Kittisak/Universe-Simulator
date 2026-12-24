import type { BodyData, NewBody, SimSettings } from '@/types/body'
import { call, live, send } from '@/simulation/core/client'
import { cue, ray } from '@/audio/sound'
import { F, type Seen } from '@/types/protocol'
import { libraryItem } from '@/objects/presets/library'
import { notify, useEditor, useSelection, useSimulation } from '@/state/stores'
import { add, mul, perp, norm, type Vec3 } from '@/utils/vec'

/** One reversible edit. `undo` receives nothing: it closes over what `run` learned. */
interface Edit { label: string; key?: string; at: number; run: () => Promise<void>; undo: () => Promise<void> }
const done: Edit[] = [], undone: Edit[] = []
const LIMIT = 100
const flags = () => useEditor.setState({ canUndo: done.length > 0, canRedo: undone.length > 0 })
export const clearHistory = () => { done.length = 0; undone.length = 0; flags() }

/** Runs an edit and records it. Edits with the same key within a second (dragging a slider) become one. */
async function execute(e: Edit) {
  await e.run(); undone.length = 0
  const last = done.at(-1)
  if (e.key && last?.key === e.key && e.at - last.at < 1000) { done[done.length - 1] = { ...e, undo: last.undo } } else { done.push(e); if (done.length > LIMIT) done.shift() }
  flags()
}
export async function undo() { const e = done.pop(); if (!e) return; await e.undo(); undone.push(e); flags(); notify('notice.undo', { what: e.label }) }
export async function redo() { const e = undone.pop(); if (!e) return; await e.run(); done.push(e); flags(); notify('notice.redo', { what: e.label }) }

/** What the user sees of a body right now; new values are given relative to it. */
export const seenNow = (id: number): Seen | undefined => (live.has(id) ? { id, pos: live.pos(id), vel: live.vel(id) } : undefined)

export async function addBody(body: NewBody, cloudOf?: string, seen?: Seen): Promise<number> {
  let id = -1; const item = cloudOf ? libraryItem(cloudOf) : undefined
  await execute({ label: body.name, at: performance.now(), run: async () => { id = await call<number>({ type: 'add', body, id: id > 0 ? id : undefined, seen }); if (item?.cloud) send({ type: 'spawn', spec: { ...item.cloud, seed: body.visual.seed, anchor: id } }) }, undo: async () => { await call({ type: 'remove', id }); if (useSelection.getState().id === id) useSelection.getState().select(null) } })
  return id
}
export async function removeBody(id: number) {
  const name = live.meta.get(id)?.name; if (!name) return; let kept: { body: BodyData | null; seen?: Seen } | null = null; cue('remove')
  if (useSelection.getState().id === id) useSelection.getState().select(null)
  await execute({ label: name, at: performance.now(), run: async () => { kept = await call<{ body: BodyData | null; seen?: Seen }>({ type: 'remove', id }) }, undo: async () => { if (kept?.body) await call({ type: 'restore', body: kept.body, seen: kept.seen }) } })
}
interface Before { before: Partial<BodyData> | null; seen?: Seen }
/** Changes fields of a body. `group` merges a continuous drag into one undo step. */
export async function patchBody(id: number, patch: Partial<BodyData>, group = Object.keys(patch).join(), seen = patch.pos || patch.vel ? seenNow(live.get(id, F.parent)) : undefined) {
  let old: Before | null = null
  await execute({ label: live.meta.get(id)?.name ?? '', key: `${id}:${group}`, at: performance.now(), run: async () => { const b = await call<Before>({ type: 'patch', id, patch, seen }); old ??= b }, undo: async () => { if (old?.before) await call({ type: 'patch', id, patch: old.before, seen: old.seen }) } })
}
export async function duplicateBody(id: number): Promise<number | null> {
  const b = live.body(id); if (!b) return null
  const parent = live.row.has(live.get(id, 13)) ? live.pos(live.get(id, 13)) : ([0, 0, 0] as Vec3), out = norm(add(b.pos, mul(parent, -1))), side = perp(out), { id: _id, ...rest } = structuredClone(b)
  const copy = await addBody({ ...rest, name: `${b.name} 2`, pos: add(b.pos, mul(add(out, mul(side, 0.6)), b.radius * 5)) }, undefined, seenNow(id)); useSelection.getState().select(copy); return copy
}
export async function circularise(id: number) {
  let old: Before | null = null
  await execute({ label: live.meta.get(id)?.name ?? '', at: performance.now(), run: async () => { old = await call<Before | null>({ type: 'circularise', id }); if (!old) notify('notice.noParent', {}, 'warn') }, undo: async () => { if (old?.before) await call({ type: 'patch', id, patch: old.before, seen: old.seen }) } })
}
export async function changeSettings(patch: Partial<SimSettings>) {
  const s = useSimulation.getState().settings, before = Object.fromEntries(Object.keys(patch).map(k => [k, s[k as keyof SimSettings]])) as Partial<SimSettings>
  const apply = async (p: Partial<SimSettings>) => { useSimulation.setState(q => ({ settings: { ...q.settings, ...p } })); await call({ type: 'settings', patch: p }) }
  await execute({ label: 'settings', key: `settings:${Object.keys(patch).join()}`, at: performance.now(), run: () => apply(patch), undo: () => apply(before) })
}
/** Actions that cannot be undone step by step; the timeline history brings the earlier state back. */
export const act = (type: 'explode' | 'supernova' | 'ringParticles', id: number) => send({ type, id })
export const heatBody = (id: number, amount: number) => { ray(amount > 0 ? 1 : -1); send({ type: 'heat', id, amount }) }
