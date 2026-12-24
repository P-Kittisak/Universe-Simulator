import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Points, type ShaderMaterial } from 'three'
import { useSettings } from '@/state/stores'
import { rayMatrix, view } from '../view'
import { ADD, material } from '../materials/make'
import { BLACK, texture } from '../materials/textures'
import { skyFrag, skyVert, starsFrag, starsVert } from '../shaders/space'
import { smoothstep } from '@/utils/vec'
import { quad } from './geometry'

/** Milky Way panorama and the 9,096 stars of the Yale Bright Star Catalogue at their real positions. */
export class Sky {
  object = new Group()
  map = BLACK as import('three').Texture
  gain = 1
  private back: Mesh; private stars: Points; private inv = new Matrix4()
  constructor() {
    this.back = new Mesh(quad(), material(skyVert.replaceAll('position.xy', '(position.xy * 2.0)'), skyFrag, { uSky: BLACK, uSkyGain: 1, uInv: this.inv }, { depthTest: false, depthWrite: false })); this.back.renderOrder = -1e6
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3)); g.setAttribute('aLook', new BufferAttribute(new Float32Array(2), 2))
    this.stars = new Points(g, material(starsVert, starsFrag, { uPx: 1, uGain: 1 }, ADD)); this.stars.renderOrder = -9e5
    for (const o of [this.back, this.stars]) { o.frustumCulled = false; this.object.add(o) }
    fetch(`${import.meta.env.BASE_URL}data/stars.bin`).then(r => r.arrayBuffer()).then(b => { const d = new Float32Array(b), n = d.length / 5, p = new Float32Array(n * 3), l = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p.set(d.subarray(i * 5, i * 5 + 3), i * 3); l.set(d.subarray(i * 5 + 3, i * 5 + 5), i * 2) } const q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(p, 3)); q.setAttribute('aLook', new BufferAttribute(l, 2)); this.stars.geometry = q }).catch(e => console.warn('star catalogue', e))
  }
  update() {
    const s = useSettings.getState(), want = texture('milkyway', s.quality === 'low' || s.quality === 'medium' ? '2k' : '4k'), t = want.ready ? want : texture('milkyway', '2k'); if (t.ready) this.map = t.tex
    rayMatrix(this.inv); this.gain = s.background * (1 - 0.8 * smoothstep(18.5, 20, Math.log10(view.distance)))
    const u = (this.back.material as ShaderMaterial).uniforms, w = (this.stars.material as ShaderMaterial).uniforms; u.uSky.value = this.map; u.uSkyGain.value = this.gain; w.uPx.value = view.dpr; w.uGain.value = this.gain; this.stars.visible = this.gain > 0.01
  }
}
