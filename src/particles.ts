import { IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Color } from 'three/webgpu';
import { attribute, clamp, float, positionLocal, uniform, vec3 } from 'three/tsl';

const capacity = 640;

export class JuiceParticles {
  readonly mesh: Mesh;
  private readonly clock = uniform(0);
  private readonly origins = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly velocities = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly colors = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly timings = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  private next = 0;
  private activeUntil = 0;

  constructor() {
    const base = new IcosahedronGeometry(1, 0);
    const geometry = new InstancedBufferGeometry();    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, base.getAttribute(name));
    base.dispose();
    geometry.instanceCount = capacity;
    geometry.setAttribute('burstOrigin', this.origins);
    geometry.setAttribute('burstVelocity', this.velocities);
    geometry.setAttribute('burstColor', this.colors);
    geometry.setAttribute('burstTiming', this.timings);

    const material = new MeshBasicNodeMaterial();
    const timing = attribute<'vec3'>('burstTiming', 'vec3');
    const age = clamp(this.clock.sub(timing.x), 0, 2);
    const life = clamp(float(1).sub(age.div(timing.y.max(0.01))), 0, 1);
    material.positionNode = attribute<'vec3'>('burstOrigin', 'vec3')
      .add(attribute<'vec3'>('burstVelocity', 'vec3').mul(age))
      .add(vec3(0, age.mul(age).mul(-7.5), 0))
      .add(positionLocal.mul(vec3(1, 1.3, 0.82)).mul(life.mul(timing.z)));
    material.colorNode = attribute<'vec3'>('burstColor', 'vec3')
      .mul(positionLocal.y.mul(0.23).add(1.09));
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  setTime(time: number) {
    this.clock.value = time;
    this.mesh.visible = this.next > 0 && time < this.activeUntil;
  }

  reset() {
    this.timings.array.fill(0);
    this.timings.needsUpdate = true;
    this.mesh.visible = false;
    this.next = 0;
  }

  burst(x: number, y: number, z: number, vx: number, vy: number, hex: number, count: number) {
    const color = new Color(hex);
    this.activeUntil = this.clock.value + 0.77;
    this.mesh.visible = true;
    for (let i = 0; i < count; i++) {
      const slot = this.next++ % capacity;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 5.6;
      const brightness = 0.76 + Math.random() * 0.77;
      this.origins.setXYZ(slot, x, y, z);
      this.velocities.setXYZ(slot, vx * 0.44 + Math.cos(angle) * speed, vy * 0.46 + Math.sin(angle) * speed, (Math.random() - 0.5) * 3.8);
      this.colors.setXYZ(slot, color.r * brightness, color.g * brightness, color.b * brightness);
      this.timings.setXYZ(slot, this.clock.value, 0.2 + Math.random() * 0.56, 0.025 + Math.random() * 0.085);
    }
    this.origins.needsUpdate = this.velocities.needsUpdate =
      this.colors.needsUpdate = this.timings.needsUpdate = true;
  }
}

export class ArenaMotes {
  readonly mesh: Mesh;
  private readonly clock = uniform(0);
  private readonly spread = uniform(12);

  constructor() {
    const base = new IcosahedronGeometry(1, 0);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', base.getAttribute('position'));
    geometry.instanceCount = 58;
    const phases = new InstancedBufferAttribute(new Float32Array(geometry.instanceCount * 3), 3);
    for (let i = 0; i < geometry.instanceCount; i++) {
      phases.setXYZ(i, Math.random() - 0.5, Math.random(), Math.random());
    }
    geometry.setAttribute('motePhase', phases);
    base.dispose();

    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, opacity: 0.45 });
    const phase = attribute<'vec3'>('motePhase', 'vec3');
    const sway = this.clock.mul(0.66).add(phase.z.mul(34)).sin();
    const altitude = phase.y.add(this.clock.mul(phase.z.mul(0.008).add(0.009))).fract();
    const glow = sway.mul(0.35).add(0.65);
    material.positionNode = positionLocal.mul(phase.z.mul(0.027).add(0.008)).mul(glow).add(vec3(
      phase.x.mul(this.spread).add(sway.mul(0.17)), altitude.mul(12), -3.3,
    ));
    material.colorNode = vec3(0.77, 0.27, 0.51).mul(glow);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(time: number, width: number) {
    this.clock.value = time;
    this.spread.value = width;
  }
}
