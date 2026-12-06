#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const parts = [
  '01_head_and_ui.html',
  '01b_gemini_audio_assets.js',
  '02_wasm_and_audio.js',
  '03_textures_globe_mascots.js',
  '04_physics_and_fx.js',
  '05_openworld_signs_agents_items.js',
  '06_live_api_gameloop_bootstrap.js'
];

let html = parts.map((p) => fs.readFileSync(path.join(srcDir, p), 'utf8')).join('');

html = html.replace(
  /<meta\s+name="viewport"[^>]*>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">'
);

const pwaHead = `
  <meta name="description" content="GlobeRun — 전 세계 17개 명소를 질주하며 거대 빌런 몬스터카를 추격·격파하는 3D 아케이드 레이싱 액션 (HERSOFT · Hyoungshick Kim)">
  <meta name="theme-color" content="#061428">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="GlobeRun">
  <meta name="mobile-web-app-capable" content="yes">
  <meta property="og:type" content="website">
  <meta property="og:title" content="GlobeRun — 3D World Monster Chase | HERSOFT">
  <meta property="og:description" content="서울·도쿄·파리·금문교·카이로·리우 등 17개 월드 스테이지에서 펼쳐지는 3D 몬스터 추격 레이싱!">
  <meta property="og:image" content="./icons/og-banner.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png">
  <link rel="apple-touch-icon" href="./icons/icon-192.png">
  <link rel="manifest" href="./manifest.json">
  <style id="mobileSafeAreaStyles">
    html, body { overscroll-behavior: none; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; touch-action: manipulation; }
    #drivingHud, #globeLobbyUI { padding-left: max(0.5rem, env(safe-area-inset-left)); padding-right: max(0.5rem, env(safe-area-inset-right)); padding-bottom: max(0.35rem, env(safe-area-inset-bottom)); }
  </style>
`;
html = html.replace('</head>', pwaHead + '\n</head>');

const swSnippet = `
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
`;
html = html.replace("window.addEventListener('load', bootstrap);", "window.addEventListener('load', bootstrap);\n" + swSnippet);

const outIndex = path.join(root, 'index.html');
fs.writeFileSync(outIndex, html, 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n;\n');
const tmpJs = path.join('/tmp', 'globerun_build_check.js');
fs.writeFileSync(tmpJs, inlineScripts, 'utf8');
execFileSync(process.execPath, ['--check', tmpJs], { stdio: 'inherit' });
fs.unlinkSync(tmpJs);
console.log('Built and verified index.html (' + html.length.toLocaleString() + ' chars).');
