// Serves dist/. node scripts/serve.mjs <port> [phone]   With "phone" other devices in the same network can open it.
import { networkInterfaces } from 'node:os'
import { preview } from 'vite'
const port = +(process.argv[2] ?? 4173), phone = process.argv[3] === 'phone'
await preview({ preview: { port, strictPort: true, host: phone ? '0.0.0.0' : '127.0.0.1', open: false }, logLevel: 'error' })
if (phone) {
  const all = Object.entries(networkInterfaces()).flatMap(([name, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => ({ name, a: a.address }))), real = all.filter(x => !/vEthernet|VirtualBox|VMware|WSL|Hyper-V|Loopback|VPN|Tailscale/i.test(x.name))
  console.log('\n  Open this on the phone (same Wi-Fi):\n'); for (const x of real.length ? real : all) console.log(`      http://${x.a}:${port}      (${x.name})`)
  console.log('\n  If Windows asks about the firewall, allow private networks.\n  Close this window to stop it.\n')
} else console.log(`http://127.0.0.1:${port}`)
