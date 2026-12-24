import { FastForward, History, Pause, Play, Rewind, RotateCcw, SkipBack, SkipForward, TriangleAlert } from 'lucide-react'
import { useRef } from 'react'
import * as A from '@/app/actions'
import { useSettings, useSimulation, useTimeline } from '@/state/stores'
import { useT } from '@/localization'
import { clockText, quantity, speedText } from '@/utils/format'
import { IconButton } from '../ui'

/** Recorded past as a bar: ticks are impacts and other events, a click goes back to that moment. */
function HistoryBar() {
  const { t, lang } = useT(), h = useTimeline(s => s.history), clock = useTimeline(s => s.clock), r = useRef<HTMLDivElement>(null), wait = useRef(0); if (h.length < 2) return <div className="history empty" title={t('sim.history')} />
  const a = h[0].t, b = Math.max(h.at(-1)!.t, clock), at = (x: number) => ((x - a) / (b - a || 1)) * 100, go = (x: number) => { const q = r.current!.getBoundingClientRect(), k = Math.min(1, Math.max(0, (x - q.left) / q.width)); const now = performance.now(); if (now - wait.current < 80) return; wait.current = now; A.jump(a + k * (b - a)) }
  return <div ref={r} className="history" role="slider" tabIndex={0} aria-label={t('sim.history')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at(clock))} aria-valuetext={quantity('time', clock - a, lang)} title={t('sim.history')} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); wait.current = 0; go(e.clientX) }} onPointerMove={e => { if (e.buttons) go(e.clientX) }} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopPropagation(); A.jump(clock + ((e.key === 'ArrowLeft' ? -1 : 1) * (b - a)) / 50) } }}>
    <i style={{ width: `${at(clock)}%` }} />{h.filter(p => p.events > 0).slice(-60).map(p => <u key={p.t} style={{ left: `${at(p.t)}%` }} />)}<s style={{ left: `${at(clock)}%` }} />
  </div>
}
export function Timeline({ compact }: { compact: boolean }) {
  const { t, lang } = useT(), { playing, speed, clock } = useTimeline(), epoch = useSimulation(s => s.epoch), limited = useSimulation(s => s.stats?.limited), si = useSettings(s => s.units), c = clockText(clock, epoch, lang), a = Math.abs(speed); void si
  let i = 0; A.SPEEDS.forEach((s, k) => { if (Math.abs(Math.log(s / a)) < Math.abs(Math.log(A.SPEEDS[i] / a))) i = k })
  return <footer className="timeline" aria-label={t('sim.history')}>
    <HistoryBar />
    <div className="transport">
      <IconButton icon={SkipBack} label={t('sim.stepBack')} hint="," onClick={() => A.step(-1)} />
      <IconButton icon={Rewind} label={speed < 0 ? t('sim.forward') : t('sim.reverse')} hint="B" on={speed < 0} onClick={A.reverse} />
      <IconButton icon={playing ? Pause : Play} label={playing ? t('sim.pause') : t('sim.play')} hint="Space" className="play" size={20} onClick={A.togglePlay} />
      <IconButton icon={SkipForward} label={t('sim.step')} hint="." onClick={() => A.step(1)} />
      <IconButton icon={RotateCcw} label={t('sim.reset')} onClick={() => void A.resetSimulation()} />
    </div>
    <div className="clock"><b>{c.main}</b><small>{c.sub || (epoch === null ? '' : quantity('time', clock, lang))}</small></div>
    <div className="speed">
      {!compact && <IconButton icon={History} label={t('sim.real')} on={speed === 1} onClick={() => A.setSpeed(1)} size={15} />}
      <button type="button" className="bump" aria-label={t('sim.slower')} title={`${t('sim.slower')} (−)`} onClick={() => A.bumpSpeed(-1)}>−</button>
      <input type="range" aria-label={t('sim.speed')} aria-valuetext={speedText(speed, lang)} min={0} max={A.SPEEDS.length - 1} step={1} value={i} style={{ '--p': `${(i / (A.SPEEDS.length - 1)) * 100}%` } as React.CSSProperties} onChange={e => A.setSpeed((Math.sign(speed) || 1) * A.SPEEDS[+e.target.value])} />
      <button type="button" className="bump" aria-label={t('sim.faster')} title={`${t('sim.faster')} (+)`} onClick={() => A.bumpSpeed(1)}>+</button>
      <output><FastForward size={13} />{speedText(speed, lang)}{limited && playing && <span title={t('sim.limited')} className="warn"><TriangleAlert size={13} /></span>}</output>
    </div>
  </footer>
}
