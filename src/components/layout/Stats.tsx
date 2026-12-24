import { useEffect, useState } from 'react'
import { particles } from '../viewport/Viewport'
import { view } from '@/rendering/view'
import { useSettings, useSimulation, useTimeline } from '@/state/stores'
import { num, quantity, speedText } from '@/utils/format'
import { useT } from '@/localization'

export function Stats() {
  const { t, lang } = useT(), s = useSimulation(x => x.stats), speed = useTimeline(x => x.speed), q = useSettings(x => x.quality), [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(i) }, [])
  const rows: [string, string][] = [['fps', num(Math.round(view.fps), lang)], ['objects', num(s?.n ?? 0, lang)], ['particles', num(particles.count, lang, 6)], ['physics', `${(s?.physicsMs ?? 0).toFixed(1)} ms`], ['render', `${view.renderMs.toFixed(1)} ms`], ['step', s?.dt ? quantity('time', s.dt, lang, false, 3) : '–'], ['scale', speedText(speed, lang)], ['quality', t(`quality.${q}`)]]
  return <dl className="stats">{rows.map(([k, v]) => <div key={k}><dt>{t(`stats.${k}`)}</dt><dd>{v}</dd></div>)}</dl>
}
