// Home screen icons. node scripts/build-icons.mjs
import sharp from 'sharp'
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#07090d"/><circle cx="32" cy="32" r="10.5" fill="#f2b45c"/><ellipse cx="32" cy="32" rx="22" ry="8" fill="none" stroke="#9fc3ea" stroke-width="2.6" transform="rotate(-24 32 32)"/></svg>`)
for (const n of [180, 192, 512]) await sharp(svg, { density: 800 }).resize(n, n).png().toFile(`public/icons/${n}.png`)
