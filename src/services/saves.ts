import { uid } from '@/utils/id'
import { originState, openScenario, openState, snapshot } from '@/app/session'
import { capture } from './capture'
import { AUTO, getSave, listSaves, putSave } from '@/storage/db'
import { exportText, fromLink, importText, toLink } from '@/storage/serialize'
import { notify, useIntro, useSettings, useSimulation, useTimeline } from '@/state/stores'

const why = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Saves under the current entry, or as a new one. */
export async function save(name?: string, asNew = false): Promise<void> {
  try {
    const sim = useSimulation.getState(), title = (name ?? sim.name).trim() || 'Simulation', id = !asNew && sim.saveId && sim.saveId !== AUTO ? sim.saveId : uid(), now = Date.now(), old = await getSave(id)
    useSimulation.setState({ name: title }); const state = await snapshot(), thumb = await capture(320, 180)
    await putSave({ id, name: title, created: old?.meta.created ?? now, updated: now, objects: state.bodies.length, time: state.time, epoch: state.epoch, thumb, scenarioId: sim.scenarioId }, state, originState())
    useSimulation.setState({ saveId: id }); notify('notice.saved', { name: title })
  } catch (e) { notify('notice.saveFailed', { why: why(e) }, 'warn') }
}
export async function loadSave(id: string, quiet = false): Promise<boolean> {
  const s = await getSave(id); if (!s) return false
  await openState(s.record.state, { saveId: id === AUTO ? null : id, scenarioId: s.meta.scenarioId }, s.record.origin)
  if (!quiet) notify('notice.loaded', { name: s.meta.name }); return true
}

let busy = false
export async function autosave() {
  if (busy || useIntro.getState().open || !useSettings.getState().autosave || !useSimulation.getState().ready) return; busy = true
  try { const s = await snapshot(), sim = useSimulation.getState(), now = Date.now(); await putSave({ id: AUTO, name: s.name, created: now, updated: now, objects: s.bodies.length, time: s.time, epoch: s.epoch, thumb: document.hidden ? null : await capture(320, 180), scenarioId: sim.scenarioId }, s, originState()) } catch (e) { console.warn('autosave', e) } finally { busy = false }
}
export function startAutosave() {
  const t = setInterval(() => { if (!document.hidden) void autosave() }, 30_000), hide = () => { if (document.hidden) void autosave() }
  document.addEventListener('visibilitychange', hide); return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide) }
}

const download = (b: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
const fileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'universe'
export async function exportFile() { const s = await snapshot(); download(new Blob([exportText(s)], { type: 'application/json' }), `${fileName(s.name)}.json`); notify('notice.exported') }
export async function importFile(f: File) { try { const s = importText(await f.text()); await openState(s); notify('notice.loaded', { name: s.name }) } catch (e) { notify('notice.importFailed', { why: why(e) }, 'warn') } }
export function pickFile() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => { const f = i.files?.[0]; if (f) void importFile(f) }; i.click() }
export async function savePicture() { const b = await capture(0, 0, 'image/png'); if (b) { download(b, `${fileName(useSimulation.getState().name)}.png`); notify('notice.photo') } }
export async function shareLink(): Promise<string> { return `${location.origin}${location.pathname}#u=${await toLink(await snapshot())}` }

/** First content: a shared link, then a scenario named in the address, then the last session, then the Solar System. */
export async function openFirst() {
  const h = /^#u=(.+)$/.exec(location.hash), id = new URLSearchParams(location.search).get('scenario')
  if (h) { history.replaceState(null, '', location.pathname + location.search); try { await openState(await fromLink(h[1])); return } catch (e) { notify('notice.importFailed', { why: why(e) }, 'warn') } }
  if (id) { await openScenario(id); if (useSimulation.getState().scenarioId) return }
  if (useSettings.getState().autosave) try { const l = await listSaves(); if (l.some(s => s.id === AUTO) && (await loadSave(AUTO, true))) { notify('notice.restored'); useTimeline.setState({ playing: true }); return } } catch (e) { console.warn('restore', e) }
  await openScenario('solarSystem')
}
