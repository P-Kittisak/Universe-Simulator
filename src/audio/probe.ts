import { createAmbience, type Scene } from './ambience'
import type { Heard } from './hear'
import { createKit, master, play } from './synth'

/** Renders sounds without a loudspeaker, exactly as they would be heard; used by the tests and for looking at the waves. */
export async function render(seconds: number, sounds: (Heard & { at: number })[], scene?: Scene, ambienceVolume = 0.25): Promise<[Float32Array, Float32Array]> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100), main = master(ctx).input, kit = createKit(ctx, main); for (const s of sounds) play(kit, s, s.at)
  if (scene) { const air = ctx.createGain(); air.gain.value = ambienceVolume; air.connect(main); const echo = ctx.createGain(), room = ctx.createConvolver(); room.buffer = kit.room; echo.connect(room).connect(air); createAmbience({ ...kit, echo }, air, main).update(scene) }
  const b = await ctx.startRendering(); return [b.getChannelData(0), b.getChannelData(1)]
}
