import { useState } from 'react'
import { addBody } from '@/editor/commands'
import { LIBRARY, libraryItem } from '@/objects/presets/library'
import { rig } from '@/rendering/cameras/rig'
import { elementsToState } from '@/simulation/orbital/orbits'
import { useObjects, useSelection, useSimulation } from '@/state/stores'
import { AU, G } from '@/utils/constants'
import { add, type Vec3 } from '@/utils/vec'
import { quantity } from '@/utils/format'
import { useT } from '@/localization'
import { Dialog, Fact, Quant, Section, Segment, Slider } from '../ui'

const DEG = Math.PI / 180, AXES = ['x', 'y', 'z'] as const
/** Two exact ways to add a body: orbital elements around another one, or position and velocity. */
export function Custom({ close }: { close: () => void }) {
  const { t, n, lang } = useT(), bodies = useObjects(s => s.bodies), sel = useSelection(s => s.id), heavy = [...bodies.values()].sort((a, b) => b.mass - a.mass), [pid, setPid] = useState<number>(sel ?? heavy[0]?.id ?? -1), P = bodies.get(pid), [item, setItem] = useState('earth'), g = useSimulation(s => s.settings.gravity)
  const [mode, setMode] = useState<'elements' | 'vectors'>('elements'), near = P ? (P.kind === 'star' || P.kind === 'blackhole' ? Math.max(AU, P.radius * 12) : P.radius * 10) : AU, [a, setA] = useState(near), [e, setE] = useState(0.1), [i, setI] = useState(5), [node, setNode] = useState(0), [peri, setPeri] = useState(0), [nu, setNu] = useState(0), [name, setName] = useState(''), [r, setR] = useState<Vec3>([near, 0, 0]), [v, setV] = useState<Vec3>([0, 0, 0])
  const body = libraryItem(item)!.make(), mu = G * g * ((P?.mass ?? 0) + body.mass), hits = !!P && a * (1 - e) < P.radius + body.radius
  const create = async () => { const s = mode === 'vectors' || !P ? { pos: r, vel: v } : elementsToState({ a, e, i: i * DEG, node: node * DEG, peri: peri * DEG, nu: nu * DEG }, mu), b = libraryItem(item)!.make(); b.pos = P ? add(P.pos, s.pos) : s.pos; b.vel = P ? add(P.vel, s.vel) : s.vel; if (name.trim()) b.name = name.trim(); const id = await addBody(b, item); useSelection.getState().select(id); if (!P) rig.focus(id); close() }
  return <Dialog title={t('dialog.custom')} onClose={close}>
    <label className="colour">{t('custom.object')}<select value={item} onChange={x => setItem(x.target.value)}>{LIBRARY.filter(l => l.category !== 'galaxy').map(l => <option key={l.id} value={l.id}>{n(l.name)}</option>)}</select></label>
    <label className="colour">{t('saves.name')}<input value={name} placeholder={n(body.name)} maxLength={60} onChange={x => setName(x.target.value)} /></label>
    {P && <label className="colour">{t('custom.parent')}<select value={pid} onChange={x => { const id = +x.target.value, q = bodies.get(id)!; setPid(id); setA(q.kind === 'star' || q.kind === 'blackhole' ? Math.max(AU, q.radius * 12) : q.radius * 10) }}>{heavy.slice(0, 200).map(b => <option key={b.id} value={b.id}>{n(b.name)}</option>)}</select></label>}
    {P && <Segment value={mode} options={[{ id: 'elements', label: t('prop.elements') }, { id: 'vectors', label: t('prop.vectors') }]} onChange={setMode} />}
    {mode === 'elements' && P ? <Section title={t('prop.elements')}><Quant label={t('prop.a')} q="length" value={a} min={1} onChange={setA} slide /><Slider label={t('prop.e')} min={0} max={0.99} step={0.001} value={e} text={e.toFixed(3)} onChange={setE} /><Slider label={t('prop.i')} min={0} max={180} step={0.5} value={i} text={`${i}°`} onChange={setI} /><Slider label={t('prop.node')} min={0} max={360} step={1} value={node} text={`${node}°`} onChange={setNode} /><Slider label={t('prop.peri')} min={0} max={360} step={1} value={peri} text={`${peri}°`} onChange={setPeri} /><Slider label={t('prop.nu')} min={0} max={360} step={1} value={nu} text={`${nu}°`} onChange={setNu} /><Fact label={t('prop.period')}>{quantity('time', 2 * Math.PI * Math.sqrt(a ** 3 / mu), lang)}</Fact><Fact label={t('prop.periapsis')}>{quantity('length', a * (1 - e), lang)}</Fact>{hits && <p className="note warn">{t('custom.hits', { name: P.name })}</p>}</Section>
      : <Section title={t('prop.vectors')}>{AXES.map((k, c) => <Quant key={k} label={`${t('prop.position')} ${k}`} q="length" value={r[c]} onChange={x => setR(o => o.map((q, j) => (j === c ? x : q)) as Vec3)} />)}{AXES.map((k, c) => <Quant key={k} label={`${t('prop.velocity')} ${k}`} q="speed" value={v[c]} onChange={x => setV(o => o.map((q, j) => (j === c ? x : q)) as Vec3)} />)}</Section>}
    <div className="actions"><button type="button" className="primary" onClick={() => void create()}>{t('custom.add')}</button></div>
  </Dialog>
}
