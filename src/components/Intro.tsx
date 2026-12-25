import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntro, useSettings } from '@/state/stores'
import { useT } from '@/localization'
import { closeIntro, seenIntro } from '@/services/intro'
import { IconButton } from './ui'

type Phase = 'loading' | 'playing' | 'paused' | 'ended'
/** The one minute film. Opens by itself on the first visit; browsers often allow it only without sound until the first touch. */
export function Intro() {
  const { t, lang } = useT(), box = useRef<HTMLDivElement>(null), v = useRef<HTMLVideoElement>(null), [phase, setPhase] = useState<Phase>('loading'), [muted, setMuted] = useState(false), [part, setPart] = useState(0), byHand = useIntro(s => s.byHand)
  const [src] = useState(() => `${import.meta.env.BASE_URL}intro/${innerHeight > innerWidth ? 'tall' : 'wide'}-${lang}.mp4`)
  const quiet = (m: boolean) => { v.current!.muted = m; setMuted(m) }
  const run = () => { const e = v.current!; e.play().catch(() => { if (e.muted) { setPhase('paused'); return } quiet(true); e.play().catch(() => setPhase('paused')) }) }
  /** Early in the film the music starts over, so that nothing of it is missed. */
  const sound = () => { const e = v.current!; if (muted && e.currentTime < 12) e.currentTime = 0; quiet(!muted); if (muted && e.paused) run() }
  const toggle = () => { const e = v.current!; if (e.ended || phase === 'ended') again(); else if (e.paused) run(); else e.pause() }
  const again = () => { v.current!.currentTime = 0; setPhase('loading'); run() }
  const keys = useRef({ toggle, sound }); keys.current = { toggle, sound }

  useEffect(() => {
    const e = v.current!, s = useSettings.getState(), calm = !byHand && (matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData); if (!e.getAttribute('src')) e.src = src; e.volume = Math.min(1, 0.25 + 0.75 * s.volume); quiet(!s.sound); box.current?.focus()
    if (calm) setPhase('paused'); else run()
    // While the film is open the keys belong to it, not to the simulation behind it.
    const key = (k: KeyboardEvent) => {
      const button = (k.target as HTMLElement).closest?.('button'); k.stopPropagation()
      if (k.key === 'Escape') closeIntro(); else if (k.key === ' ' && !button) { k.preventDefault(); keys.current.toggle() } else if (k.key.toLowerCase() === 'm' && !k.ctrlKey && !k.metaKey) keys.current.sound()
      else if (k.key === 'Tab') { const f = [...box.current!.querySelectorAll('button')], i = f.indexOf(document.activeElement as HTMLButtonElement); k.preventDefault(); f[(i + (k.shiftKey ? -1 : 1) + f.length) % f.length]?.focus() }
    }
    const hide = () => { if (document.hidden) e.pause() }; addEventListener('keydown', key, true); document.addEventListener('visibilitychange', hide); return () => { removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', hide); e.pause(); e.removeAttribute('src'); e.load() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={`intro ${phase}`} role="dialog" aria-modal="true" aria-label={t('intro.title')} tabIndex={-1}>
    <video ref={v} src={src} playsInline preload="auto" onClick={() => (muted && phase === 'playing' ? sound() : toggle())} onPlaying={() => setPhase('playing')} onWaiting={() => setPhase(p => (p === 'playing' ? 'loading' : p))} onPause={e => { if (!e.currentTarget.ended) setPhase('paused') }} onEnded={() => { seenIntro(); setPhase('ended') }} onTimeUpdate={e => setPart(e.currentTarget.currentTime / (e.currentTarget.duration || 60))} onError={e => { if (e.currentTarget.getAttribute('src')) closeIntro(true) }} />
    {phase === 'loading' && <i className="wait" aria-hidden="true" />}
    {phase === 'paused' && <button type="button" className="big" aria-label={t('intro.play')} onClick={run}><Play size={34} fill="currentColor" /></button>}
    {phase === 'ended' && <div className="after"><h1>{t('app.name')}</h1><div><button type="button" onClick={again}><RotateCcw size={17} />{t('intro.again')}</button><button type="button" className="go" onClick={() => closeIntro()}>{t('intro.enter')}</button></div></div>}
    {phase !== 'ended' && <><button type="button" className="skip" onClick={() => closeIntro()}>{t('intro.skip')}</button>
      <div className="controls"><IconButton icon={phase === 'paused' ? Play : Pause} label={t(phase === 'paused' ? 'intro.play' : 'intro.pause')} onClick={toggle} />{muted ? <button type="button" className="unmute" onClick={sound}><VolumeX size={18} />{t('intro.sound')}</button> : <IconButton icon={Volume2} label={t('sound.mute')} onClick={sound} />}</div><b className="bar" style={{ width: `${part * 100}%` }} /></>}
  </div>
}
