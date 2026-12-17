import * as THREE from 'three';

type Point = [number, number, number];
type Patch = (u: number, v: number, index: number) => Point;
const tau = 2 * Math.PI;

// Each tile owns its two faces. The barycentric coordinates let the fragment
// shader etch a seam without a second wireframe pass or coincident surfaces.
export function plates(
  count: number,
  columns: number,
  rows: number,
  surface: Patch,
) {
  const positions: number[] = [],
    edges: number[] = [],
    coords: number[] = [];
  for (let patch = 0; patch < count; patch++) {
    for (let x = 0; x < columns; x++)
      for (let y = 0; y < rows; y++) {
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ];
        const order = (x + y) % 2 ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3];
        order.forEach((corner, i) => {
          const u = (x + corners[corner][0]) / columns,
            v = (y + corners[corner][1]) / rows;
          positions.push(...surface(u, v, patch));
          edges.push(
            i % 3 === 0 ? 1 : 0,
            i % 3 === 1 ? 1 : 0,
            i % 3 === 2 ? 1 : 0,
          );
          coords.push(u, v, patch);
        });
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('bary', new THREE.Float32BufferAttribute(edges, 3));
  g.setAttribute('loom', new THREE.Float32BufferAttribute(coords, 3));
  return g;
}

export const vault: Patch = (u, v, i) => {
  // The thinner lip opens a sight line to the marked folio at the front.
  const lip = 0.78 - 0.39 * u * u;
  const a =
    0.44 + ((i + lip * v) * tau * 0.66) / 14 + 0.13 * Math.sin(Math.PI * u);
  const r = 0.51 + 0.075 * Math.sin(Math.PI * u) + 0.015 * Math.cos(tau * v);
  return [
    r * Math.cos(a),
    0.9 * r * Math.sin(a),
    (u - 0.5) * 0.91 + 0.065 * Math.sin(3 * a),
  ];
};

export const register: Patch = (u, v, i) => {
  const candidate = i < 3,
    band = i % 3;
  const a =
    tau *
    (candidate ? [0.03, 0.32, 0.68][band] + u * [0.19, 0.26, 0.18][band] : u);
  const w = candidate
    ? (v - 0.5) * 0.23
    : (band - 1) * 0.15 + (v - 0.5) * 0.085;
  const r = 0.74 + 0.23 * w + 0.095 * Math.cos(3 * a + 2 * w);
  return [
    0.65 * r * Math.cos(a) + (candidate ? -0.58 : 0.65),
    0.72 * 0.85 * r * Math.sin(a) + (candidate ? 0.12 : -0.12),
    0.29 * Math.sin(2 * a + w) + 0.22 * w + (candidate ? -0.1 : 0.13),
  ];
};

export const surfaceVertex = `
attribute vec3 bary, loom;
uniform float deployment, comparison, phase;
uniform vec2 angles;
varying vec3 edge, point, fibre;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  vec3 p=position;
  float bend=(1.-deployment)*(.32+.9*loom.x);
  // Three reference tracks seat independently during the evidence comparison.
  float track=clamp(loom.z-3.,0.,2.);
  float unseated=comparison*step(3.,loom.z)*(1.-smoothstep(7.60+track*.11,7.78+track*.11,phase));
  p.xy=rot(bend)*p.xy;
  p.y+=unseated*(track-1.)*.22;
  p.z+=unseated*.34;
  p.z+=.16*bend*sin(loom.x*3.14159);
  p.xz=rot(angles.x)*p.xz;p.yz=rot(angles.y)*p.yz;p.xy=rot(-.19)*p.xy;
  point=p; edge=bary; fibre=loom;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
export const surfaceFragment = `
varying vec3 edge,point,fibre;
uniform float strength,comparison,phase;
uniform vec2 probe;
uniform float probeWeight;
void main(){
  // Screen-door coverage keeps opaque depth ordering during the brief reveal.
  if(strength<1. && fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))>strength) discard;
  vec3 n=normalize(cross(dFdx(point),dFdy(point)));
  float glint=pow(abs(dot(n,normalize(vec3(-.24,.72,.66)))),6.);
  vec3 d=edge/max(fwidth(edge),vec3(.0001));
  float etch=1.-smoothstep(.2,1.2,min(d.x,min(d.y,d.z)));
  vec3 alloy=mix(vec3(.19,.30,.30),vec3(.58,.46,.30),smoothstep(-.48,.48,point.x));
  float lane=clamp(fibre.z-3.,0.,2.);
  float seating=1.-smoothstep(.01,.095,abs(phase-(7.69+.13*lane)));
  alloy=mix(alloy,vec3(.64,.68,.59),comparison*step(3.,fibre.z)*(.14+.62*seating));
  float inspect=probeWeight*(1.-smoothstep(.02,.32,distance(point.xy,probe)));
  glint+=inspect*.36;
  float crest=.5+.5*cos(6.283*(fibre.y+.16*fibre.x));
  vec3 color=alloy*(.36+.35*crest+.54*glint+.44*etch);
  gl_FragColor=vec4(color,1.);
}`;

export class SectionSurfaces {
  private material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: surfaceVertex,
    fragmentShader: surfaceFragment,
    uniforms: {
      angles: { value: new THREE.Vector2() },
      phase: { value: 0 },
      strength: { value: 1 },
      deployment: { value: 1 },
      comparison: { value: 0 },
      probe: { value: new THREE.Vector2() },
      probeWeight: { value: 0 },
    },
  });
  private chamber = new THREE.Mesh(plates(14, 12, 3, vault), this.material);
  private evidence = new THREE.Mesh(plates(6, 56, 3, register), this.material);
  constructor(scene: THREE.Scene) {
    for (const mesh of [this.chamber, this.evidence]) {
      mesh.renderOrder = -1;
      mesh.visible = false;
      scene.add(mesh);
    }
  }
  update(
    phase: number,
    yaw: number,
    pitch: number,
    probe: THREE.Vector2,
    reach: number,
  ) {
    const ease = THREE.MathUtils.smoothstep;
    this.chamber.visible = phase > 3.7 && phase < 6.56;
    this.evidence.visible = phase > 7.33 && phase < 8.65;
    if (!this.chamber.visible && !this.evidence.visible) return;
    const evidence = this.evidence.visible;
    const u = this.material.uniforms;
    u.angles.value.set(yaw, pitch);
    u.phase.value = phase;
    u.probe.value.copy(probe);
    u.probeWeight.value = reach;
    u.comparison.value = Number(evidence);
    u.deployment.value = evidence
      ? ease(phase, 7.33, 7.94)
      : ease(phase, 3.7, 4.78);
    u.strength.value = evidence
      ? ease(phase, 7.33, 7.67) * (1 - ease(phase, 8.16, 8.65))
      : ease(phase, 3.7, 4.18) * (1 - ease(phase, 6.2, 6.56));
  }
  dispose() {
    this.chamber.geometry.dispose();
    this.evidence.geometry.dispose();
    this.material.dispose();
  }
}
