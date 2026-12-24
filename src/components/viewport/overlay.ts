import { live } from '@/simulation/core/client'
import { entries, type Entry } from '@/rendering/objects/Bodies'
import { project, view } from '@/rendering/view'
import { useSelection, useSettings } from '@/state/stores'
import { bodyName } from '@/localization/names'

const MAX = 42
interface Tag { el: HTMLDivElement; text: string; id: number }
const RANK: Record<string, number> = { star: 6, blackhole: 6, galaxy: 6, nebula: 3, planet: 5, comet: 3, moon: 2, asteroid: 1 }

/** Name tags and the selection ring. Plain DOM nodes moved by transform, outside React because they change every frame. */
class Overlay {
  private root: HTMLElement | null = null; private tags: Tag[] = []; private ringEl!: HTMLDivElement; private hoverEl!: HTMLDivElement
  mount(root: HTMLElement) {
    this.root = root; root.replaceChildren(); this.tags = []
    for (let i = 0; i < MAX; i++) { const el = document.createElement('div'); el.className = 'tag'; el.style.display = 'none'; root.append(el); this.tags.push({ el, text: '', id: -1 }) }
    this.ringEl = document.createElement('div'); this.ringEl.className = 'pick-ring'; this.hoverEl = document.createElement('div'); this.hoverEl.className = 'pick-ring hover'; root.append(this.ringEl, this.hoverEl)
  }
  update() {
    if (!this.root) return; const s = useSettings.getState(), sel = useSelection.getState(), W = view.w / view.dpr, H = view.h / view.dpr, boxes: [number, number, number, number][] = []; let n = 0
    if (s.labels) {
      const list = entries.filter(e => e.id >= 0 && !e.b.rubble).map(e => ({ e, k: (RANK[e.b.kind] ?? 0) + (e.id === sel.id ? 100 : 0) + Math.min(3, Math.log10(1 + e.px)) })).sort((a, b) => b.k - a.k).slice(0, 160)
      for (const { e } of list) {
        if (n >= MAX) break; const r = e.px / view.dpr; if (r > Math.min(W, H) * 0.42 && e.id !== sel.id) continue
        const q = project(e.p); if (q.z <= 0 || q.x < -40 || q.x > W + 40 || q.y < -20 || q.y > H + 20) continue
        if (!this.uncovered(e, q.x, q.y)) continue
        const text = bodyName(e.b.name, s.lang), w = text.length * 6.6 + 10, x = q.x + Math.min(r, H) * 0.72 + 8, y = q.y - Math.min(r, H) * 0.72 - 10
        if (r > H * 0.4) continue
        if (e.id !== sel.id && boxes.some(b => x < b[2] && x + w > b[0] && y < b[3] && y + 15 > b[1])) continue
        boxes.push([x, y, x + w, y + 15]); const t = this.tags[n++]; if (t.text !== text) t.el.textContent = t.text = text; t.el.style.display = ''; t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; const cls = `tag ${e.b.kind}${e.id === sel.id ? ' on' : ''}`; if (t.el.className !== cls) t.el.className = cls
      }
    }
    for (let i = n; i < MAX; i++) if (this.tags[i].el.style.display !== 'none') this.tags[i].el.style.display = 'none'
    this.mark(this.ringEl, sel.id); this.mark(this.hoverEl, sel.hover === sel.id ? null : sel.hover)
  }
  /** A label hides when a nearer globe covers the middle of its body. */
  private uncovered(e: Entry, x: number, y: number) { for (const o of entries) { if (o.px < 8) break; if (o === e || o.d >= e.d || o.b.kind === 'galaxy' || o.b.kind === 'nebula') continue; const q = project(o.p); if (Math.hypot(q.x - x, q.y - y) < (o.px / view.dpr) * 0.97) return false } return true }
  private mark(el: HTMLDivElement, id: number | null) {
    const p = id !== null && live.has(id) ? project(live.pos(id)) : null, r = id !== null ? (view.px.get(id) ?? 0) / view.dpr : 0
    if (!p || p.z <= 0 || r > view.h / view.dpr) { if (el.style.display !== 'none') el.style.display = 'none'; return }
    const d = Math.max(11, r * 1.12 + 5) * 2; el.style.display = ''; el.style.width = el.style.height = `${d.toFixed(1)}px`; el.style.transform = `translate(${(p.x - d / 2).toFixed(1)}px,${(p.y - d / 2).toFixed(1)}px)`
  }
}
export const overlay = new Overlay()
