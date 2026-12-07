#!/usr/bin/env node
// Bakes real OpenStreetMap roads and buildings for every GlobeRun city into
// assets/osm/<city-id>.json, so the game loads its maps from its own host instead
// of depending on busy public Overpass servers at play time.
// Data © OpenStreetMap contributors, ODbL 1.0.
//
// Usage: node tools/osm/bake_osm.mjs [city-id ...]
// Runs in the "Bake OSM maps" GitHub Actions workflow (the build sandbox has no OSM access).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const src = fs.readFileSync(path.join(root, 'src', '02_wasm_and_audio.js'), 'utf8');
const cities = [...src.matchAll(/id: '([a-z0-9-]+)',[^\n]*?lat: (-?[\d.]+), lon: (-?[\d.]+)/g)]
  .map((m) => ({ id: m[1], lat: +m[2], lon: +m[3] }));
const only = process.argv.slice(2);
const todo = only.length ? cities.filter((c) => only.includes(c.id)) : cities;
const outDir = path.join(root, 'assets', 'osm');
fs.mkdirSync(outDir, { recursive: true });

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const KEEP = ['highway', 'name', 'name:en', 'name:ko', 'bridge', 'surface', 'building', 'building:levels', 'height'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Same selection the game asks Overpass for at runtime (05_openworld_signs_agents_items.js).
function query(c) {
  return `[out:json][timeout:90];(way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified|pedestrian"](around:740,${c.lat},${c.lon});way["building"](around:580,${c.lat},${c.lon}););out body geom 650;`;
}

async function fetchCity(c) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const url = MIRRORS[attempt % MIRRORS.length];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 120000);
      const res = await fetch(url, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'GlobeRun-map-baker/1.0 (github.com/hyoungshick/globerun)' },
        body: 'data=' + encodeURIComponent(query(c))
      });
      clearTimeout(t);
      const txt = await res.text();
      let j = null;
      try { j = JSON.parse(txt); } catch (e) {}
      if (res.ok && j && Array.isArray(j.elements) && j.elements.length > 12) return j.elements;
      console.log(`  ${c.id}: ${new URL(url).host} -> ${res.status} ${j ? (j.remark || 'few elements') : 'not JSON'}`);
    } catch (e) {
      console.log(`  ${c.id}: ${new URL(url).host} -> ${e.name}`);
    }
    await sleep(4000 + attempt * 3000);
  }
  return null;
}

function compact(elements) {
  return elements.filter((el) => el.type === 'way' && Array.isArray(el.geometry)).map((el) => {
    const tags = {};
    KEEP.forEach((k) => { if (el.tags && el.tags[k] != null) tags[k] = el.tags[k]; });
    return { type: 'way', tags, geometry: el.geometry.map((g) => ({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) })) };
  });
}

let failed = 0;
for (const c of todo) {
  process.stdout.write(`${c.id} ... `);
  const els = await fetchCity(c);
  if (!els) { console.log('FAILED'); failed++; continue; }
  const data = { v: 1, id: c.id, lat: c.lat, lon: c.lon, baked: new Date().toISOString().slice(0, 10), license: 'Data © OpenStreetMap contributors, ODbL 1.0', elements: compact(els) };
  fs.writeFileSync(path.join(outDir, `${c.id}.json`), JSON.stringify(data));
  console.log(`${data.elements.length} ways`);
  await sleep(2500);
}
console.log(`done: ${todo.length - failed}/${todo.length}`);
process.exit(failed === todo.length ? 1 : 0);
