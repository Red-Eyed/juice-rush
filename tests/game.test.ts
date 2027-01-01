import { describe, expect, it } from 'vitest';
import { capsuleHit, cutLine } from '../src/collision';
import { Round } from '../src/game';
import type { Fruit } from '../src/game';
import { fixedStep } from '../src/rules';

const target = (id: number, x: number, kind: Fruit['kind'] = 'orange'): Fruit => ({
  id, kind, x, y: 4, z: 0, vx: 0, vy: 0, rotation: [0, 0, 0], spin: [0, 0, 0],
});

describe('swipe collision', () => {
  it('catches a fruit between widely spaced pointer events', () => {
    expect(capsuleHit({ x: -10, y: 4 }, { x: 10, y: 4 }, target(0, 0), 0.6)).toBeCloseTo(0.47);
    expect(capsuleHit({ x: -10, y: 4.7 }, { x: 10, y: 4.7 }, target(0, 0), 0.6)).toBeUndefined();
  });
  it('rejects distant intersections beyond the segment and accepts an inside start', () => {
    const a = { x: 0, y: 0 }, b = { x: 1, y: 0 };
    expect(capsuleHit(a, b, { x: 2, y: 0 }, 0.5)).toBeUndefined();
    expect(capsuleHit(a, b, { x: -0.4, y: 0 }, 0.5)).toBe(0);
    expect(capsuleHit(a, a, a, 1)).toBeUndefined();
  });
  it('centers grazing cuts in a safe band', () => {
    const plane = cutLine({ x: -1, y: 0.9 }, { x: 1, y: 0.9 }, { x: 0, y: 0 }, 1);
    expect(plane.normal.y).toBe(1);
    expect(plane.offset).toBe(0.53);
  });
});

describe('round', () => {
  it('replays spawn and physics from a seed', () => {
    const a = new Round('zen', 42, 7), b = new Round('zen', 42, 7);
    for (let i = 0; i < 840; i++) { a.step(); b.step(); }
    expect(a.fruits).toEqual(b.fruits);
    expect(a.elapsed).toBeCloseTo(7);
  });
  it('resolves simultaneous contacts in swipe order and resets between gestures', () => {
    const round = new Round('zen', 42, 7);
    round.fruits.push(target(0, 1.25), target(1, -1.5));
    round.swipe({ x: -6, y: 4 }, { x: 6, y: 4 });
    expect(round.events.map((event) => event.type === 'slice' && event.fruit.id)).toEqual([1, 0]);
    expect(round.events.at(-1)).toMatchObject({ type: 'slice', combo: 2, points: 15, comboTotal: 25 });
    expect(round.score).toBe(25);
    expect(round.bestCombo).toBe(2);
    round.beginGesture();
    round.fruits.push(target(2, 1.25));
    round.swipe({ x: -6, y: 4 }, { x: 6, y: 4 });
    expect(round.score).toBe(35);
  });
  it('expires the combo across a longer gap within a drag', () => {
    const round = new Round('zen', 42, 7);
    const swipe = () => round.swipe({ x: -6, y: 4 }, { x: 6, y: 4 });
    round.fruits.push(target(1, 0)); swipe();
    for (let i = 0; i < 25; i++) round.step();
    round.fruits.push(target(2, 0)); swipe();
    expect(round.score).toBe(20);
  });
  it('keeps horizontal launch progress when the game is resized', () => {
    const round = new Round('zen', 42, 12);
    const fruit = target(1, 3);
    fruit.vx = 1;
    round.fruits.push(fruit);
    round.resize(6);
    expect(fruit.x / 3).toBeCloseTo(fruit.vx);
    expect(fruit.x).toBeLessThan(2.2);
    round.resize(12);
    expect(fruit.x).toBeCloseTo(3);
    expect(fruit.vx).toBeCloseTo(1);
  });
  it('ends survival after three misses', () => {
    const round = new Round('survival', 42, 7);
    for (let i = 0; i < 2000 && !round.ended; i++) round.step();
    expect(round.lives).toBe(0);
    expect(round.events.at(-1)).toEqual({ type: 'end' });
  });
  it('applies mode-specific thorn penalties and ends Arcade at 60 seconds', () => {
    const a = new Round('arcade', 1, 8), s = new Round('survival', 1, 8);
    for (const round of [a, s]) {
      round.score = 40;
      round.fruits.push(target(1, 0, 'thorn'));
      round.swipe({ x: -2, y: 4 }, { x: 2, y: 4 });
    }
    expect(a.score).toBe(15);
    expect(s.lives).toBe(2);
    for (let i = 0; i < 60 / fixedStep + 1; i++) a.step();
    expect(a.ended).toBe(true);
    expect(a.remaining).toBeCloseTo(0);
  });
});
