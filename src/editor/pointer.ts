import { live, call, send } from '@/simulation/core/client'
import { rig } from '@/rendering/cameras/rig'
import { guides } from '@/rendering/objects/Lines'
import { view } from '@/rendering/view'
import { notify, useEditor, useSelection, useSettings, useTimeline } from '@/state/stores'
import { F, type Prediction } from '@/types/protocol'
import { quantity } from '@/utils/format'
import { add, cross, clamp, len, norm, rotate, sub, type Vec3 } from '@/utils/vec'
import { act, heatBody, patchBody } from './commands'
import { pick, pointAt } from './pick'
import * as place from './place'

interface Drag { id: number; grab: Vec3; vel: Vec3; axis: Vec3; radius: number; mass: number; playing: boolean }
/** Mouse, pen and touch on the 3D view. One pointer turns the camera or uses the tool, two pointers zoom and pan. */
export function attachPointer(el: HTMLElement): () => void {
  const ptrs = new Map<number, { x: number; y: number }>(); let start = { x: 0, y: 0, t: 0 }, moved = false, button = 0, pinch = 0, hold = 0, drag: Drag | null = null, lastTap = { t: 0, id: -1 as number | null }, heating = 0, multi = false, sent = 0
  const pos = (e: PointerEvent | MouseEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const openMenu = (x: number, y: number) => { const id = pick(x, y, 20); if (id !== null) useSelection.getState().select(id); useEditor.setState({ menu: { x, y, id: id ?? -1 } }) }
  const stopHeat = () => { clearInterval(heating); heating = 0 }

  const down = (e: PointerEvent) => {
    el.setPointerCapture(e.pointerId); const p = pos(e); ptrs.set(e.pointerId, p); if (useEditor.getState().menu) useEditor.setState({ menu: null }); (document.activeElement as HTMLElement | null)?.blur?.()
    if (ptrs.size === 2) { multi = true; clearTimeout(hold); stopHeat(); drag = null; const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return }
    start = { ...p, t: performance.now() }; moved = false; multi = false; button = e.button; const ed = useEditor.getState()
    if (ed.place) { if (e.button === 0) place.down(p.x, p.y); return }
    if (e.button !== 0) return
    if (e.pointerType !== 'mouse') hold = window.setTimeout(() => { if (!moved && ptrs.size === 1) { moved = true; navigator.vibrate?.(12); openMenu(p.x, p.y) } }, 520)
    const id = ed.tool === 'select' ? null : pick(p.x, p.y, 18); if (id === null) return; const b = live.meta.get(id)!
    if (ed.tool === 'move' || ed.tool === 'rotate' || ed.tool === 'scale') { useSelection.getState().select(id); drag = { id, grab: sub(live.pos(id), pointAt(p.x, p.y, live.pos(id))), vel: live.vel(id), axis: b.spin.axis, radius: live.get(id, F.radius), mass: live.get(id, F.mass), playing: useTimeline.getState().playing }; if (drag.playing) useTimeline.setState({ playing: false }) }
    else if (ed.tool === 'heat' || ed.tool === 'cool') { const go = () => heatBody(id, ed.tool === 'heat' ? 45 : -12); useSelection.getState().select(id); go(); heating = window.setInterval(go, 60) }
  }
  const move = (e: PointerEvent) => {
    const p = pos(e), old = ptrs.get(e.pointerId), ed = useEditor.getState()
    if (!old) { if (ed.place) place.hover(p.x, p.y); else if (e.pointerType === 'mouse') { const h = pick(p.x, p.y); if (h !== useSelection.getState().hover) useSelection.setState({ hover: h }); el.style.cursor = h !== null ? 'pointer' : '' } return }
    if (Math.hypot(p.x - start.x, p.y - start.y) > (e.pointerType === 'mouse' ? 4 : 9)) { if (!moved) clearTimeout(hold); moved = true }
    if (ptrs.size === 2) { const before = [...ptrs.values()], cx = (before[0].x + before[1].x) / 2, cy = (before[0].y + before[1].y) / 2; ptrs.set(e.pointerId, p); const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0 && d > 0) rig.zoom(pinch / d); pinch = d; rig.pan((a.x + b.x) / 2 - cx, (a.y + b.y) / 2 - cy); return }
    const dx = p.x - old.x, dy = p.y - old.y; ptrs.set(e.pointerId, p); if (multi) return
    if (ed.place && button === 0 && (ed.mode === 'launch' || e.pointerType !== 'mouse')) { place.hover(p.x, p.y); return }
    if (heating) return
    if (drag) { dragTool(p.x, p.y, dx, dy); return }
    if (!moved) return
    if (button === 2 || button === 1 || e.shiftKey) rig.pan(dx, dy); else rig.rotate(dx, dy)
  }
  /** Direct manipulation; the time stands still while an object is held. */
  const dragTool = (x: number, y: number, dx: number, dy: number) => {
    const d = drag!, tool = useEditor.getState().tool
    if (tool === 'move') { const p = add(pointAt(x, y, live.pos(d.id)), d.grab); d.grab = sub(p, pointAt(x, y, p)); void patchBody(d.id, { pos: p }, 'pos'); const now = performance.now(); if (now - sent > 120) { sent = now; void call<Prediction | null>({ type: 'predict', id: d.id }).then(q => { if (drag) live.prediction = q }) } }
    else if (tool === 'rotate') { const e = view.camera.matrixWorld.elements, up: Vec3 = [e[4], e[5], e[6]], right: Vec3 = [e[0], e[1], e[2]]; d.axis = norm(rotate(rotate(d.axis, right, dy * 0.008), norm(cross(right, up)), -dx * 0.008)); void patchBody(d.id, { spin: { ...live.meta.get(d.id)!.spin, angle: live.get(d.id, F.angle), axis: d.axis } }, 'axis') }
    else { d.radius = clamp(d.radius * Math.exp(-dy * 0.01), 1, 1e22); const b = live.meta.get(d.id)!; if (b.kind === 'blackhole') void patchBody(d.id, { mass: d.mass * (d.radius / live.get(d.id, F.radius)), radius: d.radius }, 'scale'); else { const k = d.radius / live.get(d.id, F.radius); d.mass *= k ** 3; void patchBody(d.id, { radius: d.radius, mass: d.mass }, 'scale') } }
  }
  const up = (e: PointerEvent) => {
    if (!ptrs.delete(e.pointerId)) return; clearTimeout(hold); stopHeat(); const p = pos(e), ed = useEditor.getState()
    if (multi) { if (!ptrs.size) multi = false; return }
    if (drag) { const was = drag; drag = null; live.prediction = null; if (was.playing) useTimeline.setState({ playing: true }); return }
    if (ed.place) { if (button === 2) { if (!moved) place.stopPlacing(); return } if (button === 0 && (e.pointerType !== 'mouse' || !moved || ed.mode === 'launch')) { if (ed.mode === 'launch' && !place.aiming()) void place.shoot(p.x, p.y).then(ok => { if (!ok) void place.up() }); else void place.up() } return }
    if (moved || e.type === 'pointercancel') return
    if (button === 2) { openMenu(p.x, p.y); return } if (button !== 0) return
    const id = pick(p.x, p.y, e.pointerType === 'mouse' ? 14 : 26), now = performance.now()
    if (ed.tool === 'explode') { if (id !== null) act('explode', id); return }
    if (ed.tool === 'measure') { if (id !== null) measure(id); return }
    if (ed.tool === 'heat' || ed.tool === 'cool') return
    useSelection.getState().select(id)
    if (id !== null && lastTap.id === id && now - lastTap.t < 380) { rig.focus(id); lastTap = { t: 0, id: -1 } } else lastTap = { t: now, id }
  }
  const wheel = (e: WheelEvent) => { e.preventDefault(); rig.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 24 : 1), -240, 240) * (e.ctrlKey ? 0.008 : 0.0016))) }
  const stop = (e: Event) => e.preventDefault(), leave = () => { if (useSelection.getState().hover !== null) useSelection.setState({ hover: null }) }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', leave); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('contextmenu', stop); el.addEventListener('touchstart', stop, { passive: false })
  return () => { stopHeat(); clearTimeout(hold); for (const [n, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave], ['wheel', wheel], ['contextmenu', stop], ['touchstart', stop]] as const) el.removeEventListener(n, f as EventListener) }
}

function measure(id: number) {
  const m = useEditor.getState().measure, l = m.length >= 2 ? [id] : m.includes(id) ? m : [...m, id]; useEditor.setState({ measure: l })
  if (l.length === 2) { const a = live.meta.get(l[0]), b = live.meta.get(l[1]), s = useSettings.getState(); if (a && b) notify('notice.measure', { a: a.name, b: b.name, d: quantity('length', len(sub(live.pos(l[0]), live.pos(l[1]))), s.lang, s.units === 'si') }, 'event') }
}
/** Keeps the ruler attached to both bodies while they move. */
export function updateMeasure() { const m = useEditor.getState().measure; if (m.length === 2 && live.has(m[0]) && live.has(m[1])) guides.set('measure', [{ a: live.pos(m[0]), b: live.pos(m[1]), color: '#ffd37a', alpha: 0.8 }]); else guides.delete('measure') }
export const clearParticles = () => send({ type: 'clearParticles' })
