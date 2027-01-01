import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, positionLocal, smoothstep, uv, vec3 } from 'three/tsl';

const capacity = 30;

export class FruitShadows {
  readonly mesh: Mesh;
  private readonly poses = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  private readonly geometry = new InstancedBufferGeometry();
  private count = 0;

  constructor() {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    this.geometry.setAttribute('shadowPose', this.poses);
    this.geometry.instanceCount = 0;
    quad.dispose();

    const pose = attribute<'vec4'>('shadowPose', 'vec4');
    const material = new MeshBasicNodeMaterial({ color: 0x0b0713, transparent: true, depthWrite: false });
    material.positionNode = positionLocal.mul(vec3(pose.z, pose.z.mul(0.78), 1))
      .add(vec3(pose.x, pose.y, -3.5));
    material.opacityNode = smoothstep(0.48, 0.98, uv().sub(0.5).mul(2).length()).oneMinus().mul(pose.w);
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  begin() { this.count = 0; }

  add(x: number, y: number, z: number, radius: number, opacity: number) {
    if (this.count >= capacity || y < -1.5) return;
    const distance = (z + 3.5) * 0.22;
    this.poses.setXYZW(this.count++, x + distance * 0.58, y - distance * 0.86, radius + distance * 0.37, opacity);
  }

  finish() {
    this.geometry.instanceCount = this.count;
    this.poses.needsUpdate = true;
  }
}
