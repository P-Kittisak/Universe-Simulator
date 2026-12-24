import { DEPTH, HEAT, NOISE } from './common'

/** Surface of a star: drifting granulation, spots, limb darkening. */
export const starFrag = /* glsl */ `
precision highp float; varying vec3 vP, vNorm, vPos, vW0; varying float vW; uniform float uTime, uTemp, uSeed, uPower, uSpots, uGiant, uFlash;
${DEPTH}${NOISE}${HEAT}
void main() { gl_FragDepth = logDepth(vW); vec3 P = normalize(vP), V = normalize(-vPos); float mu = max(dot(normalize(vNorm), V), 0.0), t = uTime * 0.03; float sc = mix(26.0, 5.0, uGiant);
  vec3 w = vec3(fbm(P * 3.0 + t * 0.4 + uSeed, 4), fbm(P * 3.0 - t * 0.3 + uSeed + 5.0, 4), fbm(P * 3.0 + t * 0.2 - uSeed, 4)) - 0.48;
  float g1 = noise(P * sc + w * 4.0 + vec3(0.0, 0.0, t * 5.0)), g2 = noise(P * sc * 2.6 + w * 6.0 - vec3(t * 8.0, 0.0, 0.0)), g3 = fbm(P * sc * 5.0 + w * 8.0 + t * 6.0, 3), gran = g1 * 0.42 + g2 * 0.33 + g3 * 0.42;
  float act = fbm(P * 2.3 + w * 1.5 + uSeed * 1.7 + t * 0.15, 6), belt = smoothstep(0.85, 0.25, abs(P.z)); float spot = smoothstep(0.66, 0.74, act) * uSpots * belt, fac = smoothstep(0.55, 0.67, act) * (1.0 - spot) * belt * uSpots;
  float b = 0.55 + gran * 0.95; b = mix(b, 0.12 + 0.2 * gran, spot); b += fac * 0.55 * g2 * 2.0; float T = uTemp * (0.86 + 0.24 * gran + 0.08 * fac - 0.3 * spot);
  // Limb darkening (1 - 0.6 (1 - mu)); the edge also looks cooler.
  vec3 c = blackbody(T * mix(0.86, 1.0, mu)); c = pow(c, vec3(1.0, 1.75, 2.1)); float limb = 0.4 + 0.6 * mu; gl_FragColor = vec4(c * b * limb * uPower + uFlash, 1.0); }
`
export const quadVert = /* glsl */ `
uniform vec3 uCenter; uniform float uSize; varying vec2 vQ; varying float vW;
void main() { vQ = position.xy * 2.0; vec4 v = viewMatrix * vec4(uCenter, 1.0); v.xy += vQ * uSize; gl_Position = projectionMatrix * v; vW = -v.z; }
`
/** Corona, streamers and flares around a star. The quad spans uExtent star radii. */
export const coronaFrag = /* glsl */ `
precision highp float; varying vec2 vQ; varying float vW; uniform vec3 uColor; uniform float uExtent, uTime, uSeed, uPower, uFlare, uNearW; uniform vec3 uFlat;
${DEPTH}${NOISE}
void main() { gl_FragDepth = logDepth(uNearW); float along = dot(vQ, uFlat.xy); float r = sqrt(max(dot(vQ, vQ) + along * along * (1.0 / pow(1.0 - uFlat.z, 2.0) - 1.0), 0.0)) * uExtent; if (length(vQ) > 1.0) discard; vec2 d = vQ / max(length(vQ), 1e-4); float x = max(r - 1.0, 0.0), t = uTime * 0.05;
  float ray = fbm(vec3(d * 2.6, x * 0.35 - t) + uSeed, 5), fine = fbm(vec3(d * 11.0, x * 0.6 - t * 2.0) - uSeed, 4); float halo = exp(-x * 2.6) * 0.55 + 0.16 / (1.0 + x * x * 2.2); float c = halo * (0.45 + 1.1 * ray * (0.55 + fine)); 
  // Prominences: bright loops standing on the limb.
  float pr = smoothstep(0.62, 0.8, fbm(vec3(d * 4.5, t * 0.6) + uSeed * 2.0, 4)) * exp(-pow((x - 0.05) * 13.0, 2.0)) * (0.5 + fine); float fl = uFlare * smoothstep(0.975, 1.0, dot(d, vec2(cos(uSeed), sin(uSeed)))) * exp(-x * 1.4) * (0.4 + 1.2 * fine);
  float edge = smoothstep(1.0, 0.55, length(vQ)); float inside = r < 0.985 ? 0.0 : 1.0; gl_FragColor = vec4((uColor * c * uPower + pow(uColor, vec3(1.0, 1.8, 2.4)) * (pr * 1.6 + fl * 1.1)) * edge * inside, 1.0); }
`
/** Glare of a point of light: core, halo and faint diffraction cross. */
export const glareFrag = /* glsl */ `
precision highp float; varying vec2 vQ; varying float vW; uniform vec3 uColor; uniform float uPower, uCore, uNearW;
${DEPTH}
void main() { gl_FragDepth = logDepth(uNearW); float r = length(vQ); if (r > 1.0) discard; float f = 1.0 - r, g = uCore / (r * r + uCore) * f * f + 0.05 * f * f * f; float s = exp(-abs(vQ.x) * 55.0) * f * f * f + exp(-abs(vQ.y) * 55.0) * f * f * f; gl_FragColor = vec4(uColor * (g + s * 0.16) * uPower, 1.0); }
`
export const skyVert = /* glsl */ `varying vec3 vDir; uniform mat4 uInv; void main() { vec4 p = uInv * vec4(position.xy, 1.0, 1.0); vDir = p.xyz / p.w; gl_Position = vec4(position.xy, 1.0, 1.0); }`
/** Milky Way (NASA Deep Star Maps, equatorial frame) behind everything. */
export const SKY = /* glsl */ `
uniform sampler2D uSky; uniform float uSkyGain;
vec3 sky(vec3 d) { d = normalize(d); const float ce = 0.9174821, se = 0.3977772; vec3 q = vec3(d.x, d.y * ce - d.z * se, d.y * se + d.z * ce); float ra = atan(q.y, q.x) / 6.2831853; vec3 c = textureLod(uSky, vec2(0.5 - ra, 0.5 + asin(clamp(q.z, -1.0, 1.0)) / 3.14159265), 0.0).rgb; c *= c; float l = dot(c, vec3(0.3333)); return mix(vec3(l), c, 1.25) * smoothstep(0.004, 0.16, l) * 0.13 * uSkyGain; }
`
export const skyFrag = /* glsl */ `precision highp float; varying vec3 vDir; ${SKY} void main() { gl_FragColor = vec4(sky(vDir), 1.0); gl_FragDepth = 1.0; }`
export const starsVert = /* glsl */ `
attribute vec2 aLook; uniform float uPx, uGain; varying vec3 vC; ${HEAT}
void main() { gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); gl_Position.z = gl_Position.w; float f = pow(10.0, -0.4 * (aLook.x - 1.5)); float s = clamp(1.6 + 1.25 * pow(f, 0.42), 1.7, 9.0); gl_PointSize = s * uPx; vC = mix(vec3(1.0), blackbody(aLook.y), 0.75) * clamp(pow(f, 0.62) * 1.5, 0.035, 3.0) * uGain; }
`
export const starsFrag = /* glsl */ `precision highp float; varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * exp(-r * r * 4.0) * smoothstep(1.0, 0.7, r), 1.0); gl_FragDepth = 1.0; }`

/** Tracer particles of a group; positions arrive relative to the group's anchor in metres. */
export const particleVert = /* glsl */ `
attribute vec4 aData, aLook; uniform vec3 uRef, uLight; uniform float uInv, uPxRad, uPx, uKind, uT, uGain, uGap; varying vec3 vC; varying float vW, vSoft, vF; ${HEAT}
void main() { vec3 p = aData.xyz * uInv + uRef; float grow = uKind > 2.5 ? 0.62 : uKind > 1.5 ? 1.9 : 1.0, dim = 1.0;
  if (uKind > 2.5 && gl_InstanceID > 0) { // every tracer stands for many stars: faint neighbours and a patch of unresolved light
    vec3 q = vec3(float(gl_VertexID) * 0.0137, float(gl_InstanceID) * 1.31, aLook.x * 7.0), h = fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 43758.5453); float rr = length(aData.xyz);
    if (gl_InstanceID == 1) { grow = 17.0; dim = gl_VertexID % 6 == 0 ? 0.032 : 0.0; } // the wide patches cost the most, a few are enough
    else { p += (h - 0.5) * (rr * 0.16 + aLook.w * 6.0) * uInv * (0.4 + h.zxy); dim = 0.16 + 1.1 * pow(h.x, 7.0); grow = 0.5 + 0.6 * h.y; } }
  vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; vW = gl_Position.w; float size = uKind > 1.5 && uKind < 2.5 ? max(aLook.w, uGap * (0.7 + 0.6 * fract(aLook.x * 97.0))) : aLook.w; float s = grow * size * uInv / max(vW, 1e-6) * uPxRad, m = uKind > 2.5 ? 1.5 : 1.35; m *= uPx; float px = max(s, m), k = s / px; vSoft = uKind;
  gl_PointSize = min(px, uKind > 1.5 ? 420.0 : 7.0 * uPx) * (uKind > 2.5 ? 2.2 : uKind > 1.5 ? 4.5 : 1.6); vec3 c = aLook.rgb;
  if (uKind > 2.5) { c = mix(vec3(dot(c, vec3(0.3333))), c, 0.62); c *= uGain * mix(0.2, 0.42, clamp(k, 0.0, 1.0)) * dim; } // stars of a galaxy
  else if (uKind > 1.5) { c = blackbody(uT * (0.7 + 0.5 * aLook.r)) * uGain * mix(0.03, 0.05, k * k) * clamp(pow(aLook.w / size, 1.1), 0.12, 1.0); } // glowing gas
  else { float h = smoothstep(700.0, 2600.0, uT); c = c * uLight * (uKind < 0.5 ? 0.9 * mix(0.35, 1.0, k) : mix(0.75, 1.0, k)) + glow(uT * (0.75 + aLook.r)) * mix(0.35, 1.3, k) * h; }
  vC = c; vF = uKind < -0.5 ? smoothstep(0.25, 1.4, s / uPx) : 1.0; if (aData.w < 0.5 || dim == 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; } }
`
export const particleFrag = /* glsl */ `precision highp float; varying vec3 vC; varying float vW, vSoft, vF; ${DEPTH}
void main() { if (vF < 0.01) discard; gl_FragDepth = logDepth(vW); float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = vSoft > 1.5 ? exp(-r * r * 4.5) * (1.0 - r) * 1.6 : smoothstep(1.0, 0.45, r) * vF; gl_FragColor = vec4(vC * a, vSoft > 1.5 ? 0.0 : a * 0.75); }`

/** Bodies too small to show a disk. */
export const dotVert = /* glsl */ `attribute vec4 aColor; attribute float aSize; uniform float uPx; varying vec4 vC; varying float vW; void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); vW = gl_Position.w; gl_PointSize = aSize * uPx; vC = aColor; }`
export const dotFrag = /* glsl */ `precision highp float; varying vec4 vC; varying float vW; ${DEPTH} void main() { gl_FragDepth = logDepth(vW); float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 3.2) * smoothstep(1.0, 0.8, r); gl_FragColor = vec4(vC.rgb * vC.a * a * 1.7, a * vC.a); }`

/** Anti-aliased line segments of constant pixel width (trails, orbits, grid, vectors). */
export const lineVert = /* glsl */ `
attribute vec3 aA, aB; attribute vec4 aColor; attribute vec2 aAlpha; uniform vec2 uView; uniform float uWidth; varying vec4 vC; varying float vW, vS;
void main() { vec4 a = viewMatrix * vec4(aA, 1.0), b = viewMatrix * vec4(aB, 1.0); const float n = -2e-3; if (a.z > n && b.z > n) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } if (a.z > n) a = mix(b, a, (n - b.z) / (a.z - b.z)); else if (b.z > n) b = mix(a, b, (n - a.z) / (b.z - a.z));
  vec4 p = projectionMatrix * a, q = projectionMatrix * b; vec2 d = (q.xy / q.w - p.xy / p.w) * uView; float l = length(d); d = l > 1e-5 ? d / l : vec2(1.0, 0.0); vec4 o = position.x < 0.5 ? p : q; float w = uWidth * aColor.a + 1.0; o.xy += (vec2(-d.y, d.x) * position.y * w + d * (position.x - 0.5) * 0.6) / uView * o.w; gl_Position = o; vW = o.w; vS = position.y * w; vC = vec4(aColor.rgb, position.x < 0.5 ? aAlpha.x : aAlpha.y); vC.a *= step(1e-4, vC.a); }
`
export const lineFrag = /* glsl */ `precision highp float; varying vec4 vC; varying float vW, vS; uniform float uWidth; ${DEPTH} void main() { gl_FragDepth = logDepth(vW); float a = vC.a * smoothstep(uWidth + 1.0, uWidth * 0.4, abs(vS)); gl_FragColor = vec4(vC.rgb * a, a); }`

/** Gas cloud: ray march through tiling 3D noise inside a sphere. uShell 1 gives a hollow expanding shell. */
export const nebulaVert = /* glsl */ `uniform vec3 uCenter; uniform float uRadius; varying vec3 vPos; void main() { vPos = uCenter + position * uRadius * 1.02; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`
export const nebulaFrag = /* glsl */ `
precision highp float; precision highp sampler3D; varying vec3 vPos; uniform vec3 uCenter, uColor; uniform float uRadius, uShell, uSeed, uPower, uTime, uSteps; uniform sampler3D uNoise; uniform mat4 uProj;
${DEPTH}
float n3(vec3 p) { return texture(uNoise, p).r; }
void main() { vec3 o = -uCenter / uRadius, d = normalize(vPos); float b = dot(o, d), c = dot(o, o) - 1.0, h = b * b - c; if (h < 0.0) discard; h = sqrt(h); float t0 = max(-b - h, 0.0), t1 = -b + h; if (t1 < 0.0) discard;
  vec4 clip = uProj * viewMatrix * vec4(d * max(-dot(uCenter, d) < 0.0 ? dot(uCenter, d) : 0.01, 0.01), 1.0); gl_FragDepth = logDepth(max(clip.w, 0.01)); float dt = (t1 - t0) / uSteps, j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec3 s = vec3(0.0); float tr = 1.0; vec3 off = vec3(uSeed * 0.173, uSeed * 0.291, uSeed * 0.071);
  for (float i = 0.0; i < uSteps; i++) { vec3 p = o + d * (t0 + (i + j) * dt); float r = length(p); vec3 w = vec3(n3(p * 0.31 + off), n3(p * 0.29 - off), n3(p * 0.33 + off.yzx)) - 0.5; float f = n3(p * 0.45 + w * 0.42 + off) * 0.55 + n3(p * 1.1 + w * 0.6 - off) * 0.3 + n3(p * 2.7 + w) * 0.17;
    float env = mix(smoothstep(1.0, 0.25, r) , smoothstep(0.5, 0.8, r) * smoothstep(1.0, 0.86, r) * 1.5 + 0.05 * smoothstep(1.0, 0.0, r), uShell); float den = max(f - mix(0.5, 0.42, uShell), 0.0) * env * 6.0, fil = smoothstep(0.1, 0.0, abs(f - 0.56)) * env;
    vec3 c1 = mix(uColor, uColor.gbr * 0.8 + 0.1, smoothstep(0.35, 0.75, n3(p * 0.38 + off.zxy))); c1 = mix(c1, vec3(1.0, 0.82, 0.62), smoothstep(0.45, 0.0, r) * 0.55 * (1.0 - uShell)); s += tr * c1 * (den * 0.9 + fil * 0.5) * dt; tr *= exp(-den * dt * 0.7); }
  gl_FragColor = vec4(s * uPower * 1.5, (1.0 - tr) * 0.55); }
`
/** Flash and expanding shock front of an impact or explosion. */
export const blastFrag = /* glsl */ `precision highp float; varying vec2 vQ; varying float vW; uniform vec3 uColor; uniform float uPhase, uPower, uSeed, uNearW; ${DEPTH}${NOISE}
void main() { gl_FragDepth = logDepth(uNearW); float r = length(vQ); if (r > 1.0) discard; vec2 d = vQ / max(r, 1e-4); float n = fbm(vec3(d * 3.0, uSeed + uPhase), 5), f = uPhase, core = exp(-r * r * mix(60.0, 9.0, f)) * pow(1.0 - f, 2.2) * 6.0, ring = exp(-pow((r - f * 0.92) * mix(26.0, 13.0, f), 2.0)) * (1.0 - f) * (0.45 + n) * 0.45, veil = smoothstep(f, 0.0, r) * (1.0 - f) * (1.0 - f) * n * 0.55; gl_FragColor = vec4(uColor * (core + ring + veil) * uPower * smoothstep(1.0, 0.86, r), 0.0); }`
/** Beams of a pulsar: a double cone, brightest near the star. */
export const beamVert = /* glsl */ `uniform vec3 uCenter; uniform mat3 uBody; uniform float uRadius; varying vec3 vL, vPos; varying float vW; void main() { vL = position; vPos = uCenter + uBody * position * uRadius; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); vW = gl_Position.w; }`
export const beamFrag = /* glsl */ `precision highp float; varying vec3 vL, vPos; varying float vW; uniform vec3 uColor, uCenter; uniform mat3 uBody; uniform float uPower, uTime, uRadius; ${DEPTH}${NOISE}
// The hull only marks the pixels; brightness follows from how closely the view ray passes the axis of the beam.
void main() { gl_FragDepth = logDepth(vW); vec3 d = normalize(vPos), A = uBody[2] * sign(vL.z), C = uCenter / uRadius; float b = dot(d, A), q = max(1.0 - b * b, 0.004), z = (b * dot(d, C) - dot(A, C)) / q; if (z <= 0.0) discard; float r = abs(dot(C, cross(d, A))) / sqrt(q), w = 0.008 + 0.085 * z;
  float a = exp(-r * r / (w * w)) * exp(-z * 3.4) * smoothstep(1.0, 0.7, z) * min(0.05 / w, 2.0) / sqrt(q) * (0.6 + 0.6 * fbm(vec3(r * 30.0, z * 9.0 - uTime * 2.5, 1.0), 4)); gl_FragColor = vec4(uColor * a * uPower, 0.0); }`
/** Gas and dust tail of a comet; every point is computed from its random numbers, nothing is stored. */
export const cometVert = /* glsl */ `attribute vec4 aRnd; uniform vec3 uCenter, uAnti, uBack; uniform float uLen, uComa, uTime, uPxRad, uPx, uPower; varying vec3 vC; varying float vW;
void main() { float k = fract(aRnd.x + uTime * mix(0.05, 0.12, aRnd.w)); bool ion = aRnd.w > 0.55; vec3 s = normalize(cross(uAnti, vec3(0.3, 0.5, 0.81))), u = cross(uAnti, s); float a = aRnd.y * 6.2831853, q = sqrt(aRnd.z), w = uComa + uLen * k * (ion ? 0.022 : 0.075); vec3 p = uCenter + (s * cos(a) + u * sin(a)) * q * w + uAnti * uLen * k * (ion ? 1.0 : 0.72) + uBack * uLen * k * k * (ion ? 0.03 : 0.42); if (aRnd.x > 0.9) p = uCenter + normalize(vec3(cos(a) * q, sin(a) * q, aRnd.y - 0.5)) * uComa * 1.7 * aRnd.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); vW = gl_Position.w; float sz = (uComa * 0.5 + uLen * k * 0.045) / max(vW, 1e-6) * uPxRad; gl_PointSize = clamp(sz * 1.7, 1.5 * uPx, 220.0); float fade = pow(1.0 - k, 1.7) * smoothstep(0.0, 0.02, k + 0.01); vC = (ion ? vec3(0.32, 0.62, 1.0) : vec3(1.0, 0.86, 0.66)) * fade * uPower * 0.034 * clamp(sz / 1.5, 0.12, 1.0); }`
export const softFrag = /* glsl */ `precision highp float; varying vec3 vC; varying float vW; ${DEPTH} void main() { gl_FragDepth = logDepth(vW); float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r) * (1.0 - r), 0.0); }`

/**
 * Black hole: traces light rays through curved space (Schwarzschild geodesics in the form a = -1.5 rs h2 r / r^5)
 * and samples a thin accretion disk with Doppler beaming and gravitational redshift. Rays that escape look up the
 * already rendered picture, or the sky where they leave the screen. Everything in units of the Schwarzschild radius.
 */
export const holeFrag = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D uScene, uDepth; uniform mat4 uViewProj, uInv; uniform vec3 uCenter, uAxis; uniform float uRs, uDisk, uTemp, uTime, uSteps, uDist, uOuter;
${DEPTH}${NOISE}${HEAT}${SKY}
vec3 outside(vec3 d) { vec4 c = uViewProj * vec4(d * 1e6, 1.0); vec2 s = c.xy / c.w * 0.5 + 0.5; vec3 k = sky(d); if (c.w <= 0.0) return k; vec2 e = min(s, 1.0 - s); float w = smoothstep(0.0, 0.04, min(e.x, e.y)); if (w <= 0.0) return k; return mix(k, min(textureLod(uScene, s, 0.0).rgb, vec3(12.0)), w); }
vec4 disk(vec3 p, vec3 v, vec3 X, vec3 Y) { float r = length(p); if (r < 2.6 || r > uOuter) return vec4(0.0); float a = atan(dot(p, Y), dot(p, X)), om = 1.0 / pow(r, 1.5), ph = a - uTime * om * 5.0; 
  float n = fbm(vec3(r * 1.7, cos(ph) * 2.2, sin(ph) * 2.2) * 1.4, 5), st = fbm(vec3(r * 7.0, cos(ph) * 1.2, sin(ph) * 1.2), 4); float x = 3.0 / r, prof = pow(x, 2.3) * max(1.0 - sqrt(2.6 / r), 0.0) * 9.0; float den = clamp(smoothstep(2.6, 3.4, r) * smoothstep(uOuter, uOuter * 0.45, r) * (0.25 + 1.3 * n) * (0.55 + 0.9 * st), 0.0, 1.0);
  vec3 dir = normalize(cross(uAxis, p)); float beta = min(sqrt(0.5 / max(r - 1.0, 0.6)), 0.62), gm = 1.0 / sqrt(1.0 - beta * beta), dop = 1.0 / (gm * (1.0 + beta * dot(dir, normalize(v)))), red = sqrt(max(1.0 - 1.0 / r, 0.02)), g = dop * red; float T = uTemp * pow(x, 0.75) * g; vec3 c = pow(blackbody(T), vec3(1.25)); return vec4(c * prof * pow(g, 3.2) * den * 2.4, den * 0.85); }
void main() { vec3 base = texture2D(uScene, vUv).rgb; vec4 f = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(f.xyz / f.w), ro = -uCenter / uRs; float dist = length(ro), far = uDist; float b = dot(ro, rd), c2 = dot(ro, ro) - far * far, h = b * b - c2;
  float sw = depthToW(texture2D(uDepth, vUv).r) / max(dot(rd, normalize((uInv * vec4(0.0, 0.0, 1.0, 1.0)).xyz)), 0.05); if (h < 0.0 || (b > 0.0 && c2 > 0.0) || sw < (dist - uOuter * 0.6) * uRs) { gl_FragColor = vec4(base, 1.0); return; }
  vec3 p = c2 > 0.0 ? ro + rd * (-b - sqrt(h)) : ro, v = rd; vec3 L = cross(p, v); float h2 = dot(L, L); vec3 X = normalize(cross(uAxis, vec3(0.17, 0.93, 0.32))), Y = cross(uAxis, X); vec3 col = vec3(0.0); float tr = 1.0; bool in1 = false; vec3 gl2 = vec3(0.0); float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  for (float i = 0.0; i < uSteps; i++) { float r = length(p); if (r < 1.0) { in1 = true; break; } if (r > far * 1.001 && dot(p, v) > 0.0) break; float dt = clamp(r * 0.11, 0.04, r * 0.35); if (i < 1.0) dt *= 0.5 + jit; float y0 = dot(p, uAxis), y1; dt = min(dt, max(abs(y0) * 0.75, r < uOuter ? 0.05 + r * 0.02 : dt)); 
    vec3 a = -1.5 * h2 * p / pow(r, 5.0); v += a * dt * 0.5; vec3 q = p + v * dt; float r1 = length(q); v += -1.5 * h2 * q / pow(max(r1, 0.4), 5.0) * dt * 0.5; y1 = dot(q, uAxis);
    if (uDisk > 0.0) { if (y0 * y1 < 0.0) { vec4 d = disk(mix(p, q, y0 / (y0 - y1)), v, X, Y); col += tr * d.rgb * uDisk; tr *= 1.0 - d.a * min(1.0, uDisk * 1.5); } float rr = length(q - uAxis * y1); if (rr < uOuter && rr > 2.4) gl2 += blackbody(uTemp) * exp(-abs(y1) * 7.0 / (0.2 + rr * 0.06)) / (rr * rr) * dt * 0.05 * uDisk; } p = q; if (tr < 0.02) break; }
  vec3 bg = in1 ? vec3(0.0) : outside(v); float blend = smoothstep(far * 0.98, far * 0.6, length(cross(ro, rd))); vec3 res = col + gl2 + tr * mix(in1 ? bg : base, bg, blend); gl_FragColor = vec4(res, 1.0); }
`
/** Final grade: bloom is already added; filmic curve (AgX-like shoulder), slight vignette, dither against banding. */
export const gradeFrag = /* glsl */ `precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uExposure, uTime, uVignette;
vec3 curve(vec3 x) { x = max(x, 0.0); const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); x = I * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); return clamp(O * x, 0.0, 1.0); }
void main() { vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure; c = curve(c * 1.35); vec2 q = vUv - 0.5; c *= 1.0 - uVignette * dot(q, q); c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0); }`
