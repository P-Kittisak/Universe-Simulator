import { QUALITIES, notify, useSettings } from '@/state/stores'

let sum = 0, n = 0, slow = 0, settle = 4
/** Steps the quality down when two seconds in a row stay below 40 pictures per second. Never up again by itself, so it cannot flicker between levels. */
export function tickAdaptive(dt: number) {
  if (document.hidden || dt > 0.5) return; if (settle > 0) { settle -= dt; return }
  sum += dt; n++; if (sum < 1) return; const fps = n / sum; sum = 0; n = 0; slow = fps < 40 ? slow + 1 : 0
  const s = useSettings.getState(), i = QUALITIES.indexOf(s.quality)
  if (slow >= 2 && s.autoQuality && i > 0) { slow = 0; settle = 4; s.set({ quality: QUALITIES[i - 1] }); notify('notice.quality', { level: `quality.${QUALITIES[i - 1]}` }) }
}
/** Loading a scene uploads textures and compiles shaders; those frames do not count. */
export const pauseAdaptive = () => { settle = 5; sum = n = slow = 0 }
