import { changeSettings } from '@/editor/commands'
import { useSimulation } from '@/state/stores'
import { DEFAULT_SETTINGS } from '@/types/body'
import { num, quantity } from '@/utils/format'
import { useT } from '@/localization'
import { Dialog, Fact, Quant, Section, Segment, Slider, Toggle } from '../ui'

export function SimulationDialog({ close }: { close: () => void }) {
  const { t, lang } = useT(), s = useSimulation(x => x.settings), st = useSimulation(x => x.stats), set = (p: Partial<typeof s>) => void changeSettings(p)
  return <Dialog title={t('dialog.simulation')} onClose={close}>
    <Section title={t('stats.physics')}>
      <Slider label={t('phys.gravity')} min={0} max={5} step={0.05} value={s.gravity} onChange={gravity => set({ gravity })} /><Slider label={t('phys.exponent')} min={1} max={3.5} step={0.01} value={s.exponent} text={s.exponent.toFixed(2)} onChange={exponent => set({ exponent })} />
      <div className="pair"><span>{t('phys.integrator')}</span><Segment label={t('phys.integrator')} value={s.integrator} options={[{ id: 'yoshida4', label: t('phys.yoshida4') }, { id: 'leapfrog', label: t('phys.leapfrog') }]} onChange={integrator => set({ integrator })} /></div>
      <Slider label={t('phys.eta')} min={-2.7} max={-1} step={0.05} value={Math.log10(s.eta)} text={num(s.eta, lang, 2)} onChange={v => set({ eta: 10 ** v })} /><Quant label={t('phys.softening')} q="length" value={s.softening} min={0} onChange={softening => set({ softening })} />
      <Slider label={t('phys.stellar')} min={0} max={9} step={0.1} value={s.stellarRate > 0 ? Math.log10(s.stellarRate) : 0} text={`× ${num(s.stellarRate, lang, 2)}`} onChange={v => set({ stellarRate: 10 ** v })} />
    </Section>
    <Section title={t('phys.collisions')}><Toggle label={t('phys.collisions')} value={s.collisions} onChange={collisions => set({ collisions })} /><Toggle label={t('phys.fragmentation')} value={s.fragmentation} onChange={fragmentation => set({ fragmentation })} /><Toggle label={t('phys.tides')} value={s.tides} onChange={tides => set({ tides })} /><Toggle label={t('phys.climate')} value={s.climate} onChange={climate => set({ climate })} />
      <Slider label={t('phys.maxFragments')} min={0} max={40} step={1} value={s.maxFragments} text={String(s.maxFragments)} onChange={maxFragments => set({ maxFragments })} /><Slider label={t('phys.debris')} min={0} max={6000} step={100} value={s.debris} text={num(s.debris, lang)} onChange={debris => set({ debris })} /></Section>
    {st && <Section title={t('phys.conservation')}><Fact label={t('phys.energy')}>{quantity('energy', st.energy, lang)}</Fact><Fact label={t('phys.drift')}>{`${num(st.drift * 100, lang, 2)}%`}</Fact><Fact label={t('phys.momentum')}>{num(st.momentum, lang, 4)} kg·m/s</Fact><Fact label={t('phys.angular')}>{num(st.angular, lang, 5)} kg·m²/s</Fact><Fact label={t('phys.totalMass')}>{quantity('mass', st.mass, lang)}</Fact></Section>}
    <div className="actions"><button type="button" onClick={() => set({ ...DEFAULT_SETTINGS })}>{t('phys.defaults')}</button></div>
  </Dialog>
}
