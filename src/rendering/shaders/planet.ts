import { DEPTH, HEAT, NOISE, SHADOW } from './common'

export const planetVert = /* glsl */ `
uniform mat3 uBody; uniform vec3 uCenter; uniform float uRadius, uFlat;
varying vec3 vP, vNorm, vPos, vW0; varying float vW;
void main() { vP = position; vec3 q = position * vec3(1.0, 1.0, 1.0 - uFlat); vNorm = uBody * normal; vW0 = uBody * q; vPos = uCenter + vW0 * uRadius; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); vW = gl_Position.w; }
`
/** Surface of planets, moons and rocks. Variants are chosen with defines: GAS, HEIGHTMAP, BAKED, NIGHT, ROUGH, OCEANMAP. */
export const planetFrag = /* glsl */ `
precision highp float;
#define LIGHTS 3
#define BANDS 18
#define SCARS 16
uniform mat3 uBody; uniform sampler2D uMap, uHeight, uNight, uClouds, uRing; uniform vec2 uTexel;
uniform vec3 uLightDir[LIGHTS], uLightCol[LIGHTS]; uniform float uLightSize[LIGHTS]; uniform int uLightN;
uniform vec3 uTint; uniform float uTime, uRelief, uSea, uOcean, uBump, uDetail, uSeed, uHeat, uTemp, uCloud, uCity, uAir, uAmbient, uEmit, uFlash, uDry, uWarm;
uniform float uT[BANDS], uIce[BANDS]; uniform vec4 uScar[SCARS]; uniform vec2 uScarHeat[SCARS]; uniform int uScarN; uniform vec4 uShock;
uniform vec4 uRingShape; uniform vec3 uAxis; uniform int uOverlay; uniform vec2 uRange;
varying vec3 vP, vNorm, vPos, vW0; varying float vW;
${DEPTH}${NOISE}${HEAT}${SHADOW}
const float PI = 3.14159265;
vec2 dUx, dUy;
vec2 toUv(vec3 p) { return vec2(0.5 + atan(p.y, p.x) / (2.0 * PI), 0.5 + asin(clamp(p.z, -1.0, 1.0)) / PI); }
void grads(vec2 uv) { dUx = dFdx(uv); dUy = dFdy(uv); dUx.x -= floor(dUx.x + 0.5); dUy.x -= floor(dUy.x + 0.5); }
vec4 tex(sampler2D s, vec2 uv) { return textureGrad(s, uv, dUx, dUy); }
float band(float a[BANDS], float x) { float f = clamp((x + 1.0) * 0.5 * float(BANDS) - 0.5, 0.0, float(BANDS) - 1.001); int i = int(f); float t = f - float(i); return mix(a[i], a[i + 1], t * t * (3.0 - 2.0 * t)); }
/** Elevation in metres. */
float heightAt(vec2 uv) {
#if defined(BAKED)
  return (tex(uMap, uv).a - 0.5) * 2.0 * uRelief;
#elif defined(HEIGHTMAP)
  float v = tex(uHeight, uv).r * 2.0 - 1.0039; return sign(v) * v * v * uRelief;
#else
  return (dot(tex(uMap, uv).rgb, vec3(0.4)) - 0.35) * uRelief;
#endif
}
vec3 thermal(float t) { t = clamp(t, 0.0, 1.0); return t < 0.2 ? mix(vec3(0.02,0.0,0.12), vec3(0.0,0.05,1.0), t * 5.0) : t < 0.4 ? mix(vec3(0.0,0.05,1.0), vec3(0.0,0.9,0.9), t * 5.0 - 1.0) : t < 0.6 ? mix(vec3(0.0,0.9,0.9), vec3(0.2,0.95,0.05), t * 5.0 - 2.0) : t < 0.8 ? mix(vec3(0.2,0.95,0.05), vec3(1.0,0.75,0.0), t * 5.0 - 3.0) : t < 0.93 ? mix(vec3(1.0,0.75,0.0), vec3(1.0,0.06,0.0), (t - 0.8) / 0.13) : mix(vec3(1.0,0.06,0.0), vec3(1.0), (t - 0.93) / 0.07); }
void main() {
  gl_FragDepth = logDepth(vW);
  vec3 P = normalize(vP), V = normalize(-vPos), Ng = normalize(vNorm); vec2 uv = toUv(P); grads(uv);
  float lat = P.z, T = band(uT, lat), scarHeat = 0.0;
  vec3 N = Ng, col, emit = vec3(0.0); float rough = 0.95, water = 0.0, ice = 0.0, h = 0.0, cloud = 0.0;
#ifdef GAS
  // Differential rotation: two copies of the map slide with the local wind and cross-fade before they stretch.
  float wind = (0.55 * cos(lat * 21.0) + 0.45 * sin(lat * 43.0 + uSeed)) * 0.006, f0 = fract(uTime * 0.02), f1 = fract(uTime * 0.02 + 0.5); vec2 sw = vec2(noise(P * 9.0 + uSeed) - 0.5, noise(P * 9.0 - uSeed) - 0.5) * 0.0035;
  vec3 a = tex(uMap, uv + vec2(wind, 0.0) * f0 + sw * f0).rgb, b = tex(uMap, uv + vec2(wind, 0.0) * f1 + sw * f1).rgb;
  col = mix(a, b, abs(f0 - 0.5) * 2.0) * uTint; T = uTemp;
  if (uDetail > 0.0) col *= 1.0 + (fbm(vec3(P.xy * 40.0, P.z * 160.0) + uSeed, 4) - 0.47) * 0.35 * uDetail;
#else
  vec4 m = tex(uMap, uv); col = m.rgb;
  #ifdef BAKED
  col *= col;
  #endif
  col *= uTint; h = heightAt(uv);
  // Slope of the elevation map tilts the normal.
  float cl = sqrt(max(1.0 - lat * lat, 0.004)); vec3 E = normalize(vec3(-P.y, P.x, 1e-5)), S = cross(P, E);
  float hx = heightAt(uv + vec2(uTexel.x, 0.0)) - heightAt(uv - vec2(uTexel.x, 0.0)), hy = heightAt(uv + vec2(0.0, uTexel.y)) - heightAt(uv - vec2(0.0, uTexel.y));
  vec3 g = E * (hx / (4.0 * PI * uTexel.x * cl)) + S * (hy / (2.0 * PI * uTexel.y));
  if (uDetail > 0.0) { vec3 q = P * 260.0 + uSeed; float e = 0.35; float n0 = fbm(q, 5); vec3 d = vec3(fbm(q + vec3(e,0,0), 5), fbm(q + vec3(0,e,0), 5), fbm(q + vec3(0,0,e), 5)) - n0; g += (d - P * dot(d, P)) * uRelief * 0.55 * uDetail; col *= 1.0 + (n0 - 0.48) * 0.55 * uDetail; }
  // Water, ice and dry land follow the climate model.
  float shore = 0.0;
  if (uOcean > 0.001) { float d = uSea - h, w = max(fwidth(h) * 0.8, uRelief * 0.0025); water = smoothstep(-w, w, d); shore = smoothstep(uRelief * 0.045, 0.0, d);
    float local = T - max(h - uSea, 0.0) * 0.0065, rag = fbm(P * 14.0 + uSeed, 5) - 0.48; float iceSea = smoothstep(0.35, 0.65, band(uIce, lat) + rag * 1.1), snow = smoothstep(266.0, 254.0, local + rag * 26.0) * smoothstep(0.0, 0.05, uOcean); ice = mix(snow, iceSea, water); }
  #ifdef OCEANMAP
  float mapSea = smoothstep(40.0, -40.0, h); vec3 bed = mix(vec3(0.36, 0.3, 0.22), vec3(0.2, 0.17, 0.14), smoothstep(-1000.0, -6000.0, h)); col = mix(col, bed * (0.8 + 0.4 * fbm(P * 30.0, 4)), mapSea * (1.0 - water));
  float white = smoothstep(0.32, 0.6, min(col.r, min(col.g, col.b))) * smoothstep(0.75, 0.95, abs(lat)); col = mix(col, vec3(0.3, 0.27, 0.22), white * uWarm);
  #endif
  float green = clamp((col.g - max(col.r, col.b)) * 14.0, 0.0, 1.0); col = mix(col, vec3(0.36, 0.25, 0.14) * (0.5 + col.g * 2.0), max(green, 0.35) * uDry * (1.0 - water));
  vec3 deep = mix(vec3(0.006, 0.022, 0.062), vec3(0.03, 0.12, 0.17), shore * 0.55);
  #ifdef OCEANMAP
  deep = mix(deep, m.rgb * uTint, 0.55 * mapSea);
  #endif
  col = mix(col, deep, water); col = mix(col, vec3(0.66, 0.72, 0.79) * (0.62 + 0.36 * fbm(P * 40.0, 4) + 0.5 * dot(col, vec3(0.333)) + 0.22 * fbm(P * 6.0 + uSeed, 5) - 0.12 * smoothstep(0.5, 0.9, ridged(P * 9.0 - uSeed, 5))), ice); rough = mix(rough, 0.3, water * (1.0 - ice));
  // Craters and molten scars.
  for (int i = 0; i < uScarN; i++) { float r = uScar[i].w, ang = acos(clamp(dot(P, uScar[i].xyz), -1.0, 1.0)), d = ang / r; if (d > 4.0) continue;
    float wob = (fbm(P * (3.0 / r) + float(i), 4) - 0.48) * 0.5, x = d + wob; vec3 out3 = normalize(P - uScar[i].xyz * dot(P, uScar[i].xyz) + 1e-6);
    float bowl = smoothstep(1.02, 0.0, x), rim = exp(-pow((x - 1.0) * 5.0, 2.0)), rays = pow(noise(vec3(atan(dot(out3, normalize(cross(uScar[i].xyz, vec3(0.31, 0.2, 0.93)))), dot(out3, normalize(cross(cross(uScar[i].xyz, vec3(0.31, 0.2, 0.93)), uScar[i].xyz)))) * 9.0, float(i), 1.0)), 3.0) * smoothstep(3.6, 1.0, d) * smoothstep(0.8, 1.1, d);
    col = mix(col, vec3(0.13, 0.1, 0.085), bowl * 0.75); col = mix(col, vec3(0.4, 0.36, 0.31), clamp(rim * 0.45 + rays * 0.55, 0.0, 1.0)); water *= 1.0 - bowl * step(0.3, uScarHeat[i].x / 1000.0); ice *= 1.0 - bowl;
    g += out3 * uRelief * (rim * (x < 1.0 ? 5.0 : -4.0) + (x < 0.95 ? 1.6 : 0.0)) * min(1.0, 0.05 / r);
    scarHeat = max(scarHeat, uScarHeat[i].x * (exp(-x * x * 1.1) + 0.45 * rays * smoothstep(400.0, 1600.0, uScarHeat[i].x))); }
  float k = uBump * (1.0 - water * 0.97) * (1.0 - ice * 0.5); vec3 grad = uBody * g; N = normalize(Ng - (grad - Ng * dot(grad, Ng)) * k);
  if (water > 0.01 && uDetail > 0.0) { vec3 q = P * 900.0; vec3 w = vec3(noise(q + uTime * 0.4), noise(q.yzx - uTime * 0.37), noise(q.zxy + uTime * 0.31)) - 0.5; N = normalize(N + w * 0.05 * water * (1.0 - ice) * uDetail); }
  // Clouds with their shadow.
  if (uCloud > 0.0) { vec2 cu = uv + vec2(uTime * 0.00035 + uSeed * 0.137, 0.0); float c = tex(uClouds, cu).r; vec2 off = vec2(dot(uBody * E, uLightDir[0]) / cl, dot(uBody * S, uLightDir[0])) * 0.0016; float sh = tex(uClouds, cu + off).r;
    float cover = mix(0.35, -0.35, clamp(uCloud * 0.5, 0.0, 1.0)); cloud = smoothstep(cover, cover + 0.85, c); col *= 1.0 - 0.5 * smoothstep(cover, cover + 0.85, sh) * (1.0 - cloud); water *= 1.0 - cloud * 0.9; col = mix(col, vec3(0.86, 0.87, 0.89), cloud); N = normalize(mix(N, Ng, cloud * 0.8)); rough = mix(rough, 1.0, cloud); }
#endif
  // Light: diffuse with a flatter law for airless dust, GGX highlights on water, exact sphere and ring shadows.
  vec3 sum = vec3(0.0), spec = vec3(0.0); float day = 0.0;
  for (int i = 0; i < uLightN; i++) { vec3 L = uLightDir[i]; float gl = dot(Ng, L), nl = dot(N, L), soft = max(uLightSize[i], 0.006) + uAir * 0.045, term = smoothstep(-soft, soft, gl); vec3 vis = sunVisible(vW0, L, uLightSize[i]) * term;
    if (uRingShape.z > 0.0) { float den = dot(L, uAxis), t = -dot(vW0, uAxis) / den; if (t > 0.0) { float r = length(vW0 + L * t); if (r > uRingShape.x && r < uRingShape.y) vis *= 1.0 - 0.85 * uRingShape.z * (uRingShape.w > 0.5 ? texture2D(uRing, vec2((r - uRingShape.x) / (uRingShape.y - uRingShape.x), 0.5)).a : 0.7); } }
    float lam = max(nl, 0.0), nv = max(dot(N, V), 0.02), ls = lam / (lam + nv) * 1.25; float dif = mix(mix(lam, ls, 0.45), lam, clamp(uAir * 2.0 + water + ice, 0.0, 1.0));
    sum += uLightCol[i] * vis * dif; day = max(day, dot(vis, vec3(0.333)) * smoothstep(-0.12, 0.12, gl));
    if (water > 0.01) { vec3 H = normalize(L + V); float a = rough * rough, nh = max(dot(N, H), 0.0), d = nh * nh * (a * a - 1.0) + 1.0, D = a * a / (PI * d * d), F = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0); spec += uLightCol[i] * vis * lam * water * min(D * F * 0.25 / max(nv, 0.12), 2.2); } }
  vec3 lit = col * (sum + uAmbient) + spec;
#ifdef NIGHT
  vec3 lamps = tex(uNight, uv).rgb; lamps = max(lamps - vec3(0.018, 0.022, 0.05), 0.0); lit += lamps * vec3(1.0, 0.72, 0.42) * 2.6 * uCity * (1.0 - smoothstep(0.0, 0.25, day)) * (1.0 - cloud * 0.8);
#endif
  // Heat: a crust of dark plates with glowing cracks that closes as the surface cools.
  float hot = uHeat + max(scarHeat, 0.0);
#ifdef GAS
  emit += glow(uTemp + hot) * (0.4 + 0.6 * col) * smoothstep(900.0, 1500.0, uTemp + hot);
#else
  float surf = max(T, uTemp) + hot;
  if (surf > 720.0) { vec3 q = P + (vec3(fbm(P * 2.6 + uSeed, 4), fbm(P * 2.6 - uSeed, 4), fbm(P.yzx * 2.6 + uSeed * 2.0, 4)) - 0.5) * 0.75; float cr = 0.62 * ridged(q * 3.4 + uSeed, 6) + 0.38 * ridged(q * 11.0 - uSeed + uTime * 0.003, 5), pl = fbm(q * 4.2 - uSeed, 5), open = smoothstep(800.0, 3600.0, surf), crack = smoothstep(0.66 - open * 0.8, 1.02 - open * 0.42, cr + (pl - 0.5) * 0.7); lit *= mix(1.0, 0.25, smoothstep(700.0, 1300.0, surf)); emit += glow(mix(surf * 0.52, surf * 1.04, crack) * (0.76 + 0.5 * fbm(q * 21.0 + uSeed * 2.0, 5))) * mix(0.3, 1.0, crack); }
#endif
  if (uShock.w > 0.0) { float ang = acos(clamp(dot(P, uShock.xyz), -1.0, 1.0)), w = 0.035 + uShock.w * 0.05; emit += vec3(1.0, 0.55, 0.22) * 3.2 * exp(-pow((ang - uShock.w) / w, 2.0)) * smoothstep(3.1, 0.3, uShock.w); }
  lit += emit * uEmit + uFlash;
  if (uOverlay == 1) lit = thermal((T - max(h - uSea, 0.0) * 0.0065 * step(0.001, uAir) + hot - uRange.x) / (uRange.y - uRange.x)) * (0.35 + 0.65 * clamp(sum + 0.35, 0.0, 1.0));
  else if (uOverlay == 2) lit = vec3(clamp(0.5 + 0.5 * sign(h) * sqrt(abs(h) / max(uRelief, 1.0)), 0.0, 1.0)) * mix(vec3(1.0), vec3(0.35, 0.55, 1.0), water);
  else if (uOverlay == 3) lit = mix(mix(vec3(0.16, 0.12, 0.09), vec3(0.02, 0.09, 0.3), water), vec3(0.75, 0.93, 1.0), ice);
  gl_FragColor = vec4(lit, 1.0);
}
`
/** Paints albedo (square root coded) and elevation (alpha) of a generated world into an equirectangular map. */
export const bakeFrag = /* glsl */ `
precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uSeed, uType, uCraters, uGreen, uIceTone;
${NOISE}
float craters(vec3 p, float s, float amt) { vec3 q = p * s, c = floor(q); float h = 0.0; for (int k = 0; k < uLoop * 3; k++) { vec3 i = c + vec3(k % 3, (k / 3) % 3, k / 9) - 1.0, r = hash3(i + uSeed * 0.37); if (r.x > amt) continue; float rad = 0.22 + 0.5 * r.y * r.z, d = length(q - i - 0.2 - r.zxy * 0.6) / rad; if (d < 1.6) h += rad * (d < 1.0 ? (d * d - 0.85) * 0.9 : 0.16 * smoothstep(1.6, 1.0, d)); } return h; }
void main() { float lon = (vUv.x - 0.5) * 6.2831853, la = (vUv.y - 0.5) * 3.14159265; vec3 P = vec3(cos(la) * cos(lon), cos(la) * sin(lon), sin(la)), s = vec3(uSeed * 0.731, uSeed * 0.317, -uSeed * 0.513); vec3 c; float h;
  if (uType > 0.5 && uType < 1.5) { // gas giant
    vec3 w = vec3(fbm(P * vec3(3.0, 3.0, 9.0) + s, 6), fbm(P * vec3(3.0, 3.0, 9.0) - s, 6), 0.0) - 0.5; float y = P.z + w.x * 0.055 + (fbm(P * vec3(8.0, 8.0, 30.0) + s, 5) - 0.48) * 0.05;
    float b = 0.5 + 0.28 * sin(y * 17.0 + uSeed) + 0.16 * sin(y * 37.0 + uSeed * 2.0) + 0.1 * sin(y * 71.0) + (fbm(vec3(P.xy * 5.0 + w.xy * 3.0, y * 34.0) + s, 6) - 0.5) * 0.55; b = clamp(b, 0.0, 1.0);
    c = mix(uColor * vec3(0.5, 0.42, 0.4), uColor, smoothstep(0.05, 0.45, b)); c = mix(c, mix(uColor, vec3(1.0, 0.97, 0.9), 0.62), smoothstep(0.5, 0.95, b)); c = mix(c, uColor * vec3(1.1, 0.72, 0.55), 0.35 * smoothstep(0.6, 0.8, noise(vec3(0.0, uSeed, y * 9.0))));
    for (int i = 0; i < uLoop - 4; i++) { vec3 r = hash3(vec3(float(i), uSeed, 3.0)); float a = r.x * 6.28, z = (r.y - 0.5) * 1.3; vec3 o = vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z), d = P - o; float e = length(d * vec3(1.0, 1.0, 2.1)) / (0.05 + 0.12 * r.z * r.z); float sp = fbm(P * 22.0 + e * 3.0 + s, 4); c = mix(c, mix(vec3(0.95, 0.9, 0.84), uColor * vec3(1.15, 0.6, 0.42), step(0.5, r.z)) * (0.75 + 0.5 * sp), smoothstep(1.0, 0.55, e)); }
    c = pow(c, vec3(1.25)) * 0.74; c *= 1.0 - 0.3 * smoothstep(0.6, 1.0, abs(P.z)); h = 0.5;
  } else { vec3 w = vec3(fbm(P * 1.7 + s, 5), fbm(P * 1.7 + s.yzx + 7.0, 5), fbm(P * 1.7 + s.zxy + 13.0, 5)) - 0.48; float cont = fbm(P * 1.5 + w * 1.6 + s, 8), rg = ridged(P * 3.2 + w * 1.2 - s, 8), mask = smoothstep(0.44, 0.62, cont);
    h = (cont - 0.48) * 1.5 + rg * mask * 0.42 + (fbm(P * 24.0 + s, 5) - 0.48) * 0.12; float cr = 0.0; if (uCraters > 0.0) cr = (craters(P, 3.0, 0.4) * 0.5 + craters(P + 3.7, 7.0, 0.5) * 0.3 + craters(P - 1.3, 16.0, 0.55) * 0.18 + craters(P + 9.1, 37.0, 0.6) * 0.09 + craters(P + 5.3, 80.0, 0.6) * 0.045) * uCraters; h = h * (1.0 - 0.45 * uCraters) + cr;
    float v = fbm(P * 5.0 + w * 2.0 + s, 7), tone = clamp(0.5 + h * 0.75 + (v - 0.48) * 1.1, 0.0, 1.0); vec3 lo = uColor * vec3(0.42, 0.38, 0.38), hi = mix(uColor, vec3(0.95, 0.92, 0.88), 0.35); c = mix(lo, uColor, smoothstep(0.1, 0.55, tone)); c = mix(c, hi, smoothstep(0.55, 1.0, tone)); c *= 0.82 + 0.36 * fbm(P * 40.0 + s, 5); c += cr * 0.25;
    if (uGreen > 0.0) { float wet = fbm(P * 2.6 - s + 4.0, 6) - 0.48 - (abs(abs(P.z) - 0.38) < 0.2 ? 0.05 * cos((abs(P.z) - 0.38) * 7.8) : 0.0); vec3 f = mix(vec3(0.05, 0.11, 0.03), vec3(0.16, 0.2, 0.06), v), d = mix(vec3(0.36, 0.25, 0.13), vec3(0.24, 0.15, 0.08), v), q = mix(d, f, smoothstep(-0.06, 0.07, wet)); q = mix(q, vec3(0.24, 0.21, 0.18), smoothstep(0.35, 0.65, h)); c = mix(c, q * (0.75 + 0.5 * v), uGreen); }
    if (uIceTone > 0.0) { float cracks = ridged(P * 6.0 + w * 3.0 + s, 7); c = mix(c, mix(vec3(0.82, 0.88, 0.94), vec3(0.45, 0.42, 0.4), smoothstep(0.55, 0.95, cracks)), uIceTone * smoothstep(-0.35, 0.05, h + 0.2)); }
    h = 0.5 + 0.5 * clamp(h, -1.0, 1.0); }
  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), h); }
`
/** Air: single scattering along the view ray, blended over whatever lies behind it. */
export const airVert = /* glsl */ `
uniform vec3 uCenter; uniform float uRadius, uTop; varying vec3 vPos;
void main() { vPos = uCenter + position * uRadius * uTop * 1.01; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }
`
export const airFrag = /* glsl */ `
precision highp float;
#define LIGHTS 3
uniform vec3 uCenter, uScatter, uGlow, uLightDir[LIGHTS], uLightCol[LIGHTS]; uniform float uRadius, uTop, uScale, uMie, uLightSize[LIGHTS]; uniform int uLightN; varying vec3 vPos;
uniform int uLoop; uniform mat4 uProj; uniform vec3 uAxis; uniform float uFlat;
vec3 squash(vec3 v) { return v + uAxis * dot(v, uAxis) * (1.0 / (1.0 - uFlat) - 1.0); }
${DEPTH}${SHADOW}
vec2 hit(vec3 o, vec3 d, float r) { float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; if (h < 0.0) return vec2(1.0, -1.0); h = sqrt(h); return vec2(-b - h, -b + h); }
/** Optical depth from p towards the sun, Chapman function approximation (Schueler). */
float path(vec3 p, vec3 L) { float r = length(p), x = r / uScale, c = dot(p, L) / r, k = sqrt(1.5707963 * x); float g = exp(-(r - 1.0) / uScale); if (c >= 0.0) return uScale * g * k / ((k - 1.0) * c + 1.0); float s = sqrt(max(1.0 - c * c, 0.0)); float x0 = r * s; if (x0 < 1.0) return 60.0; float g0 = exp(-(x0 - 1.0) / uScale), k0 = sqrt(1.5707963 * x0 / uScale); return uScale * (2.0 * k0 * g0 - g * k / ((k - 1.0) * -c + 1.0)); }
void main() { vec3 o = squash(-uCenter / uRadius), d = normalize(vPos), dr = d; d = squash(d); float ell = length(d); d /= ell; vec2 a = hit(o, d, uTop), g = hit(o, d, 1.0); if (a.y < 0.0) discard; float t0 = max(a.x, 0.0), t1 = g.x > 0.0 ? g.x : a.y; if (t1 <= t0) discard;
  vec4 clip = uProj * viewMatrix * vec4(dr * max(t0 / ell * uRadius, 0.0011), 1.0); gl_FragDepth = g.x > 0.0 || length(o) > uTop ? logDepth(clip.w) * 0.999999 : 0.0;
  int N = uLoop + 5; float dt = (t1 - t0) / float(N), od = 0.0; vec3 sum = vec3(0.0); vec3 ext = uScatter + uMie * 1.1;
  float near = clamp(-dot(o, d), t0, t1); // samples crowd around the lowest point of the ray
  for (int i = 0; i < N; i++) { float u = (float(i) + 0.5) / float(N), t = t0 + (t1 - t0) * u; if (g.x <= 0.0) { float w = u * 2.0 - 1.0; float half1 = w < 0.0 ? near - t0 : t1 - near; t = near + sign(w) * w * w * half1; dt = 2.0 * abs(w) * half1 * 2.0 / float(N); } else { float q = 1.0 - u; t = t1 - (t1 - t0) * q * q; dt = 2.0 * q * (t1 - t0) / float(N); }
    vec3 p = o + d * t; float den = exp(-(length(p) - 1.0) / uScale); float s = den * dt; od += s * 0.5; vec3 tv = exp(-ext * od);
    for (int k = 0; k < uLightN; k++) { vec3 L = uLightDir[k]; float mu = dot(d, L); vec3 ph = uScatter * 0.0596831 * (1.0 + mu * mu) + uMie * 0.0795775 * 0.4224 / pow(max(1.5776 - 1.52 * mu, 1e-3), 1.5) * 1.6; sum += s * tv * exp(-ext * path(p, L)) * ph * sunVisible(p, L, uLightSize[k]) * uLightCol[k]; } od += s * 0.5; }
  vec3 tr = exp(-ext * od); float al = 1.0 - dot(tr, vec3(0.3333)); gl_FragColor = vec4(sum * 2.9 + uGlow * od, clamp(al, 0.0, 0.995)); }
`
export const ringVert = /* glsl */ `
uniform mat3 uBody; uniform vec3 uCenter; uniform float uRadius; varying vec3 vPos, vP; varying float vW, vR;
void main() { vR = length(position.xy); vP = uBody * position; vPos = uCenter + vP * uRadius; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); vW = gl_Position.w; }
`
export const ringFrag = /* glsl */ `
precision highp float;
#define LIGHTS 3
uniform sampler2D uRing; uniform vec4 uRingShape; uniform vec3 uTint, uAxis, uLightDir[LIGHTS], uLightCol[LIGHTS]; uniform float uLightSize[LIGHTS], uSeed, uAmbient; uniform int uLightN; varying vec3 vPos, vP; varying float vW, vR;
${DEPTH}${NOISE}${SHADOW}
void main() { gl_FragDepth = logDepth(vW); float t = (vR - uRingShape.x) / (uRingShape.y - uRingShape.x); if (t < 0.0 || t > 1.0) discard; vec4 c;
  if (uRingShape.w > 0.5) c = texture2D(uRing, vec2(t, 0.5)); else { float b = 0.6 * noise(vec3(t * 14.0, uSeed, 0.0)) + 0.3 * noise(vec3(t * 60.0, uSeed, 1.0)) + 0.1 * noise(vec3(t * 210.0, uSeed, 2.0)); c = vec4(vec3(0.55 + 0.5 * b), 0.12 + 0.88 * smoothstep(0.2, 0.68, b)); }
  c.a *= uRingShape.z * smoothstep(0.0, 0.015, t) * smoothstep(1.0, 0.985, t); vec3 V = normalize(-vPos), s = vec3(uAmbient);
  for (int i = 0; i < uLightN; i++) { vec3 L = uLightDir[i]; float a = dot(L, uAxis), b = dot(V, uAxis), same = step(0.0, a * b), mu = dot(-V, L);
    // Shadow of the planet itself, then of other bodies; light seen through the ring is dimmer and forward scattered.
    float q = dot(vP, L), d = length(vP - L * q), own = q < 0.0 ? smoothstep(0.985, 1.015, d) : 1.0; s += uLightCol[i] * sunVisible(vP, L, uLightSize[i]) * own * (mix(0.45 * (1.0 - c.a * 0.6), 1.15, same) * smoothstep(-0.02, 0.05, abs(a)) + 0.6 * pow(max(mu, 0.0), 12.0) * (1.0 - c.a)); }
  gl_FragColor = vec4(c.rgb * uTint * s, c.a); }
`
