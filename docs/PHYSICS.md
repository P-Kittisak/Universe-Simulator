# Physics

What is computed, how accurate it is, and what is left out. All quantities are SI units in 64-bit floats. Code: [src/simulation](../src/simulation).

## Measured accuracy

Numbers from `node scripts/physics-report.mjs`; the unit tests guard the same cases.

### Positions after 365 days against JPL Horizons

| Body | Error | Share of the distance travelled |
|---|---|---|
| Mercury | 49 km | 0.04 per million |
| Venus | 96 km | 0.09 per million |
| Earth | 61 km | 0.06 per million |
| Moon | 61 km | 0.06 per million |
| Mars | 37 km | 0.05 per million |
| Jupiter | 37 km | 0.09 per million |
| Saturn | 35 km | 0.12 per million |
| Uranus | 280 km | 1.32 per million |
| Neptune | 83 km | 0.48 per million |

### Conservation

| Case | Time | Energy change | Angular momentum change |
|---|---|---|---|
| Two bodies, eccentricity 0.0167 | 100 orbits | 1.8e-11 | 1.1e-14 |
| Two bodies, eccentricity 0.5 | 100 orbits | 3.6e-5 | 1.9e-14 |
| Two bodies, eccentricity 0.9 | 100 orbits | 2.3e-4 | 4.6e-14 |
| Sun and planets | 100 years | 2.8e-8 | 1.0e-14 |

Start: JPL Horizons state vectors of 1 January 2026, 28 bodies, default settings. Check: Horizons, 1 January 2027.

## Gravity

- Newton's law between every pair of bodies, `F = G m1 m2 / r²`. Each pair is computed once and applied to both, so momentum is conserved to rounding.
- Above 300 bodies (adjustable) a Barnes-Hut octree with opening angle 0.5 takes over; its mean force error is below 1.5 %.
- `G` can be multiplied, and the exponent of the law can be changed ("modified gravity"). With another exponent the force equals Newton's at 1 AU.
- Inside a body the pull falls off linearly, as in a uniform sphere, so overlapping bodies never meet a singularity. An extra softening length can be set.
- Near black holes the Paczyński-Wiita force is used. It reproduces the innermost stable orbit at three Schwarzschild radii, but it is not general relativity: no frame dragging, no perihelion advance, no gravitational waves from orbiting pairs, no light delay.
- Rings, belts, debris, gas and the stars of galaxies are tracer particles: they feel the twelve heaviest bodies and their own anchor and do not attract each other. Debris carries mass; it pulls back on the bodies and hands over mass and momentum where it lands.

Not modelled: the flattening of planets as a source of gravity (J2), tidal heating and tidal orbit changes, radiation pressure, the solar wind.

## Time

- Kick-drift-kick leapfrog, or Yoshida's fourth-order composition of it (default). Both are symplectic, so the energy error of an undisturbed orbit stays bounded instead of growing.
- Step = `eta` × the shortest time scale in the system, rounded down to a power of √2. It depends on the state only. The displayed time lies between two steps and is interpolated, so slow and fast computers compute the same path, bit for bit.
- When the requested time rate needs more steps than fit into a frame, the clock runs slower and the interface says so. Accuracy is not reduced.
- **Reverse**: negative steps retrace the path while nothing irreversible happened. Before every collision, disruption, supernova or galaxy merger the state is stored, and reverse play restores it at that moment. In addition a checkpoint is recorded about every 1.5 seconds of real time for the history bar. The last 60 events are kept; earlier than that, reverse play stops and says so. Slow processes (climate, ageing) are not integrated backwards; they take their earlier values when a stored state is restored.

## Collisions

Bodies are spheres; contact is found with the same pair search that computes gravity.

The outcome follows Leinhardt & Stewart (2012, ApJ 745, 79) with the hit-and-run boundary of Genda et al. (2012). It depends on mass ratio, speed, angle and, through the radii, density.

| Outcome | When |
|---|---|
| Crater | impactor below 0.2 % of the target's mass and hardly any mass lost |
| Merger | slower than the mutual escape speed, or a slow graze |
| Hit and run | fast graze; both survive and lose some speed |
| Accretion, erosion | the target gains or loses mass; fragments and debris fly off |
| Destruction | less than a tenth of the mass stays together |

- Total mass and momentum are conserved exactly, including debris.
- Material: the mixing of composition is tracked. The strength constants are those of rocky planets for all bodies; iron and ice differ only through their density.
- Crater size: Collins et al. (2005) scaling. A 10–14 km rock at 20 km/s gives a 150–250 km crater, as at Chicxulub.
- Heat: a share of the impact energy warms the surface, which cools by radiation of a 5 km thick crust.
- **Pictures, not physics**: the glowing front that runs around the planet, the melt pattern, the flash and the impactor that sinks into the target are drawn from the computed energy, size and place, but they are not a fluid simulation. Debris clouds use a plausible speed distribution.
- Pieces inside the Roche limit pass each other instead of merging again.

## Tides

A body inside its Roche limit (fluid 2.44, small solid bodies 1.26, written with masses so that it also holds for black holes) breaks up after about one of its own free-fall times. The pieces keep the orbital speeds of their places inside the body; that is what makes them spread into a ring or, near a black hole, into a stream. Streams do not collide with themselves, so the circularisation of a real tidal disruption event is not reproduced.

## Climate (estimate)

One-dimensional energy balance model (North 1975 type) on 18 latitude bands: starlight by latitude, tilt and season; reflection by ice; grey infrared greenhouse effect of CO₂, CH₄, H₂O and pressure; heat transport; water vapour feedback; melting, freezing and evaporation. Fitted to Earth (288 K), Mars and Venus. Doubling CO₂ warms the Earth by 1.5–5 K.

Not modelled: weather, winds, ocean currents, clouds as a feedback, chemistry, the carbon cycle, plate tectonics, escape of the atmosphere (except by supernova heat). Habitability is a score from temperature, liquid water, pressure and gravity, not a prediction of life.

## Stars (simplified)

Mass decides everything: mass–luminosity and mass–radius laws, the slow brightening of Gough (1981), landmark values for the giant phases with smooth ramps between them, the initial–final mass relation of Kalirai et al. (2008).

- Below 8 solar masses: red giant, planetary nebula, white dwarf. 8–20: supernova, neutron star. Above 20: supernova, black hole. White dwarfs above 1.44 solar masses explode; neutron stars above 2.2 collapse.
- Not modelled: metallicity, winds, rotation effects, mass transfer in binaries, pulsations. A supernova has a fixed energy of 10⁴⁴ J; its flash heats, strips or vaporises planets by distance.
- Flares and spots are decoration.

## Black holes

Schwarzschild radius, capture at the horizon, tidal disruption and an accretion disk whose brightness follows the mass that really falls in. The picture is ray-marched in the shader with the Schwarzschild bending term, so the shadow, the photon ring and the disk seen above and below the hole come out of the calculation. Simplified: no spin (Kerr), colours of real disks are shifted into the visible range, at most four holes are drawn at once, and bent light can only show what is inside the current picture or the star background.

## Galaxies (illustration)

Two softened masses with tracer stars on circular orbits, and a drag term that stands in for dynamical friction, so that galaxies merge. No gas, no star formation, no live dark matter halo.

## Sound (illustration)

Space carries no sound. What you hear is an artistic layer driven by real values: loudness follows the apparent size, depth of tone follows the energy. Two sounds borrow from physics: merging black holes play the inspiral chirp, whose frequency grows as (time left)^(−3/8), and the hum of a star is higher the denser it is, as real stellar oscillations are.
