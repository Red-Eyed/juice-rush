import { expect, it } from 'vitest';
import { FrameBudget } from '../src/frame-budget';

it('preserves resolution after isolated hitches and reduces it under repeated misses', () => {
  const budget = new FrameBudget();
  budget.sample(50);
  for (let time = 0; time < 35; time++) budget.sample(16.7);
  expect(budget.scale).toBe(1);
  for (let time = 0; time < 180; time++) budget.sample(33.3);
  expect(budget.scale).toBe(0.64);
});

it('raises resolution gradually after several clean windows', () => {
  const budget = new FrameBudget();
  for (let time = 0; time < 36; time++) budget.sample(33.3);
  expect(budget.scale).toBeCloseTo(0.88);
  for (let time = 0; time < 4 * 36; time++) budget.sample(16.7);
  expect(budget.scale).toBeCloseTo(0.88);
  for (let time = 0; time < 36; time++) budget.sample(16.7);
  expect(budget.scale).toBeCloseTo(0.96);
});
