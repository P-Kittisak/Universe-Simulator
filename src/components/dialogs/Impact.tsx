import { useState } from 'react'
import { addBody } from '@/editor/commands'
import { gravityOf } from '@/objects/classify'
import { mk, ROCK } from '@/objects/presets/make'
import { rig } from '@/rendering/cameras/rig'
import { collide, craterDiameter, impactMagnitude, megatons } from '@/simulation/collision/outcome'
import { density, escapeSpeed } from '@/simulation/orbital/orbits'
import { useObjects, useSelection, useSimulation, useTimeline } from '@/state/stores'
import { num, quantity } from '@/utils/format'
import { G } from '@/utils/constants'
import { add, cross, len, mul, norm, type Vec3 } from '@/utils/vec'
import { useT } from '@/localization'
import { Dialog, Fact, Quant, Section, Slider } from '../ui'

const DEG = Math.PI / 180
export function Impact({ close }: { close: () => void }) {
  const { t, n, lang } = useT(), bodies = useObjects(s => s.bodies), solid = [...bodies.values()].filter(b => b.kind === 'planet' || b.kind === 'moon' || b.kind === 'asteroid'), sel = useSelection(s => s.id)
  const [id, setId] = useState<number | null>(() => solid.find(b => b.id === sel)?.id ?? solid.find(b => b.name === 'Earth')?.id ?? solid[0]?.id ?? null), [d, setD] = useState(1.2e4), [rho, setRho] = useState(3000), [v, setV] = useState(20000), [a, setA] = useState(45), T = id === null ? undefined : bodies.get(id)
  if (!T) return <Dialog title={t('dialog.collision')} onClose={close}><p className="none">{t('notice.noTarget')}</p></Dialog>
  const R2 = d / 2, m = (4 / 3) * Math.PI * R2 ** 3 * rho, big = m > T.mass, r = collide({ M1: big ? m : T.mass, R1: big ? R2 : T.radius, M2: big ? T.mass : m, R2: big ? T.radius : R2, v, theta: a * DEG })
  const run = async () => {
    // Runs the last part of the fall backwards from the wanted impact, so that speed and angle are met in spite of the target's gravity.
    const out = norm(cross([0, 0, 1], T.pos.some(Boolean) ? T.pos : [1, 0, 0])), side = norm(cross(out, [0, 0, 1])), mu = G * useSimulation.getState().settings.gravity * (T.mass + m), R = T.radius + R2, pull = (p: Vec3) => mul(p, -mu / len(p) ** 3)
    let pos = mul(out, R), vel = add(mul(out, -v * Math.cos(a * DEG)), mul(side, v * Math.sin(a * DEG))), h = (R / v) * 0.005, time = 0; while (len(pos) < R * 2.2 && time < (R / v) * 8) { vel = add(vel, mul(pull(pos), -h / 2)); pos = add(pos, mul(vel, -h)); vel = add(vel, mul(pull(pos), -h / 2)); time += h }
    useTimeline.setState({ playing: true, speed: Math.max(1, time / 4) }); await addBody(mk({ name: 'Asteroid', kind: R2 > 1e6 ? 'planet' : 'asteroid', mass: m, radius: R2, composition: ROCK, temperature: 250, pos: add(T.pos, pos), vel: add(T.vel, vel), visual: { color: '#a08c78', seed: 7 } }), undefined, { id: T.id, pos: T.pos, vel: T.vel }); rig.focus(T.id, T.radius * 5); rig.goal.yaw = Math.atan2(out[1], out[0]) + 0.5; rig.goal.pitch = 0.25; close()
  }
  return <Dialog title={t('dialog.collision')} onClose={close}>
    <label className="colour">{t('calc.target')}<select value={T.id} onChange={e => setId(+e.target.value)}>{solid.map(b => <option key={b.id} value={b.id}>{n(b.name)}</option>)}</select></label>
    <Section title={t('calc.impactor')}><Slider label={t('calc.diameter')} min={0} max={Math.log10(T.radius * 2)} step={0.01} value={Math.log10(d)} text={quantity('length', d, lang, true, 3)} onChange={x => setD(10 ** x)} /><Quant label={t('prop.density')} q="density" value={rho} min={100} max={2e4} onChange={setRho} /><Slider label={t('calc.speed')} min={1000} max={72000} step={100} value={v} text={quantity('speed', v, lang)} onChange={setV} /><Slider label={t('calc.angle')} min={0} max={85} step={1} value={a} text={`${a}°`} onChange={setA} /><Fact label={t('prop.escape')}>{quantity('speed', escapeSpeed(T.mass, T.radius), lang)}</Fact></Section>
    <Section title={t('calc.outcome')}><Fact label={t('calc.outcome')}>{t(`outcome.${r.outcome}`)}</Fact><Fact label={t('calc.energy')}>{quantity('energy', r.energy, lang)}</Fact><Fact label="TNT">{t('calc.megatons', { n: num(megatons(r.energy), lang, 3) })}</Fact>{r.outcome === 'crater' ? <><Fact label={t('calc.crater')}>{quantity('length', Math.min(craterDiameter(R2, rho, density(T.mass, T.radius), v, gravityOf(T), a * DEG), T.radius * 2), lang, true, 3)}</Fact><Fact label={t('calc.quake')}>{impactMagnitude(r.energy).toFixed(1)}</Fact></> : <Fact label={t('calc.largest')}>{(r.largest * 100).toFixed(1)}%</Fact>}</Section>
    <div className="actions"><button type="button" className="primary" onClick={() => void run()}>{t('calc.run')}</button></div>
  </Dialog>
}
