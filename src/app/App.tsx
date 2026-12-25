import { useEffect, useRef, useState } from 'react'
import { About, Help } from '@/components/dialogs/Info'
import { Custom } from '@/components/dialogs/Custom'
import { Impact } from '@/components/dialogs/Impact'
import { Saves } from '@/components/dialogs/Saves'
import { SettingsDialog } from '@/components/dialogs/SettingsDialog'
import { Share } from '@/components/dialogs/Share'
import { SimulationDialog } from '@/components/dialogs/SimulationDialog'
import { BottomNav, Rail } from '@/components/layout/Rail'
import { Stats } from '@/components/layout/Stats'
import { TopBar } from '@/components/layout/TopBar'
import { ChartPanel } from '@/components/panels/ChartPanel'
import { Inspector } from '@/components/panels/Inspector'
import { LeftPanel } from '@/components/panels/LeftPanel'
import { Timeline } from '@/components/timeline/Timeline'
import { Toolbar } from '@/components/toolbars/Toolbar'
import { Banner, ContextMenu, Notices } from '@/components/viewport/Banner'
import { Viewport } from '@/components/viewport/Viewport'
import { overlay } from '@/components/viewport/overlay'
import { attachPointer } from '@/editor/pointer'
import { dropItem } from '@/editor/place'
import { useCompact } from '@/hooks/useCompact'
import { useT } from '@/localization'
import { rig } from '@/rendering/cameras/rig'
import { startRecorder } from '@/services/recorder'
import { importFile, openFirst, startAutosave } from '@/services/saves'
import { useEditor, useSelection, useIntro, useSettings, useSimulation } from '@/state/stores'
import { onKey, openDialog } from './actions'
import { Intro } from '@/components/Intro'
import { startSound } from '@/audio/sound'
import { exposeHandle } from './handle'
import { startSession } from './session'

const DIALOGS = { saves: Saves, settings: SettingsDialog, help: Help, about: About, simulation: SimulationDialog, share: Share, collision: Impact, custom: Custom }
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } })()

function Loading() {
  const { t } = useT(), ready = useSimulation(s => s.ready), [gone, setGone] = useState(false); useEffect(() => { if (ready) { const i = setTimeout(() => setGone(true), 900); return () => clearTimeout(i) } }, [ready])
  return gone ? null : <div className={ready ? 'loading done' : 'loading'} role="status"><svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"><circle cx="60" cy="60" r="11" fill="#f2b45c" /><g className="o1"><circle cx="60" cy="60" r="28" /><circle className="p" cx="88" cy="60" r="3.4" /></g><g className="o2"><circle cx="60" cy="60" r="48" /><circle className="p" cx="60" cy="12" r="5" /></g></svg><h1>{t('app.name')}</h1><p>{t('app.loading')}</p><small>{t('app.loadingSub')}</small></div>
}
export function App() {
  const { t, lang } = useT(); useEffect(() => { document.documentElement.lang = lang }, [lang])
  return webgl ? <Simulator /> : <div className="loading"><h1>{t('app.name')}</h1><p>{t('app.noWebgl')}</p></div>
}
function Simulator() {
  const o = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), compact = useCompact(), { hidden, left, dialog, sheet } = useEditor(), sel = useSelection(s => s.id !== null), [tools, setTools] = useState(false), { t } = useT()
  useEffect(() => { exposeHandle(); overlay.mount(o.current!); startSession(); const off = [attachPointer(stage.current!), startAutosave(), startRecorder(), startSound()]; addEventListener('keydown', onKey); void openFirst(); return () => { off.forEach(f => f()); removeEventListener('keydown', onKey) } }, [])
  useEffect(() => { rig.inset = hidden ? { left: 0, right: 0, bottom: 0 } : compact ? { left: 0, right: 0, bottom: left || (sheet && sel) ? innerHeight * 0.5 : 60 } : { left: left && innerWidth > 1100 ? 368 : 48, right: sel && innerWidth > 1100 ? 340 : 0, bottom: 40 } }, [hidden, compact, left, sel, sheet])
  const D = dialog && dialog !== 'chart' ? DIALOGS[dialog] : null, touch = matchMedia('(pointer: coarse)').matches
  return <>
    <Viewport /><div ref={o} className="overlay" aria-hidden="true" />
    <div ref={stage} className="stage" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/x-universe'), f = e.dataTransfer.files[0]; if (id) void dropItem(id, e.clientX, e.clientY); else if (f) void importFile(f) }} />
    {!hidden && <div className={compact ? 'ui compact' : 'ui'}>
      <TopBar compact={compact} />
      {!compact && <Rail />}
      <LeftPanel compact={compact} /><Inspector compact={compact} />
      {(!compact || tools) && <Toolbar />}
      <Timeline compact={compact} />{compact && <BottomNav tools={tools} setTools={setTools} />}
      <StatsGate />{dialog === 'chart' && <ChartPanel />}
      <Banner touch={touch} /><Notices /><ContextMenu />
      {D && <D close={() => openDialog(null)} />}
    </div>}
    {hidden && <button type="button" className="unhide" onClick={() => useEditor.setState({ hidden: false })}>{t('view.show')}</button>}
    <Loading /><IntroGate />
  </>
}
const IntroGate = () => (useIntro(s => s.open) ? <Intro /> : null)
const StatsGate = () => (useSettings(s => s.stats) ? <Stats /> : null)
