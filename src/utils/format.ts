import type { Lang } from '@/state/stores'
import { AU, DAY, HOUR, L_SUN, LY, M_EARTH, M_JUP, M_MOON, M_SUN, R_EARTH, R_JUP, R_SUN, YEAR } from './constants'

export interface Unit { id: string; k: number; /** added after scaling */ b?: number }
export type Quantity = 'mass' | 'length' | 'speed' | 'time' | 'temperature' | 'pressure' | 'density' | 'power' | 'energy' | 'accel' | 'angle' | 'flux'
/** Units offered per quantity, SI first. Symbols are the same in every language; words come from the dictionary. */
export const UNITS: Record<Quantity, Unit[]> = {
  mass: [{ id: 'kg', k: 1 }, { id: 'M☾', k: M_MOON }, { id: 'M⊕', k: M_EARTH }, { id: 'M♃', k: M_JUP }, { id: 'M☉', k: M_SUN }],
  length: [{ id: 'm', k: 1 }, { id: 'km', k: 1e3 }, { id: 'R⊕', k: R_EARTH }, { id: 'R♃', k: R_JUP }, { id: 'R☉', k: R_SUN }, { id: 'AU', k: AU }, { id: 'ly', k: LY }],
  speed: [{ id: 'm/s', k: 1 }, { id: 'km/s', k: 1e3 }, { id: 'c', k: 299792458 }],
  time: [{ id: 's', k: 1 }, { id: 'min', k: 60 }, { id: 'h', k: HOUR }, { id: 'd', k: DAY }, { id: 'yr', k: YEAR }, { id: 'Myr', k: 1e6 * YEAR }, { id: 'Gyr', k: 1e9 * YEAR }],
  temperature: [{ id: 'K', k: 1 }, { id: '°C', k: 1, b: -273.15 }],
  pressure: [{ id: 'Pa', k: 1 }, { id: 'kPa', k: 1e3 }, { id: 'bar', k: 1e5 }],
  density: [{ id: 'kg/m³', k: 1 }, { id: 'g/cm³', k: 1e3 }],
  power: [{ id: 'W', k: 1 }, { id: 'L☉', k: L_SUN }], energy: [{ id: 'J', k: 1 }], accel: [{ id: 'm/s²', k: 1 }, { id: 'g', k: 9.80665 }], angle: [{ id: '°', k: Math.PI / 180 }], flux: [{ id: 'W/m²', k: 1 }],
}
export const unit = (q: Quantity, id: string) => UNITS[q].find(u => u.id === id) ?? UNITS[q][0]
export const toUnit = (v: number, u: Unit) => v / u.k + (u.b ?? 0)
export const fromUnit = (v: number, u: Unit) => (v - (u.b ?? 0)) * u.k

const cache = new Map<string, Intl.NumberFormat>()
const nf = (lang: Lang, o: Intl.NumberFormatOptions) => { const k = lang + JSON.stringify(o); let f = cache.get(k); if (!f) cache.set(k, (f = new Intl.NumberFormat(lang === 'th' ? 'th-TH-u-nu-latn' : 'en-US', o))); return f }
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'
/** Number with the given significant digits; powers of ten beyond a million or below a thousandth. */
export function num(v: number, lang: Lang, digits = 4): string {
  if (!Number.isFinite(v)) return '∞'; const a = Math.abs(v); if (a === 0) return '0'
  if (a >= 1e7 || a < 1e-3) { let e = Math.floor(Math.log10(a)), m = v / 10 ** e; if (Math.abs(m) >= 9.9995) { m /= 10; e++ } return `${nf(lang, { maximumSignificantDigits: Math.min(digits, 4) }).format(m)}×10${e < 0 ? '⁻' : ''}${[...String(Math.abs(e))].map(c => SUP[+c]).join('')}` }
  return nf(lang, { maximumSignificantDigits: a >= 1000 ? Math.max(digits, Math.ceil(Math.log10(a + 1))) : digits }).format(v)
}

/** Unit in which a value reads best. */
export function natural(q: Quantity, v: number, si = false): Unit {
  const a = Math.abs(v), U = (id: string) => unit(q, id)
  if (q === 'mass') return si ? U('kg') : a >= 0.05 * M_SUN ? U('M☉') : a >= 0.3 * M_JUP ? U('M♃') : a >= 0.02 * M_EARTH ? U('M⊕') : a >= 1e20 ? U('M☾') : U('kg')
  if (q === 'length') return a < 1e3 ? U('m') : si ? U('km') : a >= 0.1 * LY ? U('ly') : a >= 0.03 * AU ? U('AU') : U('km')
  if (q === 'speed') return a < 1000 ? U('m/s') : a > 1.5e7 && !si ? U('c') : U('km/s')
  if (q === 'time') return a < 120 ? U('s') : a < 2 * HOUR ? U('min') : a < 2 * DAY ? U('h') : a < 2 * YEAR ? U('d') : a < 1e6 * YEAR ? U('yr') : a < 1e9 * YEAR ? U('Myr') : U('Gyr')
  if (q === 'pressure') return a >= 1e5 ? U('bar') : a >= 1e3 ? U('kPa') : U('Pa')
  if (q === 'power') return !si && a > 1e-7 * L_SUN ? U('L☉') : U('W')
  return UNITS[q][0]
}
export const quantity = (q: Quantity, v: number, lang: Lang, si = false, digits = 4) => { const u = natural(q, v, si); return `${num(toUnit(v, u), lang, digits)} ${unitName(u.id, lang)}` }
const TH_UNIT: Record<string, string> = { s: 'วินาที', min: 'นาที', h: 'ชม.', d: 'วัน', yr: 'ปี', Myr: 'ล้านปี', Gyr: 'พันล้านปี', ly: 'ปีแสง' }, EN_UNIT: Record<string, string> = { d: 'days', yr: 'years' }
export const unitName = (id: string, lang: Lang) => (lang === 'th' ? TH_UNIT[id] : EN_UNIT[id]) ?? id

/** Calendar date while it makes sense, otherwise the time since the start. */
export function clockText(clock: number, epoch: number | null, lang: Lang): { main: string; sub: string } {
  const years = clock / YEAR, plain = `T${clock < 0 ? '−' : '+'}${quantity('time', Math.abs(clock), lang)}`
  if (epoch === null || Math.abs(years) > 7000) return { main: plain, sub: '' }
  const d = new Date(epoch + clock * 1000); if (Number.isNaN(+d)) return { main: plain, sub: '' }
  const loc = lang === 'th' ? 'th-TH-u-nu-latn' : 'en-GB'
  return { main: d.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), sub: d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' }
}
export const speedText = (s: number, lang: Lang) => { const a = Math.abs(s), u = a < 60 ? unit('time', 's') : a < HOUR ? unit('time', 'min') : a < DAY ? unit('time', 'h') : a < YEAR ? unit('time', 'd') : natural('time', a * 2), v = `${num(a / u.k, lang, 3)} ${unitName(u.id, lang)}`; return `${s < 0 ? '−' : ''}${v}${lang === 'th' ? '/วิ' : '/s'}` }
