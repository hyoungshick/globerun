// node --test tools/qa/unit/offline.cjs
// The service worker (sw.js): a deploy downloads only what changed, and the game still starts offline.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const root = path.join(QA, '../..'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const SITE = 'https://site.test/globerun/';
const sha = (body) => crypto.createHash('sha1').update(body).digest('hex').slice(0, 10);

// One device: its caches live across versions; `net` is what the server hands out now.
function device() {
  const stores = new Map(), d = { net: {}, online: true, asked: [], stores };
  const strip = (u) => u.split('?')[0];
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name), url = (r) => new URL(typeof r === 'string' ? r : r.url, SITE).href;
    const cache = {
      keys: async () => [...m.keys()].map((u) => ({ url: u })),
      match: async (r, o) => { const u = url(r), k = o?.ignoreSearch ? [...m.keys()].find((x) => strip(x) === strip(u)) : u; return m.get(k)?.clone(); },
      put: async (r, res) => { m.set(url(r), res); d.onPut?.(m); }, delete: async (r) => m.delete(url(r)),
      add: async (r) => { const res = await d.fetch(r); if (!res.ok) throw new TypeError('add'); m.set(url(r), res); }
    };
    return cache;
  };
  d.fetch = async (r) => {
    const p = strip(typeof r === 'string' ? r : r.url).slice(SITE.length) || 'index.html';
    if (!d.online) throw new TypeError('offline');
    d.asked.push(p);
    return p in d.net ? new Response(d.net[p], { headers: { 'Content-Type': 'text/plain' } }) : new Response('', { status: 404 });
  };
  // A deploy: these files on the server, listed the way the build lists them.
  d.deploy = (core, later = {}) => {
    d.net = { 'index.html': 'page', 'manifest.json': '{}', 'firebase-config.js': '', ...core, ...later };
    const list = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, sha(v)])));
    const on = {}, self = { location: { href: SITE + 'sw.js' }, addEventListener: (n, f) => { on[n] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
    vm.runInNewContext(sw.replace(/const CORE = \{[^}]*\};/, 'const CORE = ' + list(core) + ';').replace(/const LATER = \{[^}]*\};/, 'const LATER = ' + list(later) + ';'),
      { self, caches: { open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k) }, fetch: d.fetch, crypto: crypto.webcrypto, URL, Response, Uint8Array, Array, Object, Promise, Set, Error, decodeURIComponent,
        Request: class { constructor(u, o) { this.url = u; Object.assign(this, o); } } });
    const wait = async (name) => { let p; on[name]({ waitUntil: (x) => { p = x; } }); await p; };
    d.install = () => wait('install'); d.activate = () => wait('activate');
    d.get = async (p, extra = {}) => {
      let res, late = []; const request = { url: SITE + p, method: 'GET', mode: 'no-cors', headers: new Headers(), ...extra };
      on.fetch({ request, respondWith: (x) => { res = x; }, waitUntil: (x) => late.push(x) });
      if (!res) return null;
      const out = await (await res).text(); await Promise.all(late); await new Promise((r) => setImmediate(r)); return out;
    };
    d.asked = [];
  };
  return d;
}

test('a deploy downloads only the files that changed', async () => {
  const d = device();
  d.deploy({ 'vendor/a.js': 'a1', 'assets/b.mp3': 'b1', 'assets/c.png': 'c1' });
  await d.install(); await d.activate();
  assert.equal(new Set(d.asked).size, d.asked.length, 'nothing is fetched twice, the page included');
  d.deploy({ 'vendor/a.js': 'a1', 'assets/b.mp3': 'b2', 'assets/d.png': 'd1' });
  await d.install();
  assert.deepEqual(d.asked.sort(), ['assets/b.mp3', 'assets/d.png']);
  await d.activate();
  const kept = [...d.stores.get('globerun-files-1').keys()].filter((u) => u.includes('?h=')).map((u) => u.slice(SITE.length).split('?')[0]).sort();
  assert.deepEqual(kept, ['assets/b.mp3', 'assets/d.png', 'vendor/a.js'], 'one version of each file, none the game dropped');
  d.asked = [];
  assert.equal(await d.get('assets/b.mp3'), 'b2');
  assert.deepEqual(d.asked, [], 'served from the device');
});

test('an update that is cut off goes on where it stopped', async () => {
  const d = device();
  d.deploy(Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['assets/f' + i, 'v' + i])));
  const all = d.net; d.net = { ...all }; delete d.net['assets/f15'];
  // Promise.all rejects on the first failed worker. Its siblings may still
  // be hashing assets. Observe actual cache commits, regardless of CPU load.
  const drained = new Promise(resolve => {
    d.onPut = cache => { if (cache.size === 19) resolve(); };
  });
  await assert.rejects(d.install());
  await drained;
  delete d.onPut;
  d.net = all; d.asked = [];
  await d.install();
  assert.deepEqual(d.asked.filter(p => p.startsWith('assets/')), ['assets/f15']);
  assert.ok(d.asked.includes('assets/f15') && d.asked.length < 12, 'asked again for ' + d.asked.length);
});

test('a stale copy from the server is never kept as the new version', async () => {
  const d = device();
  d.deploy({ 'assets/b.mp3': 'old' }); await d.install(); await d.activate();
  d.deploy({ 'assets/b.mp3': 'new' }); d.net['assets/b.mp3'] = 'old';   // a proxy that has not caught up
  await d.install(); await d.activate();
  d.net['assets/b.mp3'] = 'new';
  assert.equal(await d.get('assets/b.mp3'), 'new');
});

test('the game starts offline, with stage files kept once they were loaded', async () => {
  const d = device();
  d.deploy({ 'vendor/a.js': 'a1', 'assets/voice/manifest.json': '[]' }, { 'assets/osm/seoul.json': 'map', 'assets/osm/paris.json': 'map2' });
  await d.install(); await d.activate();
  assert.ok(!d.asked.some((p) => p.includes('osm')), 'stage files are not fetched ahead');
  assert.equal(await d.get('assets/osm/seoul.json'), 'map');
  d.online = false;
  assert.equal(await d.get('?utm=1', { mode: 'navigate' }), 'page');
  assert.equal(await d.get('vendor/a.js'), 'a1');
  assert.equal(await d.get('assets/voice/manifest.json'), '[]');
  assert.equal(await d.get('assets/osm/seoul.json'), 'map');
  await assert.rejects(d.get('assets/osm/paris.json'));
});

test('a new page is shown on the next load, and other requests pass through', async () => {
  const d = device();
  d.deploy({}); await d.install(); await d.activate();
  d.net['index.html'] = 'page 2';
  assert.equal(await d.get('', { mode: 'navigate' }), 'page 2');
  d.online = false;
  assert.equal(await d.get('index.html', { mode: 'navigate' }), 'page 2');
  assert.equal(await d.get('assets/music/x.ogg', { headers: new Headers({ range: 'bytes=0-' }) }), null);
  assert.equal(await d.get('unknown.txt'), null);
});

test('caches of earlier versions of the game go, those of other apps stay', async () => {
  const d = device();
  d.stores.set('globerun-hersoft-abc', new Map()); d.stores.set('sudam-1', new Map());
  d.deploy({ 'a': '1' }); await d.install(); await d.activate();
  assert.deepEqual([...d.stores.keys()].sort(), ['globerun-files-1', 'sudam-1']);
});

test('sw.js lists the runtime files as they are (run node scripts/build.js)', () => {
  const lists = ['CORE', 'LATER'].map((n) => JSON.parse(sw.match(new RegExp('const ' + n + ' = (\\{[^}]*\\});'))[1]));
  assert.ok(Object.keys(lists[0]).length > 300 && Object.keys(lists[1]).length > 50);
  for (const [file, hash] of lists.flatMap((l) => Object.entries(l))) {
    if (file === 'vendor/tailwind.css') continue;   // rebuilt by the build when tailwindcss is installed
    assert.equal(hash, sha(fs.readFileSync(path.join(root, file))), file);
  }
});
