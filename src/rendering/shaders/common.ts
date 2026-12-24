/** Depth range of the whole scene in render units (1 unit = a tenth of the camera distance). */
export const NEAR = 1e-3, FAR = 1e16

/** Logarithmic depth: the same relative precision from a pebble to a galaxy. Every material of the scene uses it. */
export const DEPTH = /* glsl */ `
float logDepth(float w) { return clamp(log2(max(w, ${NEAR.toExponential()}) / ${NEAR.toExponential()}) / ${Math.log2(FAR / NEAR).toFixed(6)}, 0.0, 1.0); }
float depthToW(float d) { return ${NEAR.toExponential()} * exp2(d * ${Math.log2(FAR / NEAR).toFixed(6)}); }
`
/** `uLoop` is always 9. A bound the compiler cannot know stops Direct3D from unrolling every noise loop, which cut compile time from seconds to a fraction. */
export const NOISE = /* glsl */ `
uniform int uLoop;
float hash1(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453123); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash1(i), hash1(i + vec3(1,0,0)), f.x), mix(hash1(i + vec3(0,1,0)), hash1(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash1(i + vec3(0,0,1)), hash1(i + vec3(1,0,1)), f.x), mix(hash1(i + vec3(0,1,1)), hash1(i + vec3(1,1,1)), f.x), f.y), f.z); }
const mat3 ROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int n) { float a = 0.5, s = 0.0; for (int i = 0; i < uLoop; i++) { if (i >= n) break; s += a * noise(p); p = ROT * p * 2.03 + 11.7; a *= 0.5; } return s; }
float ridged(vec3 p, int n) { float a = 0.5, s = 0.0, w = 1.0; for (int i = 0; i < uLoop; i++) { if (i >= n) break; float v = 1.0 - abs(2.0 * noise(p) - 1.0); v *= v * w; w = clamp(v * 1.8, 0.0, 1.0); s += a * v; p = ROT * p * 2.07 + 5.1; a *= 0.5; } return s; }
`
/** Linear colour of a glowing body; brightness is not physical (it would span 12 orders of magnitude) but rises with temperature. */
export const HEAT = /* glsl */ `
vec3 blackbody(float T) { float t = clamp(T, 700.0, 40000.0) / 100.0; vec3 c;
  c.r = t <= 66.0 ? 1.0 : clamp(1.2929 * pow(t - 60.0, -0.1332), 0.0, 1.0);
  c.g = t <= 66.0 ? clamp(0.39008 * log(t) - 0.63184, 0.0, 1.0) : clamp(1.1299 * pow(t - 60.0, -0.0755), 0.0, 1.0);
  c.b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.54321 * log(t - 10.0) - 1.19625, 0.0, 1.0));
  return pow(c, vec3(2.2)); }
// Above 2300 K rock boils away and hides what is hotter, so the colour hardly changes any more.
vec3 glow(float T) { T = T < 2300.0 ? T : 2300.0 + (T - 2300.0) * 0.12; float k = smoothstep(750.0, 2900.0, T); return pow(blackbody(T), vec3(1.0, 1.15, 1.2)) * k * k * 1.8; }
`
/** Shadow of spheres on a point: share of the light's disk that stays visible. Gives penumbrae and eclipses. */
export const SHADOW = /* glsl */ `
#define OCC 6
uniform vec4 uOcc[OCC]; uniform int uOccN; uniform float uOccAir[OCC];
vec3 sunVisible(vec3 p, vec3 L, float size) { vec3 v = vec3(1.0);
  for (int i = 0; i < uOccN; i++) { vec3 d = uOcc[i].xyz - p; float t = dot(d, L); if (t <= 0.0) continue;
    float s = length(d - L * t) / t, o = uOcc[i].w / t, c = (1.0 - smoothstep(max(o - size, 0.0), o + size, s)) * min(1.0, (o * o) / (size * size));
    v *= mix(vec3(1.0), mix(vec3(0.0), vec3(0.05, 0.011, 0.004), uOccAir[i]), c); }
  return v; }
`
