import { Copy, Download, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import * as A from '@/app/actions'
import { useSimulation } from '@/state/stores'
import { loadSave } from '@/services/saves'
import { AUTO, deleteSave, duplicateSave, listSaves, type SaveMeta } from '@/storage/db'
import { clockText } from '@/utils/format'
import { useT } from '@/localization'
import { Dialog, IconButton } from '../ui'

function Thumb({ blob }: { blob: Blob | null }) {
  const [url, set] = useState<string>(); useEffect(() => { if (!blob) return; const u = URL.createObjectURL(blob); set(u); return () => URL.revokeObjectURL(u) }, [blob])
  return url ? <img src={url} alt="" width={160} height={90} /> : <i className="thumb" />
}
export function Saves({ close }: { close: () => void }) {
  const { t, lang } = useT(), [list, setList] = useState<SaveMeta[] | null>(null), [failed, setFailed] = useState(''), current = useSimulation(s => s.name), saved = useSimulation(s => s.saveId), [name, setName] = useState(current), [ask, setAsk] = useState<string | null>(null)
  const load = useCallback(() => listSaves().then(setList, e => { setList([]); setFailed(String(e?.message ?? e)) }), []); useEffect(() => void load(), [load])
  const keep = async (asNew: boolean) => { await A.save(name, asNew); await load() }
  return <Dialog title={t('dialog.saves')} onClose={close} wide>
    <form className="saveas" onSubmit={e => { e.preventDefault(); void keep(!saved) }}><label>{t('saves.name')}<input value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label><button type="submit" className="primary">{t('saves.save')}</button>{saved && <button type="button" onClick={() => void keep(true)}>{t('saves.saveNew')}</button>}<button type="button" onClick={A.pickFile}>{t('file.import')}</button></form>
    {failed && <p className="note warn">{t('notice.saveFailed', { why: failed })}</p>}
    <ul className="saves">{list?.map(s => <li key={s.id} className={s.id === saved ? 'on' : ''}>
      <button type="button" className="open" onClick={() => { void loadSave(s.id); close() }}><Thumb blob={s.thumb} /><span><b>{s.id === AUTO ? `${t('saves.auto')}: ` : ''}{s.name}</b><small>{new Date(s.updated).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small><small>{t('scenario.objects', { n: s.objects })} · {clockText(s.time, s.epoch, lang).main}</small></span></button>
      {ask === s.id ? <span className="ask"><em>{t('saves.confirmDelete', { name: s.name })}</em><button type="button" className="danger" onClick={async () => { await deleteSave(s.id); if (s.id === saved) useSimulation.setState({ saveId: null }); setAsk(null); await load() }}>{t('saves.delete')}</button><button type="button" onClick={() => setAsk(null)}>{t('common.cancel')}</button></span>
        : <span className="tools"><IconButton icon={Copy} label={t('saves.duplicate')} onClick={() => void duplicateSave(s.id).then(load)} /><IconButton icon={Trash2} label={t('saves.delete')} onClick={() => setAsk(s.id)} /></span>}</li>)}</ul>
    {list && !list.length && <p className="none">{t('saves.empty')}</p>}
    <p className="note">{t('saves.storage')} <button type="button" className="link" onClick={() => void A.exportFile()}><Download size={13} /> {t('file.export')}</button></p>
  </Dialog>
}
