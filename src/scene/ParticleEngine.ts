import { SectionSurfaces } from './SectionSurfaces';
import { frameAt } from './framing';
import * as THREE from 'three';
import { buildPose, protocolRole, random } from './formations';
import { vertex, fragment } from './shaders';

export class ParticleEngine {
  private renderer: THREE.WebGLRenderer;
  private geometry = new THREE.InstancedBufferGeometry();
  private scene = new THREE.Scene();
  private sections = new SectionSurfaces(this.scene);
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  private material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    uniforms: {
      travel: { value: 0 },
      clockTime: { value: 0 },
      phase: { value: 0 },
      density: { value: 1 },
      viewAngles: { value: new THREE.Vector2() },
      cursor: { value: new THREE.Vector2() },
    },
  });
  private poses = new Map<number, THREE.InstancedBufferAttribute>();
  private pointer = new THREE.Vector2();
  private probe = new THREE.Vector2();
  private probeReach = 0;
  private observer: ResizeObserver;
  private pair = -1;
  private target = 0;
  private current = 0;
  private paused = false;
  private raf = 0;
  private previous = 0;
  private elapsed = 0;
  private frames = 0;
  private lost = false;
  private count: number;
  private tier: string;
  private budget: number;
  constructor(
    private host: HTMLDivElement,
    private state: (ready: boolean) => void,
  ) {
    const small = innerWidth < 700,
      medium = innerWidth < 1250 || (navigator.hardwareConcurrency || 4) <= 6;
    this.tier = small ? 'low' : medium ? 'medium' : 'high';
    this.count = small ? 6000 : medium ? 15000 : 30000;
    this.budget = this.count;
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: this.tier === 'high' ? 'high-performance' : 'low-power',
    });
    // A software rasterizer may still report many CPU cores. Start it at
    // laptop density so a desktop-sized framebuffer stays responsive.
    const gl = this.renderer.getContext();
    const software = /llvmpipe|softpipe|swiftshader|software rasterizer/i.test(
      String(gl.getParameter(gl.RENDERER)),
    );
    if (software && this.tier === 'high') {
      this.count = this.budget = 15000;
      this.tier = 'medium';
    }
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, software ? 1 : small ? 1.4 : 1.65),
    );
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    this.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.5, -0.35, 0, 0.55, 0, 0, -0.24, 0.65, 0],
        3,
      ),
    );
    this.geometry.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2),
    );
    const rand = random(9007);
    this.geometry.setAttribute(
      'traits',
      new THREE.InstancedBufferAttribute(
        Float32Array.from({ length: this.count * 3 }, (_, i) => {
          const grain = rand();
          if (i % 3 !== 0) return grain;
          return protocolRole((Math.floor(i / 3) * 7919) % this.count) + grain;
        }),
        3,
      ),
    );
    this.geometry.instanceCount = this.count;
    const sculpture = new THREE.Mesh(this.geometry, this.material);
    sculpture.frustumCulled = false;
    this.scene.add(sculpture);
    this.material.uniforms.density.value = small
      ? 1.45
      : this.tier === 'medium'
        ? 1.2
        : 1;
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pointermove', this.point, { passive: true });
    canvas.addEventListener('webglcontextlost', this.onLoss);
    canvas.addEventListener('webglcontextrestored', this.onRestore);
    this.resize();
  }
  private pose(i: number) {
    let pose = this.poses.get(i);
    if (!pose) {
      const samples = buildPose(i, this.count),
        distributed = new Float32Array(samples.length);
      // Coprime stride spreads each quality prefix over the complete sculpture.
      // Dropping a tier simply stops drawing a suffix of the existing identities.
      for (let index = 0; index < this.count; index++) {
        const offset = ((index * 7919) % this.count) * 4;
        for (let k = 0; k < 4; k++)
          distributed[index * 4 + k] = samples[offset + k];
      }
      pose = new THREE.InstancedBufferAttribute(distributed, 4);
      this.poses.set(i, pose);
    }
    return pose;
  }
  private resize = () => {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.position.z = Math.max(4.15, 3.65 / this.camera.aspect);
    this.camera.updateProjectionMatrix();
    if (innerWidth < 700 && this.budget > 6000) this.setBudget(6000);
    else if (innerWidth < 1250 && this.budget > 15000) this.setBudget(15000);
    this.request();
  };
  private setBudget(budget: number) {
    this.budget = budget;
    this.geometry.instanceCount = budget;
    this.tier = budget <= 6000 ? 'low' : budget <= 15000 ? 'medium' : 'high';
    this.material.uniforms.density.value =
      budget <= 6000 ? 1.52 : budget <= 15000 ? 1.24 : 1;
    this.host.dataset.tier = this.tier;
    this.host.dataset.particles = String(budget);
  }
  private point = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const bounds = this.host.getBoundingClientRect();
    if (!bounds.height || !bounds.width) return;
    const x = ((e.clientX - bounds.left) / bounds.width) * 2 - 1;
    const y = 1 - ((e.clientY - bounds.top) / bounds.height) * 2;
    const halfHeight = this.camera.position.z * Math.tan((17 * Math.PI) / 180);
    this.probe.set(x * halfHeight * this.camera.aspect, y * halfHeight);
    this.probeReach = Math.abs(x) <= 1 && Math.abs(y) <= 1 ? 1 : 0;
    this.pointer.set(
      (e.clientX / innerWidth) * 2 - 1,
      1 - (2 * e.clientY) / innerHeight,
    );
  };
  private visibility = () => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.previous = 0;
    this.request();
  };
  private onLoss = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    this.state(false);
    this.visibility();
  };
  private onRestore = () => {
    this.lost = false;
    this.request();
  };
  setView(value: number, paused: boolean) {
    this.paused = paused;
    this.target = paused ? Math.round(value) : value;
    if (paused || Math.abs(this.current - value) > 1.2)
      this.current = this.target;
    this.request();
  }
  private request = () => {
    if (!this.raf && !document.hidden && !this.lost)
      this.raf = requestAnimationFrame(this.draw);
  };
  private draw = (now: number) => {
    this.raf = 0;
    const dt = this.previous
      ? Math.min(0.1, (now - this.previous) / 1000)
      : 0.016;
    this.previous = now;
    const blend = 1 - Math.exp(-dt * 18);
    this.current += (this.target - this.current) * blend;
    if (Math.abs(this.target - this.current) < 0.001)
      this.current = this.target;
    const step = Math.min(9, Math.floor(this.current));
    if (step !== this.pair) {
      this.geometry.setAttribute('sourcePose', this.pose(step));
      this.geometry.setAttribute(
        'targetPose',
        this.pose(Math.min(step + 1, 9)),
      );
      this.pair = step;
    }
    const u = this.material.uniforms;
    u.viewAngles.value.set(frameAt(this.current, 1), frameAt(this.current, 2));
    this.camera.position.z =
      Math.max(4.15, 3.65 / this.camera.aspect) / frameAt(this.current, 3);
    u.phase.value = this.current;
    u.travel.value = this.current - step;
    if (!this.paused) {
      u.clockTime.value += dt;
      u.cursor.value.lerp(this.pointer, blend * 0.55);
    }
    if (!this.paused) {
      this.elapsed += dt;
      this.frames++;
      if (this.elapsed >= 1.35) {
        // Step down the most expensive tier before sustained missed refreshes.
        const frameBudget = this.budget > 15000 ? 0.0188 : 0.022;
        if (this.elapsed / this.frames > frameBudget) {
          if (this.budget > 6000)
            this.setBudget(this.budget > 15000 ? 15000 : 6000);
          else if (this.renderer.getPixelRatio() > 0.85) {
            this.renderer.setPixelRatio(
              Math.max(0.85, this.renderer.getPixelRatio() * 0.85),
            );
          }
        }
        this.frames = 0;
        this.elapsed = 0;
      }
    }
    this.sections.update(
      this.current,
      u.viewAngles.value.x +
        0.055 * Math.sin(u.clockTime.value * 0.21) +
        u.cursor.value.x * 0.065,
      u.viewAngles.value.y + u.cursor.value.y * 0.045,
      this.probe,
      this.paused ? 0 : this.probeReach,
    );
    this.renderer.render(this.scene, this.camera);
    const el = this.host;
    if (
      Number(el.dataset.drawCalls) !== this.renderer.info.render.calls ||
      Number(el.dataset.geometries) !== this.renderer.info.memory.geometries
    ) {
      el.dataset.tier = this.tier;
      el.dataset.particles = String(this.budget);
      el.dataset.drawCalls = String(this.renderer.info.render.calls);
      el.dataset.geometries = String(this.renderer.info.memory.geometries);
    }
    const dpr = String(this.renderer.getPixelRatio());
    if (el.dataset.dpr !== dpr) el.dataset.dpr = dpr;
    this.state(true);
    if (!this.paused) this.request();
  };
  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    window.removeEventListener('pointermove', this.point);
    document.removeEventListener('visibilitychange', this.visibility);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onLoss);
    canvas.removeEventListener('webglcontextrestored', this.onRestore);
    // Dispose each cached attribute while attached so Three releases its GPU buffer.
    for (const pose of this.poses.values()) {
      this.geometry.setAttribute('sourcePose', pose);
      this.geometry.dispose();
    }
    this.poses.clear();
    this.geometry.dispose();
    this.sections.dispose();
    this.material.dispose();
    this.renderer.dispose();
    canvas.remove();
  }
}
