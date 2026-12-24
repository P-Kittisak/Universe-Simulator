import * as A from '@/app/actions'
import { rig } from '@/rendering/cameras/rig'
import { PLACE_MODES, useEditor, useObjects } from '@/state/stores'
import { useT } from '@/localization'
import { quantity } from '@/utils/format'
import { Range, Segment } from '../ui'

/** What the pointer does right now: placing an object or using a tool. */
export function Banner({ touch }: { touch: boolean }) {
  const { t, lang } = useT(), { place, mode, launchSpeed, tool } = useEditor()
  if (place) return <div className="banner" role="status"><p>{t(mode === 'launch' ? 'create.drag' : touch ? 'create.placeTouch' : 'create.place', { name: place.body.name })}</p><Segment label={t('menu.create')} value={mode} options={PLACE_MODES.map(id => ({ id, label: t(`mode.${id}`) }))} onChange={m => useEditor.setState({ mode: m })} />
    {mode === 'launch' && <label className="launch">{t('mode.launchSpeed')}<Range min={2} max={7} step={0.02} value={Math.log10(launchSpeed)} onChange={v => useEditor.setState({ launchSpeed: 10 ** v })} /><output>{quantity('speed', launchSpeed, lang, false, 3)}</output></label>}<button type="button" className="ghost" onClick={A.stopPlacing}>{t('create.done')}</button></div>
  if (tool !== 'select') return <div className="banner small" role="status"><p>{t(`hint.${tool}`)}</p><button type="button" className="ghost" onClick={() => A.setTool('select')}>{t('create.done')}</button></div>
  return null
}
export function Notices() {
  const { t } = useT(), list = useEditor(s => s.notices)
  return <div className="notices" role="log" aria-live="polite">{list.map(n => <div key={n.id} className={`notice ${n.tone}`}><span>{t(n.key, n.vars)}</span>{n.focus !== undefined && <button type="button" onClick={() => rig.focus(n.focus!)}>{t('notice.show')}</button>}</div>)}</div>
}
export function ContextMenu() {
  const { t, n } = useT(), menu = useEditor(s => s.menu), b = useObjects(s => (menu ? s.bodies.get(menu.id) : undefined)); if (!menu) return null
  const close = (f: () => void) => () => { useEditor.setState({ menu: null }); f() }, id = menu.id, items: [string, () => void, boolean?][] = b ? [['edit.focus', () => rig.focus(id)], ['panel.inspector', () => useEditor.setState({ sheet: true })], ['edit.duplicate', () => void A.duplicateBody(id)], ['action.circularise', () => void A.circularise(id), true], ['action.stop', () => A.stopMotion(id)], ['edit.resetObject', () => A.resetObject(id)], ['action.explode', () => A.act('explode', id), true], ...(b.star ? ([['action.supernova', () => A.act('supernova', id)]] as [string, () => void][]) : []), ['edit.delete', () => void A.removeBody(id)]] : [['create.library', () => useEditor.setState({ left: 'library' })], ['panel.scenarios', () => useEditor.setState({ left: 'scenarios' })], ['view.hide', () => useEditor.setState({ hidden: true })]]
  const w = 230, h = items.length * 34 + 40; return <div className="drop context" role="menu" style={{ left: Math.max(6, Math.min(menu.x, innerWidth - w - 8)), top: Math.max(6, Math.min(menu.y, innerHeight - h - 8)) }}>{b && <p>{n(b.name)}</p>}{items.map(([k, f, line]) => <button key={k} type="button" role="menuitem" className={line ? 'line' : ''} onClick={close(f)}>{t(k)}</button>)}</div>
}
