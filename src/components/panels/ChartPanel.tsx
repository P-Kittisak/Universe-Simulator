import { Download, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { SERIES, useRecording, type Sample, type Series } from '@/services/recorder'
import { useObjects, useSelection, useSimulation } from '@/state/stores'
import { clockText, natural, num, toUnit, unitName, type Quantity } from '@/utils/format'
import { useT } from '@/localization'
import { openDialog } from '@/app/actions'
import { IconButton } from '../ui'

const Q: Record<Series, Quantity | null> = { distance: 'length', speed: 'speed', eccentricity: null, temperature: 'temperature', mass: 'mass' }, W = 320, H = 84, L = 4, R = 4
/** One value over simulated time. Each value has its own small chart and its own scale; the pointer position is shared between all of them. */
function Line({ rows, k, at, onAt }: { rows: Sample[]; k: Series; at: number | null; onAt: (i: number | null) => void }) {
  const { t, lang } = useT(), r = useRef<SVGSVGElement>(null), ok = rows.filter(x => Number.isFinite(x[k])); if (ok.length < 2) return null
  let lo = Infinity, hi = -Infinity; for (const x of ok) { lo = Math.min(lo, x[k]); hi = Math.max(hi, x[k]) } const flat = (hi - lo) / (Math.abs(hi) || 1) < 1e-5, pad = flat ? Math.abs(hi) * 0.01 || 1 : (hi - lo) * 0.08, a = lo - pad, b = hi + pad, t0 = ok[0].t, t1 = ok.at(-1)!.t
  const X = (x: number) => L + ((x - t0) / (t1 - t0 || 1)) * (W - L - R), Y = (y: number) => H - 4 - ((y - a) / (b - a)) * (H - 8), u = Q[k] ? natural(Q[k]!, hi) : null, show = (y: number) => (u ? `${num(toUnit(y, u), lang, 5)} ${unitName(u.id, lang)}` : num(y, lang, 4)), i = at === null ? null : Math.min(ok.length - 1, at), cur = ok[i ?? ok.length - 1]
  const move = (cx: number) => { const q = r.current!.getBoundingClientRect(), x = t0 + ((cx - q.left) / q.width) * (t1 - t0); let best = 0; ok.forEach((s, j) => { if (Math.abs(s.t - x) < Math.abs(ok[best].t - x)) best = j }); onAt(best) }
  return <figure className="chart"><figcaption>{t(`chart.${k}`)}<b>{show(cur[k])}</b></figcaption>
    <svg ref={r} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${t(`chart.${k}`)}: ${show(lo)} – ${show(hi)}`} onPointerMove={e => move(e.clientX)} onPointerLeave={() => onAt(null)}><line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} /><path d={ok.map((s, j) => `${j ? 'L' : 'M'}${X(s.t).toFixed(1)} ${Y(s[k]).toFixed(1)}`).join('')} />{i !== null && <line className="cross" x1={X(cur.t)} x2={X(cur.t)} y1="0" y2={H} />}</svg>
    <p><span>{flat ? '' : `${show(lo)} – ${show(hi)}`}</span></p></figure>
}
export function ChartPanel() {
  const { t, n, lang } = useT(), rows = useRecording(), id = useSelection(s => s.id), b = useObjects(s => (id === null ? undefined : s.bodies.get(id))), epoch = useSimulation(s => s.epoch), [at, setAt] = useState<number | null>(null), i = at === null ? rows.length - 1 : Math.min(at, rows.length - 1)
  const csv = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([['t_s', 'distance_m', 'speed_m_s', 'eccentricity', 'temperature_K', 'mass_kg'].join() + '\n' + rows.map(r => [r.t, ...SERIES.map(k => r[k])].join()).join('\n')], { type: 'text/csv' })); a.download = `${b?.name ?? 'data'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  return <aside className="panel charts" aria-label={t('dialog.chart')}><header><h2>{t('dialog.chart')}{b && <small>{n(b.name)}</small>}</h2>{rows.length > 1 && <IconButton icon={Download} label="CSV" onClick={csv} />}<IconButton icon={X} label={t('panel.close')} onClick={() => openDialog(null)} /></header>
    <div className="scroll">{!b ? <p className="none">{t('chart.pick')}</p> : <>{SERIES.map(k => <Line key={k} rows={rows} k={k} at={at} onAt={setAt} />)}{rows[i] && <p className="note">{t('chart.time')}: {clockText(rows[i].t, epoch, lang).main}</p>}</>}</div></aside>
}
