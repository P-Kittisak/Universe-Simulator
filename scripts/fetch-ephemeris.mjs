// Fetches real state vectors from NASA/JPL Horizons and writes src/data/ephemeris.json.
// Frame: ecliptic J2000, origin: solar system barycentre, units converted to SI.
import { writeFile } from 'node:fs/promises'
const IDS = { Sun:10, Mercury:199, Venus:299, Earth:399, Moon:301, Mars:499, Phobos:401, Deimos:402, Jupiter:599, Io:501, Europa:502, Ganymede:503, Callisto:504,
  Saturn:699, Mimas:601, Enceladus:602, Tethys:603, Dione:604, Rhea:605, Titan:606, Iapetus:608, Uranus:799, Miranda:705, Ariel:701, Umbriel:702, Titania:703, Oberon:704,
  Neptune:899, Triton:801, Pluto:999, Charon:901, Ceres:'1;', Vesta:'4;', Haumea:'136108;', Makemake:'136472;', Eris:'136199;', Halley:'90000030' }
const EPOCHS = ['2026-01-01', '2027-01-01']
async function get(id, start) {
  const stop = new Date(Date.parse(start) + 864e5).toISOString().slice(0, 10)
  const q = new URLSearchParams({ format:'json', COMMAND:`'${id}'`, OBJ_DATA:"'NO'", MAKE_EPHEM:"'YES'", EPHEM_TYPE:"'VECTORS'", CENTER:"'500@0'", REF_PLANE:"'ECLIPTIC'", START_TIME:`'${start}'`, STOP_TIME:`'${stop}'`, STEP_SIZE:"'1 d'", VEC_TABLE:"'2'", OUT_UNITS:"'KM-S'", CSV_FORMAT:"'YES'" })
  for (let k = 0; k < 6; k++) {
    try {
      const j = await (await fetch('https://ssd.jpl.nasa.gov/api/horizons.api?' + q)).json()
      const m = /\$\$SOE\s*\n(.*)/.exec(j.result ?? '')
      if (m) { const c = m[1].split(',').slice(2, 8).map(Number); return { p: c.slice(0,3).map(x => x*1e3), v: c.slice(3).map(x => x*1e3) } }
      if (k === 5) console.error(id, (j.result ?? JSON.stringify(j)).slice(0, 600))
    } catch (e) { if (k === 5) console.error(id, e.message) }
    await new Promise(r => setTimeout(r, 700 * (k + 1)))
  }
}
const out = { source:'NASA/JPL Horizons API', frame:'ICRF ecliptic J2000, solar system barycentre', epoch: EPOCHS[0], check: EPOCHS[1], bodies:{}, checkBodies:{} }
const q = Object.entries(IDS)
const run = async () => { for (let e; (e = q.shift());) { const [n, id] = e; const a = await get(id, EPOCHS[0]); const b = await get(id, EPOCHS[1]); if (a) out.bodies[n] = a; if (b) out.checkBodies[n] = b } }
await Promise.all([run(), run(), run()])
await writeFile(new URL('../src/data/ephemeris.json', import.meta.url), JSON.stringify(out))
console.log('EPHEMERIS bodies', Object.keys(out.bodies).length, 'of', Object.keys(IDS).length)
