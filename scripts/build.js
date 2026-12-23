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
  '02b_sfx_bank.js',
  '02c_exhaust_fx.js',
  '03_textures_globe_mascots.js',
  '03h_hero_acting.js',
  '03l_landmark_models.js',
  '03m_city_kit.js',
  '04_physics_and_fx.js',
  '05_openworld_signs_agents_items.js',
  '05b_render_fx_and_feel.js',
  '05c_traffic_and_difficulty.js',
  '05d_boss_life.js',
  '05x_monster_face.js',
  '05y_impact_feel.js',
  '05e_player_systems.js',
  '05f_live_atmosphere_and_transit.js',
  '05g_flow_voice_tension.js',
  '05h_cloud_save.js',
  '05i_special_stages.js',
  '05j_static_batcher.js',
  '05u_instance_mirror.js',
  '05v_road_feel.js',
  '05k_first_run.js',
  '05l_parts.js',
  '05w_game_mode.js',
  '05m_story_data.js',
  '05n_story_player.js',
  '05o_grand_prix.js',
  '05p_monster_kit.js',
  '05q_final_duel.js',
  '05t_monster_signature.js',
  '05r_tour_story.js',
  '05s_city_events.js',
  '05zb_sea_run.js',
  '05zd_horizon.js',
  '05ze_city_life.js',
  '05zf_city_props.js',
  '05zg_creatures.js',
  '05zc_campaign.js',
  '05z_passport.js',
  '06_live_api_gameloop_bootstrap.js'
];

let html = parts.map((p) => fs.readFileSync(path.join(srcDir, p), 'utf8')).join('');

html = html.replace(
  /<meta\s+name="viewport"[^>]*>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">'
);

const pwaHead = `
  <meta name="description" content="GlobeRun: 실제 지도로 만든 세계 15개 도시에서 몬스터를 쫓아가 들이받는 3D 추격 레이싱 (HERSOFT)">
  <meta name="theme-color" content="#061428">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="GlobeRun">
  <meta name="mobile-web-app-capable" content="yes">
  <meta property="og:type" content="website">
  <meta property="og:title" content="GlobeRun: Monster Chase Racing | HERSOFT">
  <meta property="og:description" content="서울, 도쿄, 파리, 런던 등 세계 15개 도시에서 펼쳐지는 3D 몬스터 추격 레이싱!">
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
    if ('serviceWorker' in navigator && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
`;
html = html.replace("window.addEventListener('load', bootstrap);", "window.addEventListener('load', bootstrap);\n" + swSnippet);

// Static Tailwind build (replaces the runtime Play CDN). Skipped silently if devDeps are not installed;
// the committed vendor/tailwind.css is then used as-is.
const twBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss');
if (fs.existsSync(twBin)) {
  execFileSync(twBin, ['-c', 'tailwind.config.js', '-i', 'styles/tailwind.in.css', '-o', 'vendor/tailwind.css', '--minify'], { cwd: root, stdio: 'ignore' });
}

// Files the service worker keeps on the device, each with the hash of its contents. A new deploy then
// downloads only the files whose hash changed (it used to throw the whole cache away: 600 files, 24 MB).
const listFiles = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name).split(path.sep).join('/')]);
const fileHash = (f) => require('crypto').createHash('sha1').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 10);
const runtimeFiles = ['vendor', 'assets'].filter((d) => fs.existsSync(path.join(root, d))).flatMap(listFiles).filter((f) => !/\.md$/.test(f)).sort();
// CORE is fetched ahead so the game works offline. The rest (music, maps, landmarks, traffic and monster
// bodies) loads per stage and is kept when first fetched, so the first visit does not download all of it;
// the player's car and hero are needed everywhere and belong to CORE.
const isCore = (f) => !/^assets\/(osm|music|landmarks|vehicles)\//.test(f)
  && (!/^assets\/monsters\//.test(f) || /(player_car|hero|mount_[a-z]+)\.glb$/.test(f));
const hashes = (files) => JSON.stringify(Object.fromEntries(files.map((f) => [f, fileHash(f)])), null, 1);
const swPath = path.join(root, 'sw.js');
const swOut = fs.readFileSync(swPath, 'utf8')
  .replace(/const CORE = \{[^}]*\};/, () => 'const CORE = ' + hashes(['icons/icon-192.png', 'icons/icon-512.png'].concat(runtimeFiles.filter(isCore))) + ';')
  .replace(/const LATER = \{[^}]*\};/, () => 'const LATER = ' + hashes(runtimeFiles.filter((f) => !isCore(f))) + ';');
fs.writeFileSync(swPath, swOut, 'utf8');

const outIndex = path.join(root, 'index.html');
fs.writeFileSync(outIndex, html, 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n;\n');
const tmpJs = path.join('/tmp', 'globerun_build_check.js');
fs.writeFileSync(tmpJs, inlineScripts, 'utf8');
execFileSync(process.execPath, ['--check', tmpJs], { stdio: 'inherit' });
fs.unlinkSync(tmpJs);
console.log('Built and verified index.html (' + html.length.toLocaleString() + ' chars).');
