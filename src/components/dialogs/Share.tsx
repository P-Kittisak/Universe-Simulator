import { useEffect, useState } from 'react'
import * as A from '@/app/actions'
import { shareLink } from '@/services/saves'
import { notify, useSimulation } from '@/state/stores'
import { num } from '@/utils/format'
import { useT } from '@/localization'
import { Dialog } from '../ui'

export function Share({ close }: { close: () => void }) {
  const { t, lang } = useT(), [link, setLink] = useState(''), dust = useSimulation(s => (s.stats?.particles ?? 0) > 0); useEffect(() => { let on = true; void shareLink().then(l => { if (on) setLink(l) }); return () => { on = false } }, [])
  const copy = async () => { try { await navigator.clipboard.writeText(link) } catch { const a = document.querySelector<HTMLTextAreaElement>('.linkbox'); a?.select(); document.execCommand('copy') } notify('notice.copied'); close() }
  return <Dialog title={t('dialog.share')} onClose={close}><p>{t('share.text')}</p><textarea className="linkbox" readOnly rows={4} value={link} aria-label={t('dialog.share')} onFocus={e => e.target.select()} />{dust && <p className="note">{t('share.particles')}</p>}{link.length > 8000 && <p className="note warn">{t('share.long', { n: num(link.length, lang) })}</p>}<div className="actions"><button type="button" className="primary" disabled={!link} onClick={() => void copy()}>{t('share.copy')}</button><button type="button" onClick={() => void A.exportFile()}>{t('file.export')}</button></div></Dialog>
}
