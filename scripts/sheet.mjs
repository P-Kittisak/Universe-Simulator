// Contact sheet: node scripts/sheet.mjs out.png columns width a.png b.png ...
import sharp from 'sharp'
const [out, cols, width, ...f] = process.argv.slice(2), w = Math.floor(+width / +cols), im = await Promise.all(f.map(x => sharp(x).resize({ width: w }).toBuffer({ resolveWithObject: true }))), h = Math.max(...im.map(i => i.info.height))
await sharp({ create: { width: w * +cols, height: h * Math.ceil(f.length / +cols), channels: 3, background: '#333' } }).composite(im.map((i, k) => ({ input: i.data, left: (k % +cols) * w, top: Math.floor(k / +cols) * h }))).png().toFile(out)
