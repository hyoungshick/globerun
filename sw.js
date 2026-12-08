const CACHE_NAME = 'globerun-hersoft-047ecdc730';
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./firebase-config.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/voice/arrive_busan-haeundae_0.mp3",
  "./assets/voice/arrive_cairo-giza_0.mp3",
  "./assets/voice/arrive_cape-town_0.mp3",
  "./assets/voice/arrive_dubai-downtown_0.mp3",
  "./assets/voice/arrive_london-westminster_0.mp3",
  "./assets/voice/arrive_nyc-manhattan_0.mp3",
  "./assets/voice/arrive_paris-eiffel_0.mp3",
  "./assets/voice/arrive_rio-copacabana_0.mp3",
  "./assets/voice/arrive_rome-colosseum_0.mp3",
  "./assets/voice/arrive_san-francisco-gg_0.mp3",
  "./assets/voice/arrive_seoul-gwanghwamun_0.mp3",
  "./assets/voice/arrive_shanghai-bund_0.mp3",
  "./assets/voice/arrive_singapore-marina_0.mp3",
  "./assets/voice/arrive_sydney-harbour_0.mp3",
  "./assets/voice/arrive_tokyo-minato_0.mp3",
  "./assets/voice/close_0.mp3",
  "./assets/voice/close_1.mp3",
  "./assets/voice/close_2.mp3",
  "./assets/voice/count1_0.mp3",
  "./assets/voice/count2_0.mp3",
  "./assets/voice/count3_0.mp3",
  "./assets/voice/countgo_0.mp3",
  "./assets/voice/cruise_0.mp3",
  "./assets/voice/cruise_1.mp3",
  "./assets/voice/flight_0.mp3",
  "./assets/voice/flight_1.mp3",
  "./assets/voice/heal_0.mp3",
  "./assets/voice/hurry_0.mp3",
  "./assets/voice/hurry_1.mp3",
  "./assets/voice/hurry_2.mp3",
  "./assets/voice/hurt_0.mp3",
  "./assets/voice/hurt_1.mp3",
  "./assets/voice/hurt_2.mp3",
  "./assets/voice/last_heart_0.mp3",
  "./assets/voice/last_heart_1.mp3",
  "./assets/voice/lose_far_0.mp3",
  "./assets/voice/lose_far_1.mp3",
  "./assets/voice/lose_mid_0.mp3",
  "./assets/voice/lose_mid_1.mp3",
  "./assets/voice/lose_near_0.mp3",
  "./assets/voice/lose_near_1.mp3",
  "./assets/voice/lose_near_2.mp3",
  "./assets/voice/lose_wreck_0.mp3",
  "./assets/voice/lose_wreck_1.mp3",
  "./assets/voice/losing_0.mp3",
  "./assets/voice/losing_1.mp3",
  "./assets/voice/losing_2.mp3",
  "./assets/voice/manifest.json",
  "./assets/voice/rampage_0.mp3",
  "./assets/voice/rampage_1.mp3",
  "./assets/voice/skill_0.mp3",
  "./assets/voice/skill_1.mp3",
  "./assets/voice/story_ed1_0.mp3",
  "./assets/voice/story_ed2_0.mp3",
  "./assets/voice/story_ed3_0.mp3",
  "./assets/voice/story_ed4_0.mp3",
  "./assets/voice/story_es1_0.mp3",
  "./assets/voice/story_es2_0.mp3",
  "./assets/voice/story_es3_0.mp3",
  "./assets/voice/story_es4_0.mp3",
  "./assets/voice/story_fn1_0.mp3",
  "./assets/voice/story_fn2_0.mp3",
  "./assets/voice/story_gp1_0.mp3",
  "./assets/voice/story_gp2_0.mp3",
  "./assets/voice/story_gp3_0.mp3",
  "./assets/voice/story_op1_0.mp3",
  "./assets/voice/story_op2_0.mp3",
  "./assets/voice/story_op3_0.mp3",
  "./assets/voice/story_op4_0.mp3",
  "./assets/voice/story_rg1_0.mp3",
  "./assets/voice/story_rg2_0.mp3",
  "./assets/voice/story_rg3_0.mp3",
  "./assets/voice/t10_0.mp3",
  "./assets/voice/t10_1.mp3",
  "./assets/voice/t15_0.mp3",
  "./assets/voice/t15_1.mp3",
  "./assets/voice/t30_0.mp3",
  "./assets/voice/t30_1.mp3",
  "./assets/voice/t5_0.mp3",
  "./assets/voice/time_bonus_0.mp3",
  "./assets/voice/time_bonus_1.mp3",
  "./assets/voice/title_0.mp3",
  "./assets/voice/tut_dash2_0.mp3",
  "./assets/voice/tut_dash_0.mp3",
  "./assets/voice/tut_done_0.mp3",
  "./assets/voice/tut_gas_0.mp3",
  "./assets/voice/tut_jump_0.mp3",
  "./assets/voice/tut_monster_0.mp3",
  "./assets/voice/tut_nice_0.mp3",
  "./assets/voice/tut_nice_1.mp3",
  "./assets/voice/tut_nice_2.mp3",
  "./assets/voice/tut_side_0.mp3",
  "./assets/voice/tut_skill2_0.mp3",
  "./assets/voice/tut_skill_0.mp3",
  "./assets/voice/tut_solo_0.mp3",
  "./assets/voice/tut_solo_1.mp3",
  "./assets/voice/tut_solo_2.mp3",
  "./assets/voice/tut_steer_0.mp3",
  "./assets/voice/tut_welcome_0.mp3",
  "./assets/voice/warning_0.mp3",
  "./assets/voice/warning_1.mp3",
  "./assets/voice/warning_2.mp3",
  "./assets/voice/win_clutch_0.mp3",
  "./assets/voice/win_clutch_1.mp3",
  "./assets/voice/win_clutch_2.mp3",
  "./assets/voice/win_hurt_0.mp3",
  "./assets/voice/win_hurt_1.mp3",
  "./assets/voice/win_perfect_0.mp3",
  "./assets/voice/win_perfect_1.mp3",
  "./assets/voice/win_solid_0.mp3",
  "./assets/voice/win_solid_1.mp3",
  "./assets/voice/win_solid_2.mp3"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  // Config and voice manifest: network first so edits show up on the next load.
  if (url.pathname.endsWith('/firebase-config.js') || url.pathname.endsWith('/manifest.json')) {
    event.respondWith(fetch(event.request).then((res) => {
      if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)); }
      return res;
    }).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
