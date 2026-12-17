// Volumetric foreground/background atmospheric bokeh dust

uniform float uTime;
uniform float uPixelRatio;
uniform float uPointSizeScale;
uniform vec2 uPointer;

attribute float aSize;
attribute float aSeed;
attribute float aTone;

varying float vTone;
varying float vAlpha;

void main() {
  vec3 pos = position;

  // Gentle independent orbital & vertical atmospheric drift
  float speed = 0.18 + aSeed * 0.22;
  pos.x += sin(uTime * speed + aSeed * 19.0) * 0.35;
  pos.y += cos(uTime * speed * 0.82 + aSeed * 13.0) * 0.28;
  pos.z += sin(uTime * speed * 0.6 + aSeed * 7.0) * 0.3;

  // Depth-aware parallax
  float parallaxScale = mix(0.03, 0.18, clamp((pos.z + 8.0) / 11.0, 0.0, 1.0));
  pos.x += uPointer.x * parallaxScale * 2.2;
  pos.y += uPointer.y * parallaxScale * 1.4;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float depthDist = max(1.0, -mvPosition.z);
  float pulse = 0.72 + 0.28 * sin(uTime * 0.7 + aSeed * 31.0);

  vTone = aTone;
  vAlpha = pulse * mix(0.18, 0.55, clamp((pos.z + 8.0) / 11.0, 0.0, 1.0));

  gl_PointSize = clamp(aSize * uPixelRatio * uPointSizeScale * (6.2 / depthDist), 2.0, 32.0);
}
