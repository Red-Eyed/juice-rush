import { expect, it } from 'vitest';
import { RindKing } from '../src/boss';
import type { BossPhase } from '../src/boss';
import { Round } from '../src/game';
import { fixedStep } from '../src/rules';

function until(round: Round, condition: () => boolean, seconds = 20) {
  for (let i = 0; i < seconds / fixedStep && !condition(); i++) round.step();
  expect(condition()).toBe(true);
}

function cut(round: Round) {
  const boss = round.boss!;
  round.beginGesture();
  round.swipe({ x: boss.x - boss.radius * 0.9, y: boss.y }, { x: boss.x + boss.radius * 0.9, y: boss.y });
}

it('telegraphs and protects the boss, then accepts a single cut per opening', () => {
  const round = new Round('arcade', 7, 7);
  until(round, () => round.boss?.phase === 'shielded');
  expect(round.events.some((event) => event.type === 'boss-arrival')).toBe(true);
  expect(round.fruits.some((fruit) => fruit.kind === 'thorn')).toBe(true);
  cut(round);
  expect(round.events.at(-1)?.type).toBe('boss-block');
  expect(round.boss?.health).toBe(3);
  for (const expected of [2, 1]) {
    until(round, () => round.boss?.phase === 'open');
    cut(round);
    expect(round.boss?.health).toBe(expected);
    expect(round.boss?.phase).toBe('spent');
    cut(round);
    expect(round.boss?.health).toBe(expected);
  }
  until(round, () => round.boss?.phase === 'open');
  cut(round);
  expect(round.events.at(-1)).toMatchObject({ type: 'boss-defeat', points: 100 });
  expect(round.boss).toBeUndefined();
  expect(round.bossesBeaten).toBe(1);
  expect(round.score).toBe(100);
  until(round, () => round.fruits.some((fruit) => fruit.kind !== 'thorn'), 3);
});

it('lets missed bosses escape and keeps Zen free of encounters', () => {
  const arcade = new Round('arcade', 9, 5);
  until(arcade, () => arcade.events.some(({ type }) => type === 'boss-escape'), 26);
  expect(arcade.boss).toBeUndefined();
  expect(arcade.bossesBeaten).toBe(0);
  until(arcade, () => arcade.boss?.phase === 'arriving', 18);
  expect(arcade.boss?.maxHealth).toBe(4);

  const zen = new Round('zen', 9, 5);
  for (let i = 0; i < 60 / fixedStep; i++) zen.step();
  expect(zen.boss).toBeUndefined();
  expect(zen.events).toHaveLength(0);
});

it('cycles through charge and open phases and keeps the core within a narrow arena', () => {
  const king = new RindKing(1);
  const seen = new Set<BossPhase>();
  for (let tick = 0; tick < 600; tick++) {
    king.step();
    const pose = king.pose(3.8);
    seen.add(pose.phase);
    expect(Math.abs(pose.x) + pose.radius).toBeLessThan(3.8 / 2);
  }
  expect(seen).toEqual(new Set(['arriving', 'shielded', 'charging', 'open']));
});
