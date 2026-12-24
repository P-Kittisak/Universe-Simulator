import { QUALITIES, useSettings } from '@/state/stores'
import { useT } from '@/localization'
import { Dialog, Section, Segment, Slider, Toggle } from '../ui'

export function SettingsDialog({ close }: { close: () => void }) {
  const { t } = useT(), s = useSettings(), pc = (v: number) => `${Math.round(v * 100)}%`
  return <Dialog title={t('dialog.settings')} onClose={close}>
    <Section title={t('set.general')}><div className="pair"><span>{t('set.language')}</span><Segment label={t('set.language')} value={s.lang} options={[{ id: 'th', label: 'ไทย' }, { id: 'en', label: 'English' }]} onChange={lang => s.set({ lang })} /></div><div className="pair"><span>{t('set.units')}</span><Segment label={t('set.units')} value={s.units} options={[{ id: 'astro', label: t('set.units.astro') }, { id: 'si', label: t('set.units.si') }]} onChange={units => s.set({ units })} /></div><Toggle label={t('set.autosave')} value={s.autosave} onChange={autosave => s.set({ autosave })} /></Section>
    <Section title={t('set.sound')}><Toggle label={t('set.soundOn')} value={s.sound} onChange={sound => s.set({ sound })} /><Slider label={t('set.volume')} min={0} max={1} value={s.volume} text={pc(s.volume)} onChange={volume => s.set({ volume })} /><Slider label={t('set.ambience')} min={0} max={1} value={s.ambience} text={pc(s.ambience)} onChange={ambience => s.set({ ambience })} /><p className="note">{t('set.soundNote')}</p></Section>
    <Section title={t('set.graphics')}><div className="pair"><span>{t('set.quality')}</span><Segment label={t('set.quality')} value={s.quality} options={QUALITIES.map(id => ({ id, label: t(`quality.${id}`) }))} onChange={quality => s.set({ quality })} /></div><Toggle label={t('set.auto')} value={s.autoQuality} onChange={autoQuality => s.set({ autoQuality })} />
      <Slider label={t('set.bloom')} min={0} max={2} value={s.bloom} text={pc(s.bloom)} onChange={bloom => s.set({ bloom })} /><Slider label={t('set.exposure')} min={0.3} max={3} value={s.exposure} text={pc(s.exposure)} onChange={exposure => s.set({ exposure })} /><Slider label={t('set.background')} min={0} max={2} value={s.background} text={pc(s.background)} onChange={background => s.set({ background })} />
      <Toggle label={t('set.effects')} value={s.effects} onChange={effects => s.set({ effects })} /><Toggle label={t('view.stats')} value={s.stats} onChange={stats => s.set({ stats })} /></Section>
  </Dialog>
}
