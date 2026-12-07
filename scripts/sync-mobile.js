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
console.log('Copied web assets into ./www for Capacitor iOS/Android build.');
