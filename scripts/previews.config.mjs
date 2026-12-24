const orbits = 'universe.stores.useSettings.getState().set({ orbits: true })', zoom = k => `universe.rig.goal.distance *= ${k}`, speed = s => `universe.stores.useTimeline.setState({ speed: ${s} })`
export default {
  solarSystem: { js: `${orbits}; universe.rig.set({ target: [...universe.live.meta.values()].find(b => b.name === 'Sun').id, yaw: 0.9, pitch: 0.5, distance: 6.5e12, offset: [0, 0, 0] })`, wait: 1500 },
  innerPlanets: { js: orbits, wait: 2500 }, jupiter: { js: orbits, wait: 2500 }, trappist: { js: orbits, wait: 2500 }, binary: { js: zoom(0.7), wait: 7000 }, figureEight: { js: zoom(0.85), wait: 9000 }, threeBody: { js: zoom(0.7), wait: 7000 }, blackHoleSystem: { js: orbits, wait: 6000 }, roguePlanet: { js: `${orbits};${zoom(0.6)}`, wait: 4000 },
  earthMoon: { wait: 1200 }, protoDisk: { js: zoom(0.8), wait: 6000 },
  planetCollision: { event: true, wait: 2500 }, theia: { event: true, wait: 3500 }, asteroidImpact: { event: true, wait: 1400 }, chicxulub: { event: true, wait: 1500 }, shoemakerLevy: { event: true, js: zoom(0.75), wait: 2500 }, starCollision: { js: zoom(0.8), event: true, wait: 3800 }, bombardment: { js: zoom(0.75), wait: 24000 },
  supernova: { js: zoom(0.55), event: true, wait: 5000 }, sunDeath: { js: `${zoom(0.25)};${speed(1.6e7)}`, wait: 19000 }, tidalDisruption: { event: true, wait: 21000 }, roche: { js: zoom(0.75), wait: 24000 }, comet: { wait: 4000 }, galaxyCollision: { wait: 9000 }, earthFar: { wait: 9000 },
}
