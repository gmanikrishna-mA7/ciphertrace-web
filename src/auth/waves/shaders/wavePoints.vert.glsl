// Shared procedural wave deformation for CipherTrace living 3D ribbon
// Keeps the editorial headline cleanly framed in obsidian space while sweeping
// silky champagne-gold & muted-teal contour strands beneath and behind the form.

uniform float uTime;
uniform float uPixelRatio;
uniform float uPointSizeScale;
uniform vec2 uPointer;
uniform float uPointerStrength;
uniform float uIsSecondary;

attribute vec2 aUv;
attribute float aSeed;

varying float vCrest;
varying float vRim;
varying float vDepth;
varying float vTealMix;
varying float vPulse;
varying float vEdgeFade;
varying float vSparkle;

void main() {
  // Drift beads along each streamline. The edges fade before phase wraps.
  float lane = aUv.y;
  // Reuse a subset of the gold strands for the foreground fold, at the same draw budget.
  float nearFold = (1.0-uIsSecondary) * step(0.79, fract(lane * 31.7));
  float layer = uIsSecondary + 2.0 * nearFold;
  float speed = 0.006 + 0.0035*sin(lane*13.0 + layer);
  float u = fract(aUv.x + uTime * speed * mix(1.0,-0.72,uIsSecondary));
  float phase = aSeed * 79.0 + uTime*(0.35 + aSeed*0.6);
  float migrant = smoothstep(0.62,0.92,aSeed);
  float v = lane + migrant*0.018*sin(phase + 9.0*u);

  vec3 pos = waveField(u,v,uTime,layer);
  vec3 du = waveField(u+0.004,v,uTime,layer)-pos;
  vec3 dv = waveField(u,v+0.008,uTime,layer)-pos;
  vec3 surfNormal = normalize(cross(du,dv));
  pos += surfNormal * migrant * (0.03 + 0.10*sin(phase + 12.0*u));

  // Smooth magnetic pointer interaction
  vec2 pointerWorld = vec2(uPointer.x * 6.4, uPointer.y * 3.7);
  float dPtr = distance(pos.xy, pointerWorld);
  float ptrInfluence = exp(-dPtr * dPtr * 0.24) * uPointerStrength;
  vec2 away = normalize(pos.xy - pointerWorld + vec2(0.0001));
  pos.xy += away * ptrInfluence * 0.22;
  pos.z += ptrInfluence * 0.50;

  pos.x += uPointer.x * (pos.z + 2.5) * 0.045;
  pos.y += uPointer.y * (pos.z + 2.5) * 0.035;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  vec3 viewDir = normalize(-mvPosition.xyz);
  vec3 viewNormal = normalize(normalMatrix * surfNormal);
  float rimFactor = pow(1.0 - abs(dot(viewNormal, viewDir)), 1.65);

  vec3 keyLightDir = normalize(vec3(-0.42, 0.76, 0.50));
  float ndotl = abs(dot(surfNormal, keyLightDir));
  float ridgeFactor = smoothstep(0.12, 0.92, ndotl);

  // Secondary wave carries rich Muted Teal across lower-left/center troughs;
  // Primary wave stays predominantly warm Champagne Gold with subtle teal valley undertones.
  float tealPocket = smoothstep(0.18, 0.76, 0.5 + 0.5 * sin(u * 7.2 + (v - 0.5) * 3.0 - uTime * 0.20));
  float tealBias = uIsSecondary > 0.5
    ? mix(0.82, 1.0, tealPocket)
    : mix(0.0, 0.21, tealPocket * (1.0 - rimFactor * 0.55));

  float pulseWave = pow(max(0.0, cos(u * 20.0 - uTime * 0.68 + v * 2.8)), 5.0);

  float uFade = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.93, 1.0, u));
  float vFade = smoothstep(0.0, 0.10, v) * (1.0 - smoothstep(0.90, 1.0, v));

  vCrest = ridgeFactor;
  vRim = rimFactor;
  vTealMix = tealBias;
  // A narrow band of lit strands sweeps the fold independently of the beads.
  float caustic = pow(0.5 + 0.5*cos(11.0*v + 5.0*u - 0.32*uTime), 12.0);
  vPulse = pulseWave + caustic*(0.68 + 0.42*uIsSecondary);
  vEdgeFade = uFade * vFade;
  vSparkle = pow(0.5 + 0.5*cos(phase - 25.0*u),4.0) * (0.25 + 0.75*aSeed);

  float depthDist = max(1.4, -mvPosition.z);
  vDepth = clamp(1.0 - (depthDist - 2.8) / 10.5, 0.28, 1.0);

  float baseSize = mix(1.6, 4.7, aSeed*aSeed) + 1.1*vSparkle + 1.75*nearFold + 1.65*caustic;
  float sizeBoost = 1.0 + rimFactor * 0.32 + ridgeFactor * 0.20 + pulseWave * 0.24 + ptrInfluence * 0.30;
  gl_PointSize = clamp(baseSize * sizeBoost * uPixelRatio * uPointSizeScale * (7.0 / depthDist), 1.15, 12.5);
}
