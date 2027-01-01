import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const directory = new URL('../dist/', import.meta.url);
const mount = '/juice-rush/';
const oldAsset = 'assets/legacy-arena.js';
const legacyHtml = `<!doctype html><meta name="juice-release" content="1.1.0+legacy"><title>Legacy Juice Rush</title>
<script>navigator.serviceWorker.register('./sw.js');</script>`;
const legacyWorker = `
  const scope = self.registration.scope;
  const cacheName = 'juice-rush:' + scope + ':legacy';
  const shell = new URL('index.html', scope).href;
  self.addEventListener('install', (event) => event.waitUntil(caches.open(cacheName)
    .then((cache) => cache.addAll([shell, new URL('${oldAsset}', scope).href]))));
  self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', (event) => {
    const navigation = event.request.mode === 'navigate';
    const path = new URL(event.request.url).pathname;
    if (navigation && path !== new URL(scope).pathname && path !== new URL(shell).pathname) return;
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(navigation ? shell : event.request)) ?? fetch(event.request)));
  });
`;
const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png',
};

async function activateUpdate(page: Page) {
  await page.evaluate(async () => {
    const workers = navigator.serviceWorker;
    const activated = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The new worker did not take control')), 10_000);
      workers.addEventListener('controllerchange', () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
    await Promise.all([activated, workers.getRegistration().then((registration) => registration!.update())]);
  });
}

test('upgrade an open legacy PWA, keep its lazy assets, and offer subsequent reloads', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Verifies service-worker replacement with browser offline emulation.');
  const [html, worker] = await Promise.all([
    readFile(new URL('index.html', directory), 'utf8'),
    readFile(new URL('sw.js', directory), 'utf8'),
  ]);
  const release = html.match(/name="juice-release" content="([^"]+)"/)![1];
  const revision = worker.match(/const release = prefix \+ '([^']+)';/)![1];
  const next = '1.99.0+fixture';
  let phase: 'legacy' | 'mismatch' | 'current' | 'next' = 'legacy';
  let mismatches = 0;
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url!, 'http://localhost');
      if (!url.pathname.startsWith(mount)) throw new Error('Outside app mount');
      const name = url.pathname.slice(mount.length) || 'index.html';
      let body: string | Buffer;
      if (name === 'sw.js') {
        body = phase === 'legacy' ? legacyWorker : phase === 'next'
          ? worker.replaceAll(revision, 'next-fixture').replaceAll(release, next) : worker;
      } else if (name === 'index.html') {
        if (phase === 'mismatch' && url.searchParams.has('release')) mismatches++;
        body = phase === 'legacy' || phase === 'mismatch' ? legacyHtml : phase === 'next'
          ? html.replaceAll(release, next) : html;
      } else if (phase === 'legacy' && name === oldAsset) {
        body = 'export const legacyAsset = true;';
      } else {
        if (!/^(?:(?:assets|licenses)\/)?[\w.-]+$/.test(name)) throw new Error('Outside assets');
        body = await readFile(new URL(name, directory));
      }
      response.writeHead(200, { 'Content-Type': mime[extname(name)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });

  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No HTTP test address');
    const url = `http://127.0.0.1:${address.port}${mount}`;
    await page.goto(url);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.evaluate(() => localStorage.setItem('juice-rush/profile-v1', JSON.stringify({
      settings: { sound: false, music: true, haptics: true, effects: true },
      best: { survival: 145, arcade: 0, zen: 0 },
    })));

    phase = 'mismatch';
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update().then(() => undefined));
    await expect.poll(() => mismatches).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const releases = await caches.keys();
      return !registration?.installing && !registration?.waiting && releases.length === 1 && releases[0].endsWith(':legacy');
    })).toBe(true);

    phase = 'current';
    const recovery = await context.newPage();
    await recovery.goto(new URL('update.html', url).href);
    await expect(recovery).toHaveURL(url);
    await expect(recovery.locator('#version-badge')).toHaveText(`v${release.split('+')[0]}`);
    await expect(page).toHaveTitle('Legacy Juice Rush');
    await context.setOffline(true);
    expect(await page.evaluate(async (asset) => (await fetch(asset)).text(), oldAsset)).toContain('legacyAsset');

    const updated = await context.newPage();
    await updated.goto(url);
    await expect(updated.locator('#version-badge')).toHaveText(`v${release.split('+')[0]}`);
    await expect(updated.locator('#overall-best')).toHaveText('145');
    await expect(updated.getByRole('button', { name: 'Unmute sound' })).toBeVisible();
    await expect(updated.locator('#update-notice')).toBeHidden();

    await context.setOffline(false);
    phase = 'next';
    await activateUpdate(updated);
    await expect(updated.getByRole('status')).toContainText('New version ready');
    await updated.getByRole('button', { name: 'Reload game' }).click();
    await expect(updated.locator('#version-badge')).toHaveText('v1.99.0');
    await expect(updated.locator('#overall-best')).toHaveText('145');
    await expect(updated.locator('#update-notice')).toBeHidden();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
