import { fixedStep } from './rules';

export type BossPhase = 'arriving' | 'shielded' | 'charging' | 'open' | 'spent';

export type BossPose = {
  x: number;
  y: number;
  radius: number;
  yaw: number;
  age: number;
  phase: BossPhase;
  health: number;
  maxHealth: number;
};

const entrance = 1.15;
const warning = 0.37;

export function bossRadius(width: number) {
  return Math.min(1.30, width * 0.24);
}

export class RindKing {
  readonly maxHealth: number;
  private readonly cycle: number;
  private age = 0;
  private lastVolley = -1;
  private hitWindow = -1;
  private readonly opening: number;
  private readonly openings: number;
  health: number;

  constructor(readonly tier: number) {
    this.maxHealth = tier === 0 ? 3 : 4;
    this.health = this.maxHealth;
    this.opening = tier === 0 ? 0.96 : 0.73;
    this.cycle = tier === 0 ? 1.86 : 1.69;
    this.openings = this.maxHealth + 2;
  }

  private get window() {
    return Math.floor((this.age - entrance) / this.cycle);
  }

  get escaped() {
    return this.window >= this.openings;
  }

  get phase(): BossPhase {
    if (this.age < entrance) return 'arriving';
    const timeLeft = entrance + (this.window + 1) * this.cycle - this.age;
    if (timeLeft <= this.opening) return this.window === this.hitWindow ? 'spent' : 'open';
    if (timeLeft <= this.opening + warning) return 'charging';
    return 'shielded';
  }

  step() {
    this.age += fixedStep;
    if (this.window < 0 || this.escaped || this.window === this.lastVolley) return false;
    this.lastVolley = this.window;
    return true;
  }

  strike(): 'blocked' | 'hit' | 'defeated' {
    if (this.phase !== 'open') return 'blocked';
    this.hitWindow = this.window;
    this.health--;
    return this.health === 0 ? 'defeated' : 'hit';
  }

  pose(width: number): BossPose {
    const radius = bossRadius(width);
    const sweep = Math.max(0, Math.min(3.65, width / 2 - radius - 0.25));
    const entry = Math.min(1, this.age / entrance);
    const age = Math.max(0, this.age - entrance);
    const pace = this.tier === 0 ? 2.04 : 2.85;
    return {
      x: Math.sin(age * pace) * sweep,
      y: 6.65 + Math.cos(age * 2.8) * 0.67 + (1 - entry) ** 3 * 7.5,
      radius, yaw: this.age * 1.45, age: this.age,
      phase: this.phase, health: this.health, maxHealth: this.maxHealth,
    };
  }
}
