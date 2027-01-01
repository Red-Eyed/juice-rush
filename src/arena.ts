import {
  AmbientLight, BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshStandardMaterial, OrthographicCamera, Scene,
  Vector3, WebGPUCoordinateSystem, WebGPURenderer,
} from 'three/webgpu';
import type { BufferGeometry, Material, Quaternion } from 'three';
import { RindKingView } from './boss-art';
import type { Point } from './collision';
import type { GameEvent, Round } from './game';
import { fruitAssets } from './fruit-art';
import { ArenaMotes, JuiceParticles } from './particles';
import { fieldHeight, fruitKinds, fruitShape, gravity } from './rules';
import type { Kind } from './rules';
import { FruitShadows } from './shadows';
import { sliceHull } from './slice';

type CutMotion = {
  vx: number; vy: number; spin: [number, number, number]; radius: number; scale: number;
};

type Fragment = {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial[]>;
  vx: number; vy: number; vz: number; spinX: number; spinY: number; spinZ: number;
  life: number;
  radius: number;
};

export class Arena {
  readonly backend: string;
  readonly canvas: HTMLCanvasElement;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-10, 10, fieldHeight, 0, 0.1, 40);
  private readonly assets = new Map<Kind, ReturnType<typeof fruitAssets>>();
  private readonly fruit = new Map<number, Group>();
  private readonly fragments: Fragment[] = [];
  private readonly particles = new JuiceParticles();
  private readonly motes = new ArenaMotes();
  private readonly hazardMark = new BoxGeometry(0.48, 0.07, 0.05);
  private readonly hazardInk = new MeshStandardMaterial({ color: 0xff92eb, emissive: 0xff42cc, emissiveIntensity: 0.64 });
  private readonly shadows = new FruitShadows();
  private readonly king: RindKingView;
  private pixelRatio = 1;
  private width = 12;
  private lastWidth = 0;
  private lastHeight = 0;

  static async create(forceWebGL: boolean): Promise<Arena> {
    const renderer = new WebGPURenderer({ antialias: true, alpha: true, forceWebGL });
    try {
      await renderer.init();
      const arena = new Arena(renderer);
      await arena.warmUp();
      return arena;
    } catch (error) {
      renderer.dispose();
      if (forceWebGL) throw error;
      return Arena.create(true);
    }
  }

  private constructor(private readonly renderer: WebGPURenderer) {
    this.backend = renderer.coordinateSystem === WebGPUCoordinateSystem ? 'WebGPU' : 'WebGL 2';
    this.canvas = renderer.domElement as HTMLCanvasElement;
    this.canvas.className = 'fruit-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    renderer.setClearColor(0x000000, 0);
    this.camera.position.set(0, 0, 17);
    this.scene.add(new AmbientLight(0xffe8f3, 0.49), new HemisphereLight(0xfff0e2, 0x4b2149, 1.75));
    const key = new DirectionalLight(0xffe7c8, 2.12);
    key.position.set(-5, 13, 9);
    key.target.position.set(0, 5.5, 0);
    const rim = new DirectionalLight(0xff63bb, 2.4);
    rim.position.set(5, 6, -6);
    rim.target.position.set(0, 5.5, 0);
    const fill = new DirectionalLight(0xa5baff, 0.52);
    fill.position.set(4, 1, 6);
    this.scene.add(key, key.target, rim, rim.target, fill, this.shadows.mesh, this.particles.mesh, this.motes.mesh);
    for (const kind of [...fruitKinds, 'thorn'] as const) this.assets.set(kind, fruitAssets(kind));
    this.king = new RindKingView(this.assets.get('orange')!);
    this.scene.add(this.king.root);
  }

  private async warmUp() {
    const proxies = new Group();
    const caps: BufferGeometry[] = [];
    this.scene.add(proxies);
    for (const [kind, { geometry, materials }] of this.assets) {
      const whole = new Mesh(geometry, materials[0]);
      whole.position.set(-1, 5, 0);
      proxies.add(whole);
      if (kind === 'thorn') continue;
      const halves = sliceHull(geometry, new Vector3(0, 1, 0), 0);
      if (!halves) continue;
      caps.push(...halves);
      const half = new Mesh(halves[0], materials);
      half.position.set(1, 5, 0);
      proxies.add(half);
    }
    this.king.root.visible = true;
    this.king.root.position.y = 7.4;
    this.shadows.add(0, 4, 0, 0.6, 0.48);
    this.shadows.finish();
    this.particles.burst(0, 4, 0, 0, 0, 0xff8b35, 1);
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } finally {
      proxies.removeFromParent();
      this.king.update(undefined);
      for (const cap of caps) cap.dispose();
      this.shadows.begin();
      this.shadows.finish();
      this.particles.reset();
    }
  }

  resize(width: number, height: number, effects: boolean, scale: number) {
    if (!width || !height) return this.width;
    const ratio = Math.min(devicePixelRatio || 1, effects ? 1.55 : 1.05, 1680 / Math.max(width, height)) * scale;
    const changed = this.pixelRatio !== ratio || this.lastWidth !== width || this.lastHeight !== height;
    this.shadows.mesh.visible = effects;
    this.motes.mesh.visible = effects;
    if (!changed) return this.width;
    this.pixelRatio = ratio;
    this.lastWidth = width;
    this.lastHeight = height;
    this.width = fieldHeight * width / height;
    this.camera.left = -this.width / 2;
    this.camera.right = this.width / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    return this.width;
  }

  clear() {
    for (const mesh of this.fruit.values()) mesh.removeFromParent();
    this.fruit.clear();
    for (const fragment of this.fragments) {
      fragment.mesh.removeFromParent();
      fragment.mesh.geometry.dispose();
    }
    this.fragments.length = 0;
    this.king.update(undefined);
    this.particles.reset();
  }

  event(event: GameEvent, effects: boolean) {
    if (event.type === 'boss-hit' || event.type === 'boss-block' || event.type === 'boss-defeat') {
      const { boss } = event;
      if (effects) {
        const blocked = event.type === 'boss-block';
        const defeated = event.type === 'boss-defeat';
        this.particles.burst(boss.x, boss.y, 0.95, 0, defeated ? 5 : 1, blocked ? 0xff89c5 : 0xffb146,
          blocked ? 10 : defeated ? 78 : 40);
      }
      if (event.type === 'boss-defeat') {
        const orange = this.assets.get('orange')!;
        this.split(orange.geometry, [this.king.skin, orange.materials[1]],
          this.king.root.position, this.king.shell.quaternion, event.normal, event.offset,
          { vx: 0, vy: 4, spin: [1, 1.6, 1], radius: boss.radius, scale: boss.radius / fruitShape.orange.radius });
      }
      return;
    }
    if (event.type !== 'slice' && event.type !== 'thorn') return;
    const fruit = event.fruit;
    if (effects) {
      this.particles.burst(fruit.x, fruit.y, fruit.z + 0.37, fruit.vx, fruit.vy, fruitShape[fruit.kind].juice,
        event.type === 'thorn' ? 31 : 35);
    }
    if (event.type !== 'slice') return;
    const { geometry, materials } = this.assets.get(fruit.kind)!;
    const object = this.fruit.get(fruit.id);
    if (object) {
      this.split(geometry, materials, object.position, object.quaternion, event.normal, event.offset,
        { vx: fruit.vx, vy: fruit.vy, spin: fruit.spin, radius: fruitShape[fruit.kind].radius, scale: 1 });
    }
  }

  private split(
    geometry: BufferGeometry, materials: MeshStandardMaterial[], position: Vector3, orientation: Quaternion,
    gesture: Point, offset: number, motion: CutMotion,
  ) {
    const normal = new Vector3(gesture.x, gesture.y, 0);
    const local = normal.clone().applyQuaternion(orientation.clone().invert());
    const halves = sliceHull(geometry, local, offset / motion.scale);
    if (!halves) return;
    for (let i = 0; i < halves.length; i++) {
      const direction = i === 0 ? 1 : -1;
      const mesh = new Mesh(halves[i], materials);
      mesh.position.copy(position).addScaledVector(normal, 0.028 * direction);
      mesh.quaternion.copy(orientation);
      mesh.scale.setScalar(motion.scale);
      this.scene.add(mesh);
      this.fragments.push({
        mesh, vx: motion.vx + normal.x * direction * 2.5,
        vy: motion.vy + normal.y * direction * 2.5, vz: direction * 1.1,
        spinX: motion.spin[0] - normal.y * direction * 4.5,
        spinY: motion.spin[1] + normal.x * direction * 5.7,
        spinZ: motion.spin[2] + direction * 0.75, life: 1.38, radius: motion.radius,
      });
    }
  }

  frame(round: Round, dt: number) {
    const shadowEnabled = this.shadows.mesh.visible;
    if (shadowEnabled) this.shadows.begin();
    const boss = round.boss;
    this.king.update(boss);
    if (shadowEnabled && boss) this.shadows.add(boss.x, boss.y, -0.2, boss.radius, 0.78);
    const existing = new Set<number>();
    for (const fruit of round.fruits) {
      existing.add(fruit.id);
      let group = this.fruit.get(fruit.id);
      if (!group) {
        const { geometry, materials } = this.assets.get(fruit.kind)!;
        const mesh = new Mesh<BufferGeometry, Material>(geometry, materials[0]);
        group = new Group();
        group.add(mesh);
        if (fruit.kind === 'thorn') {
          for (const angle of [-Math.PI / 4, Math.PI / 4]) {
            const mark = new Mesh(this.hazardMark, this.hazardInk);
            mark.position.z = 0.66;
            mark.rotation.z = angle;
            group.add(mark);
          }
        }
        this.fruit.set(fruit.id, group);
        this.scene.add(group);
      }
      group.position.set(fruit.x, fruit.y, fruit.z);
      group.rotation.set(...fruit.rotation);
      if (shadowEnabled) this.shadows.add(fruit.x, fruit.y, fruit.z, fruitShape[fruit.kind].radius, 0.64);
    }
    for (const [id, mesh] of this.fruit) {
      if (existing.has(id)) continue;
      mesh.removeFromParent();
      this.fruit.delete(id);
    }
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const fragment = this.fragments[i];
      const { mesh } = fragment;
      mesh.position.x += fragment.vx * dt;
      mesh.position.y += (fragment.vy - gravity * dt * 0.5) * dt;
      mesh.position.z += fragment.vz * dt;
      fragment.vy -= gravity * dt;
      mesh.rotateX(fragment.spinX * dt);
      mesh.rotateY(fragment.spinY * dt);
      mesh.rotateZ(fragment.spinZ * dt);
      if (shadowEnabled) this.shadows.add(mesh.position.x, mesh.position.y, mesh.position.z, fragment.radius * 0.66, 0.46);
      fragment.life -= dt;
      if (mesh.position.y >= -2 && fragment.life > 0) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      this.fragments.splice(i, 1);
    }
    if (shadowEnabled) this.shadows.finish();
    this.particles.setTime(round.elapsed);
    this.motes.update(round.elapsed, this.width);
    this.renderer.render(this.scene, this.camera);
  }

  get fragmentCount() { return this.fragments.length; }
}
