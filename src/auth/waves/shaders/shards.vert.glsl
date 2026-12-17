// Instanced faceted metallic shards echoing the CipherTrace geometric mark

uniform float uTime;
uniform vec2 uPointer;

attribute vec3 aOrbitCenter;
attribute vec4 aOrbitParams; // x: speed, y: radius, z: phase, w: scale
attribute float aShardTone;

varying vec3 vNormalView;
varying vec3 vViewPos;
varying float vTone;
varying float vDepthFade;

mat3 rotateY(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotateX(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

void main() {
  float speed = aOrbitParams.x;
  float radius = aOrbitParams.y;
  float phase = aOrbitParams.z;
  float scale = aOrbitParams.w;

  float t = uTime * speed + phase;
  vec3 rotatedLocal = rotateY(t * 1.4) * rotateX(t * 0.9) * (position * scale);

  vec3 worldOffset = vec3(
    sin(t) * radius,
    cos(t * 0.8) * radius * 0.55,
    sin(t * 0.6 + 1.2) * radius * 0.5
  );

  vec3 worldPos = aOrbitCenter + worldOffset + rotatedLocal;
  worldPos.x += uPointer.x * 0.25;
  worldPos.y += uPointer.y * 0.18;

  vec3 transformedNormal = normalize(rotateY(t * 1.4) * rotateX(t * 0.9) * normal);
  vNormalView = normalize(normalMatrix * transformedNormal);

  vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
  vViewPos = -mvPos.xyz;
  vTone = aShardTone;
  vDepthFade = clamp(1.0 - (-mvPos.z - 2.0) / 13.0, 0.15, 0.9);

  gl_Position = projectionMatrix * mvPos;
}
