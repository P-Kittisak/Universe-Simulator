import { view } from '@/rendering/view'

/** Picture of the next frame, cropped to the wanted shape. Size 0 keeps the full canvas. Resolves to null when no frame arrives. */
export function capture(w: number, h: number, type = 'image/webp'): Promise<Blob | null> {
  return new Promise(res => {
    const give = setTimeout(() => { view.capture = null; res(null) }, 1500)
    view.capture = c => { clearTimeout(give); const W = w || c.width, H = h || c.height, o = document.createElement('canvas'); o.width = W; o.height = H; const k = Math.max(W / c.width, H / c.height), x = o.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(c, (W - c.width * k) / 2, (H - c.height * k) / 2, c.width * k, c.height * k); o.toBlob(res, type, 0.86) }
  })
}
