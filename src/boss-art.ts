import { CircleGeometry, ConeGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three/webgpu';
import type { BossPhase, BossPose } from './boss';
import type { fruitAssets } from './fruit-art';
import { fruitShape } from './rules';

const fullTurn = Math.PI * 2;

export class RindKingView {
  readonly root = new Group();
  readonly shell: Mesh;
  readonly skin: MeshStandardMaterial;
  private readonly guard = new Group();
  private readonly core: Mesh;
  private readonly coreRim: Mesh;
  private readonly crown = new Group();
  private readonly shieldInk = new MeshStandardMaterial({
    color: 0xff679e, emissive: 0xff297a, emissiveIntensity: 1.9, roughness: 0.32,
  });
  private readonly coreInk = new MeshStandardMaterial({
    color: 0xcfff87, emissive: 0xa3ff41, emissiveIntensity: 2.1, roughness: 0.39,
  });
  private phase?: BossPhase;

  constructor(orange: ReturnType<typeof fruitAssets>) {
    this.skin = orange.materials[0].clone();
    this.skin.color.setHex(0xff8a57);
    this.shell = new Mesh(orange.geometry, this.skin);
    this.shell.scale.setScalar(1 / fruitShape.orange.radius);

    const flesh = orange.materials[1].clone();
    flesh.emissive.setHex(0xff9b35);
    flesh.emissiveIntensity = 0.52;
    this.core = new Mesh(new CircleGeometry(0.60, 28), flesh);
    this.core.position.z = 1.035;
    this.coreRim = new Mesh(new TorusGeometry(0.61, 0.045, 7, 32), this.coreInk);
    this.coreRim.position.z = 1.05;

    const arc = new TorusGeometry(1.18, 0.049, 7, 19, fullTurn * 0.267);
    for (let i = 0; i < 3; i++) {
      const segment = new Mesh(arc, this.shieldInk);
      segment.rotation.z = i * fullTurn / 3;
      this.guard.add(segment);
    }
    this.guard.position.z = 0.28;

    const gold = new MeshStandardMaterial({
      color: 0xffce62, metalness: 0.52, roughness: 0.34, emissive: 0xc06516, emissiveIntensity: 0.40,
    });
    const band = new Mesh(new TorusGeometry(0.37, 0.075, 7, 22), gold);
    band.rotation.x = Math.PI / 2;
    this.crown.add(band);
    const spike = new ConeGeometry(0.11, 0.42, 4);
    for (let i = 0; i < 5; i++) {
      const angle = i * fullTurn / 5;
      const tooth = new Mesh(spike, gold);
      tooth.position.set(Math.cos(angle) * 0.34, 0.15, Math.sin(angle) * 0.34);
      tooth.rotation.z = -Math.cos(angle) * 0.42;
      tooth.rotation.x = Math.sin(angle) * 0.42;
      this.crown.add(tooth);
    }
    this.crown.position.y = 0.98;
    this.root.add(this.shell, this.guard, this.core, this.coreRim, this.crown);
    this.root.visible = false;
  }

  update(boss: BossPose | undefined) {
    this.root.visible = Boolean(boss);
    if (!boss) return;
    this.root.position.set(boss.x, boss.y, -0.2);
    this.root.scale.setScalar(boss.radius);
    this.shell.rotation.set(0.16, boss.yaw, Math.sin(boss.age * 2.4) * 0.15);
    this.crown.rotation.set(0.14, boss.yaw * 0.8, -0.12);
    this.guard.rotation.z = -boss.age * 1.75;
    const exposed = boss.phase === 'open';
    this.core.visible = exposed;
    this.coreRim.visible = exposed;
    this.guard.visible = !exposed;
    if (exposed) {
      const pulse = 1 + Math.sin(boss.age * 16) * 0.05;
      this.coreRim.scale.setScalar(pulse);
    }
    if (this.phase !== boss.phase) {
      this.phase = boss.phase;
      const charge = boss.phase === 'charging';
      const spent = boss.phase === 'spent';
      this.shieldInk.color.setHex(charge ? 0xffd17e : spent ? 0xae84fd : 0xff679e);
      this.shieldInk.emissive.setHex(charge ? 0xff992e : spent ? 0x793de2 : 0xff297a);
    }
  }
}
