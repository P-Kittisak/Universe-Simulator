import { live, call, send } from '@/simulation/core/client'
import { rig } from '@/rendering/cameras/rig'
import { view } from '@/rendering/view'
import * as stores from '@/state/stores'
import * as commands from '@/editor/commands'
import * as sound from '@/audio/sound'
import { hear } from '@/audio/hear'
import { render } from '@/audio/probe'
import * as session from './session'
import { LIBRARY, libraryItem } from '@/objects/presets/library'
import { SCENARIOS } from '@/objects/presets/scenarios'

/** Handle for the developer console and the browser tests: `universe.live`, `universe.rig`, `universe.stores` ... */
export function exposeHandle() { Object.assign(window, { universe: { live, call, send, rig, view, stores, commands, session, sound: { ...sound, hear, render }, libraryItem, library: () => LIBRARY.map(i => i.id), scenarios: () => SCENARIOS.map(s => s.id) } }) }
