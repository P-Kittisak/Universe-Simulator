import type { Heard, SoundName } from './hear'

/** Everything a sound needs. It also works with an OfflineAudioContext, which is how the sounds are measured in the tests. */
export interface Kit { ctx: BaseAudioContext; out: AudioNode; echo: AudioNode; white: AudioBuffer; brown: AudioBuffer; grit: AudioBuffer; /** Impulse response of the echo. */ room: AudioBuffer; drive: Float32Array<ArrayBuffer> }
/** One sound being built: `out` is dry, `wet` goes to the echo. */
interface Voice { k: Kit; out: GainNode; wet: GainNode; t: number; end: number }

const buffer = (ctx: BaseAudioContext, sec: number, channels: number, f: (d: Float32Array, rate: number) => void) => { const b = ctx.createBuffer(channels, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate); for (let c = 0; c < channels; c++) f(b.getChannelData(c), ctx.sampleRate); return b }
const rnd = () => Math.random() * 2 - 1
/** Cross-fades the end into the start so that a loop has no click. */
function seamless(d: Float32Array, n: number) { for (let i = 0; i < n; i++) { const a = i / n; d[i] = d[i] * Math.sqrt(a) + d[d.length - n + i] * Math.sqrt(1 - a) } return d.length - n }
const loopEnd = new WeakMap<AudioBuffer, number>()

export function createKit(ctx: BaseAudioContext, out: AudioNode, echoSeconds = 3.2): Kit {
  const white = buffer(ctx, 2, 1, d => { for (let i = 0; i < d.length; i++) d[i] = rnd() })
  const brown = buffer(ctx, 5, 1, d => { let y = 0, peak = 0; for (let i = 0; i < d.length; i++) { y = y * 0.996 + rnd() * 0.06; d[i] = y; peak = Math.max(peak, Math.abs(y)) } for (let i = 0; i < d.length; i++) d[i] /= peak })
  // Falling rubble: short ringing knocks at random moments.
  const grit = buffer(ctx, 3, 1, (d, r) => { for (let n = 0; n < 210; n++) { const at = Math.floor(Math.random() * d.length), a = Math.random() ** 3 * 0.9, f = (300 * 9 ** Math.random() * 2 * Math.PI) / r, len = Math.floor(r * (0.006 + 0.03 * Math.random())); for (let i = 0; i < len; i++) d[(at + i) % d.length] += a * Math.exp((-5 * i) / len) * (0.6 * Math.sin(f * i) + 0.4 * rnd()) } for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i]) })
  for (const b of [white, brown]) loopEnd.set(b, seamless(b.getChannelData(0), 2000) / ctx.sampleRate)
  // Large, dark, endless-seeming room: noise that fades and loses its highs with time.
  const room = ctx.createConvolver(); room.normalize = true
  room.buffer = buffer(ctx, echoSeconds, 2, (d, r) => { let y = 0; for (let i = 0; i < d.length; i++) { const s = i / r, a = 0.55 * Math.exp(-s * 1.4) + 0.04; y += (rnd() - y) * a; d[i] = y * Math.min(1, s / 0.02) * Math.exp((-6.5 * s) / echoSeconds) } })
  const echo = ctx.createGain(); echo.gain.value = 2; echo.connect(room).connect(out)
  const drive = new Float32Array(1025); for (let i = 0; i < 1025; i++) drive[i] = Math.tanh((i / 512 - 1) * 2.6) / Math.tanh(2.6)
  return { ctx, out, echo, white, brown, grit, room: room.buffer, drive }
}

/** Gain that rises to `g`, then dies away by 50 dB and closes; an exponential ramp cannot reach zero itself. */
function envelope(v: Voice, t: number, attack: number, dur: number, g: number) { const e = v.k.ctx.createGain(); e.gain.setValueAtTime(1e-4, t); e.gain.exponentialRampToValueAtTime(Math.max(g, 2e-4), t + attack); e.gain.exponentialRampToValueAtTime(Math.max(g * 0.003, 1e-4), t + dur - Math.min(0.02, dur * 0.1)); e.gain.linearRampToValueAtTime(0, t + dur); e.connect(v.out); e.connect(v.wet); v.end = Math.max(v.end, t + dur); return e }
interface Tone { at?: number; f: number; to?: number; bend?: number; dur: number; g: number; attack?: number; type?: OscillatorType; drive?: boolean }
/** Note that may slide from `f` to `to`. With `drive` it gets overtones, so that small phone speakers can still carry a deep one. */
function tone(v: Voice, o: Tone) {
  const { ctx } = v.k, t = v.t + (o.at ?? 0), s = ctx.createOscillator(); s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.bend ?? o.dur))
  const e = envelope(v, t, o.attack ?? 0.004, o.dur, o.g); if (o.drive) { const w = ctx.createWaveShaper(); w.curve = v.k.drive; s.connect(w).connect(e) } else s.connect(e); s.start(t); s.stop(t + o.dur + 0.02)
}
interface Noise { at?: number; from?: 'white' | 'brown' | 'grit'; type?: BiquadFilterType; f: number; to?: number; q?: number; dur: number; g: number; attack?: number; rate?: number; tremble?: number }
/** Filtered noise; the filter may move from `f` to `to`, and `tremble` shakes the loudness unevenly. */
function noise(v: Voice, o: Noise) {
  const { ctx } = v.k, t = v.t + (o.at ?? 0), b = v.k[o.from ?? 'white'], s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = loopEnd.get(b) ?? b.duration; s.playbackRate.value = o.rate ?? 1
  const f = ctx.createBiquadFilter(); f.type = o.type ?? 'lowpass'; f.Q.value = o.q ?? 0.5; const top = ctx.sampleRate * 0.45; f.frequency.setValueAtTime(Math.min(o.f, top), t); if (o.to) f.frequency.exponentialRampToValueAtTime(Math.min(o.to, top), t + o.dur)
  const e = envelope(v, t, o.attack ?? 0.004, o.dur, o.g)
  if (o.tremble) { const m = ctx.createGain(), n = Math.max(4, Math.ceil(o.dur * 14)), c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = 1 - o.tremble * Math.random(); m.gain.setValueCurveAtTime(c, t, o.dur); s.connect(f).connect(m).connect(e) } else s.connect(f).connect(e)
  s.start(t, Math.random() * b.duration * 0.6); s.stop(t + o.dur + 0.02)
}

const SEMI = 2 ** (1 / 12)
/** The recipes. `z` is the size of the event, 0..1: larger is deeper, longer and echoes more. */
const RECIPES: Record<SoundName, (v: Voice, z: number) => void> = {
  crater(v, z) {
    const low = 95 * 2 ** (-1.5 * z), d = 0.5 + 1.6 * z; v.wet.gain.value = 0.25 + 0.4 * z
    tone(v, { f: low * 3.2, to: low, bend: 0.09, dur: d, g: 0.75, drive: true }); noise(v, { f: 6500 - 3000 * z, to: 130, dur: 0.35 + 0.9 * z, g: 0.6 }); noise(v, { from: 'grit', type: 'bandpass', f: 1500 - 900 * z, q: 0.6, at: 0.06, attack: 0.05, dur: 0.8 + 1.8 * z, g: 0.55, rate: 1.1 - 0.6 * z })
    if (z > 0.35) noise(v, { from: 'brown', f: 190, to: 60, attack: 0.12, dur: 1 + 3 * z, g: 0.75 * z, tremble: 0.6 })
  },
  merge(v, z) {
    const low = 74 * 2 ** (-0.9 * z), d = 2 + 2.6 * z; v.wet.gain.value = 0.55
    tone(v, { f: low * 3, to: low, bend: 0.16, dur: d * 0.7, g: 0.7, drive: true }); tone(v, { f: low * 1.5, to: low * 0.7, attack: 0.2, dur: d, g: 0.35, type: 'triangle' })
    noise(v, { f: 3600, to: 90, dur: d * 0.6, attack: 0.02, g: 0.5 }); noise(v, { from: 'brown', f: 260, to: 55, attack: 0.25, dur: d, g: 0.8, tremble: 0.55 }); noise(v, { from: 'grit', type: 'bandpass', f: 700, to: 260, q: 0.5, at: 0.1, attack: 0.2, dur: d * 0.8, g: 0.55, rate: 0.55 })
  },
  breakup(v, z) {
    const low = 88 * 2 ** (-1.1 * z), d = 2.2 + 2 * z; v.wet.gain.value = 0.55
    for (const [at, g] of [[0, 0.75], [0.11, 0.45], [0.27, 0.3]]) { tone(v, { at, f: low * 3.6, to: low * (1 - at), bend: 0.1, dur: 0.9 + z, g, drive: true }); noise(v, { at, f: 8000, to: 180, dur: 0.5 + 0.6 * z, g: g * 0.8 }) }
    noise(v, { from: 'grit', type: 'highpass', f: 260, at: 0.08, attack: 0.08, dur: d, g: 0.75, rate: 0.75 }); noise(v, { from: 'brown', f: 320, to: 60, attack: 0.1, dur: d * 0.9, g: 0.7, tremble: 0.7 })
  },
  graze(v, z) {
    v.wet.gain.value = 0.5; const d = 1.5 + 1.2 * z
    noise(v, { type: 'bandpass', f: 320, to: 1900, q: 1.1, attack: 0.28, dur: 0.75, g: 0.55, tremble: 0.5 }); noise(v, { type: 'bandpass', at: 0.42, f: 1700, to: 160, q: 0.9, attack: 0.05, dur: d, g: 0.6, tremble: 0.6 })
    tone(v, { at: 0.36, f: 210 - 90 * z, to: 58 - 18 * z, bend: 0.12, dur: 1.1, g: 0.6, drive: true }); noise(v, { from: 'grit', type: 'bandpass', at: 0.45, f: 1100, q: 0.5, attack: 0.05, dur: d, g: 0.5, rate: 0.8 })
  },
  swallow(v, z) {
    v.wet.gain.value = 0.6; const d = 0.9 + 0.7 * z
    noise(v, { type: 'bandpass', f: 2400, to: 90, q: 2.2, attack: d * 0.8, dur: d, g: 0.75 }); tone(v, { f: 420, to: 38, dur: d * 1.05, attack: d * 0.7, g: 0.4, type: 'triangle' })
    tone(v, { at: d * 0.86, f: 96, to: 34, bend: 0.4, dur: 1.4 + z, g: 0.75, drive: true }); noise(v, { from: 'brown', at: d * 0.86, f: 150, to: 45, attack: 0.03, dur: 1.6 + z, g: 0.7 })
  },
  disruption(v, z) {
    v.wet.gain.value = 0.6; const d = 3 + z
    tone(v, { f: 118 - 40 * z, to: 47 - 12 * z, attack: 0.5, dur: d, g: 0.26, type: 'sawtooth', drive: true }); tone(v, { f: 121 - 40 * z, to: 44 - 12 * z, attack: 0.6, dur: d, g: 0.22, type: 'sawtooth' })
    noise(v, { type: 'bandpass', f: 1500, to: 210, q: 0.8, attack: 0.7, dur: d, g: 0.55, tremble: 0.9 }); noise(v, { from: 'grit', type: 'bandpass', f: 900, to: 420, q: 0.5, attack: 0.9, at: 0.2, dur: d, g: 0.8, rate: 0.6 }); noise(v, { from: 'brown', f: 210, to: 60, attack: 0.6, dur: d + 0.6, g: 0.65, tremble: 0.7 })
  },
  supernova(v) {
    v.wet.gain.value = 0.85; const t = 0.42
    noise(v, { type: 'bandpass', f: 300, to: 3800, q: 1.4, attack: t * 0.95, dur: t + 0.05, g: 0.32 })
    tone(v, { at: t, f: 190, to: 31, bend: 0.5, dur: 4.6, g: 0.9, drive: true }); tone(v, { at: t, f: 62, to: 24, attack: 0.05, dur: 6, g: 0.45, type: 'triangle' }); noise(v, { at: t, f: 13000, to: 110, dur: 3.4, g: 0.85 })
    noise(v, { at: t, from: 'brown', f: 420, to: 48, attack: 0.3, dur: 6.5, g: 0.95, tremble: 0.55 }); noise(v, { at: t + 0.5, type: 'bandpass', f: 5200, to: 900, q: 0.7, attack: 1, dur: 5, g: 0.09 })
    for (const [i, f] of [523.3, 784, 1174.7].entries()) tone(v, { at: t + 0.6 + i * 0.25, f, to: f * 0.985, attack: 1.2, dur: 5, g: 0.035 })
  },
  explosion(v, z) {
    const low = 92 * 2 ** (-1.2 * z), d = 2.4 + 2 * z; v.wet.gain.value = 0.6
    tone(v, { f: low * 4, to: low, bend: 0.14, dur: d * 0.8, g: 0.85, drive: true }); noise(v, { f: 11000, to: 140, dur: 1 + z, g: 0.8 }); noise(v, { from: 'brown', f: 400, to: 55, attack: 0.08, dur: d, g: 0.85, tremble: 0.6 }); noise(v, { from: 'grit', type: 'highpass', f: 320, at: 0.1, attack: 0.1, dur: d, g: 0.55, rate: 0.8 })
  },
  stage(v, z) { v.wet.gain.value = 0.9; const root = 392 * 2 ** (-1.4 * z); for (const [i, r] of [0.5, 1, 1.5, 2, 2.52].entries()) tone(v, { at: i * 0.13, f: root * r, attack: 0.35, dur: 3.4, g: 0.11 / (1 + i * 0.35), type: i < 2 ? 'triangle' : 'sine' }) },
  /** Gravitational waves of two merging holes, played as sound: f grows as (time left)^(−3/8), loudness as f^(2/3), then the new hole rings down. */
  chirp(v, z) {
    v.wet.gain.value = 0.35; const { ctx } = v.k, T = 1.7, n = 240, peak = 620 * 2 ** (-2 * z), f = new Float32Array(n), a = new Float32Array(n); for (let i = 0; i < n; i++) { const left = 1 - (i / (n - 1)) * 0.9995; f[i] = Math.min(peak, 58 * 2 ** (-0.5 * z) * left ** -0.375); a[i] = 0.75 * (f[i] / peak) ** (2 / 3) * Math.min(1, i / 20) }
    const last = f[n - 1], s = ctx.createOscillator(), w = ctx.createWaveShaper(), g = ctx.createGain(); w.curve = v.k.drive; s.frequency.setValueCurveAtTime(f, v.t, T); g.gain.setValueCurveAtTime(a, v.t, T)
    g.gain.setTargetAtTime(0, v.t + T + 0.001, 0.07); s.connect(w).connect(g); g.connect(v.out); g.connect(v.wet); s.start(v.t); s.stop(v.t + T + 0.7); v.end = v.t + T + 0.7
    tone(v, { at: T, f: last * 0.5, to: 34, bend: 0.5, dur: 1.6, g: 0.5, drive: true })
  },
  click(v) { tone(v, { f: 1500, to: 950, dur: 0.035, attack: 0.002, g: 0.13 }) },
  select(v) { v.wet.gain.value = 0.12; tone(v, { f: 880, dur: 0.09, g: 0.12 }); tone(v, { at: 0.03, f: 1320, dur: 0.1, g: 0.07 }) },
  place(v, z) { v.wet.gain.value = 0.35; const f = 330 * 2 ** (-1.2 * z); tone(v, { f: f * 0.6, to: f, bend: 0.07, dur: 0.42, g: 0.4 }); tone(v, { at: 0.05, f: f * 1.5, dur: 0.5, g: 0.14 }); noise(v, { f: 900, to: 200, dur: 0.12, g: 0.16 }) },
  launch(v, z) { v.wet.gain.value = 0.4; noise(v, { type: 'bandpass', f: 380, to: 2600, q: 0.9, attack: 0.09, dur: 0.6, g: 0.42 }); tone(v, { f: 150, to: 460 - 200 * z, dur: 0.45, attack: 0.02, g: 0.22, type: 'triangle' }) },
  remove(v) { v.wet.gain.value = 0.3; tone(v, { f: 520, to: 130, dur: 0.26, g: 0.24, type: 'triangle' }); noise(v, { type: 'bandpass', f: 2600, to: 320, q: 0.8, dur: 0.24, g: 0.18 }) },
  undo(v) { v.wet.gain.value = 0.15; tone(v, { f: 620, to: 415, dur: 0.14, g: 0.16 }) },
  play(v) { v.wet.gain.value = 0.15; tone(v, { f: 392, dur: 0.12, g: 0.14 }); tone(v, { at: 0.07, f: 392 * SEMI ** 7, dur: 0.2, g: 0.14 }) },
  pause(v) { v.wet.gain.value = 0.15; tone(v, { f: 392 * SEMI ** 7, dur: 0.12, g: 0.14 }); tone(v, { at: 0.07, f: 392, dur: 0.2, g: 0.14 }) },
  saved(v) { v.wet.gain.value = 0.4; for (const [i, n] of [0, 4, 7, 12].entries()) tone(v, { at: i * 0.075, f: 523.3 * SEMI ** n, dur: 0.45, g: 0.12 }) },
  photo(v) { for (const at of [0, 0.09]) noise(v, { at, type: 'bandpass', f: 3400, to: 1700, q: 1.2, dur: 0.05, attack: 0.002, g: 0.4 }) },
  warn(v) { v.wet.gain.value = 0.15; for (const at of [0, 0.14]) tone(v, { at, f: 233, dur: 0.13, g: 0.2, type: 'triangle' }) },
}

/** Starts a sound a moment from now, so that its attack is never cut off; returns the moment it ends and a function that takes it off the graph. */
export function play(k: Kit, h: Heard, at = k.ctx.currentTime + 0.012): { end: number; stop: () => void } {
  const out = k.ctx.createGain(), wet = k.ctx.createGain(), nodes: AudioNode[] = [out, wet]; out.gain.value = h.gain; wet.gain.value = 0; const send = k.ctx.createGain(); send.gain.value = h.gain; nodes.push(send); wet.connect(send).connect(k.echo)
  if (h.pan && k.ctx.createStereoPanner) { const p = k.ctx.createStereoPanner(); p.pan.value = Math.min(1, Math.max(-1, h.pan)); nodes.push(p); out.connect(p).connect(k.out) } else out.connect(k.out)
  const v: Voice = { k, out, wet, t: at, end: at }; RECIPES[h.name](v, h.size); return { end: v.end, stop: () => nodes.forEach(n => n.disconnect()) }
}
/** Endless noise for the ambience. */
export function loop(k: Kit, from: 'white' | 'brown' | 'grit', type: BiquadFilterType, f: number, q: number, out: AudioNode) {
  const { ctx } = k, b = k[from], s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(); s.buffer = b; s.loop = true; s.loopEnd = loopEnd.get(b) ?? b.duration; filter.type = type; filter.frequency.value = f; filter.Q.value = q; gain.gain.value = 0; s.connect(filter).connect(gain).connect(out); s.start(); return { source: s, filter, gain }
}
/** Last stage: a limiter, then a curve that cannot exceed full scale whatever comes in. */
export function master(ctx: BaseAudioContext): { input: GainNode } {
  const input = ctx.createGain(), c = ctx.createDynamicsCompressor(), s = ctx.createWaveShaper(); c.threshold.value = -12; c.knee.value = 10; c.ratio.value = 12; c.attack.value = 0.003; c.release.value = 0.25
  const curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)) } s.curve = curve; input.connect(c).connect(s).connect(ctx.destination); return { input }
}
