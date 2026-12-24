import { loop, type Kit } from './synth'

/** What surrounds the camera; every loudness is 0..1. */
export interface Scene { star: number; /** Mean density of that star compared with the Sun; gives its pitch. */ density: number; hole: number; feed: number; wind: number; /** Pulsar beams passing per second. */ pulse: number; beat: number; playing: boolean }
export const SILENCE: Scene = { star: 0, density: 1, hole: 0, feed: 0, wind: 0, pulse: 0, beat: 0, playing: true }

/** Oscillation pitch of a star. Real stars ring too: the frequency grows with the root of the density. Compressed so that giants and dwarfs stay audible. */
export const starPitch = (density: number) => Math.min(220, Math.max(48, 96 * density ** 0.14))

/** Continuous sounds: a quiet pad, the hum of a star, the rumble of a black hole, wind over an atmosphere, pulsar ticks, and the heat ray. */
export function createAmbience(k: Kit, out: AudioNode, tools: AudioNode) {
  const { ctx } = k, now = () => ctx.currentTime, wet = ctx.createGain(); wet.gain.value = 0.5; wet.connect(k.echo)
  const osc = (type: OscillatorType, f: number, g: number, to: AudioNode) => { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = f; a.gain.value = g; o.connect(a).connect(to); o.start(); return o }
  const slow = (f: number, depth: number, p: AudioParam) => osc('sine', f, depth, p as unknown as AudioNode)
  const pad = ctx.createBiquadFilter(), padGain = ctx.createGain(); pad.type = 'lowpass'; pad.frequency.value = 620; padGain.gain.value = 0; pad.connect(padGain); padGain.connect(out); padGain.connect(wet); slow(0.031, 260, pad.frequency)
  // Open fifths, each pair slightly out of tune, each swelling at its own pace.
  for (const [f, g, r] of [[55, 0.2, 0.043], [82.4, 0.15, 0.057], [110, 0.15, 0.071], [164.8, 0.14, 0.037], [246.9, 0.11, 0.083], [329.6, 0.09, 0.029], [493.9, 0.05, 0.061]]) { const v = ctx.createGain(); v.gain.value = 0.6; v.connect(pad); slow(r, 0.38, v.gain); osc('triangle', f * 0.9985, g, v); osc('triangle', f * 1.0015, g, v) }

  const starGain = ctx.createGain(); starGain.gain.value = 0; starGain.connect(out); starGain.connect(wet); const starNotes = [1, 1.503, 2.01, 2.997].map((r, i) => { const v = ctx.createGain(); v.gain.value = 0.5; v.connect(starGain); slow(0.11 + 0.07 * i, 0.4, v.gain); return { r, o: osc('sine', 96 * r, [0.3, 0.2, 0.18, 0.12][i], v) } }), boil = loop(k, 'white', 'bandpass', 260, 0.5, starGain); boil.gain.gain.value = 0.28
  const holeGain = ctx.createGain(); holeGain.gain.value = 0; holeGain.connect(out); holeGain.connect(wet); const deep = loop(k, 'brown', 'lowpass', 120, 0.9, holeGain); deep.gain.gain.value = 0.8; slow(0.09, 40, deep.filter.frequency); const throb = ctx.createGain(); throb.gain.value = 0.6; throb.connect(holeGain); slow(0.23, 0.35, throb.gain); osc('sine', 41, 0.4, throb); osc('triangle', 82.7, 0.16, throb)
  const feed = loop(k, 'white', 'bandpass', 900, 0.7, out), wind = loop(k, 'white', 'bandpass', 470, 0.9, out), heat = loop(k, 'grit', 'highpass', 500, 0.3, tools), roar = loop(k, 'brown', 'lowpass', 420, 0.5, tools), cold = loop(k, 'white', 'highpass', 5200, 0.8, tools); slow(0.13, 190, wind.filter.frequency)
  let next = 0
  const to = (p: AudioParam, v: number, tau = 0.9) => p.setTargetAtTime(v, now(), tau)

  return {
    /** Called five times a second. */
    update(s: Scene) {
      const run = s.playing ? 1 : 0.35, t = now(); to(padGain.gain, 0.34, 2.5); to(starGain.gain, 0.42 * s.star * run); to(holeGain.gain, 0.55 * s.hole * run); to(feed.gain.gain, 0.07 * s.hole * s.feed * run); to(wind.gain.gain, 0.16 * s.wind * run)
      const f = starPitch(s.density); for (const n of starNotes) to(n.o.frequency, f * n.r, 0.6)
      if (s.pulse > 0.02 && s.beat > 0 && s.playing) { if (next < t) next = t + 0.02; while (next < t + 0.45) { tick(next, s.pulse); next += 1 / Math.min(s.beat, 14) } } else next = 0
    },
    /** Heat (1) or cold (−1) ray; fades out when no longer called. */
    ray(dir: 1 | -1) { const t = now(), on = (p: AudioParam, v: number) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, 0.05); p.setTargetAtTime(0, t + 0.16, 0.12) }; if (dir > 0) { on(roar.gain.gain, 0.55); on(heat.gain.gain, 0.4) } else on(cold.gain.gain, 0.11) },
  }
  function tick(t: number, g: number) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain(); s.buffer = k.white; f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 2.5; a.gain.setValueAtTime(0.55 * g, t); a.gain.exponentialRampToValueAtTime(1e-4, t + 0.07); s.connect(f).connect(a); a.connect(out); a.connect(wet); s.start(t, Math.random()); s.stop(t + 0.08) }
}
export type Ambience = ReturnType<typeof createAmbience>
