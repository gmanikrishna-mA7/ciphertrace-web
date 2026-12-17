precision mediump float;

varying float vCrest;
varying float vTealMix;
varying float vEdgeFade;

void main() {
  vec3 gold = vec3(0.714, 0.604, 0.439);
  vec3 teal = vec3(0.392, 0.561, 0.569);
  vec3 col = mix(gold, teal, vTealMix);
  float alpha = vEdgeFade * (0.045 + 0.25 * pow(vCrest, 3.0));
  gl_FragColor = vec4(col, alpha);
}
