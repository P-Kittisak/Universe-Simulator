/** Masses in kg: JPL DE440 GM values and JPL satellite tables divided by G. */
export const MASSES = {
  Sun: 1.988409870698051e30, Mercury: 3.3010e23, Venus: 4.86731e24, Earth: 5.97217e24, Moon: 7.34579e22, Mars: 6.41691e23, Phobos: 1.0659e16, Deimos: 1.4762e15,
  Jupiter: 1.898125e27, Io: 8.931938e22, Europa: 4.799844e22, Ganymede: 1.4819e23, Callisto: 1.07594e23,
  Saturn: 5.68317e26, Mimas: 3.7493e19, Enceladus: 1.08022e20, Tethys: 6.17449e20, Dione: 1.095452e21, Rhea: 2.306518e21, Titan: 1.3452e23, Iapetus: 1.805635e21,
  Uranus: 8.68099e25, Miranda: 6.4e19, Ariel: 1.251e21, Umbriel: 1.275e21, Titania: 3.4e21, Oberon: 3.076e21,
  Neptune: 1.024092e26, Triton: 2.1389e22, Pluto: 1.3025e22, Charon: 1.5897e21, Ceres: 9.3835e20, Vesta: 2.590271e20, Haumea: 4.006e21, Makemake: 3.1e21, Eris: 1.6466e22, Halley: 2.2e14,
} as const
