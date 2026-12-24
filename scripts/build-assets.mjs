// Converts the raw downloads in raw-assets/ (see scripts/fetch-assets.sh) into web textures.
// Height maps are 8 bit with a signed square-root code so that sea level sits exactly at 0.5:
//   metres = sign(v - 0.5) * (2 * |v - 0.5|)^2 * RELIEF
import sharp from 'sharp'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { FloatType } from 'three'

const RAW = new URL('../raw-assets/', import.meta.url), OUT = new URL('../public/', import.meta.url)
const p = (u, f) => decodeURIComponent(new URL(f, u).pathname).replace(/^\/([A-Z]:)/i, '$1')
await mkdir(p(OUT, 'textures/'), { recursive: true }); await mkdir(p(OUT, 'data/'), { recursive: true })
const open = f => sharp(p(RAW, f), { limitInputPixels: false })
const out = f => p(OUT, 'textures/' + f)
const sizes = { '2k': [2048, 1024], '4k': [4096, 2048], '8k': [8192, 4096] }
async function save(input, name, ks, quality = 82) {
  await Promise.all(ks.map(k => input.clone().resize(...sizes[k], { fit: 'fill' }).webp({ quality, effort: 4 }).toFile(out(`${name}_${k}.webp`))))
}
const rgb = async (f, w = 2048, h = 1024) => ({ d: (await open(f).resize(w, h, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer()), w, h })
const fromRaw = (d, w, h, c = 3) => sharp(d, { raw: { width: w, height: h, channels: c } })
const code = (m, relief) => Math.round(255 * (0.5 + 0.5 * Math.sign(m) * Math.sqrt(Math.min(1, Math.abs(m) / relief))))

const jobs = {
  async solar() {
    const big = { mercury: ['2k', '4k'], moon: ['2k', '4k', '8k'], mars: ['2k', '4k', '8k'], jupiter: ['2k', '4k'], saturn: ['2k', '4k'], venus_surface: ['2k', '4k'] }
    await Promise.all(Object.entries(big).map(([n, ks]) => save(open(`tex/8k_${n}.jpg`), n, ks)))
    await save(open('tex/2k_uranus.jpg'), 'uranus', ['2k'], 90); await save(open('tex/2k_neptune.jpg'), 'neptune', ['2k'], 90)
    await save(open('tex/4k_venus_atmosphere.jpg'), 'venus', ['2k', '4k'])
    for (const n of ['ceres', 'haumea', 'makemake', 'eris']) await save(open(`tex/4k_${n}_fictional.jpg`), n, ['2k'], 78)
    await open('tex/8k_saturn_ring_alpha.png').resize(2048, 16, { fit: 'fill' }).webp({ quality: 95, alphaQuality: 100 }).toFile(out('saturn_ring.webp'))
  },
  async earth() {
    await save(open('tex/8k_earth_daymap.jpg'), 'earth', ['2k', '4k', '8k'], 84)
    await save(open('tex/8k_earth_nightmap.jpg'), 'earth_night', ['2k', '4k'], 78)
    await save(open('tex/8k_earth_clouds.jpg').greyscale(), 'earth_clouds', ['2k', '4k'], 80)
    const { data, info } = await open('usgs/earth_elev.tif').raw({ depth: 'float' }).toBuffer({ resolveWithObject: true })
    const f = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4), o = Buffer.alloc(info.width * info.height)
    let lo = 1e9, hi = -1e9
    for (let i = 0; i < o.length; i++) { const v = f[i * info.channels]; lo = Math.min(lo, v); hi = Math.max(hi, v); o[i] = code(v, 9000) }
    console.log('earth elevation', lo, hi)
    await fromRaw(o, info.width, info.height, 1).resize(4096, 2048).webp({ lossless: true }).toFile(out('earth_h.webp'))
  },
  async heights() {
    const m = await rgb('nasa/moon_elev.tif', 2048, 1024), o = Buffer.alloc(m.w * m.h)
    let s = 0; for (let i = 0; i < o.length; i++) s += m.d[i * 3]; s /= o.length
    for (let i = 0; i < o.length; i++) o[i] = code((m.d[i * 3] - s) * 80, 9000)
    await fromRaw(o, m.w, m.h, 1).webp({ lossless: true }).toFile(out('moon_h.webp'))
    // MOLA is served colour coded; the hue runs from violet (lowest) to red and on to white (highest).
    const a = await rgb('usgs/mars_molacolor.jpg'), q = Buffer.alloc(a.w * a.h)
    for (let i = 0; i < q.length; i++) {
      const [r, g, b] = [a.d[i * 3] / 255, a.d[i * 3 + 1] / 255, a.d[i * 3 + 2] / 255], M = Math.max(r, g, b), n = Math.min(r, g, b), c = M - n || 1e-6
      let h = M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4; h *= 60; if (h > 300) h = 0
      const sat = c / (M || 1), t = 1 - h / 275
      q[i] = code(-8000 + t * 12500 + (h < 40 && sat < 0.45 ? (0.45 - sat) * 28000 : 0), 21000)
    }
    await fromRaw(q, a.w, a.h, 1).blur(1.2).webp({ quality: 92 }).toFile(out('mars_h.webp'))
  },
  async moons() {
    // Fills parts never photographed by a spacecraft with the mirrored other hemisphere, then tints grey mosaics.
    const make = async (src, name, tint, bad, k = [1, 0]) => {
      const { d, w, h } = await rgb(src), o = Buffer.alloc(w * h * 3), isBad = i => bad === 'dark' ? d[i] + d[i + 1] + d[i + 2] < 24 : bad === 'white' ? d[i] + d[i + 1] + d[i + 2] > 745 : false
      const mask = new Float32Array(w * h).fill(0); for (let i = 0; i < w * h; i++) mask[i] = isBad(i * 3) ? 1 : 0
      const mb = bad ? await fromRaw(Buffer.from(mask.map(v => v * 255)), w, h, 1).blur(9).raw().toBuffer({ resolveWithObject: true }) : null
      const good = [0, 0, 0]; let gn = 0; for (let i = 0; i < w * h; i++) if (!mask[i]) { gn++; for (let c = 0; c < 3; c++) good[c] += d[i * 3 + c] }
      for (let c = 0; c < 3; c++) good[c] /= gn
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, j = (h - 1 - y) * w + ((x + w / 2) % w); let t = mb ? Math.min(1, mb.data[i * mb.info.channels] / 255 * 2) : 0
        for (let c = 0; c < 3; c++) {
          const alt = mask[j] ? good[c] : d[j * 3 + c]; let v = (d[i * 3 + c] * (1 - t) + alt * t) / 255
          v = Math.min(1, Math.max(0, v * k[0] + k[1])); if (tint) v = tint[0][c] + (tint[1][c] - tint[0][c]) * v
          o[i * 3 + c] = Math.round(255 * Math.min(1, Math.max(0, v)))
        }
      }
      await fromRaw(o, w, h).webp({ quality: 82 }).toFile(out(name + '_2k.webp'))
    }
    const T = { warm: [[.16, .12, .09], [1, .94, .84]], ice: [[.22, .24, .27], [.98, .99, 1]], grey: [[.08, .08, .08], [.92, .91, .89]], titan: [[.45, .27, .06], [.95, .69, .27]], pluto: [[.2, .1, .06], [1, .93, .82]], eur: [[.34, .22, .15], [1, .97, .9]] }
    await Promise.all([
      make('usgs/io.jpg', 'io', null, 'dark', [1.12, 0.02]), make('usgs/europa.jpg', 'europa', T.eur, 'dark', [1.35, -0.12]), make('usgs/ganymede.jpg', 'ganymede', T.warm, 'dark', [1.7, 0.02]), make('usgs/callisto.jpg', 'callisto', T.warm, 'dark', [1.6, 0]),
      make('usgs/titan.jpg', 'titan', T.titan, null), make('usgs/enceladus.jpg', 'enceladus', T.ice, null, [1.2, .1]), make('usgs/pluto.jpg', 'pluto', T.pluto, 'white', [1.25, 0]), make('nasa/charon.jpg', 'charon', null, null),
      make('usgs/triton.jpg', 'triton', null, 'white'), make('usgs/vesta.jpg', 'vesta', T.grey, 'dark', [1.7, 0]),
      ...['mimas', 'tethys', 'dione', 'rhea'].map(n => make(`nasa/${n}.jpg`, n, T.ice, 'white', [.95, 0])), make('nasa/iapetus.jpg', 'iapetus', T.warm, null),
      make('nasa/phobos.jpg', 'phobos', T.warm, null, [.75, 0]), make('nasa/deimos.jpg', 'deimos', T.warm, null, [.85, 0]),
      ...['miranda', 'ariel', 'umbriel', 'titania', 'oberon'].map(n => make(`nasa/${n}.jpg`, n, T.grey, 'dark', [n === 'umbriel' ? .75 : 1.1, 0]))])
  },
  async sky() {
    const b = await readFile(p(RAW, 'nasa/milkyway.exr')), t = new EXRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
    const { width: w, height: h, data: d } = t, c = d.length / (w * h), o = Buffer.alloc(w * h * 3); let mx = 0, avg = 0
    for (let i = 0; i < w * h; i++) { mx = Math.max(mx, d[i * c + 1]); avg += d[i * c + 1] } avg /= w * h
    console.log('milky way', w, h, c, 'max', mx, 'avg', avg)
    let r = 1234567; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - .5
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) { const v = Math.min(1, Math.max(0, d[((h - 1 - y) * w + x) * c + k]) / 0.6); o[(y * w + x) * 3 + k] = Math.min(255, Math.max(0, Math.round(Math.sqrt(v) * 255 + rnd()))) }
    await fromRaw(o, w, h).webp({ quality: 92 }).toFile(out('milkyway_4k.webp')); await fromRaw(o, w, h).resize(2048, 1024).webp({ quality: 92 }).toFile(out('milkyway_2k.webp'))
    // Yale Bright Star Catalogue: unit vector in ecliptic J2000, visual magnitude, colour temperature.
    const L = gunzipSync(await readFile(p(RAW, 'nasa/bsc5.dat.gz'))).toString('latin1').split('\n'), s = [], e = 23.4392911 * Math.PI / 180
    for (const l of L) {
      const H = l.slice(75, 77); if (!H.trim()) continue; const ra = (+H + +l.slice(77, 79) / 60 + +l.slice(79, 83) / 3600) * Math.PI / 12, de = (l[83] === '-' ? -1 : 1) * (+l.slice(84, 86) + +l.slice(86, 88) / 60 + +l.slice(88, 90) / 3600) * Math.PI / 180
      const m = parseFloat(l.slice(102, 107)), bv = parseFloat(l.slice(109, 114)); if (!isFinite(m)) continue
      const x = Math.cos(de) * Math.cos(ra), y = Math.cos(de) * Math.sin(ra), z = Math.sin(de), B = isFinite(bv) ? bv : .6
      s.push(x, y * Math.cos(e) + z * Math.sin(e), -y * Math.sin(e) + z * Math.cos(e), m, 4600 * (1 / (.92 * B + 1.7) + 1 / (.92 * B + .62)))
    }
    await writeFile(p(OUT, 'data/stars.bin'), Buffer.from(new Float32Array(s).buffer)); console.log('stars', s.length / 5)
  },
}
const pick = process.argv.slice(2); await Promise.all((pick.length ? pick : Object.keys(jobs)).map(async k => { await jobs[k](); console.log('done', k) }))
