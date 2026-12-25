import { INTRO_KEY, notify, useIntro } from '@/state/stores'

export const seenIntro = () => { try { localStorage.setItem(INTRO_KEY, '1') } catch { /* private mode: it is shown again next time */ } }
/** `failed`: the film could not be loaded; only someone who asked for it needs to know. */
export function closeIntro(failed = false) { if (failed && useIntro.getState().byHand) notify('intro.failed', {}, 'warn'); if (!failed) seenIntro(); useIntro.setState({ open: false }) }
export const watchIntro = () => useIntro.setState({ open: true, byHand: true })
