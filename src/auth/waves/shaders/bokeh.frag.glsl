precision mediump float;

varying float vTone;
varying float vAlpha;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered);
  if (dist > 0.5) discard;

  // Soft out-of-focus bokeh falloff
  float falloff = pow(1.0 - smoothstep(0.0, 0.5, dist), 1.35);

  vec3 champagne = vec3(0.84, 0.70, 0.48);
  vec3 teal = vec3(0.39, 0.62, 0.63);
  vec3 col = mix(champagne, teal, vTone);

  gl_FragColor = vec4(col, falloff * vAlpha);
}
