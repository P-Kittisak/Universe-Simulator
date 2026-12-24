import { useSettings, type Lang } from '@/state/stores'
import { DICT } from './dict'
import { SCENARIO_TEXT } from './scenarioText'
import { bodyName } from './names'

export type Key = keyof typeof DICT
type Vars = Record<string, string | number>
/** Text for a key. Values that are keys themselves (a stage, a quality level) are translated too. */
export function translate(lang: Lang, key: string, vars?: Vars): string {
  const e = (DICT as Record<string, readonly [string, string]>)[key]; if (!e) return key
  const s = e[lang === 'th' ? 1 : 0]; if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k]; return v === undefined ? '' : typeof v === 'number' ? v.toLocaleString(lang === 'th' ? 'th-TH-u-nu-latn' : 'en-US', { maximumFractionDigits: 1 }) : v in DICT ? translate(lang, v) : bodyName(v, lang) })
}
export function useT() { const lang = useSettings(s => s.lang); return { lang, t: (key: Key | (string & {}), vars?: Vars) => translate(lang, key, vars), n: (name: string) => bodyName(name, lang) } }
export const scenarioText = (id: string, lang: Lang) => { const e = SCENARIO_TEXT[id]; return e ? { name: e[lang === 'th' ? 1 : 0], text: e[lang === 'th' ? 3 : 2] } : { name: id, text: '' } }
export { bodyName }
