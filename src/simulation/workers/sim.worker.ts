import { Engine } from '../core/Engine'
import { STRIDE, type FramePacket, type Reply, type Request } from '@/types/protocol'

const engine = new Engine(), pool: ArrayBuffer[] = []
const scope = self as unknown as { postMessage(m: Reply, t?: Transferable[]): void; onmessage: ((e: MessageEvent<Request>) => void) | null }

/** Reuses returned buffers so that the frame loop creates no garbage. */
function buffer(bytes: number): ArrayBuffer {
  const i = pool.findIndex(b => b.byteLength >= bytes && b.byteLength <= bytes * 4)
  return i >= 0 ? pool.splice(i, 1)[0] : new ArrayBuffer(Math.ceil((bytes * 1.25) / 64) * 64)
}

function frame(): { packet: FramePacket; transfer: Transferable[] } {
  const n = engine.bodies.length, bodies = new Float64Array(buffer(n * STRIDE * 8 || 8)); engine.writeBodies(bodies)
  const fresh = engine.takeNewGroups(), transfer: Transferable[] = [bodies.buffer]
  const groups = engine.groups.map(g => { const data = new Float32Array(buffer(g.d.n * 16)), i = engine.index(g.d.anchor), ref = i >= 0 ? engine.position(g.d.anchor) : engine.stats.com; g.write(data, engine.clock, ref); transfer.push(data.buffer); return { id: g.d.id, data, ref } })
  const trails = engine.takeTrails(); transfer.push(trails.buffer)
  engine.stats.particles = engine.particles; engine.stats.n = n
  return { transfer, packet: { type: 'frame', clock: engine.clock, n, bodies, groups, trails, meta: engine.takeMeta(), newGroups: fresh.map(({ id, kind, n, look, heat, cool, born }) => ({ id, kind, n, look, heat, cool, born })), groupIds: engine.groups.map(g => g.d.id), events: engine.takeEvents(), stats: { ...engine.stats }, history: engine.takeHistory(), blocked: engine.blocked, epochId: engine.epochId } }
}

function handle(m: Request): unknown {
  switch (m.type) {
    case 'load': return engine.load(m.state)
    case 'step': return engine.advance(m.dt, 2000)
    case 'add': engine.follow(m.body, m.seen); return engine.add(m.body, m.id)
    case 'restore': engine.follow(m.body, m.seen); return engine.add(m.body, m.body.id)
    case 'remove': { const seen = engine.anchorOf(m.id); return { body: engine.remove(m.id), seen } }
    case 'patch': { const seen = engine.anchorOf(m.id, m.seen?.id); engine.follow(m.patch, m.seen); return { before: engine.patch(m.id, m.patch), seen } }
    case 'settings': return engine.setSettings(m.patch)
    case 'explode': return engine.explode(m.id)
    case 'supernova': { engine.sync(); const i = engine.index(m.id); if (i >= 0) engine.supernova(i); return }
    case 'circularise': { const vel = engine.circularise(m.id); return vel && { before: { vel }, seen: engine.anchorOf(m.id) } }
    case 'ringParticles': return engine.ringParticles(m.id)
    case 'heat': return engine.heat(m.id, m.amount)
    case 'spawn': engine.sync(); return engine.spawn(m.spec)
    case 'clearParticles': return engine.clearParticles()
    case 'predict': if (m.ghost) engine.follow(m.ghost, m.seen); return engine.predict(m.id, m.ghost)
    case 'save': return engine.save()
    case 'rewindTo': return engine.rewindTo(m.t)
  }
}

scope.onmessage = ({ data: m }) => {
  if (m.type === 'frame') {
    for (const b of m.recycle) if (pool.length < 40) pool.push(b)
    engine.advance(m.dt, m.budget)
    const { packet, transfer } = frame(); scope.postMessage(packet, transfer); return
  }
  let value: unknown = null
  try { value = handle(m) } catch (e) { console.error('simulation command failed', m.type, e) }
  if (m.seq !== undefined) scope.postMessage({ type: 'reply', seq: m.seq, value })
}
