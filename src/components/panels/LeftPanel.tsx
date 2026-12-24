import { ChevronRight, X } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import * as A from '@/app/actions'
import { classify } from '@/objects/classify'
import { CATEGORIES, LIBRARY } from '@/objects/presets/library'
import { SCENARIOS, SCENARIO_GROUPS } from '@/objects/presets/scenarios'
import { rig } from '@/rendering/cameras/rig'
import { live } from '@/simulation/core/client'
import { useEditor, useObjects, useSelection, useSimulation } from '@/state/stores'
import { nameMatches } from '@/localization/names'
import { scenarioText, useT } from '@/localization'
import { IconButton, Segment } from '../ui'

const BASE = import.meta.env.BASE_URL
const Search = ({ value, onChange }: { value: string; onChange: (s: string) => void }) => { const { t } = useT(); return <input className="search" type="search" placeholder={t('panel.search')} aria-label={t('panel.search')} value={value} onChange={e => onChange(e.target.value)} /> }

function Library() {
  const { t, n } = useT(), cat = useEditor(s => s.category), active = useEditor(s => s.place?.itemId), [q, setQ] = useState(''), list = LIBRARY.filter(i => (q ? nameMatches(i.name, q) : i.category === cat))
  return <><Search value={q} onChange={setQ} />{!q && <div className="tabs" role="tablist">{CATEGORIES.map(c => <button key={c} type="button" role="tab" aria-selected={c === cat} className={c === cat ? 'on' : ''} onClick={() => useEditor.setState({ category: c })}>{t(`category.${c}`)}</button>)}</div>}
    <div className="items">{list.map(i => <button key={i.id} type="button" className={active === i.id ? 'item on' : 'item'} aria-pressed={active === i.id} draggable onDragStart={e => e.dataTransfer.setData('text/x-universe', i.id)} onClick={() => (active === i.id ? A.stopPlacing() : A.startPlacing(i.id))}><img src={`${BASE}thumbs/${i.id}.webp`} alt="" loading="lazy" width={96} height={96} /><span>{n(i.name)}</span></button>)}{!list.length && <p className="none">{t('panel.nothing')}</p>}</div>
    <button type="button" className="wide" onClick={() => A.openDialog('custom')}>{t('create.custom')}</button></>
}

const Row = memo(function Row({ id, depth, kids, open, toggle }: { id: number; depth: number; kids: boolean; open: boolean; toggle: (id: number) => void }) {
  const { t, n } = useT(), b = live.meta.get(id), on = useSelection(s => s.id === id); if (!b) return null
  return <div className={on ? 'row on' : 'row'} style={{ paddingLeft: 8 + depth * 14 }} role="treeitem" aria-selected={on} aria-expanded={kids ? open : undefined}>
    {kids ? <button type="button" className={open ? 'fold open' : 'fold'} aria-label={t('explorer.toggle', { name: b.name })} onClick={() => toggle(id)}><ChevronRight size={13} /></button> : <i className="fold" />}
    <button type="button" className="name" onClick={() => useSelection.getState().select(id)} onDoubleClick={() => rig.focus(id)}><i className="dot" style={{ background: b.visual.color }} />{n(b.name)}<small>{t(`class.${classify(b)}`)}</small></button>
  </div>
})
function Explorer() {
  const { t } = useT(), order = useObjects(s => s.order), parents = useObjects(s => s.parents), [q, setQ] = useState(''), [closed, setClosed] = useState<Set<number>>(new Set())
  const key = order.map(i => parents.get(i)).join(), rows = useMemo(() => {
    const kids = new Map<number, number[]>(), roots: number[] = [], out: { id: number; depth: number; kids: boolean }[] = [], done = new Set<number>()
    for (const id of order) { const p = parents.get(id) ?? -1; if (p !== id && order.includes(p)) kids.set(p, [...(kids.get(p) ?? []), id]); else roots.push(id) }
    const walk = (id: number, depth: number) => { if (done.has(id) || out.length > 600) return; done.add(id); const c = (kids.get(id) ?? []).sort((a, b) => dist(a) - dist(b)); out.push({ id, depth, kids: c.length > 0 }); if (!closed.has(id)) c.forEach(k => walk(k, Math.min(depth + 1, 6))) }, dist = (id: number) => { const a = live.pos(id), b = live.pos(parents.get(id) ?? -1); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }
    roots.forEach(r => walk(r, 0)); for (const id of order) if (!done.has(id) && ![...closed].some(c => (kids.get(c) ?? []).includes(id))) walk(id, 0); return out
  }, [order, key, closed]), list = q ? order.filter(i => nameMatches(live.meta.get(i)?.name ?? '', q)).map(id => ({ id, depth: 0, kids: false })) : rows
  const toggle = (id: number) => setClosed(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  return <><Search value={q} onChange={setQ} /><p className="count">{t('explorer.count', { n: order.length })}</p><div className="tree" role="tree">{list.map(r => <Row key={r.id} {...r} open={!closed.has(r.id)} toggle={toggle} />)}{!order.length && <p className="none">{t('explorer.empty')}</p>}{q && !list.length && <p className="none">{t('panel.nothing')}</p>}</div></>
}

function Scenarios() {
  const { t, lang } = useT(), [g, setG] = useState<string>('all'), [q, setQ] = useState(''), cur = useSimulation(s => s.scenarioId), s = q.trim().toLowerCase()
  const list = SCENARIOS.filter(x => (s ? [scenarioText(x.id, 'en'), scenarioText(x.id, 'th')].some(e => `${e.name} ${e.text}`.toLowerCase().includes(s)) : g === 'all' || x.group === g))
  return <><Search value={q} onChange={setQ} />{!s && <div className="tabs" role="tablist"><button type="button" role="tab" aria-selected={g === 'all'} className={g === 'all' ? 'on' : ''} onClick={() => setG('all')}>{t('group.all')}</button>{SCENARIO_GROUPS.map(c => <button key={c} type="button" role="tab" aria-selected={c === g} className={c === g ? 'on' : ''} onClick={() => setG(c)}>{t(`group.${c}`)}</button>)}</div>}
    <div className="scenes">{list.map(x => { const e = scenarioText(x.id, lang); return <button key={x.id} type="button" className={cur === x.id ? 'scene on' : 'scene'} onClick={() => { void A.openScenario(x.id); if (innerWidth < 820) useEditor.setState({ left: null }) }}><img src={`${BASE}previews/${x.id}.webp`} alt="" loading="lazy" width={288} height={162} /><b>{e.name}</b><span>{e.text}</span></button> })}{!list.length && <p className="none">{t('panel.nothing')}</p>}</div></>
}

export function LeftPanel({ compact }: { compact: boolean }) {
  const { t } = useT(), left = useEditor(s => s.left); if (!left) return null; const close = () => useEditor.setState({ left: null })
  return <aside className={compact ? 'panel sheet' : 'panel left'} aria-label={t(`panel.${left}`)}><header>{compact ? <Segment value={left} options={(['library', 'explorer', 'scenarios'] as const).map(id => ({ id, label: t(`panel.${id}`) }))} onChange={v => useEditor.setState({ left: v })} /> : <h2>{t(`panel.${left}`)}</h2>}<IconButton icon={X} label={t('panel.close')} onClick={close} /></header><div className="scroll">{left === 'library' ? <Library /> : left === 'explorer' ? <Explorer /> : <Scenarios />}</div></aside>
}
