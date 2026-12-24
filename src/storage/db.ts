import { uid } from '@/utils/id'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { SimState } from '@/types/body'

export interface SaveMeta { id: string; name: string; created: number; updated: number; objects: number; time: number; epoch: number | null; thumb: Blob | null; scenarioId: string | null }
export interface SaveRecord { id: string; state: SimState; origin: SimState | null }
interface Schema extends DBSchema { meta: { key: string; value: SaveMeta; indexes: { updated: number } }; states: { key: string; value: SaveRecord } }
export const AUTO = 'autosave'

let db: Promise<IDBPDatabase<Schema>> | null = null
const open = () => (db ??= openDB<Schema>('universe-simulator', 1, { upgrade(d) { d.createObjectStore('meta', { keyPath: 'id' }).createIndex('updated', 'updated'); d.createObjectStore('states', { keyPath: 'id' }) }, terminated() { db = null } }).catch(e => { db = null; throw e }))

/** Lists saves without loading them, newest first. */
export async function listSaves(): Promise<SaveMeta[]> { return (await (await open()).getAllFromIndex('meta', 'updated')).reverse() }
/** Metadata and state are written in one transaction: either both are stored or neither. */
export async function putSave(meta: SaveMeta, state: SimState, origin: SimState | null) { const t = (await open()).transaction(['meta', 'states'], 'readwrite'); await Promise.all([t.objectStore('meta').put(meta), t.objectStore('states').put({ id: meta.id, state, origin }), t.done]) }
export async function getSave(id: string): Promise<{ meta: SaveMeta; record: SaveRecord } | null> { const d = await open(), [meta, record] = await Promise.all([d.get('meta', id), d.get('states', id)]); return meta && record ? { meta, record } : null }
export async function deleteSave(id: string) { const t = (await open()).transaction(['meta', 'states'], 'readwrite'); await Promise.all([t.objectStore('meta').delete(id), t.objectStore('states').delete(id), t.done]) }
export async function duplicateSave(id: string) { const s = await getSave(id); if (!s) return; const now = Date.now(), n = uid(); await putSave({ ...s.meta, id: n, name: `${s.meta.name} 2`, created: now, updated: now }, { ...s.record.state, name: `${s.meta.name} 2` }, s.record.origin) }
