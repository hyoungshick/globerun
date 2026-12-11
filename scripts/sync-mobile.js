const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const www = path.join(root, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'icons'), { recursive: true });

for (const f of ['index.html', 'manifest.json', 'sw.js', 'firebase-config.js', 'privacy.html']) {
  fs.copyFileSync(path.join(root, f), path.join(www, f));
}
for (const ic of fs.readdirSync(path.join(root, 'icons'))) {
  fs.copyFileSync(path.join(root, 'icons', ic), path.join(www, 'icons', ic));
}
// Runtime libraries, fonts and sound effects are separate files now (offline-ready app bundle).
for (const dir of ['vendor', 'assets']) {
  const src = path.join(root, dir);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(www, dir), { recursive: true });
}
// The app plays the Opus copies of the music (.ogg); the MP3 originals stay on the web build only
// for browsers without Opus. KEEP_MP3=1 keeps them (e.g. for an iOS build on older systems).
if (!process.env.KEEP_MP3) {
  const mus = path.join(www, 'assets', 'music');
  let dropped = 0;
  if (fs.existsSync(mus)) for (const f of fs.readdirSync(mus)) {
    if (/\.mp3$/i.test(f) && fs.existsSync(path.join(mus, f.replace(/\.mp3$/i, '.ogg')))) { fs.rmSync(path.join(mus, f)); dropped++; }
  }
  console.log(`Music: ${dropped} MP3 originals left out (Opus copies are used).`);
}
console.log('Copied web assets into ./www for Capacitor iOS/Android build.');
