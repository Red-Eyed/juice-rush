import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { BossPhase } from '../src/boss';

type Snapshot = {
  boss?: { phase: BossPhase; x: number; y: number; radius: number };
  bossesBeaten: number;
  score: number;
  fragments: number;
  fruits: { kind: string }[];
};

const read = (page: Page) => page.evaluate(() =>
  (window as unknown as { juiceRushDiagnostics: () => Snapshot }).juiceRushDiagnostics(),
);

async function swipeBoss(page: Page) {
  const boss = (await read(page)).boss!;
  await page.mouse.move(boss.x - boss.radius * 0.74, boss.y);
  await page.mouse.down();
  await page.mouse.move(boss.x + boss.radius * 0.74, boss.y);
  await page.mouse.up();
}

test('the Rind King telegraphs a real 3D boss fight and the round returns to fruit waves', async ({ page }, info) => {
  test.setTimeout(35_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./?diagnostics&seed=7');
  await page.getByRole('button', { name: 'Arcade', exact: true }).click();
  await page.getByRole('button', { name: 'Play now' }).click();
  const health = page.getByRole('meter', { name: 'Rind King health' });
  await expect(health).toBeVisible({ timeout: 17_000 });
  await expect(health).toHaveAttribute('aria-valuenow', '3');
  await expect.poll(async () => (await read(page)).boss?.phase, { intervals: [24] }).toBe('shielded');
  await swipeBoss(page);
  await expect(page.getByText('SHIELDED', { exact: true })).toBeVisible();
  await expect(health).toHaveAttribute('aria-valuenow', '3');

  for (const remaining of [2, 1, 0]) {
    await expect.poll(async () => (await read(page)).boss?.phase, { intervals: [25, 35], timeout: 4000 }).toBe('open');
    if (remaining === 2) await page.screenshot({ path: info.outputPath('rind-king-open.png') });
    await swipeBoss(page);
    if (remaining > 0) await expect(health).toHaveAttribute('aria-valuenow', String(remaining));
  }
  await expect(page.getByText('Rind King sliced', { exact: true })).toBeVisible();
  await expect.poll(async () => (await read(page)).bossesBeaten).toBe(1);
  expect((await read(page)).score).toBeGreaterThanOrEqual(100);
  await expect(health).toBeHidden();
  await expect.poll(async () => (await read(page)).fragments).toBeGreaterThanOrEqual(2);
  await expect.poll(async () => (await read(page)).fruits.some((fruit) => fruit.kind !== 'thorn')).toBe(true);
  expect(errors).toEqual([]);
});
