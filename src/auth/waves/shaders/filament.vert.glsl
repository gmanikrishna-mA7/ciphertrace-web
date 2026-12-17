// Matching GPU wave field for delicate woven structural filaments

uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerStrength;

attribute vec2 aUv;

varying float vCrest;
varying float vTealMix;
varying float vEdgeFade;

void main() {
  float u = aUv.x;
  float v = aUv.y;

  vec3 pos = waveField(u, v, uTime, 0.0);

  vec2 pointerWorld = vec2(uPointer.x * 6.4, uPointer.y * 3.7);
  float dPtr = distance(pos.xy, pointerWorld);
  float ptrInfluence = exp(-dPtr * dPtr * 0.24) * uPointerStrength;
  vec2 away = normalize(pos.xy - pointerWorld + vec2(0.0001));
  pos.xy += away * ptrInfluence * 0.22;
  pos.z += ptrInfluence * 0.50;

  pos.x += uPointer.x * (pos.z + 2.5) * 0.045;
  pos.y += uPointer.y * (pos.z + 2.5) * 0.035;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);

  float tealPocket = smoothstep(0.22, 0.80, 0.5 + 0.5 * sin(u * 7.6 + (v - 0.5) * 3.2 - uTime * 0.20));
  vTealMix = mix(0.02, 0.45, tealPocket);
  vCrest = 0.5 + 0.5 * cos(u * 20.0 + v * 2.8 - uTime*0.68);
  vEdgeFade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.91, 1.0, u)) *
              smoothstep(0.0, 0.12, v) * (1.0 - smoothstep(0.88, 1.0, v));
}
