import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import type { PerspectiveCamera } from 'three'
import { live, requestFrame } from '@/simulation/core/client'
import { useIntro, useSettings, useSimulation, useTimeline } from '@/state/stores'
import { rig } from '@/rendering/cameras/rig'
import { Compositor } from '@/rendering/effects/Compositor'
import { Effects } from '@/rendering/effects/Effects'
import { initTextures } from '@/rendering/materials/textures'
import { Bodies } from '@/rendering/objects/Bodies'
import { Clouds } from '@/rendering/objects/Clouds'
import { Lines } from '@/rendering/objects/Lines'
import { Sky } from '@/rendering/objects/Sky'
import { view } from '@/rendering/view'
import { updateMeasure } from '@/editor/pointer'
import { overlay } from './overlay'
import { pauseAdaptive, tickAdaptive } from './adaptive'

let compiled = false
/** Draw order inside one frame. Negative priorities prepare the scene; priority 1 takes over rendering from React Three Fiber. */
const ORDER = { clock: -50, camera: -40, effects: -30, bodies: -20, layers: -10, render: 1 }

function Universe() {
  const gl = useThree(s => s.gl), scene = useThree(s => s.scene), camera = useThree(s => s.camera)
  const [w] = useState(() => { initTextures(gl); const sky = new Sky(); return { sky, bodies: new Bodies(), clouds: new Clouds(), lines: new Lines(), effects: new Effects(), post: new Compositor(sky) } })
  useEffect(() => { scene.matrixWorldAutoUpdate = false; gl.info.autoReset = true; w.bodies.prepare(); void Promise.race([w.post.warm(gl, scene, camera).catch(e => console.warn('warm-up', e)), new Promise(r => setTimeout(r, 9000))]).then(() => { compiled = true }) }, [gl, scene, camera, w])

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), t = useTimeline.getState(); view.dt = dt; view.time += dt; view.fps += (1 / Math.max(raw, 1e-4) - view.fps) * 0.05
    requestFrame(t.playing ? t.speed * dt : 0, raw * 1000); tickAdaptive(raw)
  }, ORDER.clock)
  useFrame(({ camera, size, gl }) => rig.update(camera as PerspectiveCamera, size.width, size.height, gl.getPixelRatio(), view.dt), ORDER.camera)
  useFrame(() => { if (compiled) w.effects.update() }, ORDER.effects)
  useFrame(({ gl }) => { if (compiled) w.bodies.update(gl) }, ORDER.bodies)
  useFrame(() => { if (!compiled) return; w.sky.update(); w.clouds.update(); w.lines.update(); particles.count = w.clouds.count; updateMeasure(); overlay.update() }, ORDER.layers)
  useFrame(({ gl, scene, camera }) => { if (live.epochId < 0 || !compiled) return; if (!view.ready) { view.ready = true; pauseAdaptive(); useSimulation.setState({ ready: true }) } const t = performance.now(); w.post.render(gl, scene, camera as PerspectiveCamera); view.renderMs += (performance.now() - t - view.renderMs) * 0.05 }, ORDER.render)
  return <>{[w.sky, w.bodies, w.clouds, w.lines, w.effects].map((l, i) => <primitive key={i} object={l.object} />)}</>
}
export const particles = { count: 0 }

export function Viewport() {
  const quality = useSettings(s => s.quality), film = useIntro(s => s.open), rest = useSimulation(s => s.ready) && film, scale = { low: 1, medium: 1.25, high: 2, ultra: 2 }[quality]
  return <Canvas className="canvas" flat frameloop={rest ? 'never' : 'always'} dpr={Math.min(window.devicePixelRatio, scale)} gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }} onCreated={({ gl }) => { gl.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); useSettings.setState({ quality: 'low' }) }) }}><Universe /></Canvas>
}
