import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { SCENARIOS, scenario } from '@/objects/presets/scenarios'
import { Engine } from '@/simulation/core/Engine'
import { AUTO, deleteSave, duplicateSave, getSave, listSaves, putSave, type SaveMeta } from '@/storage/db'
import { exportText, fromLink, importText, toLink } from '@/storage/serialize'
import { DAY } from '@/utils/constants'

const run = (id: string, days: number) => { const e = new Engine(); e.load(scenario(id)!.build()); for (let i = 0; i < days; i++) e.advance(DAY); return e }
const meta = (id: string, updated: number): SaveMeta => ({ id, name: id, created: 1, updated, objects: 1, time: 0, epoch: null, thumb: null, scenarioId: null })

describe('JSON', () => {
  it('returns every scenario unchanged', () => { for (const s of SCENARIOS) { const a = s.build(), b = importText(exportText(a)); expect(b.bodies, s.id).toEqual(JSON.parse(JSON.stringify(a.bodies))); expect(b.settings).toEqual(a.settings); expect(b.camera).toEqual(a.camera) } })
  it('continues a running simulation exactly', () => { const a = run('innerPlanets', 20), b = new Engine(); b.load(importText(exportText({ ...a.save(), speed: 1 }))); for (let i = 0; i < 40; i++) { a.advance(DAY); b.advance(DAY) } const p = a.save().bodies, q = b.save().bodies; p.forEach((x, i) => { for (let c = 0; c < 3; c++) expect(Math.abs(x.pos[c] - q[i].pos[c])).toBeLessThan(1) }) })
  it('keeps particle groups', () => { const s = { ...run('saturn', 1).save(), speed: 1 }, t = importText(exportText(s)); expect(t.groups.length).toBe(s.groups.length); expect(t.groups[0].n).toBe(s.groups[0].n); expect(Math.abs(t.groups[0].pos[7] / s.groups[0].pos[7] - 1)).toBeLessThan(1e-5) })
  it.each([['text', 'hello'], ['another object', '{"a":1}'], ['a list', '[]'], ['a wrong version', '{"version":99,"bodies":[]}']])('refuses %s', (_n, t) => expect(() => importText(t)).toThrow())
  it('refuses numbers that would break the physics', () => { const s = JSON.parse(exportText(scenario('earthMoon')!.build())), at = s.state ?? s; at.bodies[0].mass = 'heavy'; expect(() => importText(JSON.stringify(s))).toThrow() })
  it('ignores unknown fields and never touches prototypes', () => { const s = JSON.parse(exportText(scenario('earthMoon')!.build())), at = s.state ?? s; at.bodies[0].evil = 1; const t = importText(JSON.stringify(s).replace('"evil":1', '"__proto__":{"hacked":1}')); expect(({} as Record<string, unknown>).hacked).toBeUndefined(); expect('evil' in t.bodies[0]).toBe(false) })
})
describe('share links', () => { it('hold the whole simulation', async () => { const s = scenario('trappist')!.build(), l = await toLink(s), t = await fromLink(l); expect(l).toMatch(/^[\w-]+$/); expect(t.bodies.map(b => b.name)).toEqual(s.bodies.map(b => b.name)); expect(t.bodies[2].mass).toBeCloseTo(s.bodies[2].mass, -20) }); it('refuse broken text', async () => { await expect(fromLink('AAAA')).rejects.toThrow() }) })
describe('browser database', () => {
  it('saves, lists newest first, loads, duplicates and deletes', async () => {
    const s = scenario('earthMoon')!.build(); await putSave(meta('a', 1), s, s); await putSave(meta('b', 5), s, null); await putSave(meta(AUTO, 3), s, s)
    expect((await listSaves()).map(m => m.id)).toEqual(['b', AUTO, 'a']); expect((await getSave('a'))!.record.state).toEqual(s); expect(await getSave('none')).toBeNull()
    await duplicateSave('a'); const l = await listSaves(); expect(l.length).toBe(4); expect(l[0].name).toBe('a 2'); await deleteSave('a'); expect(await getSave('a')).toBeNull(); expect((await listSaves()).length).toBe(3)
  })
  it('overwrites under the same id', async () => { const s = scenario('earthMoon')!.build(); await putSave(meta('x', 9), s, s); await putSave({ ...meta('x', 10), name: 'new' }, s, s); expect((await listSaves()).filter(m => m.id === 'x').map(m => m.name)).toEqual(['new']) })
})
