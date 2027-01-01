import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

type Diagnostics = {
  backend?: string; musicPlaying?: boolean; score?: number; elapsed?: number; fragments?: number;
  frames: number[]; latencies: number[]; fruits: { id: number; kind: string; x: number; y: number }[];
};

const snapshot = (page: Page) => page.evaluate(() =>
  (window as unknown as { juiceRushDiagnostics: () => Diagnostics }).juiceRushDiagnostics(),
);

async function firstTarget(page: Page) {
  await expect.poll(async () => {
    const { elapsed, fruits } = await snapshot(page);
    return !!elapsed && elapsed > 1.14 && fruits.some((fruit) => fruit.id === 0 && fruit.y > 105);
  }, { intervals: [30, 45, 60], timeout: 4500 }).toBe(true);
  const { fruits } = await snapshot(page);
  return fruits.find((fruit) => fruit.id === 0)!;
}

test('menu, mode picker, About, settings, and portrait-to-landscape layout', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /^Juice Rush$/i })).toBeVisible();
  await page.getByRole('button', { name: 'Arcade', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Arcade', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Source repository' })).toHaveAttribute('href', 'https://github.com/Red-Eyed/juice-rush');
  await expect(page.locator('time')).toHaveAttribute('datetime', /T.*Z/);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const sound = page.getByRole('switch', { name: /Game audio/ });
  await sound.uncheck();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Unmute sound' })).toBeVisible();
  for (const viewport of [{ width: 280, height: 650 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    await expect(page.getByRole('button', { name: 'Play now' })).toBeVisible();
  }
});

test('a fast mouse swipe slices real fruit on the preferred backend', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./?diagnostics&seed=71');
  await page.getByRole('button', { name: 'Zen', exact: true }).click();
  await page.getByRole('button', { name: 'Play now' }).click();
  await expect(page.locator('.fruit-canvas')).toBeVisible({ timeout: 12000 });
  const supported = await page.evaluate(async () => {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return Boolean(await gpu?.requestAdapter());
  });
  const { backend } = await snapshot(page);
  expect(backend).toBe(supported ? 'WebGPU' : 'WebGL 2');
  await expect.poll(async () => (await snapshot(page)).musicPlaying).toBe(true);
  const target = await firstTarget(page);
  const width = await page.locator('#surface').evaluate((node) => node.clientWidth);
  await page.mouse.move(Math.max(3, target.x - 150), target.y);
  await page.mouse.down();
  await page.mouse.move(Math.min(width - 3, target.x + 150), target.y);
  await page.mouse.up();
  await expect(page.locator('#score')).toHaveText('10');
  await expect.poll(async () => (await snapshot(page)).fragments).toBe(2);
  await expect.poll(async () => (await snapshot(page)).latencies.length).toBe(1);
  await page.screenshot({ path: info.outputPath('sliced-fruit.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pausedTime = (await snapshot(page)).elapsed!;
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect((await snapshot(page)).musicPlaying).toBe(false);
  await expect.poll(async () => (await snapshot(page)).elapsed).toBe(pausedTime);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect.poll(async () => (await snapshot(page)).elapsed!).toBeGreaterThan(pausedTime + 0.05);
  await expect.poll(async () => (await snapshot(page)).musicPlaying).toBe(true);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.reload();
  await expect(page.locator('#overall-best')).toHaveText('10');
  expect(errors).toEqual([]);
});

test('touch swipes work with forced WebGL and a cold offline restart', async ({ browserName, page, context }) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium touch events via CDP and tests service worker control.');
  await page.setViewportSize({ width: 390, height: 844 });
  const client = await context.newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/juice-rush/')) external.push(request.url());
  });
  await page.goto('./?renderer=webgl&diagnostics&seed=71');
  await expect(page.getByText('Ready to play offline')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Arcade', exact: true }).click();
  await page.getByRole('button', { name: 'Play now' }).click();
  await expect(page.locator('.fruit-canvas')).toBeVisible({ timeout: 12000 });
  expect((await snapshot(page)).backend).toBe('WebGL 2');
  await expect.poll(async () => (await snapshot(page)).musicPlaying).toBe(true);
  const target = await firstTarget(page);
  const pointerLog: unknown[] = [];
  await page.exposeFunction('recordTestPointer', (entry: unknown) => { pointerLog.push(entry); });
  await page.evaluate(() => {
    const instrumented = window as unknown as { recordTestPointer: (entry: unknown) => void; juiceRushDiagnostics: () => Diagnostics };
    for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      document.addEventListener(name, (event) => {
        const pointer = event as PointerEvent;
        instrumented.recordTestPointer({
          type: name, x: pointer.clientX, y: pointer.clientY, target: (pointer.target as HTMLElement).id,
          fruit: instrumented.juiceRushDiagnostics().fruits[0],
        });
      }, true);
    }
  });
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 12, y: target.y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 371, y: target.y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('#score'), JSON.stringify({ target, pointerLog })).toHaveText('10');
  await expect(page.locator('#round-status')).toHaveAttribute('aria-label', /seconds left/);
  expect(external).toEqual([]);
});
