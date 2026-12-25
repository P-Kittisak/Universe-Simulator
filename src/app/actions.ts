import { circularise, duplicateBody, patchBody, removeBody, act, heatBody, undo, redo } from '@/editor/commands'
import { startPlacing, stopPlacing } from '@/editor/place'
import { clearParticles } from '@/editor/pointer'
import { cue } from '@/audio/sound'
import { rig } from '@/rendering/cameras/rig'
import { send, live } from '@/simulation/core/client'
import { TOOLS, notify, useEditor, useSelection, useSettings, useSimulation, useTimeline, type DialogName, type LeftPanel, type Tool } from '@/state/stores'
import type { BodyData, Kind } from '@/types/body'
import { F } from '@/types/protocol'
import { schwarzschild } from '@/simulation/orbital/orbits'
import { starState } from '@/simulation/stellar/evolution'
import { newClimate } from '@/simulation/climate/climate'
import { M_SUN } from '@/utils/constants'
import { mul, add, sub } from '@/utils/vec'
import { save, savePicture, exportFile, pickFile } from '@/services/saves'
import { watchIntro } from '@/services/intro'
import { openScenario, originState, resetSimulation } from './session'

/** Simulated seconds per real second offered as steps. */
export const SPEEDS = [1, 10, 60, 600, 3600, 3 * 3600, 6 * 3600, 12 * 3600, 86400, 2 * 86400, 5 * 86400, 10 * 86400, 30 * 86400, 90 * 86400, 180 * 86400, 31557600, 5 * 31557600, 20 * 31557600, 100 * 31557600, 1e3 * 31557600, 1e4 * 31557600, 1e5 * 31557600, 1e6 * 31557600, 1e7 * 31557600, 1e8 * 31557600]
export const setSpeed = (v: number) => useTimeline.setState({ speed: v })
export function bumpSpeed(dir: 1 | -1) { const s = useTimeline.getState().speed, a = Math.abs(s), g = Math.sign(s) || 1; const n = dir > 0 ? SPEEDS.find(x => x > a * 1.01) : [...SPEEDS].reverse().find(x => x < a * 0.99); if (n) setSpeed(g * n) }
export const togglePlay = () => { useTimeline.setState(s => ({ playing: !s.playing })); cue(useTimeline.getState().playing ? 'play' : 'pause') }
export const toggleSound = () => useSettings.getState().set({ sound: !useSettings.getState().sound })
export const reverse = () => useTimeline.setState(s => ({ speed: -s.speed, playing: true }))
export function step(dir: 1 | -1 = 1) { useTimeline.setState({ playing: false }); send({ type: 'step', dt: (dir * Math.abs(useTimeline.getState().speed)) / 10 }) }
export const jump = (t: number) => { useTimeline.setState({ playing: false }); send({ type: 'rewindTo', t }) }

export const setTool = (tool: Tool) => { stopPlacing(); useEditor.setState({ tool, measure: [] }) }
export const openPanel = (left: LeftPanel) => useEditor.setState(s => ({ left: s.left === left ? null : left }))
export const openDialog = (dialog: DialogName) => useEditor.setState({ dialog, menu: null })
export const focusSelected = () => { const id = useSelection.getState().id; if (id !== null) rig.focus(id) }
export const deleteSelected = () => { const id = useSelection.getState().id; if (id !== null) void removeBody(id) }
export const duplicateSelected = () => { const id = useSelection.getState().id; if (id !== null) void duplicateBody(id) }

/** Gives a single object back the values it had when the simulation was opened; its place in space too. */
export function resetObject(id: number) { const o = originState()?.bodies.find(b => b.id === id); if (!o) { notify('notice.notInOrigin', {}, 'warn'); return } const { id: _id, ...rest } = structuredClone(o); const p = originState()!.bodies.find(b => b.id === live.get(id, F.parent)); void patchBody(id, { climate: undefined, ring: undefined, star: undefined, accretion: undefined, ...rest }, 'reset', p && { id: p.id, pos: p.pos, vel: p.vel }) }

/** Kinds a body may be turned into; the needed data is filled in. */
export const KIND_CHANGES: Kind[] = ['star', 'planet', 'moon', 'asteroid', 'comet', 'blackhole']
export function changeKind(id: number, kind: Kind) {
  const b = live.body(id); if (!b || b.kind === kind) return; const p: Partial<BodyData> = { kind, star: undefined, climate: undefined, accretion: undefined, rubble: false }
  if (kind === 'star') { const m = Math.max(b.mass, 0.08 * M_SUN), s = starState(m, 1e17); Object.assign(p, { mass: m, radius: s.R, temperature: s.T, heat: 0, atmosphere: {}, ring: undefined, composition: { iron: 0, silicate: 0, water: 0, hydrogen: 0.74, helium: 0.26 }, star: { m0: m, age: 1e17, stage: s.stage, luminosity: s.L, auto: true } }) }
  else if (kind === 'blackhole') Object.assign(p, { radius: schwarzschild(b.mass), temperature: 0, heat: 0, atmosphere: {}, ring: undefined, accretion: 0.2 })
  else { const hot = b.kind === 'star' || b.kind === 'blackhole', T = hot ? 1500 : b.temperature; Object.assign(p, { temperature: T, ...(hot ? { mass: Math.min(b.mass, 6e27), radius: Math.min(Math.max(b.radius, 1e6), 7.5e7) } : {}), ...(kind === 'planet' ? { climate: newClimate(T) } : {}) }) }
  void patchBody(id, p, 'kind')
}
export const stopMotion = (id: number) => { const p = live.get(id, F.parent); void patchBody(id, { vel: live.has(p) ? live.vel(p) : [0, 0, 0] }, 'stop') }
export const turnAround = (id: number) => { const p = live.get(id, F.parent), b = live.has(p) ? live.vel(p) : ([0, 0, 0] as [number, number, number]); void patchBody(id, { vel: add(b, mul(sub(live.vel(id), b), -1)) }, 'turn') }

export { watchIntro, undo, redo, circularise, act, heatBody, removeBody, duplicateBody, startPlacing, stopPlacing, clearParticles, save, savePicture, exportFile, pickFile, openScenario, resetSimulation }

export function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement; if (el.closest('input:not([type=range], [type=checkbox]), select, textarea, [contenteditable]') || (el.matches('[type=range]') && /^(Arrow|Page|Home|End)/.test(e.key)) || (el.matches('[type=checkbox]') && e.key === ' ')) return; const c = e.ctrlKey || e.metaKey, ed = useEditor.getState(), k = e.key.toLowerCase(); let done = true
  if (ed.dialog && ed.dialog !== 'chart') { if (k === 'escape') openDialog(null); return }
  if (c && k === 'z') void (e.shiftKey ? redo() : undo()); else if (c && k === 'y') void redo(); else if (c && k === 's') void (e.shiftKey ? openDialog('saves') : save()); else if (c && k === 'o') openDialog('saves'); else if (c && k === 'd') duplicateSelected(); else if (c && k === 'e') void exportFile()
  else if (c || e.altKey) done = false
  else if (k === ' ') { if (el.closest('button')) done = false; else togglePlay() } else if (k === '.' || k === 'arrowright') step(1); else if (k === ',' || k === 'arrowleft') step(-1); else if (k === '+' || k === '=' || k === ']') bumpSpeed(1); else if (k === '-' || k === '[') bumpSpeed(-1); else if (k === 'b') reverse()
  else if (k === 'f') focusSelected(); else if (k === 'delete' || k === 'backspace') deleteSelected(); else if (k === 'escape') { if (ed.hidden) useEditor.setState({ hidden: false }); else if (ed.menu) useEditor.setState({ menu: null }); else if (ed.place) stopPlacing(); else if (ed.tool !== 'select') setTool('select'); else useSelection.getState().select(null) }
  else if (k === 'h') useEditor.setState({ hidden: !ed.hidden }); else if (k === 'l') openPanel('library'); else if (k === 'o') openPanel('explorer'); else if (k === 'p') openPanel('scenarios'); else if (k === 't') { const s = useSettings.getState(); s.set({ trails: s.trails === 'off' ? 'relative' : 'off' }) } else if (k === 'r') useSettings.getState().set({ orbits: !useSettings.getState().orbits }); else if (k === 'n') useSettings.getState().set({ labels: !useSettings.getState().labels }); else if (k === 'g') useSettings.getState().set({ grid: !useSettings.getState().grid })
  else if (k === 'm') toggleSound(); else if (k === '?') openDialog('help'); else if (/^[1-8]$/.test(k)) setTool(TOOLS[+k - 1]); else done = false
  if (done) e.preventDefault()
}
export const simName = () => useSimulation.getState().name
