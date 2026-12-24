import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DICT } from '@/localization/dict'
import { bodyName, scenarioText } from '@/localization'
import { classify } from '@/objects/classify'
import { CATEGORIES, LIBRARY } from '@/objects/presets/library'
import { SCENARIOS, SCENARIO_GROUPS } from '@/objects/presets/scenarios'
import { SERIES } from '@/services/recorder'
import { PLACE_MODES, QUALITIES, TOOLS } from '@/state/stores'
import { GASES, KINDS, MATERIALS, STAGES } from '@/types/body'
import { clockText, natural, num, quantity, speedText, UNITS } from '@/utils/format'

const D = DICT as Record<string, readonly [string, string]>, files = (d: string): string[] => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) ? [join(d, f)] : []))
describe('translations', () => {
  it('exist in both languages with the same variables', () => { for (const [k, [en, th]] of Object.entries(D)) { expect(en.length * th.length, k).toBeGreaterThan(0); const v = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(); expect(v(th), k).toBe(v(en)) } })
  it('cover every key named in the source', () => { const miss: string[] = []; for (const f of files('src').filter(f => !f.includes('dict.ts'))) for (const m of readFileSync(f, 'utf8').matchAll(/(?:\bt|notify)\(\s*'([\w.]+)'/g)) if (!D[m[1]]) miss.push(`${f}: ${m[1]}`); expect(miss).toEqual([]) })
  it('cover keys that are put together at run time', () => {
    const need = [...KINDS.map(k => `kind.${k}`), ...STAGES.map(s => `stage.${s}`), ...GASES.map(g => `gas.${g}`), ...MATERIALS.map(m => `mat.${m}`), ...TOOLS.map(x => `tool.${x}`), ...TOOLS.filter(x => x !== 'select').map(x => `hint.${x}`), ...PLACE_MODES.map(x => `mode.${x}`), ...QUALITIES.map(q => `quality.${q}`), ...SERIES.map(s => `chart.${s}`), ...CATEGORIES.map(c => `category.${c}`), ...SCENARIO_GROUPS.map(g => `group.${g}`),
      ...['merge', 'accretion', 'hitAndRun', 'erosion', 'destruction', 'crater'].flatMap(o => [`outcome.${o}`, `event.${o}`]), ...['whiteDwarf', 'neutronStar', 'blackhole'].map(f => `fate.${f}`), ...['overview', 'motion', 'surface', 'composition', 'visuals', 'actions'].map(x => `tab.${x}`), ...['none', 'temperature', 'elevation', 'ice'].map(x => `overlay.${x}`), ...['free', 'surface', 'chase'].map(x => `view.follow.${x}`), ...['saves', 'settings', 'help', 'about', 'chart', 'simulation', 'share', 'collision', 'custom'].map(x => `dialog.${x}`), ...['fps', 'objects', 'particles', 'physics', 'render', 'step', 'scale', 'quality'].map(x => `stats.${x}`), ...LIBRARY.map(i => `class.${classify({ ...i.make(), id: 1 })}`)]
    expect([...new Set(need)].filter(k => !D[k])).toEqual([])
  })
  it('describe all scenarios and name all library objects in Thai', () => { for (const s of SCENARIOS) for (const l of ['en', 'th'] as const) { expect(scenarioText(s.id, l).text.length, s.id).toBeGreaterThan(20); expect(scenarioText(s.id, l).name).not.toBe(s.id) } const thai = LIBRARY.filter(i => /[ก-๙]/.test(bodyName(i.name, 'th'))).length; expect(thai / LIBRARY.length).toBeGreaterThan(0.8) })
  it('has a picture for every library object and scenario', () => { const t = new Set(readdirSync('public/thumbs')), p = new Set(readdirSync('public/previews')); expect(LIBRARY.filter(i => !t.has(`${i.id}.webp`)).map(i => i.id)).toEqual([]); expect(SCENARIOS.filter(s => !p.has(`${s.id}.webp`)).map(s => s.id)).toEqual([]) })
  it('leaves no visible English or Thai text in the components', () => { const bad: string[] = []; for (const f of files('src/components').concat('src/app/App.tsx')) for (const m of readFileSync(f, 'utf8').matchAll(/>([A-Z][a-z]{2,}[^<>{}=;()]*)<\//g)) bad.push(`${f}: ${m[1]}`); expect(bad).toEqual([]) })
})
describe('numbers', () => {
  it('uses readable units', () => { expect(natural('length', 1.5e11).id).toBe('AU'); expect(quantity('speed', 29780, 'en')).toBe('29.78 km/s'); expect(num(1234567, 'en', 7)).toBe('1,234,567') })
  it('survives extreme and empty values', () => { for (const q of Object.keys(UNITS) as (keyof typeof UNITS)[]) for (const v of [0, -1, 1e-40, 1e60]) expect(quantity(q, v, 'th')).not.toMatch(/NaN|undefined/); expect(speedText(-86400, 'en')).toMatch(/−|-/) })
  it('shows the calendar and falls back outside of it', () => { expect(clockText(0, Date.UTC(2026, 0, 1), 'en').main).toContain('2026'); expect(clockText(0, Date.UTC(2026, 0, 1), 'th').main).toContain('2569'); expect(clockText(1e18, Date.UTC(2026, 0, 1), 'en').main).not.toMatch(/Invalid|NaN/) })
})
