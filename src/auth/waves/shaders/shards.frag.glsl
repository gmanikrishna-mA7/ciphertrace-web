precision mediump float;

varying vec3 vNormalView;
varying vec3 vViewPos;
varying float vTone;
varying float vDepthFade;

void main() {
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewPos);
  vec3 L = normalize(vec3(-0.4, 0.75, 0.55));

  float diff = max(dot(N, L), 0.12);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

  vec3 gold = vec3(0.76, 0.64, 0.45);
  vec3 brightGold = vec3(0.92, 0.83, 0.67);
  vec3 teal = vec3(0.39, 0.56, 0.57);

  vec3 base = mix(gold, teal, vTone);
  vec3 color = base * (0.35 + 0.65 * diff) + brightGold * fresnel * 0.65;

  gl_FragColor = vec4(color, (0.32 + fresnel * 0.45) * vDepthFade);
}
