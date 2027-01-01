import { RindKing } from './boss';
import type { BossPose } from './boss';
import { capsuleHit, cutLine } from './collision';
import type { Point } from './collision';
import { arcadeSeconds, comboWindow, fixedStep, fruitKinds, fruitShape, gravity, minimumStroke } from './rules';
import type { Kind, Mode } from './rules';

export type Fruit = {
  id: number; kind: Kind; x: number; y: number; z: number;
  vx: number; vy: number; rotation: [number, number, number]; spin: [number, number, number];
};
export type GameEvent =
  | { type: 'slice'; fruit: Fruit; normal: Point; offset: number; combo: number; points: number; comboTotal: number }
  | { type: 'thorn'; fruit: Fruit }
  | { type: 'miss'; fruit: Fruit }
  | { type: 'boss-hit' | 'boss-block'; boss: BossPose }
  | { type: 'boss-arrival' | 'boss-open' | 'boss-escape' }
  | { type: 'boss-defeat'; boss: BossPose; normal: Point; offset: number; points: number }
  | { type: 'end' };

export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class Round {
  readonly fruits: Fruit[] = [];
  readonly events: GameEvent[] = [];
  readonly mode: Mode;
  score = 0;
  lives = 3;
  sliced = 0;
  bestCombo = 0;
  elapsed = 0;
  ended = false;
  width: number;
  bossesBeaten = 0;
  private bossFight?: RindKing;
  private nextBossAt: number;
  private bossCount = 0;
  private bossContact = false;
  private readonly random: () => number;
  private spawnAt = 0.27;
  private wave = 0;
  private nextId = 0;
  private combo = 0;
  private comboTotal = 0;
  private lastHit = -Infinity;

  constructor(mode: Mode, seed: number, width: number) {
    this.mode = mode;
    this.width = width;
    this.random = seededRandom(seed);
    this.nextBossAt = mode === 'survival' ? 9 : 10.5;
  }

  resize(width: number) {
    if (width === this.width) return;
    const travel = (size: number) => Math.max(0.2, size / 2 - 0.82);
    const ratio = travel(width) / travel(this.width);
    for (const fruit of this.fruits) {
      fruit.x *= ratio;
      fruit.vx *= ratio;
    }
    this.width = width;
  }

  get boss() {
    return this.bossFight?.pose(this.width);
  }

  get remaining() {
    return Math.max(0, arcadeSeconds - this.elapsed);
  }

  step() {
    if (this.ended) return;
    this.elapsed += fixedStep;
    if (this.mode === 'arcade' && this.remaining < fixedStep / 2) {
      this.finish();
      return;
    }
    if (this.bossFight) {
      const previousPhase = this.bossFight.phase;
      const volley = this.bossFight.step();
      if (this.bossFight.escaped) {
        this.endBoss();
        this.events.push({ type: 'boss-escape' });
      } else {
        if (volley) this.launchThorns(this.bossFight);
        if (previousPhase !== 'open' && this.bossFight.phase === 'open') this.events.push({ type: 'boss-open' });
      }
    } else if (this.mode !== 'zen' && this.elapsed >= this.nextBossAt &&
      (this.mode !== 'arcade' || this.bossCount < 2)) {
      this.bossFight = new RindKing(this.bossCount++);
      this.bossContact = false;
      this.events.push({ type: 'boss-arrival' });
    } else if (this.elapsed >= this.spawnAt) {
      this.spawn();
    }
    for (let i = this.fruits.length - 1; i >= 0; i--) {
      const fruit = this.fruits[i];
      fruit.x += fruit.vx * fixedStep;
      fruit.y += (fruit.vy - gravity * fixedStep * 0.5) * fixedStep;
      fruit.vy -= gravity * fixedStep;
      fruit.rotation[0] += fruit.spin[0] * fixedStep;
      fruit.rotation[1] += fruit.spin[1] * fixedStep;
      fruit.rotation[2] += fruit.spin[2] * fixedStep;
      if (fruit.y >= -1.4 || fruit.vy > 0) continue;
      this.fruits.splice(i, 1);
      if (fruit.kind === 'thorn' || this.mode !== 'survival' || this.bossFight) continue;
      this.events.push({ type: 'miss', fruit });
      if (--this.lives === 0) {
        this.finish();
        return;
      }
    }
  }

  beginGesture() {
    this.bossContact = false;
    this.clearCombo();
  }

  private clearCombo() {
    this.combo = 0;
    this.lastHit = -Infinity;
  }

  swipe(start: Point, end: Point) {
    if (this.ended || Math.hypot(end.x - start.x, end.y - start.y) < minimumStroke) return;
    const hits: ({ fruit: Fruit; time: number } | { boss: BossPose; time: number })[] = [];
    const boss = this.boss;
    if (boss && !this.bossContact && boss.phase !== 'arriving') {
      const time = capsuleHit(start, end, boss, boss.radius * (boss.phase === 'open' ? 0.83 : 1.03));
      if (time !== undefined) hits.push({ boss, time });
    }
    for (const fruit of this.fruits) {
      const radius = fruitShape[fruit.kind].radius;
      const time = capsuleHit(start, end, fruit, radius * 0.93);
      if (time !== undefined) hits.push({ fruit, time });
    }
    hits.sort((a, b) => a.time - b.time);
    for (const hit of hits) {
      if ('boss' in hit) {
        this.cutBoss(start, end, hit.boss);
        continue;
      }
      const { fruit } = hit;
      this.fruits.splice(this.fruits.indexOf(fruit), 1);
      if (fruit.kind === 'thorn') {
        this.events.push({ type: 'thorn', fruit });
        this.clearCombo();
        if (this.mode === 'arcade') this.score = Math.max(0, this.score - 25);
        if (this.mode === 'survival' && --this.lives === 0) {
          this.finish();
          break;
        }
        continue;
      }
      this.combo = this.elapsed - this.lastHit <= comboWindow ? this.combo + 1 : 1;
      this.lastHit = this.elapsed;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const points = 10 + 5 * (this.combo - 1);
      this.comboTotal = this.combo === 1 ? points : this.comboTotal + points;
      this.score += points;
      this.sliced++;
      const plane = cutLine(start, end, fruit, fruitShape[fruit.kind].radius);
      this.events.push({ type: 'slice', fruit, ...plane, combo: this.combo, points, comboTotal: this.comboTotal });
    }
  }

  private cutBoss(start: Point, end: Point, boss: BossPose) {
    const fight = this.bossFight;
    if (!fight) return;
    this.bossContact = true;
    const outcome = fight.strike();
    if (outcome === 'blocked') {
      this.events.push({ type: 'boss-block', boss });
      return;
    }
    if (outcome === 'hit') {
      this.events.push({ type: 'boss-hit', boss });
      return;
    }
    const points = 100 + 25 * fight.tier;
    this.score += points;
    this.bossesBeaten++;
    this.events.push({ type: 'boss-defeat', boss, ...cutLine(start, end, boss, boss.radius), points });
    this.endBoss();
  }

  private endBoss() {
    this.bossFight = undefined;
    this.nextBossAt = this.elapsed + 15;
    this.spawnAt = this.elapsed + 0.48;
  }

  private launchThorns(boss: RindKing) {
    const side = this.random() < 0.5 ? -1 : 1;
    const pose = boss.pose(this.width);
    const edge = Math.max(0.3, this.width / 2 - 0.53);
    const count = boss.tier === 0 && this.random() < 0.55 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const direction = i === 0 ? side : -side;
      const x = Math.max(-edge, Math.min(edge, pose.x + direction * pose.radius * 0.78));
      const room = Math.abs(direction * edge - x);
      this.fruits.push({
        id: this.nextId++, kind: 'thorn', x, y: pose.y - 0.80, z: 0.78,
        vx: direction * Math.min(4.5, room * 1.32), vy: 4.9 + 0.8 * i,
        rotation: [0, 0, 0], spin: [0.4, 1.25 * direction, 1.35 * direction],
      });
    }
  }

  private finish() {
    this.ended = true;
    this.events.push({ type: 'end' });
  }

  private spawn() {
    const difficulty = this.mode === 'zen' ? 0 : Math.min(1, this.elapsed / 70);
    const halfWidth = this.width / 2;
    const range = Math.max(0.2, Math.min(halfWidth - 0.82, 6.8));
    const count = this.wave === 0 ? 1 : this.wave === 1 ? 2 :
      Math.min(4, 1 + Math.floor(this.random() * (2.3 + difficulty * 2)));
    const origin = (this.random() * 2 - 1) * range * 0.74;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * Math.min(1.8, range * 0.63);
      const apex = this.wave === 0 ? 0 : Math.max(-range, Math.min(range, origin + spread));
      const start = this.wave === 0 ? -range * 0.34 : apex + (this.random() - 0.5) * range * 0.52;
      const velocity = this.wave === 0 ? 16.8 : 15.2 + this.random() * 3.6 + difficulty * 0.85;
      const kind = this.wave > 3 && this.mode !== 'zen' && i === count - 1 &&
        this.random() < 0.22 + difficulty * 0.25
        ? 'thorn' : fruitKinds[this.wave === 0 ? 0 : Math.floor(this.random() * fruitKinds.length)];
      this.fruits.push({
        id: this.nextId++, kind, x: start, y: -1.15, z: (this.random() - 0.5) * 1.5,
        vx: (apex - start) * gravity / velocity, vy: velocity,
        rotation: [this.random(), this.random() * 6, this.random()],
        spin: [1.5 - this.random() * 3, 2.8 - this.random() * 5.6, 2.2 - this.random() * 4.4],
      });
    }
    this.wave++;
    this.spawnAt = this.elapsed + (this.mode === 'zen' ? 1.65 : 1.45 - 0.69 * difficulty) + this.random() * 0.27;
  }
}
