import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = new URL('../dist/', import.meta.url);
const { version: appVersion } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const revision = process.env.GITHUB_SHA?.slice(0, 7);
const releaseLabel = revision ? `${appVersion}+${revision}` : appVersion;
const publishedAt = new Date().toISOString();
const releaseMarker = `name="juice-release" content="${releaseLabel}"`;
const updatedMarker = `name="juice-updated" content="${publishedAt}"`;
for (const name of ['index.html', 'update.html']) {
  const page = new URL(name, directory);
  const html = (await readFile(page, 'utf8'))
    .replace('name="juice-release" content="development"', releaseMarker)
    .replace('name="juice-updated" content=""', updatedMarker);
  await writeFile(page, html);
}
const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(fileURLToPath(directory), join(entry.parentPath, entry.name)).split('\\').join('/'))
  .filter((name) => name !== 'sw.js' && name !== 'update.html' && !name.startsWith('assets/update-')).sort();
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(await readFile(new URL(file, directory)));
const version = hash.digest('hex').slice(0, 16);

await writeFile(new URL('sw.js', directory), `
const prefix = 'juice-rush:' + self.registration.scope + ':';
const release = prefix + '${version}';
const scoped = (path) => new URL(path, self.registration.scope).href;
const files = ${JSON.stringify(files)}.map(scoped);
const assets = new Set(files);
const entry = scoped('index.html');
const assetDirectory = scoped('assets/');
const markers = ${JSON.stringify([releaseMarker, updatedMarker])};

async function priorReleases() {
  return (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== release).reverse();
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // A CDN can briefly serve an old page even after the new worker is visible.
    const page = await fetch(scoped('index.html?release=${version}'), { cache: 'reload' });
    const html = await page.clone().text();
    if (!page.ok || !markers.every((marker) => html.includes(marker))) {
      throw new Error('The published page does not match this release.');
    }
    const cache = await caches.open(release);
    await cache.addAll(files.filter((url) => url !== entry));
    await cache.put(entry, page);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Existing pages may still request their old hashed renderer or soundtrack.
    const previous = await priorReleases();
    await Promise.all(previous.slice(2).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'juice-rush-release-date') event.ports[0]?.postMessage(${JSON.stringify(publishedAt)});
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  const navigation = request.mode === 'navigate';
  if (navigation && url.pathname !== new URL(self.registration.scope).pathname &&
      url.pathname !== new URL(entry).pathname) return;
  const versionedAsset = url.href.startsWith(assetDirectory);
  if (!navigation && !assets.has(url.href) && !versionedAsset) return;
  event.respondWith((async () => {
    const current = await caches.match(navigation ? entry : request, { cacheName: release });
    if (current) return current;
    if (!navigation && versionedAsset) {
      for (const key of await priorReleases()) {
        const previous = await caches.match(request, { cacheName: key });
        if (previous) return previous;
      }
    }
    return fetch(request);
  })());
});
`);
console.log(`Precached ${files.length} static assets (${version})`);
