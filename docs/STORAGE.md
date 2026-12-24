# Storage schema

There is no server. Everything lives in the browser of the user.

## IndexedDB `universe-simulator`, version 1

| Store | Key | Value |
|---|---|---|
| `meta` | `id` | `SaveMeta`: id, name, created, updated (ms since 1970), objects, time (s), epoch, thumb (Blob or null), scenarioId. Index `updated`. |
| `states` | `id` | `SaveRecord`: id, `state` (now), `origin` (initial conditions, used by Reset). |

The two are written in one transaction, so a save is either complete or absent. The list of saves reads only `meta`. The autosave has the id `autosave`; it is written every 30 seconds while the page is visible and once when it is hidden, and it is opened again at the next visit.

`localStorage["universe-simulator.settings"]` holds the preferences (language, quality, visibility switches, units). It is read tolerantly: missing values take their defaults.

## Simulation file (`.json`) and share links

`SimState` in [src/types/body.ts](../src/types/body.ts), plus `"format": "universe-simulator"`. All values are SI units; angles are radians; vectors are `[x, y, z]` in the ecliptic frame (x towards the equinox, z north).

| Field | Meaning |
|---|---|
| `version` | 1 |
| `name`, `time`, `epoch` | title; seconds since the start; calendar date at time 0 in ms, or null |
| `speed` | simulated seconds per real second; negative is backwards |
| `settings` | `gravity` (multiplies G), `exponent` (2 = Newton), `integrator`, `eta`, `softening`, `collisions`, `fragmentation`, `tides`, `climate`, `stellarRate`, `maxFragments`, `debris`, `theta`, `treeAbove` |
| `bodies[]` | `id, name, kind, mass, radius, pos, vel, spin{axis, period, angle}, temperature, heat, composition{iron, silicate, water, hydrogen, helium}` (mass fractions), `atmosphere{N2, O2, …}` (kg), `albedo`, optional `star`, `climate`, `ring`, `soft`, `accretion`, `rubble`, `expand`, and `impacts[]`, `visual` |
| `groups[]` | particle clouds. `pos`, `vel`, `look`, `alive` are base64 of little-endian arrays; `pos` is 32 bit relative to `centre` |
| `nextId`, `camera` | next free id; camera target, angles, distance and offset |

Bodies are stored in full 64-bit precision: a saved simulation continues bit for bit as if it had never stopped (tested). `spawn` recipes for particles exist only inside built-in scenarios; an exported file always contains the generated particles.

**Import** checks every field. Wrong or non-finite physical values are refused with the name of the field; unknown fields are dropped; sizes are limited (5000 bodies, 200 000 particles in a group).

**Share link**: the same JSON without particles and with 12 significant digits, compressed (deflate) and written behind `#` in the address. The part behind `#` is never sent to a server.

To change the format, raise `version`, convert the older one in `fromJson`, and add a test.
