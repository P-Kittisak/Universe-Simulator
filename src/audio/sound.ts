import { live, listeners } from '@/simulation/core/client'
import { project, view } from '@/rendering/view'
import { useEditor, useIntro, useSelection, useSettings, useSimulation, useTimeline } from '@/state/stores'
import { F, type SimEvent } from '@/types/protocol'
import { len, sub, type Vec3 } from '@/utils/vec'
import { createAmbience, SILENCE, type Ambience, type Scene } from './ambience'
import { clamp01, hear, nearness, type Heard, type SoundName } from './hear'
import { createKit, master, play, type Kit } from './synth'

/** Space is silent; these sounds are an artistic layer over real events. Everything is generated, nothing is downloaded. */
interface Engine { ctx: AudioContext; kit: Kit; effects: GainNode; air: GainNode; main: GainNode; ambience: Ambience; timer: number }
let engine: Engine | null = null, broken = false
const voices: { end: number; gain: number; stop: () => void }[] = [], last = new Map<SoundName, number>()
const VOICES = 14
/** Shortest time between two sounds of one kind, s: a bombardment is a rattle, not a wall of noise. */
const GAP: Partial<Record<SoundName, number>> = { crater: 0.09, merge: 0.35, breakup: 0.35, graze: 0.35, swallow: 0.3, disruption: 1, supernova: 0.8, explosion: 0.25, stage: 0.6, chirp: 1.5, warn: 0.5 }
/** Last sounds that were started, newest last; read by the tests. */
export const heard: SoundName[] = []

const curve = (v: number) => v * v
function levels() { if (!engine) return; const s = useSettings.getState(), t = engine.ctx.currentTime; engine.effects.gain.setTargetAtTime(curve(s.volume), t, 0.03); engine.air.gain.setTargetAtTime(curve(s.ambience), t, 0.08); engine.main.gain.setTargetAtTime(s.sound && !useIntro.getState().open ? 1 : 0, t, 0.05) }

/** Browsers allow sound only after the first touch, click or key press. iOS also stops it after a call and wants another touch. */
function wake() {
  if (!useSettings.getState().sound || document.hidden || broken) return
  try {
    if (!engine) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) { broken = true; return }
      const ctx = new C({ latencyHint: 'interactive' }), main = master(ctx).input, effects = ctx.createGain(), air = ctx.createGain(); main.gain.value = effects.gain.value = air.gain.value = 0; effects.connect(main); air.connect(main)
      const small = matchMedia('(pointer: coarse)').matches, kit = createKit(ctx, effects, small ? 2 : 3.2), /* same echo, own volume */ airKit: Kit = { ...kit, echo: ctx.createGain() }, back = ctx.createConvolver(); back.buffer = kit.room; airKit.echo.connect(back).connect(air)
      engine = { ctx, kit, effects, air, main, ambience: createAmbience(airKit, air, effects), timer: window.setInterval(update, 200) }; levels()
    }
    if (engine.ctx.state !== 'running') void engine.ctx.resume().catch(() => {})
  } catch (e) { broken = true; console.warn('sound', e) }
}

function start(h: Heard) {
  if (!engine || engine.ctx.state !== 'running' || !useSettings.getState().sound) return false
  const t = engine.ctx.currentTime, gap = GAP[h.name] ?? 0.04; if (t - (last.get(h.name) ?? -9) < gap) return false
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < t) voices.splice(i, 1)[0].stop()
  if (voices.length >= VOICES) { const quiet = voices.reduce((a, b) => (b.gain < a.gain ? b : a)); if (quiet.gain > h.gain) return false; voices.splice(voices.indexOf(quiet), 1)[0].stop() }
  last.set(h.name, t); voices.push({ ...play(engine.kit, h), gain: h.gain }); heard.push(h.name); if (heard.length > 60) heard.shift(); return true
}
/** Sound of an action of the user. */
export function cue(name: SoundName, size = 0.4, gain = 0.8) { if (start({ name, gain, size, pan: 0 })) acted = performance.now() }
let acted = 0
/** Called for every step of the heat or cold tool. */
export const ray = (dir: 1 | -1) => { if (engine?.ctx.state === 'running') engine.ambience.ray(dir) }

function place(p: Vec3): [number, number] { const q = project(p), side = q.z > 0 ? (q.x / (view.w / view.dpr)) * 2 - 1 : 0; return [len(sub(p, view.cam)), Math.max(-0.85, Math.min(0.85, side * 0.8))] }
function onEvents(l: SimEvent[]) {
  if (!engine || !useSettings.getState().sound) return; const found: Heard[] = []
  for (const e of l.slice(0, 200)) { const p = live.has(e.a) ? live.pos(e.a) : 'pos' in e ? e.pos : null; if (!p) continue; const h = hear(e, ...place(p)); if (h) found.push(h) }
  // The loudest of a crowd stand for all of it.
  found.sort((a, b) => b.gain - a.gain); for (const h of found.slice(0, 6)) start(h)
}

const RHO_SUN = 1.989e30 / 6.957e8 ** 3
function scene(): Scene {
  const s: Scene = { ...SILENCE, playing: useTimeline.getState().playing }, speed = Math.abs(useTimeline.getState().speed)
  for (const id of live.row.keys()) {
    const b = live.meta.get(id); if (!b) continue; const R = live.get(id, F.radius), d = len(sub(live.pos(id), view.cam))
    if (b.kind === 'star') { const n = nearness(R, d) ** 1.6; if (b.star?.stage === 'neutronStar') { const P = Math.abs(b.spin.period), g = nearness(R * 60, d); if (P && g > s.pulse) { s.pulse = g; s.beat = speed / P > 1.5 ? 5 / Math.PI : (2 * speed) / P } } if (n > s.star) { s.star = n; s.density = live.get(id, F.mass) / R ** 3 / RHO_SUN } }
    else if (b.kind === 'blackhole') { const n = nearness(R * 5, d) ** 1.4; if (n > s.hole) { s.hole = n; s.feed = clamp01(live.get(id, F.accretion)) } }
    else if ((b.kind === 'planet' || b.kind === 'moon') && Object.values(b.atmosphere).some(m => m > 1e16)) s.wind = Math.max(s.wind, clamp01((R / Math.max(d, R) - 0.16) / 0.6))
  }
  return s
}
function update() { if (engine?.ctx.state === 'running') engine.ambience.update(scene()) }

/** Connects the sounds to the simulation, the settings and the interface. */
export function startSound(): () => void {
  const gestures = ['pointerup', 'touchend', 'click', 'keydown'] as const, sleep = () => { if (engine && (document.hidden || !useSettings.getState().sound)) void engine.ctx.suspend().catch(() => {}) }
  const visible = () => { if (document.hidden) sleep(); else if (engine) wake() }
  // A plain tick for every button, unless the button already made a sound of its own.
  const click = (e: Event) => { wake(); if ((e.target as Element | null)?.closest?.('button, summary, [role=switch], select')) setTimeout(() => { if (performance.now() - acted > 120) start({ name: 'click', gain: 0.6, size: 0, pan: 0 }) }, 30) }
  let fade = 0, note = 0; gestures.forEach(g => addEventListener(g, wake, { capture: true, passive: true })); document.addEventListener('click', click); document.addEventListener('visibilitychange', visible); listeners.events.add(onEvents)
  const off = [
    useIntro.subscribe(levels),
    useSettings.subscribe((s, o) => { if (s.sound !== o.sound) { clearTimeout(fade); if (s.sound) wake(); else fade = window.setTimeout(sleep, 400) } if (s.sound !== o.sound || s.volume !== o.volume || s.ambience !== o.ambience) levels() }),
    useSelection.subscribe((s, o) => { if (s.id !== o.id && s.id !== null && performance.now() - acted > 250) cue('select', 0, 0.6) }),
    useEditor.subscribe((s, o) => { if (s.notices === o.notices) return; const n = s.notices.at(-1); if (!n || n.id <= note) return; note = n.id; if (n.key === 'notice.saved' || n.key === 'notice.exported') cue('saved'); else if (n.key === 'notice.photo') cue('photo'); else if (n.key === 'notice.undo' || n.key === 'notice.redo') cue('undo'); else if (n.tone === 'warn') cue('warn') }),
    useSimulation.subscribe((s, o) => { if (s.scenarioId !== o.scenarioId && s.scenarioId) cue('stage', 0.7, 0.35) }),
  ]
  return () => { gestures.forEach(g => removeEventListener(g, wake, { capture: true })); document.removeEventListener('click', click); document.removeEventListener('visibilitychange', visible); listeners.events.delete(onEvents); off.forEach(f => f()); if (engine) { clearInterval(engine.timer); void engine.ctx.close(); engine = null } }
}
export { SOUNDS } from './hear'
export const soundState = () => ({ state: engine?.ctx.state ?? 'off', voices: voices.length, scene: scene(), time: engine?.ctx.currentTime ?? 0 })
