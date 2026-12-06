const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const www = path.join(root, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'icons'), { recursive: true });

for (const f of ['index.html', 'manifest.json', 'sw.js']) {
  fs.copyFileSync(path.join(root, f), path.join(www, f));
}
for (const ic of fs.readdirSync(path.join(root, 'icons'))) {
  fs.copyFileSync(path.join(root, 'icons', ic), path.join(www, 'icons', ic));
}
console.log('Copied web assets into ./www for Capacitor iOS/Android build.');
