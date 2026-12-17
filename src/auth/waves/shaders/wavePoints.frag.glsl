// Champagne Gold x Muted Teal metallic pearl shading

precision highp float;

varying float vCrest;
varying float vRim;
varying float vDepth;
varying float vTealMix;
varying float vPulse;
varying float vEdgeFade;
varying float vSparkle;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered);
  if (dist > 0.5) discard;

  float core = 1.0 - smoothstep(0.05, mix(0.28,0.40,vDepth), dist);
  float halo = (1.0 - smoothstep(0.14, 0.5, dist)) * 0.42;
  float shapeAlpha = core + halo;

  vec3 bronzeShadow = vec3(0.58, 0.45, 0.29);     // #94734A
  vec3 champagneGold = vec3(0.84, 0.63, 0.37);    // #C2A16E
  vec3 champagneBright = vec3(0.95, 0.84, 0.64);  // #F2D6A3
  vec3 mutedTeal = vec3(0.17, 0.54, 0.53);        // #4D999E
  vec3 luminousTeal = vec3(0.38, 0.75, 0.71);     // #7ADBE0

  // Compress the moving highlight before using it in both colour and opacity.
  float highlight = vPulse / (1.0 + 0.85 * vPulse);
  float crestMix = clamp(vCrest * 0.60 + vRim * 0.55, 0.0, 1.0);
  vec3 goldTone = mix(bronzeShadow, champagneGold, crestMix);
  goldTone = mix(goldTone, champagneBright, pow(crestMix, 1.8) * 0.72 + highlight * 0.35);

  vec3 tealTone = mix(mutedTeal * 0.9, luminousTeal, crestMix * 0.92 + highlight * 0.35);

  vec3 finalColor = mix(goldTone, tealTone, vTealMix);

  float glint = vSparkle * (0.20 + 0.80*vRim) + 0.40*highlight*vCrest;
  finalColor += mix(vec3(0.58,0.40,0.19),vec3(0.17,0.36,0.34),vTealMix) * glint;
  // Restrained alpha prevents additive over-saturation into pure white while keeping teal clear
  float lum = 0.42 + 0.56 * crestMix + 0.35 * highlight + 0.22*vSparkle;
  float alpha = shapeAlpha * vEdgeFade * vDepth * lum;
  gl_FragColor = vec4(finalColor * (0.92 + 0.17 * core), clamp(alpha, 0.0, 0.75));
}
