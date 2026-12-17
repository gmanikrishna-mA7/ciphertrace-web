vec3 waveField(float u, float v, float t, float layer) {
  float x = mix(-8.4, 8.8, u);
  float phase = t * (layer > 0.5 ? 0.24 : 0.30);
  float vCentered = (v - 0.5) * 2.0;

  // Dramatic left cascade sweeping down into a low golden cradle under the headline,
  // then rising in sculptural S-folds across center-bottom and behind the auth panel.
  float leftCascade = 4.25 * exp(-80.0 * (u - 0.17) * (u - 0.17));
  float centerCradle = -2.00 + 0.44 * sin(u * 7.2 - 1.5) + 0.22 * cos(u * 11.8 + 0.5);
  float rightRise = 0.42 * smoothstep(0.58, 1.0, u);
  float sweepY = leftCascade + centerCradle + rightRise - 0.67*exp(-27.0*(u-0.47)*(u-0.47));
  float sweepZ = -1.55 + 1.3 * sin(u * 3.2 + 0.35) - 0.4 * u;

  float twist = u * 5.8 + sin(u * 3.4 - phase * 0.65) * 0.85;
  float ribbonWidth = 1.63 * (0.76 + 0.34 * sin(u * 4.6 + 0.5));

  if (layer > 1.5) {
    // Near-lens fold crosses the base of the composition at a different pitch.
    sweepY = -2.55 + 0.65 * sin(11.0*u - 0.8 + 0.12*sin(phase));
    sweepZ = 0.68 + 0.79 * cos(5.6*u + 0.35);
    twist = 2.3 - 7.4*u + 0.41*sin(8.0*u-phase);
    ribbonWidth = 0.54 + 0.28*sin(6.2*u);
  } else if (layer > 0.5) {
    x = mix(-8.8, 9.0, u);
    sweepY = 2.2 * pow(max(0.0, 1.0 - u * 2.7), 2.0) - 2.15 + 0.62 * cos(u * 6.4 - 0.35);
    sweepY += 0.48*sin(9.4*u + 0.28*sin(phase));
    sweepZ = -1.82 + 1.32 * cos(u * 3.9 + 0.2);
    twist = u * 5.0 - 0.75 + cos(u * 2.7 - phase * 0.55) * 0.75;
    ribbonWidth = 1.95 * (0.72 + 0.36 * cos(u * 3.8));
  }

  float h1 = sin(u * 8.8 - phase * 1.1 + vCentered * 2.5) * 0.32;
  float h2 = cos(u * 13.5 + phase * 0.8 - vCentered * 3.6) * 0.14;
  float breathing = sin(t * 0.42 + u * 2.1) * 0.11;

  twist += vCentered * (0.58 + 0.23*sin(6.0*u-phase));
  float normalY = cos(twist) * vCentered * ribbonWidth + h1 + h2 + breathing;
  float normalZ = sin(twist) * vCentered * ribbonWidth * 0.90 + cos(u * 7.2 + phase * 0.68 + vCentered * 2.6) * 0.30;
  float curlX = sin(twist * 0.72 + vCentered * 2.0 + phase * 0.5) * 0.24;

  return vec3(x + curlX, sweepY + normalY, sweepZ + normalZ);
}
