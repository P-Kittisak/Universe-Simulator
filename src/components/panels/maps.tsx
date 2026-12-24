import { useEffect, useRef } from 'react'
import { surfaceGrid } from '@/rendering/materials/textures'
import { surfaceLook, tempRange } from '@/rendering/objects/look'
import { BANDS, type BodyData } from '@/types/body'
import { quantity } from '@/utils/format'
import { useT } from '@/localization'

type Layer = 'aerial' | 'temperature' | 'elevation'
const HEAT: [number, number, number, number][] = [[0, 5, 0, 60], [0.2, 0, 60, 255], [0.4, 0, 235, 235], [0.6, 90, 240, 60], [0.8, 255, 210, 0], [0.93, 255, 60, 0], [1, 255, 255, 255]]
const heat = (t: number): [number, number, number] => { t = Math.min(1, Math.max(0, t)); for (let i = 1; i < HEAT.length; i++) if (t <= HEAT[i][0]) { const a = HEAT[i - 1], b = HEAT[i], k = (t - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k] } return [255, 255, 255] }

/** Flat map of the whole surface. Temperature = climate band minus 6.5 K per km above sea level. */
export function SurfaceMap({ b, layer }: { b: BodyData; layer: Layer }) {
  const c = useRef<HTMLCanvasElement>(null), { t } = useT(), T = b.climate?.T, tick = Math.round((b.climate?.mean ?? b.temperature) * 4) + Math.round((b.climate?.ocean ?? 0) * 200) * 1e4
  useEffect(() => {
    let timer = 0, tries = 0
    const draw = () => {
      const relief = b.visual.relief ?? Math.min(9000, b.radius * 0.004), g = surfaceGrid(b, relief), x = c.current?.getContext('2d'); if (!x) return
      if (!g) { if (tries++ < 20) timer = window.setTimeout(draw, 400); return }
      const im = x.createImageData(256, 128), d = im.data, look = surfaceLook(b, b.temperature), [lo, hi] = tempRange(b); let sea = -1e9
      if (look.ocean > 0.001) { const s = Array.from({ length: 64 }, () => 0), e = Math.max(...g.h.subarray(0).filter((_, i) => i % 7 === 0)), f = -relief; let sum = 0; for (let y = 0; y < 128; y++) { const w = Math.sin(((y + 0.5) / 128) * Math.PI); for (let i = 0; i < 256; i++) { s[Math.min(63, Math.max(0, Math.floor(((g.h[y * 256 + i] - f) / (e - f)) * 63.99)))] += w; sum += w } } let acc = 0; for (let k = 0; k < 64; k++) { acc += s[k] / sum; if (acc >= look.ocean) { sea = f + ((k + 1) / 64) * (e - f); break } } }
      for (let y = 0; y < 128; y++) {
        const f = Math.min(BANDS - 1.001, Math.max(0, ((1 + Math.sin((0.5 - (y + 0.5) / 128) * Math.PI)) / 2) * BANDS - 0.5)), i = Math.floor(f), band = T ? T[i] + (T[i + 1] - T[i]) * (f - i) : b.temperature, ice = b.climate ? b.climate.ice[i] : 0
        for (let q = 0; q < 256; q++) { const k = y * 256 + q, o = k * 4, h = g.h[k], wet = h < sea; let r = g.rgb[o], v = g.rgb[o + 1], u = g.rgb[o + 2]
          if (layer === 'temperature') [r, v, u] = heat((band + b.heat - Math.max(0, h - Math.max(sea, 0)) * 0.0065 - lo) / (hi - lo)); else if (layer === 'elevation') { const e = Math.sign(h) * Math.sqrt(Math.abs(h) / relief), s = 128 + 127 * e; r = wet ? s * 0.45 : s; v = wet ? s * 0.65 : s; u = wet ? 46 + s * 0.75 : s } else { if (wet && ice < 0.5) { const s = Math.min(1, (sea - h) / (relief * 0.4)); r = 34 - 22 * s; v = 78 - 46 * s; u = 120 - 48 * s } else if (wet) { r = 214; v = 224; u = 234 } else if (look.dry > 0) { const m = (r + v + u) / 3; r += (m * 1.25 - r) * look.dry; v += (m - v) * look.dry; u += (m * 0.7 - u) * look.dry } }
          d[o] = r; d[o + 1] = v; d[o + 2] = u; d[o + 3] = 255 }
      }
      x.putImageData(im, 0, 0)
    }
    draw(); return () => clearTimeout(timer)
  }, [b.id, layer, tick, b.visual.seed, b.visual.map])
  const title = t(layer === 'aerial' ? 'climate.mapA' : layer === 'temperature' ? 'climate.mapT' : 'climate.mapH'), [lo, hi] = tempRange(b)
  return <figure className="map"><canvas ref={c} width={256} height={128} role="img" aria-label={title} /><figcaption>{title}{layer === 'temperature' && <span className="scale"><i>{Math.round(lo)} K</i><b style={{ background: `linear-gradient(90deg, ${HEAT.map(h => `rgb(${h[1]} ${h[2]} ${h[3]}) ${h[0] * 100}%`).join()})` }} /><i>{Math.round(hi)} K</i></span>}</figcaption></figure>
}
/** Temperature from pole to pole with the freezing line. */
export function BandChart({ T }: { T: number[] }) {
  const lo = Math.min(...T, 260) - 5, hi = Math.max(...T, 285) + 5, X = (i: number) => 8 + (i / (BANDS - 1)) * 264, Y = (v: number) => 66 - ((v - lo) / (hi - lo)) * 60
  return <svg className="bands" viewBox="0 0 280 82" role="img" aria-label="T"><line x1="8" x2="272" y1={Y(273.15)} y2={Y(273.15)} className="ref" /><text x="272" y={Y(273.15) - 3} textAnchor="end">0 °C</text><polyline points={T.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} /><text x="8" y="80">90°S</text><text x="140" y="80" textAnchor="middle">0°</text><text x="272" y="80" textAnchor="end">90°N</text></svg>
}
/** Cut through the body: layers sorted by density, thickness from mass share and typical densities. */
export function Interior({ b }: { b: BodyData }) {
  const { t, lang } = useT(), rho = { iron: 11500, silicate: 4500, water: 1600, helium: 900, hydrogen: 600 }, c = b.composition, parts = (['iron', 'silicate', 'water', 'helium', 'hydrogen'] as const).map(m => ({ m, v: c[m] / rho[m] })).filter(p => p.v > 0), sum = parts.reduce((a, p) => a + p.v, 0) || 1
  const col: Record<string, [string, string]> = { iron: ['#ffe2a0', '#e58a2c'], silicate: ['#c4552a', '#6e2f1e'], water: ['#6fa8d8', '#2f5f96'], helium: ['#d9c08a', '#a98a55'], hydrogen: ['#d8b48c', '#a57a55'] }; let acc = 0; const rings = parts.map(p => { const from = Math.cbrt(acc); acc += p.v / sum; const r = Math.cbrt(acc); return { ...p, r, d: (r - from) * b.radius } }).reverse()
  return <div className="interior"><svg viewBox="0 0 120 120" role="img" aria-label={t('comp.interior')}><defs>{rings.map(r => <radialGradient key={r.m} id={`g-${r.m}`} cx="60" cy="60" r={r.r * 54} gradientUnits="userSpaceOnUse"><stop offset="0.35" stopColor={col[r.m][0]} /><stop offset="1" stopColor={col[r.m][1]} /></radialGradient>)}<radialGradient id="g-shell" cx="0.35" cy="0.3"><stop offset="0" stopColor={b.visual.color} /><stop offset="1" stopColor="#0c0f16" /></radialGradient></defs><circle cx="60" cy="60" r="56" fill="url(#g-shell)" /><g>{rings.map(r => <path key={r.m} d={`M60 60 L60 ${60 - r.r * 54} A${r.r * 54} ${r.r * 54} 0 1 1 ${60 - r.r * 54} 60 Z`} fill={`url(#g-${r.m})`} />)}</g></svg><ul>{[...rings].map(r => <li key={r.m}><i style={{ background: col[r.m][1] }} />{t(`mat.${r.m}`)}<b>{quantity('length', r.d, lang, true, 3)}</b></li>)}</ul></div>
}
