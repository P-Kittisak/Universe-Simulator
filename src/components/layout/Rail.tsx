import { Boxes, ChartLine, Orbit, SlidersHorizontal, Tags, Waypoints, Wrench } from 'lucide-react'
import * as A from '@/app/actions'
import { useEditor, useSelection, useSettings } from '@/state/stores'
import { useT } from '@/localization'
import { IconButton } from '../ui'

/** Desktop: narrow bar at the left edge that opens the panels. */
export function Rail() {
  const { t } = useT(), left = useEditor(s => s.left), chart = useEditor(s => s.dialog === 'chart'), s = useSettings()
  return <nav className="rail" aria-label={t('menu.view')}><IconButton icon={Boxes} label={t('panel.library')} hint="L" on={left === 'library'} onClick={() => A.openPanel('library')} /><IconButton icon={Orbit} label={t('panel.explorer')} hint="O" on={left === 'explorer'} onClick={() => A.openPanel('explorer')} /><IconButton icon={Waypoints} label={t('panel.scenarios')} hint="P" on={left === 'scenarios'} onClick={() => A.openPanel('scenarios')} /><hr /><IconButton icon={ChartLine} label={t('dialog.chart')} on={chart} onClick={() => A.openDialog(chart ? null : 'chart')} /><IconButton icon={Tags} label={t('view.labels')} hint="N" on={s.labels} onClick={() => s.set({ labels: !s.labels })} /><IconButton icon={SlidersHorizontal} label={t('dialog.simulation')} onClick={() => A.openDialog('simulation')} /></nav>
}
/** Phone: bottom navigation; every entry opens a sheet over the lower part of the screen. */
export function BottomNav({ tools, setTools }: { tools: boolean; setTools: (v: boolean) => void }) {
  const { t } = useT(), left = useEditor(s => s.left), sheet = useEditor(s => s.sheet), sel = useSelection(s => s.id), open = (l: 'library' | 'explorer' | 'scenarios') => { setTools(false); useEditor.setState(s => ({ sheet: false, left: s.left === l ? null : l })) }
  const items = [{ k: 'panel.library', icon: Boxes, on: left === 'library', f: () => open('library') }, { k: 'panel.explorer', icon: Orbit, on: left === 'explorer', f: () => open('explorer') }, { k: 'panel.scenarios', icon: Waypoints, on: left === 'scenarios', f: () => open('scenarios') }, { k: 'menu.tools', icon: Wrench, on: tools, f: () => { setTools(!tools); useEditor.setState({ left: null, sheet: false }) } }, { k: 'panel.inspector', icon: SlidersHorizontal, on: sheet, off: sel === null, f: () => { setTools(false); useEditor.setState({ left: null, sheet: !sheet }) } }]
  return <nav className="bottomnav" aria-label={t('menu.more')}>{items.map(({ k, icon: I, on, off, f }) => <button key={k} type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={off} onClick={f}><I size={20} strokeWidth={1.6} /><span>{t(k)}</span></button>)}</nav>
}
