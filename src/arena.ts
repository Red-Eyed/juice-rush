import {
  AmbientLight, BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Scene, ShadowMaterial,
  Vector3, WebGPUCoordinateSystem, WebGPURenderer,
} from 'three/webgpu';
import type { BufferGeometry, Material } from 'three';
import type { GameEvent, Round } from './game';
import { fruitAssets } from './fruit-art';
import { ArenaMotes, JuiceParticles } from './particles';
import { fieldHeight, fruitKinds, fruitShape, gravity } from './rules';
import type { Kind } from './rules';
import { sliceHull } from './slice';

type Fragment = {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial[]>;
  vx: number; vy: number; vz: number; spinX: number; spinY: number; spinZ: number;
  life: number;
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
  private readonly shadow: Mesh<PlaneGeometry, ShadowMaterial>;
  private readonly key: DirectionalLight;
  private pixelRatio = 1;
  private width = 12;
  private lastWidth = 0;
  private lastHeight = 0;

  static async create(forceWebGL: boolean): Promise<Arena> {
    const renderer = new WebGPURenderer({ antialias: true, alpha: true, forceWebGL });
    try {
      await renderer.init();
    } catch (error) {
      renderer.dispose();
      if (forceWebGL) throw error;
      return Arena.create(true);
    }
    return new Arena(renderer);
  }

  private constructor(private readonly renderer: WebGPURenderer) {
    this.backend = renderer.coordinateSystem === WebGPUCoordinateSystem ? 'WebGPU' : 'WebGL 2';
    this.canvas = renderer.domElement as HTMLCanvasElement;
    this.canvas.className = 'fruit-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    renderer.setClearColor(0x000000, 0);
    this.camera.position.set(0, 0, 17);
    this.scene.add(new AmbientLight(0xffe8f3, 0.49), new HemisphereLight(0xfff0e2, 0x4b2149, 1.75));
    this.key = new DirectionalLight(0xffe0bd, 2.4);
    this.key.position.set(-5, 13, 9);
    this.key.target.position.set(0, 5.5, -2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(512, 512);
    this.key.shadow.camera.left = this.key.shadow.camera.bottom = -12;
    this.key.shadow.camera.right = this.key.shadow.camera.top = 12;
    this.key.shadow.camera.far = 32;
    this.key.shadow.normalBias = 0.035;
    const rim = new DirectionalLight(0xff6db7, 2.12);
    rim.position.set(5, 6, -6);
    rim.target.position.set(0, 5.5, 0);
    this.shadow = new Mesh(new PlaneGeometry(34, 16), new ShadowMaterial({ opacity: 0.22 }));
    this.shadow.position.set(0, fieldHeight / 2, -4);
    this.shadow.receiveShadow = true;
    this.scene.add(this.key, this.key.target, rim, rim.target, this.shadow, this.particles.mesh, this.motes.mesh);
    for (const kind of [...fruitKinds, 'thorn'] as const) this.assets.set(kind, fruitAssets(kind));
  }

  resize(width: number, height: number, effects: boolean) {
    if (!width || !height) return this.width;
    const ratio = Math.min(devicePixelRatio || 1, effects ? 1.55 : 1.05, 1680 / Math.max(width, height));
    const changed = this.pixelRatio !== ratio || this.lastWidth !== width || this.lastHeight !== height;
    this.renderer.shadowMap.enabled = effects;
    this.shadow.visible = effects;
    this.motes.mesh.visible = effects;
    this.key.castShadow = effects;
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
    this.particles.reset();
  }

  event(event: GameEvent, effects: boolean) {
    if (event.type !== 'slice' && event.type !== 'thorn') return;
    const fruit = event.fruit;
    if (effects) {
      this.particles.burst(fruit.x, fruit.y, fruit.z + 0.37, fruit.vx, fruit.vy, fruitShape[fruit.kind].juice, event.type === 'thorn' ? 31 : 35);
    }
    if (event.type !== 'slice') return;
    const { geometry, materials } = this.assets.get(fruit.kind)!;
    const object = this.fruit.get(fruit.id);
    if (!object) return;
    const normal = new Vector3(event.normal.x, event.normal.y, 0);
    const local = normal.clone().applyQuaternion(object.quaternion.clone().invert());
    const halves = sliceHull(geometry, local, event.offset);
    if (!halves) return;
    for (let i = 0; i < halves.length; i++) {
      const direction = i === 0 ? 1 : -1;
      const mesh = new Mesh(halves[i], materials);
      mesh.position.copy(object.position);
      mesh.position.addScaledVector(normal, 0.028 * direction);
      mesh.quaternion.copy(object.quaternion);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.fragments.push({
        mesh, vx: fruit.vx + normal.x * direction * 2.5,
        vy: fruit.vy + normal.y * direction * 2.5, vz: direction * 1.1,
        spinX: fruit.spin[0] - normal.y * direction * 4.5,
        spinY: fruit.spin[1] + normal.x * direction * 5.7,
        spinZ: fruit.spin[2] + direction * 0.75, life: 1.38,
      });
    }
  }

  frame(round: Round, dt: number) {
    const existing = new Set<number>();
    for (const fruit of round.fruits) {
      existing.add(fruit.id);
      let group = this.fruit.get(fruit.id);
      if (!group) {
        const { geometry, materials } = this.assets.get(fruit.kind)!;
        const mesh = new Mesh<BufferGeometry, Material>(geometry, materials[0]);
        mesh.castShadow = true;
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
      fragment.life -= dt;
      if (mesh.position.y >= -2 && fragment.life > 0) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      this.fragments.splice(i, 1);
    }
    this.particles.setTime(round.elapsed);
    this.motes.update(round.elapsed, this.width);
    this.renderer.render(this.scene, this.camera);
  }

  get fragmentCount() { return this.fragments.length; }
}
