import { live, listeners, loadState, call, dropOwed, startWorker } from '@/simulation/core/client'
import { scenario } from '@/objects/presets/scenarios'
import { clearHistory } from '@/editor/commands'
import { rig } from '@/rendering/cameras/rig'
import { notify, useCamera, useEditor, useObjects, useSelection, useSimulation, useTimeline } from '@/state/stores'
import type { SimState } from '@/types/body'
import { F, type SimEvent } from '@/types/protocol'
import { pauseAdaptive } from '@/components/viewport/adaptive'

/** Start state of the current simulation; Reset returns to it, including the reset of single objects. */
let origin: SimState | null = null
export const originState = () => origin

export async function openState(state: SimState, ids: { saveId?: string | null; scenarioId?: string | null } = {}, start: SimState | null = state) {
  origin = structuredClone(start ?? state)
  pauseAdaptive(); dropOwed(); clearHistory(); useSelection.getState().select(null); live.prediction = null
  useEditor.setState({ place: null, menu: null, measure: [], tool: 'select' }); useSimulation.setState({ name: state.name, epoch: state.epoch, settings: { ...state.settings }, saveId: ids.saveId ?? null, scenarioId: ids.scenarioId ?? null })
  useTimeline.setState({ playing: useTimeline.getState().playing, speed: state.speed, clock: state.time, history: [] })
  if (state.camera) rig.set(state.camera)
  await loadState(state)
}
export async function openScenario(id: string) { const s = scenario(id); if (s) await openState(s.build(), { scenarioId: id }) }
export async function resetSimulation() { if (origin) { const s = useSimulation.getState(); await openState(structuredClone(origin), { saveId: s.saveId, scenarioId: s.scenarioId }); notify('notice.reset') } }
/** Full state including camera and speed, ready to be stored. */
export async function snapshot(): Promise<SimState> { const s = await call<SimState>({ type: 'save' }), m = useSimulation.getState(); return { ...s, name: m.name, epoch: m.epoch, settings: { ...m.settings }, speed: useTimeline.getState().speed, camera: rig.state() } }

const say = (e: SimEvent) => {
  if (e.type === 'collision') { const big = e.rb / e.ra > 0.004 || e.crater > 5e4; if (e.outcome === 'swallow') notify('event.swallow', { a: e.nameA, b: e.nameB }, 'event', e.a); else if (big) notify(`event.${e.outcome}`, { a: e.nameA, b: e.nameB, v: e.speed / 1000 }, 'event', e.a) }
  else if (e.type === 'stage') notify('event.stage', { a: e.nameA, stage: `stage.${e.stage}` }, 'event', e.a)
  else if (e.type === 'supernova') notify('event.supernova', { a: e.nameA, r: `fate.${e.remnant}` }, 'event', e.a)
  else if (e.type === 'disruption') notify('event.disruption', { a: e.nameA, b: e.nameB }, 'event', e.b)
}

/** Copies the fast worker state into the stores ten times a second. Panels read only the stores. */
let missing = 0
function refresh() {
  if (live.epochId < 0) return
  const bodies = new Map(), parents = new Map<number, number>(), order: number[] = []
  for (const id of live.row.keys()) { const b = live.body(id); if (!b) continue; bodies.set(id, b); order.push(id); parents.set(id, live.get(id, F.parent)) }
  const before = useObjects.getState().bodies; useObjects.setState(s => ({ bodies, parents, order: s.order.length === order.length && s.order.every((x, i) => x === order[i]) ? s.order : order, tick: s.tick + 1 }))
  useTimeline.setState({ clock: live.clock }); useSimulation.setState({ stats: live.stats })
  // A body that was just added is selected a moment before its first packet arrives; only one that was there, or never comes, is let go.
  const sel = useSelection.getState(); if (sel.id === null || live.has(sel.id)) missing = 0; else if (before.has(sel.id) || ++missing > 20) { missing = 0; sel.select(null) }
}

let started = false
export function startSession() {
  if (started) return; started = true
  startWorker()
  listeners.events.add(l => { const seen = new Set<string>(); for (const e of l.slice(0, 12)) { const k = `${e.type}:${'outcome' in e ? e.outcome : ''}:${e.a}`; if (!seen.has(k)) { seen.add(k); say(e) } } })
  listeners.history.add(history => useTimeline.setState({ history }))
  listeners.blocked.add(() => { useTimeline.setState(s => ({ playing: false, speed: Math.abs(s.speed) })); notify('notice.pastEnd', {}, 'warn') })
  // The camera keeps following when its target merges into another body.
  listeners.events.add(l => { for (const e of l) if (e.type === 'collision' && rig.target === e.b && live.has(e.a) && e.outcome !== 'hitAndRun') { rig.target = e.a; useCamera.setState({ target: e.a }) } })
  setInterval(refresh, 100)
}
