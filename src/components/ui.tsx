import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useSettings } from '@/state/stores'
import { UNITS, fromUnit, natural, num, toUnit, unit, unitName, type Quantity } from '@/utils/format'
import { useT } from '@/localization'

export function IconButton({ icon: I, label, onClick, on, disabled, size = 17, className = '', hint }: { icon: LucideIcon; label: string; onClick: () => void; on?: boolean; disabled?: boolean; size?: number; className?: string; hint?: string }) {
  return <button type="button" className={`icon ${on ? 'on' : ''} ${className}`} aria-label={label} aria-pressed={on} title={hint ? `${label} (${hint})` : label} onClick={onClick} disabled={disabled}><I size={size} strokeWidth={1.7} /></button>
}
export const Section = ({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) => <section className="section"><h3>{title}{right}</h3>{children}</section>
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="fact"><span>{label}</span><b>{children}</b></div>
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) { return <label className="toggle"><span>{label}</span><input type="checkbox" role="switch" checked={value} onChange={e => onChange(e.target.checked)} /><i /></label> }
export function Segment<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) { return <div className="segment" role="radiogroup" aria-label={label}>{options.map(o => <button key={o.id} type="button" role="radio" aria-checked={o.id === value} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div> }
/**
 * Range input for values that come back from the simulation a moment later. It keeps the chosen position until then, and it ignores
 * the "change" the browser reports after rounding a value to a step; without that, every edit would be undone at once.
 */
export function Range({ value, min, max, step, onChange, ...rest }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; id?: string; 'aria-label'?: string; 'aria-valuetext'?: string }) {
  const [own, setOwn] = useState<number | null>(null), timer = useRef(0), v = Math.min(max, Math.max(min, own ?? value)), shown = +(min + Math.round((v - min) / step) * step).toPrecision(12)
  useEffect(() => () => clearTimeout(timer.current), [])
  return <input {...rest} type="range" min={min} max={max} step={step} value={shown} style={{ '--p': `${((v - min) / (max - min || 1)) * 100}%` } as React.CSSProperties} onChange={e => { const x = +e.target.value; if (Math.abs(x - shown) < step * 0.5) return; setOwn(x); clearTimeout(timer.current); timer.current = window.setTimeout(() => setOwn(null), 350); onChange(x) }} />
}
export function Slider({ label, value, min, max, step, onChange, text }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; text?: string }) {
  const id = useId(), { lang } = useT()
  return <div className="slider"><label htmlFor={id}>{label}</label><output>{text ?? num(value, lang, 3)}</output><Range id={id} min={min} max={max} step={step ?? (max - min) / 200} value={value} onChange={onChange} /></div>
}

/** Value with a unit. Shows a readable number, turns into a plain one while editing; the slider moves on a logarithmic scale around the value. */
export function Quant({ label, q, value, onChange, min = -Infinity, max = Infinity, slide = false, fixed }: { label: string; q: Quantity; value: number; onChange?: (v: number) => void; min?: number; max?: number; slide?: boolean; fixed?: string }) {
  const { lang } = useT(), si = useSettings(s => s.units === 'si'), [chosen, choose] = useState<string | null>(null), [draft, setDraft] = useState<string | null>(null), id = useId(), base = useRef(value), [drag, setDrag] = useState<number | null>(null)
  const u = fixed ? unit(q, fixed) : chosen ? unit(q, chosen) : natural(q, value, si), shown = draft ?? num(toUnit(value, u), lang, 5)
  const commit = () => { if (draft === null) return; const v = parseFloat(draft.replace(/,/g, '').replace(/[×x]10\^?/, 'e')); setDraft(null); if (Number.isFinite(v)) onChange?.(Math.min(max, Math.max(min, fromUnit(v, u)))) }
  return <div className={`quant ${onChange ? '' : 'ro'}`}>
    <label htmlFor={id}>{label}</label>
    <div className="qv">
      {onChange ? <input id={id} inputMode="decimal" autoComplete="off" value={shown} onFocus={e => { setDraft(String(+toUnit(value, u).toPrecision(7))); requestAnimationFrame(() => e.target.select()) }} onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { commit(); e.currentTarget.blur() } else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const k = e.key === 'ArrowUp' ? 1 : -1, v = value === 0 ? k * u.k : value + k * Math.abs(value) * (e.shiftKey ? 0.1 : 0.01); setDraft(null); onChange(Math.min(max, Math.max(min, v))) } }} /> : <output id={id}>{shown}</output>}
      {UNITS[q].length > 1 && !fixed ? <select aria-label={`${label}: unit`} value={u.id} onChange={e => choose(e.target.value)}>{UNITS[q].map(x => <option key={x.id} value={x.id}>{unitName(x.id, lang)}</option>)}</select> : <em>{unitName(u.id, lang)}</em>}
    </div>
    {slide && onChange && value > 0 && <input className="log" type="range" aria-label={label} min={-1} max={1} step={0.005} value={drag ?? 0} onPointerDown={() => { base.current = value; setDrag(0) }} onChange={e => { const d = +e.target.value; if (drag === null) base.current = value; setDrag(d); onChange(Math.min(max, Math.max(min, base.current * 10 ** d))) }} onPointerUp={() => setDrag(null)} onBlur={() => setDrag(null)} onKeyUp={() => setDrag(null)} />}
  </div>
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const r = useRef<HTMLDivElement>(null), { t } = useT()
  useEffect(() => { const back = document.activeElement as HTMLElement | null; r.current?.focus(); return () => back?.focus?.() }, [])
  return <div className="backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}><div ref={r} className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    if (e.key === 'Tab') { const f = [...r.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href]')], a = document.activeElement; if (!f.length) return; if (e.shiftKey && (a === f[0] || a === r.current)) { e.preventDefault(); f.at(-1)!.focus() } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus() } }
  }}><header><h2>{title}</h2><button type="button" className="icon" aria-label={t('panel.close')} onClick={onClose}>✕</button></header><div className="body">{children}</div></div></div>
}
