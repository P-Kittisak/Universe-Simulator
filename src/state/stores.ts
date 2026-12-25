import { create } from 'zustand'
import type { BodyData, CameraState, NewBody, SimSettings } from '@/types/body'
import { DEFAULT_SETTINGS } from '@/types/body'
import type { HistoryPoint, SimEvent, Stats } from '@/types/protocol'
import type { Category } from '@/objects/presets/library'

/** Simulation: what is loaded and the rules it runs under. */
export const useSimulation = create<{ name: string; epoch: number | null; settings: SimSettings; stats: Stats | null; saveId: string | null; scenarioId: string | null; ready: boolean }>(() => ({ name: '', epoch: null, settings: { ...DEFAULT_SETTINGS }, stats: null, saveId: null, scenarioId: null, ready: false }))

/** Objects: records of all bodies for lists and panels, refreshed ten times a second at most. */
export const useObjects = create<{ order: number[]; bodies: Map<number, BodyData>; parents: Map<number, number>; tick: number }>(() => ({ order: [], bodies: new Map(), parents: new Map(), tick: 0 }))

export const useSelection = create<{ id: number | null; hover: number | null; select: (id: number | null) => void }>(set => ({ id: null, hover: null, select: id => set({ id }) }))

export const useCamera = create<{ target: number; view: CameraState | null; follow: 'free' | 'surface' | 'chase' }>(() => ({ target: -1, view: null, follow: 'free' }))

/** Timeline: clock, speed (simulated seconds per real second, negative is backwards) and recorded history. */
export const useTimeline = create<{ playing: boolean; speed: number; clock: number; history: HistoryPoint[]; real: number }>(() => ({ playing: true, speed: 600, clock: 0, history: [], real: 0 }))

export const TOOLS = ['select', 'move', 'rotate', 'scale', 'explode', 'heat', 'cool', 'measure'] as const
export type Tool = (typeof TOOLS)[number]
export const PLACE_MODES = ['orbit', 'still', 'binary', 'launch'] as const
export type PlaceMode = (typeof PLACE_MODES)[number]
export type LeftPanel = 'library' | 'explorer' | 'scenarios' | null
export type DialogName = 'saves' | 'settings' | 'help' | 'about' | 'chart' | 'simulation' | 'share' | 'collision' | 'custom' | null
export type InspectorTab = 'overview' | 'motion' | 'surface' | 'composition' | 'visuals' | 'actions'

/** Editor: tools, open panels, object being placed, undo stacks. */
export const useEditor = create<{ tool: Tool; left: LeftPanel; category: Category; dialog: DialogName; tab: InspectorTab; place: { itemId: string; body: NewBody } | null; mode: PlaceMode; launchSpeed: number; canUndo: boolean; canRedo: boolean; menu: { x: number; y: number; id: number } | null; notices: { id: number; key: string; vars: Record<string, string | number>; tone: 'info' | 'warn' | 'event'; focus?: number }[]; measure: number[]; sheet: boolean; maps: boolean; hidden: boolean }>(() => ({ tool: 'select', left: null, category: 'planet', dialog: null, tab: 'overview', place: null, mode: 'orbit', launchSpeed: 10_000, canUndo: false, canRedo: false, menu: null, notices: [], measure: [], sheet: false, maps: false, hidden: false }))

export const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const
export type Quality = (typeof QUALITIES)[number]
export type Lang = 'en' | 'th'
export interface Settings { lang: Lang; quality: Quality; autoQuality: boolean; trails: 'off' | 'relative' | 'absolute'; orbits: boolean; labels: boolean; stats: boolean; grid: boolean; zones: boolean; flashlight: boolean; clouds: boolean; overlay: 'none' | 'temperature' | 'elevation' | 'ice'; effects: boolean; bloom: number; exposure: number; autosave: boolean; units: 'astro' | 'si'; cinematic: boolean; background: number; velocity: boolean; sound: boolean; volume: number; ambience: number }
const KEY = 'universe-simulator.settings'
const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
const defaults: Settings = { lang: typeof navigator !== 'undefined' && navigator.language?.startsWith('th') ? 'th' : 'en', quality: phone ? 'medium' : 'high', autoQuality: true, trails: 'relative', orbits: false, labels: true, stats: false, grid: false, zones: false, flashlight: false, clouds: true, overlay: 'none', effects: true, bloom: 1, exposure: 1, autosave: true, units: 'astro', cinematic: false, background: 1, velocity: false, sound: true, volume: 0.8, ambience: 0.5 }
const stored = (): Partial<Settings> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
export const useSettings = create<Settings & { set: (p: Partial<Settings>) => void }>(set => ({ ...defaults, ...stored(), set: p => set(p) }))
useSettings.subscribe(({ set: _set, ...s }) => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode: settings last for this visit */ } })

export const INTRO_KEY = 'universe-simulator.intro'
/** The film shown on the first visit. While it is open the picture and the sound of the simulation rest. */
export const useIntro = create<{ open: boolean; byHand: boolean }>(() => ({ open: (() => { try { return localStorage.getItem(INTRO_KEY) === null } catch { return false } })(), byHand: false }))

let notice = 0
export function notify(key: string, vars: Record<string, string | number> = {}, tone: 'info' | 'warn' | 'event' = 'info', focus?: number) {
  const id = ++notice; useEditor.setState(s => ({ notices: [...s.notices.slice(-3), { id, key, vars, tone, focus }] }))
  setTimeout(() => useEditor.setState(s => ({ notices: s.notices.filter(n => n.id !== id) })), tone === 'event' ? 7000 : 4200)
}
export type { SimEvent }
