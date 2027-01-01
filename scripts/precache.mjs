import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = new URL('../dist/', import.meta.url);
const { version: appVersion } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const revision = process.env.GITHUB_SHA?.slice(0, 7);
const releaseLabel = revision ? `${appVersion}+${revision}` : appVersion;
const index = new URL('index.html', directory);
const html = (await readFile(index, 'utf8'))
  .replace('name="juice-release" content="development"', `name="juice-release" content="${releaseLabel}"`)
  .replace('name="juice-updated" content=""', `name="juice-updated" content="${new Date().toISOString()}"`);
await writeFile(index, html);
const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => relative(fileURLToPath(directory), join(entry.parentPath, entry.name)).split("\\").join("/")).sort();
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(await readFile(new URL(file, directory)));
const version = hash.digest('hex').slice(0, 16);

await writeFile(new URL('sw.js', directory), `
const prefix = 'juice-rush:' + self.registration.scope + ':';
const release = prefix + '${version}';
const scoped = (path) => new URL(path, self.registration.scope).href;
const files = ${JSON.stringify(files)}.map(scoped);
const assets = new Set(files);
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(release).then((cache) => cache.addAll(files)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== release)
      .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  const navigation = request.mode === 'navigate';
  if (navigation && url.pathname !== new URL(self.registration.scope).pathname &&
      url.pathname !== new URL(scoped('index.html')).pathname) return;
  if (!navigation && !assets.has(url.href)) return;
  event.respondWith(caches.open(release).then(async (cache) =>
    (await cache.match(navigation ? scoped('index.html') : request)) ?? fetch(request)));
});
`);
console.log(`Precached ${files.length} static assets (${version})`);
