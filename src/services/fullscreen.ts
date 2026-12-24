import { notify } from '@/state/stores'

/** Older Safari knows only the prefixed names; Safari on many iPhones has neither. */
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type El = HTMLElement & { webkitRequestFullscreen?: () => void }

export const isFullscreen = () => !!(document.fullscreenElement ?? (document as Doc).webkitFullscreenElement)
/** Started from the home screen: there is no browser bar to hide. */
export const isInstalled = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !isFullscreen() || (navigator as Navigator & { standalone?: boolean }).standalone === true
export async function toggleFullscreen() {
  const d = document as Doc, e = document.documentElement as El
  try {
    if (isFullscreen()) { if (d.exitFullscreen) await d.exitFullscreen(); else d.webkitExitFullscreen?.() }
    else if (e.requestFullscreen) await e.requestFullscreen({ navigationUI: 'hide' })
    else if (e.webkitRequestFullscreen) e.webkitRequestFullscreen()
    else notify('notice.homeScreen')
  } catch { notify('notice.homeScreen') }
}
export function onFullscreen(f: () => void) { const n = ['fullscreenchange', 'webkitfullscreenchange']; n.forEach(x => document.addEventListener(x, f)); return () => n.forEach(x => document.removeEventListener(x, f)) }
