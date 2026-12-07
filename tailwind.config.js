/** Tailwind static build config (replaces the runtime Play CDN). */
module.exports = {
  content: ['./src/01_head_and_ui.html', './src/02_wasm_and_audio.js', './src/03_textures_globe_mascots.js', './src/04_physics_and_fx.js', './src/05_openworld_signs_agents_items.js', './src/06_live_api_gameloop_bootstrap.js', './src/07_*.js'],
  theme: { extend: {} },
  corePlugins: { preflight: true },
  plugins: []
};
