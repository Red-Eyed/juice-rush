import { expect, test } from '@playwright/test';

type Trace = {
  backend: string; frames: number[]; latencies: number[];
  fruits: { id: number; kind: string; x: number; y: number }[];
};

function percentile(samples: number[], fraction: number) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(fraction * sorted.length) - 1];
}

for (const fallback of [false, true]) {
  test(`@perf mobile-sized play via ${fallback ? 'forced WebGL' : 'preferred backend'}`, async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'Run rendering comparisons on the same Chromium installation.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`./?diagnostics&seed=42${fallback ? '&renderer=webgl' : ''}`);
    if (!fallback) await page.screenshot({ path: info.outputPath('menu-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Arcade', exact: true }).click();
    await page.getByRole('button', { name: 'Play now' }).click();
    await expect(page.locator('.fruit-canvas')).toBeVisible({ timeout: 12000 });
    const trace = () => page.evaluate(() =>
      (window as unknown as { juiceRushDiagnostics: () => Trace }).juiceRushDiagnostics(),
    );
    const cut = new Set<number>();
    const deadline = Date.now() + 8500;
    while (Date.now() < deadline) {
      const { fruits } = await trace();
      const fruit = fruits.find(({ id, kind, y }) => !cut.has(id) && kind !== 'thorn' && y > 220 && y < 600);
      if (fruit) {
        await page.mouse.move(Math.max(4, fruit.x - 128), fruit.y);
        await page.mouse.down();
        await page.mouse.move(Math.min(386, fruit.x + 128), fruit.y);
        await page.mouse.up();
        cut.add(fruit.id);
      }
      await page.waitForTimeout(24);
    }
    const { backend, frames, latencies } = await trace();
    const warmFrames = frames.slice(80);
    const table = {
      backend,
      frameSamples: warmFrames.length,
      frameMedianMs: percentile(warmFrames, 0.5),
      frameP95Ms: percentile(warmFrames, 0.95),
      frameP99Ms: percentile(warmFrames, 0.99),
      frameWorstMs: Math.max(...warmFrames),
      framesOver25Ms: warmFrames.filter((value) => value > 25).length,
      wholeRunFramesOver25Ms: frames.filter((value) => value > 25).length,
      swipeSamples: latencies.length,
      swipeToRenderSubmissionMedianMs: percentile(latencies, 0.5),
      swipeToRenderSubmissionP95Ms: percentile(latencies, 0.95),
    };
    await info.attach('render-timing', { body: JSON.stringify(table, null, 2), contentType: 'application/json' });
    console.log(JSON.stringify(table));
    expect(warmFrames.length).toBeGreaterThan(50);
    expect(latencies.length).toBeGreaterThan(3);
    await page.screenshot({ path: info.outputPath('arena.png') });
  });
}
