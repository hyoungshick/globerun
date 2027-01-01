    // =========================================================================
    // 9. GlobeRun v6 MASTER LOOP:
    //    - Villain Rampage Demo -> Hero Mount Signature Roar (`부르릉!`)
    //    - 3D Globe Lever Light + Translucent Halo Circle + Hover Tooltips
    //    - True Amphibious Hippo (Swims Freely Across Deep Rivers & Oceans!)
    //    - Mission Complete `뜨르륵!` + Slow-Mo Broadcast Highlight Replay!
    // =========================================================================
    const TIME_MODES = [
      { id: 'noon', icon: '☀️', label: '13:00', sunElev: 50, sunAzim: 36, sunCol: 0xfffef0, sunInt: 1.54, hemiSky: 0xe0f2fe, hemiGnd: 0x2f6f44, hemiInt: 0.94, fogCol: 0xdbeafe, skyTint: 0xffffff },
      { id: 'sunset', icon: '🌅', label: '18:00', sunElev: 18, sunAzim: 112, sunCol: 0xff9e5e, sunInt: 1.48, hemiSky: 0xeec4bc, hemiGnd: 0x4a3b42, hemiInt: 0.75, fogCol: 0xfed7aa, skyTint: 0xffb38a },
      { id: 'night', icon: '🌃', label: '22:00', sunElev: 34, sunAzim: -45, sunCol: 0x93c5fd, sunInt: 0.65, hemiSky: 0x38bdf8, hemiGnd: 0x0f172a, hemiInt: 0.55, fogCol: 0x0f172a, skyTint: 0x1e293b },
      { id: 'live_api', icon: '📡', label: 'LIVE', sunElev: 54, sunAzim: 42, sunCol: 0xfffef0, sunInt: 1.48, hemiSky: 0xe0f2fe, hemiGnd: 0x2f6f44, hemiInt: 0.90, fogCol: 0xdbeafe, skyTint: 0xffffff }
    ];

    const WEATHER_MODES = [
      { id: 'clear', icon: '🌤️' },
      { id: 'petals', icon: '🌸' },
      { id: 'rain', icon: '🌧️' },
      { id: 'snow', icon: '❄️' }
    ];

    const app = {
      mode: 'globe',
      paused: false,
      lang: 'ko',
      difficulty: 'normal',
      cityIndex: 0,
      activeCity: GLOBE_CITIES[0],
      phase: 'chase',
      mountId: 'car',
      camMode: 0,
      timeIdx: 0,
      weatherIdx: 0,
      liveSyncEnabled: true,
      liveLocalHour: 13.5,
      liveTempC: 18.0,
      liveUtcOffsetSec: 9 * 3600,
      globeRotY: -2.25,
      globeRotX: 0.42,
      targetGlobeRotY: -2.25,
      targetGlobeRotX: 0.42,
      draggingGlobe: false,
      dragMoved: false,
      lastPtrX: 0,
      lastPtrY: 0,
      bossIntroTimer: 0,
      bossIntroDuration: 4.35,
      bossIntroElapsed: 0,
      riderRevTriggered: false,
      readyVoiceTriggered: false,
      // Player Combat & Physics State
      px: 0, py: 0, pz: 0,
      heading: 0,
      speed: 0,
      hearts: 4.0,
      maxHearts: 4,
      invulnTimer: 0,
      hurtWinceTimer: 0,
      damageSlowTimer: 0,
      waterSubmergeOffset: 0,
      wasInWater: false,
      boostGauge: 42,
      boostRechargeDelay: 0,
      boostTimer: 0,
      superDashTimer: 0,
      hyperWarpTimer: 0,
      reflexSlowTimer: 0,
      reflexSlowCooldown: 0,
      navNextX: 0,
      navNextZ: 0,
      throttleHoldSec: 0,
      clearedRegions: {},
      cityStars: {},
      damageTaken: 0,
      lockedNextCityId: null,
      isDrifting: false,
      respawnTimer: 0,
      stageMaxSec: CHALLENGE_PROFILE.stageSec,
      timeLeft: CHALLENGE_PROFILE.stageSec,
      lastUrgentSec: -1,
      lastRunWon: false,
      pendingWinPoster: null,
      elapsedSec: 0,
      telemetry: { avgSpeedRatio: 0.88, cleanHits: 0, crashesTaken: 0, boostsUsed: 0 },
      records: {},
      keys: { up: false, down: false, left: false, right: false, space: false },
      touch: { up: false, down: false, left: false, right: false, boost: false, action: false }
    };

    try {
      const lk = localStorage.getItem('globerun_locked_next_v8');
      if (lk) app.lockedNextCityId = lk;
      const savedLang = localStorage.getItem('globerun_lang_v6');
      if (savedLang === 'en' || savedLang === 'ko') app.lang = savedLang;
    } catch (e) {}

    mergeProgressMaps(app.records, app.clearedRegions, app.cityStars, readStoredProgress());

    // Pin this tab's tour ID. A newer tour in a second tab must not re-label this tab's old progress.
    CloudSave.newGameAt = CloudSave._localNewGame();

    // Core progress has one typed merge boundary for boot, local refresh and cloud.
    // A damaged optional field cannot discard healthy sibling maps or become a win,
    // a personal best, or a spendable star through JavaScript coercion.
    function mergeProgressMaps(records, cleared, stars, incoming) {
      ProgressMaps.records(records, incoming.records);
      ProgressMaps.cleared(cleared, incoming.cleared);
      ProgressMaps.stars(stars, incoming.stars);
    }

    function readStoredProgress() {
      const K = ProgressMaps.KEYS;
      return { records: SaveStore.local(K.records), cleared: SaveStore.local(K.cleared), stars: SaveStore.local(K.stars) };
    }

    // Local saves merge into the game. Cloud transactions pass copies so retries
    // can include another tab's wins without modifying a race in progress.
    function mergeStoredProgress(records, cleared, stars) {
      // SaveStore admits lifetime records independently and only admits wins
      // and stars from this tour's identified cache.
      mergeProgressMaps(records, cleared, stars, readStoredProgress());
    }

    // Reconcile saved same-tour progress before decisions that depend on other
    // tabs' wins. Never import a new tour into a run pinned to the old one.
    function refreshStoredTourProgress() {
      if (CloudSave.staleTab()) return false;
      if (!app.cityStars) app.cityStars = {};
      mergeStoredProgress(app.records, app.clearedRegions, app.cityStars);
      SpecialStages.state = SpecialStages.snapshot();
      SpecialStages.reconcileFinal(app.clearedRegions);
      return true;
    }

    function savePbRecords(fromCloud) {
      if (!fromCloud && typeof CloudSave !== 'undefined') CloudSave.markDirty();
      try {
        if (!app.cityStars) app.cityStars = {};
        mergeStoredProgress(app.records, app.clearedRegions, app.cityStars);
        SaveStore.write(ProgressMaps.KEYS.records, app.records);
        // A tab still racing the previous tour must not repopulate the new tab's city cache.
        if (CloudSave.staleTab()) return;
        SaveStore.write(ProgressMaps.KEYS.cleared, app.clearedRegions);
        SaveStore.write(ProgressMaps.KEYS.stars, app.cityStars || {});
        if (app.lockedNextCityId) SaveStore.write('globerun_locked_next_v8', app.lockedNextCityId);
      } catch (e) {}
    }

    // New game: clears the tour (cities, stars, parts, bonus stages, story) but keeps best times,
    // training best, settings and the controls already learned. Also used after the ending.
    // The time stamp travels with the cloud save so an older cloud copy cannot bring the old tour back.
    // The tour a save belongs to (its NEW GAME time). A run remembers the tour it started in; if
    // another device starts a new tour meanwhile, that run counts for nothing (BUG-20).
    function currentTourId() {
      return typeof CloudSave !== 'undefined' ? (CloudSave.newGameAt ?? CloudSave._localNewGame()) : 0;
    }
    function staleRun() {
      return app.runTour != null && (app.runTour !== currentTourId() || CloudSave._localNewGame() > app.runTour);
    }
    const RUN_MODES = ['mountPick', 'diving', 'bossIntro', 'driving', 'gpIntro', 'gpPodium', 'duelStandoff', 'finalTakedownCam', 'highlightReplay', 'bridgeFallCam', 'timeUp', 'respawning', 'stageClear'];
    function abandonStaleRun() {
      // A cloud merge can invalidate the world before its deferred cleanup.
      // Report whether this scene belongs to the old tour, even if a build
      // still has to finish before the old world can safely be removed.
      // An ending belongs to the session that started it (Ending); a stale one goes back as a whole.
      if (typeof Ending !== 'undefined' && Ending.stale()) { Ending.abandon(); return true; }
      if (app.mode !== 'flightTransit' && !RUN_MODES.includes(app.mode) && !BonusRunner.active) return false;
      if (!staleRun()) return false;
      if (!app.cityLoading) {
        if (app.mode === 'flightTransit') StageTransit.requestAbort('globe');
        else returnFromOldTour();
      }
      return true;
    }
    function returnFromOldTour() {
      app.finalJustWon = false; app.pendingWinPoster = null; app.justCompletedAllRegions = false;
      const sfm = document.getElementById('stageFinishModal'); if (sfm) sfm.classList.add('hidden');
      returnToEarthGlobe();
      TourScope.later(() => CloudSave._toast(app.lang === 'en'
        ? '🌏 A new world tour was started on another device. This run was not counted.'
        : '🌏 다른 기기에서 새 세계 일주를 시작해서 이번 판은 기록되지 않았어요.'), 600, 'page');
    }

    // ---------------------------------------------------------------------------------------
    // RUN LIFECYCLE. What lives for one run is released here, at every run boundary
    // (TourScope.newRun: dive, retry, flight to the next city, back to the globe) and at every
    // new tour (TourScope.newTour). One-tour state is reset in resetProgressForNewGame below.
    // Every module with reset/stop/cancel/cleanup/abort/clear/hide methods must be classified:
    // here, in resetProgressForNewGame, or as releasing itself (with the reason) in the audit
    // test in tools/qa/save_and_controls.cjs, which fails for an unclassified module.
    // ---------------------------------------------------------------------------------------
    const RUN_RELEASES = [
      ['DrivingInput', () => DrivingInput.reset()],
      ['WallUnstick', () => WallUnstick.reset()],
      ['StageWarm', () => StageWarm.reset()],
      // A run boundary ends the ending session. A new tour leaves it to go stale, so abandonStaleRun
      // sends the old ending back to the globe as a whole.
      ['Ending', (all) => { if (!all) Ending.release(); }],
      ['Story', () => Story.cancel()],
      ['CenterStage', () => CenterStage.reset()],
      ['ThawCine', () => ThawCine.cancel()],
      ['EndingTour', () => EndingTour.cancel()],
      ['JourneyRecap', () => JourneyRecap.cancel()],
      ['HQVoice', (all) => { if (all || HQVoice._scope !== 'tour') HQVoice.stop(); }],
      ['SoundStudio', (all) => SoundStudio.stopRunVoice(all)],
      ['SfxBank', () => SfxBank.cancel()],
      ['FirstRun', () => FirstRun.reset()],
      ['CoachTutorial', () => CoachTutorial.reset()],
      ['ChaseBrief', () => ChaseBrief.reset()],
      ['ItemRoulette', () => ItemRoulette.reset()],
      ['GrandPrix', () => GrandPrix._stopFlyVoice()],
      ['BonusRunner', () => BonusRunner.abort()],
      ['TimeUpFX', () => TimeUpFX.cancel()],
      ['RamCombo', () => RamCombo.reset()],
      ['MountSkills', () => MountSkills.reset && MountSkills.reset()],
      ['ChaseCallouts', () => ChaseCallouts.reset()],
      ['WaterAlert', () => WaterAlert.reset()],
      ['WaterSplashFX', () => WaterSplashFX.clear()],
      ['ScreenFlash', () => ScreenFlash.clear()],
      ['WaterRescue', () => WaterRescue.reset()],
      ['CityEvents', () => CityEvents.reset()],
      ['CityLife', () => CityLife.reset()],
      ['SkyShow', () => SkyShow.reset()],
      ['StreetProps', () => StreetProps.reset()],
      ['PedDodge', () => PedDodge.reset()],
      ['RideDamage', () => RideDamage.mend(1)],
      ['FinalDuel', () => FinalDuel.cleanup && FinalDuel.cleanup()],
      ['Celebration', () => Celebration.stop()]
    ];
    RUN_RELEASES.forEach(([name, release]) => TourScope.onRunReset((all) => {
      // A module missing from this build (or from a test harness) is skipped; any other error is reported.
      try { release(all); } catch (e) { if (!(e instanceof ReferenceError && String(e.message).includes(name))) console.warn('[RunLifecycle] ' + name, e); }
    }));

    function resetProgressForNewGame(remoteTourId) {
      // A local reset must advance even when the clock moved backwards. When
      // adopting a cloud reset use its exact ID without publishing a transient one.
      const now = remoteTourId ?? Math.max(Date.now(), Number(currentTourId()) + 1, CloudSave._localNewGame() + 1);
      if (SaveStore.beginTour(now, { [GameMode.KEY]: GameMode.snapshot() })) {
        const clears = SaveStore.peek('globerun_clears');   // undefined: unreadable, so the count is left as it is
        if (clears !== undefined) SaveStore.write('globerun_clears', (parseInt(clears || '0', 10) || 0) + (SpecialStages.state.finalBeaten ? 1 : 0));
      }
      app.clearedRegions = {}; app.cityStars = {}; app.lockedNextCityId = null;
      SpecialStages.state = { done: {}, finalBeaten: false, perks: { hearts: 0, power: 0 } };
      Parts.state = Parts._none();
      CloudSave.newGameAt = now;
      // START can still be waiting for a choice or the opening cinematic before a run exists.
      GameMode.dismissPicker();
      if (typeof FreezeCine !== 'undefined') FreezeCine.cancel();
      GameMode.newGame();
      // Cloud adoption resets the tour in place rather than reloading the page: void every
      // timer and callback of the old tour and clear its one-tour state (TourScope.onReset).
      TourScope.newTour();
      Journey.reset(); TourStory.reset(); WinClips.clear(); Story.reset();
      const resume = document.getElementById('endingResume');
      if (resume) resume.classList.add('hidden');
      if (typeof EndingResume !== 'undefined') EndingResume.asked = false;
      savePbRecords();
    }

    // Stars that paid for parts in a tour started with the old New Tour+ (removed: every tour now starts
    // from nothing). A save still in such a tour keeps them until it ends.
    const CARRY_KEY = 'carry-tour';

    // Camera clearance against buildings (the same footprints the car collides with).
    const CameraClear = {
      R: 0.6, STEPS: 12, MIN: 0.22,
      inside(x, y, z) { return PhysicsArena.wallAt(x, z, this.R, y); },
      // Share of the way from the pivot to the wanted spot that is clear of buildings (1: all of it).
      reach(px, py, pz, cx, cy, cz) {
        // Longer escape/duel views must not step over a thin wall. The usual
        // framing minimum is only allowed if it is within the sampled clear span.
        const steps = Math.max(this.STEPS, Math.ceil(Math.hypot(cx - px, cy - py, cz - pz) / this.R));
        for (let i = 1; i <= steps; i++) {
          const f = i / steps;
          if (this.inside(px + (cx - px) * f, py + (cy - py) * f, pz + (cz - pz) * f)) {
            const lastClear = (i - 1) / steps;
            return Math.min(lastClear, Math.max(this.MIN, lastClear - 0.03));
          }
        }
        return 1;
      }
    };

    // The top speed the mount runs at right now: warp, super dash, dash, or the cruising speed
    // (clearly below a dash, so a dash feels like a different gear).
    function topKmh(mount) {
      if (app.hyperWarpTimer > 0) return mount.warpKmh || 348;
      if (app.superDashTimer > 0) return mount.superBoostKmh;
      return app.boostTimer > 0 ? mount.boostKmh : mount.maxKmh * CRUISE_SPEED_MULT;
    }
    const FIRST_GIFT_KEY = 'gift-first';
    // The stage number that sets the difficulty. A city that is already conquered is replayed at
    // the level of the last conquest, not of the next new city.
    function stageStepFor(city) {
      const n = countClearedWorldRegions();
      return (city && app.clearedRegions[city.id] && !city.isBonus && !city.isFinal && !city.isTutorial) ? Math.max(0, n - 1) : n;
    }

    function countClearedWorldRegions() {
      return GLOBE_CITIES.filter((c) => Boolean(app.clearedRegions[c.id])).length;
    }

    // The lobby always lets the player pick a region; after each win the next city is
    // still chosen at random for the automatic flight (ensureLockedRandomRegion).
    function isRandomTourLocked() {
      return false;
    }

    function pickRandomNextRegionObject(excludeCityId) {
      let pool = GLOBE_CITIES.filter((c) => !app.clearedRegions[c.id] && c.id !== excludeCityId);
      if (pool.length === 0) pool = GLOBE_CITIES.filter((c) => !app.clearedRegions[c.id]);
      if (pool.length === 0) pool = GLOBE_CITIES.filter((c) => c.id !== excludeCityId);
      if (pool.length === 0) pool = GLOBE_CITIES.slice();
      return pool[Math.floor(Math.random() * pool.length)];
    }

    function ensureLockedRandomRegion() {
      let found = app.lockedNextCityId ? GLOBE_CITIES.find((c) => c.id === app.lockedNextCityId) : null;
      if (!found || (app.clearedRegions[found.id] && countClearedWorldRegions() < GLOBE_CITIES.length)) {
        found = pickRandomNextRegionObject(app.activeCity ? app.activeCity.id : null);
        app.lockedNextCityId = found.id;
        savePbRecords();
      }
      return found;
    }

    function syncRandomTourLockUI() {
      const locked = isRandomTourLocked();
      const pickerWrap = document.getElementById('cityPickerBarWrap');
      const lockBanner = document.getElementById('randomTourLockedBanner');
      const lockText = document.getElementById('randomTourLockedText');
      if (pickerWrap) pickerWrap.classList.toggle('hidden', locked);
      if (lockBanner) lockBanner.classList.toggle('hidden', !locked);
      if (locked && lockText) {
        const d = I18N[app.lang] || I18N.ko;
        const targetC = SpecialStages.mandatory() || ensureLockedRandomRegion();
        lockText.textContent = `${d.randomLockedPrefix} ${targetC.flag} ${getCityDisplayName(targetC)}`;
      }
    }

    function syncWorldTourProgressUI() {
      const cnt = countClearedWorldRegions();
      const el = document.getElementById('worldTourCountText');
      if (el) el.textContent = `${cnt} / ${GLOBE_CITIES.length}`;
      if (typeof StarShop !== 'undefined') StarShop.syncButton();
      if (typeof refreshGlobePins === 'function') refreshGlobePins();
      const btn = document.getElementById('worldTourProgressBtn');
      if (btn) {
        btn.classList.toggle('warp-pill-glow', cnt >= GLOBE_CITIES.length);
      }
      syncRandomTourLockUI();
    }

    // Best times are kept per city, mount and difficulty. Normal keeps the old two-part key, so
    // records from before difficulties existed stay where they were.
    function currentStageKey() {
      const md = (typeof GameMode !== 'undefined' && GameMode.MODES[GameMode.state.id]) ? GameMode.state.id : 'normal';
      return `${app.activeCity.id}__${app.mountId}` + (md === 'normal' ? '' : `__${md}`);
    }

    function fmtSec(sec) {
      if (sec === null || sec === undefined || !isFinite(sec)) return '--:--.--';
      const m = Math.floor(sec / 60);
      const s = sec - m * 60;
      return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
    }

    function getCityDisplayName(city) {
      if (!city) return '';
      if (app.lang === 'en') return city.nameEn || city.name;
      return city.name.split('·')[0];
    }

    // City name only (no landmark), for the compact city chips.
    function getCityShortName(city) {
      if (!city) return '';
      if (app.lang === 'en') {
        const full = { 'nyc-manhattan': 'New York', 'san-francisco-gg': 'San Francisco', 'cape-town': 'Cape Town', 'rio-copacabana': 'Rio' }[city.id];
        return full || String(city.nameEn || city.name).split(' ')[0];
      }
      return String(city.name).split(/[ ·]/)[0];
    }

    function getBossDisplayName(spec) {
      if (!spec) return '';
      return app.lang === 'en' ? (spec.nameEn || spec.name) : spec.name;
    }

    // =========================================================================
    // 9A. BILINGUAL `KO / EN` LIVE UPDATER & HUD ICON LABEL SYNC
    // =========================================================================
    function syncHudActionPills() {
      const d = I18N[app.lang] || I18N.ko;
      const camLbl = document.getElementById('hudCamLabel');
      if (camLbl) camLbl.textContent = app.camMode === 0 ? d.cam3d : d.cam1st;
      const sndLbl = document.getElementById('hudSoundLabel');
      const isSoundActive = !SoundStudio.muted && (SoundStudio.bgmOn || SoundStudio.sfxOn);
      if (sndLbl) sndLbl.textContent = isSoundActive ? d.soundOn : d.soundOff;
      const mIcon = document.getElementById('muteIconSpan');
      if (mIcon) mIcon.textContent = isSoundActive ? '🔊' : '🔇';
    }

    function applyLanguageUI() {
      if (typeof CloudSave !== 'undefined') CloudSave._ui();
      const tl = document.getElementById('lobbyTrainingLabel');
      if (tl) tl.textContent = app.lang === 'en' ? 'TRAINING' : '기술 트레이닝';
      if (typeof GameMode !== 'undefined') GameMode.syncUI();
      if (typeof syncMountSkillInfo === 'function') syncMountSkillInfo();
      const d = I18N[app.lang] || I18N.ko;
      document.documentElement.lang = app.lang;

      document.getElementById('langBtnKo').classList.toggle('active', app.lang === 'ko');
      document.getElementById('langBtnEn').classList.toggle('active', app.lang === 'en');
      document.getElementById('optLangToggleBtn').textContent = app.lang === 'ko' ? '한국어' : 'ENGLISH';

      document.getElementById('uiBrandBadge').textContent = d.brandSub;
      document.getElementById('uiBossCardRibbon').textContent = d.bossRibbon;
      document.getElementById('uiBestLabel').textContent = d.best;
      document.getElementById('uiPlayBtnText').textContent = 'START';
      syncWorldTourProgressUI();

      Object.keys(d.mounts).forEach((mKey) => {
        const el = document.getElementById(`mName-${mKey}`);
        if (el) el.textContent = d.mounts[mKey];
      });

      // Static labels carry both languages in data-ko / data-en.
      document.querySelectorAll('[data-ko][data-en]').forEach((el) => { el.textContent = app.lang === 'en' ? el.dataset.en : el.dataset.ko; });
      document.getElementById('optTitleRibbon').textContent = d.options;
      document.getElementById('optResumeBtn').textContent = d.resume;
      document.getElementById('optRestartBtn').textContent = d.restart;
      document.getElementById('optExitBtn').textContent = d.exit;
      const optQuit = document.getElementById('optQuitBtn');
      if (optQuit) optQuit.textContent = app.lang === 'en' ? '🚪 QUIT GAME' : '🚪 게임 종료';
      const optNew = document.getElementById('optNewGameBtn');
      if (optNew) optNew.textContent = app.lang === 'en' ? '🔄 NEW GAME' : '🔄 처음부터 다시';

      syncHudActionPills();
      renderCityChips();
      if (app.activeCity) {
        document.getElementById('selectedCityTitle').textContent = `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`;
        const bSpec = getEffectiveBossSpec(app.activeCity);
        document.getElementById('lobbyBossName').textContent = getBossDisplayName(bSpec);
        document.getElementById('hudDestNameText').textContent = `💀 ${getBossDisplayName(bSpec)}`;
      }
      refreshLobbyBestLabel();
    }

    function setLanguage(langCode) {
      if (langCode !== 'ko' && langCode !== 'en') return;
      app.lang = langCode;
      SaveStore.write('globerun_lang_v6', langCode);
      SoundStudio.playUiTick();
      applyLanguageUI();
      if (app.activeCity) SoundStudio.setCityBgmProfile(app.activeCity);
    }

    function updateBossCardStats(city) {
      const bSpec = getEffectiveBossSpec(city);
      document.getElementById('lobbyBossSpdBar').style.width = `${bSpec.spdPct || 90}%`;
      document.getElementById('lobbyBossArmBar').style.width = `${bSpec.armPct || 86}%`;
      let tr = document.getElementById('lobbyBossTrait');
      if (!tr) {
        const nm = document.getElementById('lobbyBossName');
        if (nm) { tr = document.createElement('div'); tr.id = 'lobbyBossTrait'; tr.className = 'text-[10px] font-black text-amber-300 leading-tight mt-0.5'; nm.insertAdjacentElement('afterend', tr); }
      }
      if (tr) tr.textContent = `⚠️ ${MonsterKit.introLine(bSpec) ? MonsterKit.introLine(bSpec) + ' · ' : ''}${BossLife.trait(bSpec)}`;
    }

    // Trophy: list of every city with conquered ones first, their best clear time, and a progress bar.
    function openConquestModal() {
      const m = document.getElementById('conquestModal');
      if (!m) return;
      const en = app.lang === 'en';
      const total = GLOBE_CITIES.length, done = countClearedWorldRegions();
      m.querySelector('[data-cq-title]').textContent = en ? '🏆 Conquered cities' : '🏆 정복한 도시';
      m.querySelector('[data-cq-count]').textContent = `${done} / ${total}`;
      m.querySelector('[data-cq-bar]').style.width = `${(done / total * 100).toFixed(1)}%`;
      m.querySelector('[data-cq-close]').textContent = en ? 'Close' : '닫기';
      m.querySelector('[data-cq-rule]').textContent = en ? '★ clear in time · ★★ lose under half your hearts · ★★★ perfect, no heart lost' : '★ 시간 안에 격파 · ★★ 하트를 절반보다 적게 잃기 · ★★★ 퍼펙트, 하트 하나도 안 잃기';
      const list = GLOBE_CITIES.slice().sort((a, b) => (app.clearedRegions[b.id] ? 1 : 0) - (app.clearedRegions[a.id] ? 1 : 0));
      m.querySelector('[data-cq-list]').innerHTML = list.map((c) => {
        const ok = !!app.clearedRegions[c.id];
        const best = Object.keys(app.records || {}).filter((k) => k.indexOf(c.id) === 0).map((k) => app.records[k]).filter((v) => isFinite(v) && v > 0);
        const sc = Math.max(1, (app.cityStars || {})[c.id] || 1);
        const st = ok ? `<span class="cq-stars">${starText(sc)}</span>${best.length ? ' ' + fmtSec(Math.min.apply(null, best)) : ''}` : (en ? 'not yet' : '미정복');
        return `<div class="cq-item ${ok ? 'done' : ''}"><span>${c.flag}</span><span>${getCityDisplayName(c)}</span><span class="cq-st">${st}</span></div>`;
      }).join('');
      if (done >= total && SpecialStages.state.finalBeaten) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'cq-close'; btn.textContent = en ? '🎬 Ending credits' : '🎬 엔딩 크레딧';
        btn.addEventListener('click', Gate.onInput(() => { m.classList.add('hidden'); openGrandEndingCreditsModal(); }));
        m.querySelector('[data-cq-list]').appendChild(btn);
      }
      m.classList.remove('hidden');
    }

    function renderCityChips() {
      const chipsRow = document.getElementById('cityChipsRow');
      if (!chipsRow) return;
      const finalChip = countClearedWorldRegions() >= GLOBE_CITIES.length
        ? `<button type="button" data-city-id="${FINAL_CITY.id}" class="city-chip chip-final ${app.activeCity && app.activeCity.id === FINAL_CITY.id ? 'active' : ''} rounded-xl px-2.5 py-1 text-xs font-black shrink-0">${FINAL_CITY.flag} ${getCityShortName(FINAL_CITY)}${SpecialStages.state.finalBeaten ? ' ✓' : ''}</button>` : '';
      chipsRow.innerHTML = finalChip + GLOBE_CITIES.map((c) => {
        const locked = false, again = !!app.clearedRegions[c.id];
        const clearedMark = app.clearedRegions[c.id] ? ' ' + starText(Math.max(1, (app.cityStars || {})[c.id] || 1)) : '';
        return `
        <button type="button" data-city-id="${c.id}"
                data-tip-ko="${c.flag} ${c.name}${again ? ' (정복 완료, 다시 도전해 별을 올릴 수 있어요)' : ' 눌러서 선택'}"
                data-tip-en="${c.flag} ${c.nameEn || c.name}${again ? ' (Conquered: play again for more stars)' : ' Click to select'}"
                class="city-chip ${locked ? 'chip-locked' : ''} ${app.activeCity && app.activeCity.id === c.id ? 'active' : ''} rounded-xl px-2.5 py-1 text-xs font-black shrink-0">
          ${c.flag} ${getCityShortName(c)}${clearedMark}
        </button>`;
      }).join('');
      chipsRow.querySelectorAll('.city-chip').forEach((btn) => {
        btn.addEventListener('click', Gate.onInput(() => {
          const c = btn.dataset.cityId === FINAL_CITY.id ? FINAL_CITY : GLOBE_CITIES.find((x) => x.id === btn.dataset.cityId);
          if (c) focusGlobeOnCity(c, true);
        }));
      });
    }

    function renderTopRightHearts() {
      const rack = document.getElementById('topRightHeartsRack');
      if (!rack) return;
      let html = '';
      for (let i = 0; i < app.maxHearts; i++) {
        const rem = app.hearts - i;
        if (rem >= 0.95) {
          html += `<svg viewBox="0 0 32 32" class="w-5 h-5 sm:w-6 sm:h-6 drop-shadow-[0_2px_0_#7f1d1d]">
            <path d="M16 28.5C16 28.5 3.2 20.2 3.2 11.2C3.2 6.6 6.8 3.2 11 3.2C13.6 3.2 15.2 4.6 16 6.3C16.8 4.6 18.4 3.2 21 3.2C25.2 3.2 28.8 6.6 28.8 11.2C28.8 20.2 16 28.5 16 28.5Z" fill="#ef233c" stroke="#591212" stroke-width="2.2"/>
            <ellipse cx="10.2" cy="9.2" rx="2.9" ry="1.8" transform="rotate(-25 10.2 9.2)" fill="rgba(255,255,255,0.82)"/>
          </svg>`;
        } else if (rem >= 0.20) {
          html += `<svg viewBox="0 0 32 32" class="w-5 h-5 sm:w-6 sm:h-6 drop-shadow-[0_2px_0_#0b1235]">
            <defs><clipPath id="halfClip${i}"><rect x="0" y="0" width="16" height="32"/></clipPath></defs>
            <path d="M16 28.5C16 28.5 3.2 20.2 3.2 11.2C3.2 6.6 6.8 3.2 11 3.2C13.6 3.2 15.2 4.6 16 6.3C16.8 4.6 18.4 3.2 21 3.2C25.2 3.2 28.8 6.6 28.8 11.2C28.8 20.2 16 28.5 16 28.5Z" fill="#4b250d" stroke="#854d0e" stroke-width="2"/>
            <path clip-path="url(#halfClip${i})" d="M16 28.5C16 28.5 3.2 20.2 3.2 11.2C3.2 6.6 6.8 3.2 11 3.2C13.6 3.2 15.2 4.6 16 6.3C16.8 4.6 18.4 3.2 21 3.2C25.2 3.2 28.8 6.6 28.8 11.2C28.8 20.2 16 28.5 16 28.5Z" fill="#ef233c" stroke="#591212" stroke-width="2.2"/>
          </svg>`;
        } else {
          html += `<svg viewBox="0 0 32 32" class="w-5 h-5 sm:w-6 sm:h-6 opacity-50">
            <path d="M16 28.5C16 28.5 3.2 20.2 3.2 11.2C3.2 6.6 6.8 3.2 11 3.2C13.6 3.2 15.2 4.6 16 6.3C16.8 4.6 18.4 3.2 21 3.2C25.2 3.2 28.8 6.6 28.8 11.2C28.8 20.2 16 28.5 16 28.5Z" fill="#3f1e09" stroke="#78350f" stroke-width="2"/>
          </svg>`;
        }
      }
      rack.innerHTML = html;
      const maxH = Math.max(1, app.maxHearts || 7);
      const curH = Math.max(0, app.hearts || 0);
      const pct = Math.max(0, Math.min(100, Math.round((curH / maxH) * 100)));
      const hpTxt = document.getElementById('hudPlayerHpText');
      if (hpTxt) hpTxt.textContent = `${curH.toFixed(1)} / ${maxH}`;
      const hpPctEl = document.getElementById('hudPlayerHpPctText');
      if (hpPctEl) hpPctEl.textContent = `MY HP ${pct}%`;
      const hpBar = document.getElementById('hudPlayerHpBar');
      if (hpBar) {
        hpBar.style.width = `${pct}%`;
        hpBar.className = `absolute inset-y-0 left-0 transition-all duration-150 ${pct > 55 ? 'bar-fill-green' : (pct > 30 ? 'bar-fill-amber' : 'bar-fill-crimson')}`;
      }
      const hpGhost = document.getElementById('hudPlayerHpGhostBar');
      if (hpGhost) hpGhost.style.width = `${pct}%`;
    }

    function renderSegmentedBoostBar(boostGauge, isSuperDash) {
      const wrap = document.getElementById('hudBoostSegments');
      if (!wrap) return;
      const bp = Math.max(0, Math.min(100, boostGauge));
      const isMaxReady = bp >= 99.5;
      const children = wrap.children;
      const litCount = Math.round((bp / 100) * children.length);
      // Only touch the DOM when something visible changed (class and style writes force a style pass).
      const memo = `${litCount}|${isSuperDash ? 1 : 0}|${isMaxReady ? 1 : 0}|${bp < 30 ? 1 : 0}|${isSuperDash ? Math.ceil(bp) : Math.floor(bp)}`;
      if (wrap._memo === memo) return;
      wrap._memo = memo;
      const jb = document.getElementById('mJumpBtn');
      if (jb) {
        jb.style.setProperty('--bp', String(Math.round(bp)));
        jb.classList.toggle('bp-ok', bp >= 30 && !isMaxReady);
        jb.classList.toggle('bp-full', isMaxReady || isSuperDash);
      }
      for (let i = 0; i < children.length; i++) {
        if (i < litCount || (isSuperDash && bp > 4)) {
          children[i].className = (isSuperDash || isMaxReady)
            ? 'seg-pip lit-warp'
            : (bp < 30 ? 'seg-pip' : (i >= 9 ? 'seg-pip lit-gold' : 'seg-pip lit-cyan'));
          if (bp < 30 && i < litCount) children[i].style.background = 'rgba(251, 146, 60, 0.55)';
          else children[i].style.background = '';
        } else {
          children[i].className = 'seg-pip';
          children[i].style.background = '';
        }
      }
      const bpTxt = document.getElementById('hudBoostPointText');
      if (bpTxt) {
        if (isSuperDash) {
          bpTxt.textContent = `🌌 SUPER DASH (${Math.ceil(bp)})`;
          bpTxt.className = 'font-arcade text-[10px] text-fuchsia-700 tabular-nums';
        } else if (isMaxReady) {
          bpTxt.textContent = '🔥 100 MAX! SUPER READY!';
          bpTxt.className = 'font-arcade text-[10px] text-rose-600 animate-pulse tabular-nums';
        } else if (bp < 30) {
          bpTxt.textContent = `${Math.floor(bp)} / 100 (MIN 30)`;
          bpTxt.className = 'font-arcade text-[10px] text-amber-700 tabular-nums';
        } else {
          bpTxt.textContent = `${Math.floor(bp)} / 100`;
          bpTxt.className = 'font-arcade text-[10px] text-sky-800 tabular-nums';
        }
      }
    }

    function mapWmoWeatherCode(code) {
      if (code === 0 || code === 1) return { modeIdx: 0, desc: '☀️' };
      if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return { modeIdx: 2, desc: '🌧️' };
      if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { modeIdx: 3, desc: '❄️' };
      return { modeIdx: 0, desc: '🌤️' };
    }

    function computeLocalClockFromOffset(offsetSec) {
      const d = new Date(Date.now() + offsetSec * 1000);
      const hh = d.getUTCHours(), mm = d.getUTCMinutes();
      return { hh, mm, decimalHour: hh + mm / 60, formatted: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
    }

    let weatherRequestId = 0;
    async function syncLiveCityWeatherAndTime(city, applyImmediately) {
      if (!city) return;
      // A later selection (even a fixed-weather stage or the same city
      // selected again) invalidates an older response. Training may change
      // activeCity without starting another weather request.
      const request = ++weatherRequestId;
      const isCurrent = () => request === weatherRequestId && app.activeCity === city;
      const approxOffsetSec = (city.utcOffsetH !== undefined ? city.utcOffsetH : Math.round(city.lon / 15)) * 3600;
      app.liveUtcOffsetSec = approxOffsetSec;
      const fallbackClk = computeLocalClockFromOffset(approxOffsetSec);
      app.liveLocalHour = fallbackClk.decimalHour;

      const clkEl = document.getElementById('liveLocalClockText');
      const wthEl = document.getElementById('liveWeatherDetailText');
      if (clkEl) clkEl.textContent = fallbackClk.formatted;
      // The city's local clock is known offline too: always play in its real time of day.
      if (applyImmediately || app.liveSyncEnabled) {
        app.timeIdx = 3;
        TIME_MODES[3].label = fallbackClk.formatted;
        if (!app._liveWeatherCity || app._liveWeatherCity !== city.id) { app.weatherIdx = 0; LiveAtmosphere.setLiveWeather(null); }
        if (city.forceWeather) {
          // Special stages (final battle, bonus) have fixed weather and daylight.
          app.weatherIdx = Math.max(0, WEATHER_MODES.findIndex((w) => w.id === city.forceWeather));
          app.timeIdx = city.forceTime === 'sunset' ? 1 : 0;
          app._liveWeatherCity = city.id;
        }
        applyTimeAndWeatherVisuals();
      }
      if (city.forceWeather) return;

      let timer;
      try {
        const ctrl = new AbortController();
        timer = setTimeout(() => ctrl.abort(), 4000);
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat.toFixed(4)}&longitude=${city.lon.toFixed(4)}&current=temperature_2m,weather_code,is_day,wind_speed_10m&timezone=auto`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (res.ok) {
          const data = await res.json();
          if (!isCurrent()) return;
          if (typeof data.utc_offset_seconds === 'number') app.liveUtcOffsetSec = data.utc_offset_seconds;
          const cur = data.current || {};
          const clk = computeLocalClockFromOffset(app.liveUtcOffsetSec);
          app.liveTempC = typeof cur.temperature_2m === 'number' ? cur.temperature_2m : 18.0;
          const mapped = mapWmoWeatherCode(typeof cur.weather_code === 'number' ? cur.weather_code : 0);
          LiveAtmosphere.setLiveWeather(typeof cur.weather_code === 'number' ? cur.weather_code : 0);
          app._liveWeatherCity = city.id;

          if (clkEl) clkEl.textContent = clk.formatted;
          if (wthEl) wthEl.textContent = `${mapped.desc}${app.liveTempC.toFixed(0)}°`;

          if (applyImmediately || app.liveSyncEnabled) {
            app.timeIdx = 3;
            app.weatherIdx = mapped.modeIdx;
            TIME_MODES[3].label = clk.formatted;
            applyTimeAndWeatherVisuals();
          }
          return;
        }
      } catch (err) {}
      finally { clearTimeout(timer); }
      if (isCurrent() && wthEl) wthEl.textContent = `🌤️19°`;
    }

    let scene, camera, renderer, skyMesh, sunOrbMesh, sunHaloSprite, weatherPointsMesh, hemiLight, dirLight, cityWorldGroup, playerRoot, playerWaterWakeGroup;

    function applyTimeAndWeatherVisuals() {
      const wm = WEATHER_MODES[app.weatherIdx];
      if (world.asphaltMaterial) {
        world.asphaltMaterial.roughness = wm.id === 'rain' ? 0.20 : 0.78;
        world.asphaltMaterial.metalness = wm.id === 'rain' ? 0.32 : 0.05;
        world.asphaltMaterial.needsUpdate = true;
      }
      if (weatherPointsMesh) {
        weatherPointsMesh.visible = ((app.mode === 'driving' || app.mode === 'bossIntro' || app.mode === 'highlightReplay') && wm.id !== 'clear');
        const mat = weatherPointsMesh.material;
        if (wm.id === 'rain') { mat.color.setHex(0xbae6fd); mat.size = 0.44; }
        else if (wm.id === 'petals') { mat.color.setHex(0xfbcfe8); mat.size = 0.62; }
        else if (wm.id === 'snow') { mat.color.setHex(0xffffff); mat.size = 0.56; }
      }
      updateDynamicSunAndSky();
      LiveAtmosphere.apply();
    }

    // The sun against the sky's fill: a stronger key and less fill make a lit side and a shaded side.
    const KEY_LIGHT = 1.28, SKY_FILL = 0.42;
    function updateDynamicSunAndSky() {
      let elevDeg, azimDeg, sunCol, sunInt, hSky, hGnd, hInt, fogHex, skyHex, look = null;
      const tm = TIME_MODES[app.timeIdx];
      if (tm.id === 'live_api') {
        look = DayLight.at(DayLight.hour());
        elevDeg = look.elev; azimDeg = look.azim;
        sunCol = look.sunCol; sunInt = look.sunInt; hSky = look.hSky; hGnd = look.hGnd; hInt = look.hInt; fogHex = look.fog; skyHex = 0xffffff;
      } else {
        elevDeg = tm.sunElev; azimDeg = tm.sunAzim;
        sunCol = tm.sunCol; sunInt = tm.sunInt; hSky = tm.hemiSky; hGnd = tm.hemiGnd; hInt = tm.hemiInt; fogHex = tm.fogCol; skyHex = tm.skyTint;
      }

      const elR = elevDeg * (Math.PI / 180), azR = azimDeg * (Math.PI / 180), dist = 180;
      const sx = Math.cos(elR) * Math.sin(azR) * dist;
      const sy = Math.max(28, Math.sin(elR) * dist);
      const sz = Math.cos(elR) * Math.cos(azR) * dist;

      if (world.waterShaderMats && world.waterShaderMats.length > 0) {
        const len = Math.hypot(sx, sy, sz) || 1;
        world.waterShaderMats.forEach((wm) => {
          wm.uniforms.uSunDir.value.set(sx / len, sy / len, sz / len);
          wm.uniforms.uSunColor.value.setHex(sunCol);
          wm.uniforms.uSkyColor.value.setHex(hSky);
        });
      }

      if (dirLight) {
        dirLight.color.setHex(sunCol); dirLight.intensity = sunInt * KEY_LIGHT;
        SunRig.place(dirLight, sx, sy, sz, app.px, app.pz, app.heading, app.mode === 'driving');
      }
      if (hemiLight) { hemiLight.color.setHex(hSky); hemiLight.groundColor.setHex(hGnd); hemiLight.intensity = hInt; }
      if (skyMesh && skyMesh.material) {
        if (skyMesh.material.uniforms) {
          const isNight = look ? look.night > 0.8 : tm.id === 'night';
          const isDusk = !isNight && (look ? look.dusk > 0.5 : tm.id === 'sunset');
          const wx = WEATHER_MODES[app.weatherIdx].id;
          const overcast = (wx === 'rain' || wx === 'snow');
          const zen = look ? look.zen : (isNight ? 0x050c22 : (isDusk ? 0x3b4f9e : 0x1d64d8));
          const hor = look ? look.hor : (isNight ? 0x173257 : (isDusk ? 0xffb27a : 0xcde5fb));
          const zenC = new THREE.Color(zen), horC = new THREE.Color(hor);
          if (overcast) { zenC.lerp(new THREE.Color(0x8193a8), 0.65); horC.lerp(new THREE.Color(0xc3ccd6), 0.5); }
          if (!updateDynamicSunAndSky._sd) updateDynamicSunAndSky._sd = new THREE.Vector3();
          const lit = look ? look.cloud : (isNight ? 0x3a4a6b : (isDusk ? 0xffd2b0 : 0xffffff));
          const shade = overcast && !isNight ? 0x7d8794 : (look ? look.shade : (isNight ? 0x141d33 : (isDusk ? 0x8a5a7a : 0xa9bfd8)));
          CloudField.tint(lit, shade, overcast);
          syncProceduralSky(skyMesh, {
            zenith: zenC.getHex(), horizon: horC.getHex(), ground: hGnd,
            sunDir: updateDynamicSunAndSky._sd.set(sx, sy, sz), sunColor: isNight ? 0xdbeafe : sunCol,
            cloud: lit, cloudShade: shade,
            night: look ? Math.max(0, (look.night - 0.4) / 0.6) : (isNight ? 1 : 0), cover: overcast ? 0.28 : (LiveAtmosphere.cloudy ? 0.36 : 0.5)
          });
          fogHex = horC.clone().lerp(new THREE.Color(fogHex), 0.3).getHex();   // distance fades into the horizon's own colour
        } else {
          skyMesh.material.color.setHex(skyHex);
        }
      }
      // The city's fog and sky light go with the city being on show, whatever the screen (the ride pick and the
      // starting grid too): switching either makes every shader of the city anew.
      const inCity = !!(cityWorldGroup && cityWorldGroup.visible);
      if (sunOrbMesh) {
        sunOrbMesh.visible = inCity && !(skyMesh && skyMesh.material && skyMesh.material.uniforms);
        sunOrbMesh.position.set(app.px + sx * 8.5, sy * 8.5, app.pz + sz * 8.5);
      }
      if (sunHaloSprite) {
        sunHaloSprite.visible = (inCity && tm.id !== 'night');
        sunHaloSprite.position.set(app.px + sx * 8.2, sy * 8.2, app.pz + sz * 8.2);
      }
      if (inCity) {
        // Image-based lighting: hemisphere fill is reduced because the env map now supplies ambient.
        if (!updateDynamicSunAndSky._sunDir) updateDynamicSunAndSky._sunDir = new THREE.Vector3();
        const sd = updateDynamicSunAndSky._sunDir.set(sx, sy, sz).normalize();
        const skyTop = new THREE.Color(hSky).lerp(new THREE.Color(0x2f6fd6), tm.id === 'night' ? 0.15 : 0.42).getHex();
        RenderFX.updateEnvironment(skyTop, fogHex, hGnd, sd, sunCol, sunInt * 0.9);
        if (hemiLight && scene.environment) hemiLight.intensity = hInt * SKY_FILL;
      } else if (scene.environment) {
        RenderFX.clearEnvironment();
      }
      if (inCity) {
        // The final duel keeps its own blizzard haze (this used to overwrite it every update).
        const duelFog = (typeof FinalDuel !== 'undefined') ? FinalDuel.fog : null;
        // Fog has one owner at a time: the final duel, then a city event or monster effect that put
        // in its own fog (marked .owned) while you drive, then the weather. Once the run is over
        // (the win cut, the replay, the result) an effect's fog no longer holds.
        const fogDens = duelFog ? duelFog.d : (WEATHER_MODES[app.weatherIdx].id === 'rain' ? 0.0014 : 0.0009);   // enough haze to set the far blocks back
        const fogCol = duelFog ? duelFog.hex : fogHex;
        if (!duelFog && scene.fog && scene.fog.owned && app.mode === 'driving') {
          const ev = typeof CityEvents !== 'undefined' ? CityEvents.state : null;
          if (ev && ev.fog === scene.fog) ev.fogBase = fogDens;   // the event adds its haze on top each frame
        } else if (!scene.fog) scene.fog = new THREE.FogExp2(fogCol, fogDens);
        else { scene.fog.color.setHex(fogCol); scene.fog.density = fogDens; }
      }
    }

    // =========================================================================
    // 9C. MISSION COMPLETE HIGHLIGHT REPLAY -> 3-STAR RESULT POSTER!
    // =========================================================================
    // DrivingInput owns every bit of held input (keys, touch buttons, pointers, the globe drag and
    // the armed dash). Only it and the input event handlers below write app.keys / app.touch; any
    // other code that needs input released asks it (reset, releaseThrottle). It is released at every
    // run boundary (RUN_RELEASES) and on every way the page loses focus (blur, hidden, pagehide,
    // native background, graphics loss, tab hand-over). A test keeps writes inside this module.
    const DrivingInput = {
      held: new Set(), pointers: new Map(),
      gas: new Set(), jump: new Set(), globePointerId: null,
      // All gameplay effects (including dash on release) require Gate.press.
      // Releases always clear held state, but an inadmissible release is a cancellation.
      acceptsPress() { return typeof Gate === 'undefined' || Gate.press(); },   // (no Gate: an isolated test harness)

      // ---- Every press and release goes through these; event handlers only translate events. ----
      keyDown(code) {
        if (!this.acceptsPress()) return false;
        this.direction(code, true);
        if (code === 'Space') this.actionDown('key');
        return true;
      },
      keyUp(code) {
        this.direction(code, false);
        if (code === 'Space') this.actionUp('key', true);
      },
      gasDown(id) {
        if (!this.acceptsPress()) return false;
        this.gas.add(id); app.touch.up = true;
        return true;
      },
      gasUp(id) { if (this.gas.delete(id)) app.touch.up = this.gas.size > 0; },
      // Steering pad: each pointer sits in a zone ('left', 'right' or 'both').
      steerSet(id, zone, isNew) {
        if (!this.acceptsPress()) return false;
        if (!isNew && !this.pointers.has(id)) return false;
        const moved = !isNew && this.pointers.get(id) !== zone;
        this.pointers.set(id, zone);
        this._syncSteer(isNew, moved);
        return true;
      },
      steerEnd(id, intentional) {
        if (!this.pointers.delete(id)) return; // capture loss also follows a normal pointerup
        this._syncSteer(false, !intentional);
      },
      _forgetTap() {
        MountSkills._lastSide = null; MountSkills._lastSideAt = -1e9;
      },
      // Only a physical press from neutral can count as a tap. Aggregate both
      // devices before interpreting edges so aliases, slides and chords cannot
      // manufacture a second press. Keep the raw holds for the skill chord.
      _steerMask() {
        return (app.keys.left || app.touch.left ? 1 : 0) | (app.keys.right || app.touch.right ? 2 : 0);
      },
      _steerTransition(before, press, cancelled) {
        const after = this._steerMask();
        if (after === 3 || (cancelled && before !== after)) this._forgetTap();
        else if (press && !before && after) MountSkills.noteSteerPress(after === 1 ? 'left' : 'right');
      },
      _syncSteer(press, cancelled) {
        const before = this._steerMask();
        let l = false, r = false;
        this.pointers.forEach((z) => { if (z === 'left' || z === 'both') l = true; if (z === 'right' || z === 'both') r = true; });
        app.touch.left = l; app.touch.right = r;
        this._steerTransition(before, press, cancelled);
        const lb = document.getElementById('mLeftBtn'), rb = document.getElementById('mRightBtn');
        if (lb) lb.classList.toggle('pressed', l);
        if (rb) rb.classList.toggle('pressed', r);
      },
      // Jump / dash: SPACE and the action button are one control. source is 'key' or a pointer id.
      actionDown(source) {
        if (!this.acceptsPress()) return false;
        if (source === 'key') {
          if (app.keys.space) return true;
          if (!app.touch.action) PhysicsArena.handleSpaceDown();
          app.keys.space = true;
          return true;
        }
        SoundStudio.unlock();
        this.jump.add(source);
        if (app.touch.action) return true;
        app.touch.action = true;
        const b = document.getElementById('mJumpBtn'); if (b) b.classList.add('pressed');
        if (!app.keys.space) PhysicsArena.handleSpaceDown();
        return true;
      },
      _finishAction(intentional) {
        if (intentional && this.acceptsPress()) PhysicsArena.handleSpaceUp();
        else this.cancelAction();
      },
      // intentional: a real release (key up, pointer up), which may complete the double-tap dash.
      actionUp(source, intentional) {
        if (source === 'key') {
          if (!app.keys.space) return;
          app.keys.space = false;
          if (!app.touch.action) this._finishAction(intentional);
          return;
        }
        if (!this.jump.delete(source) || this.jump.size) return;
        app.touch.action = false;
        const b = document.getElementById('mJumpBtn'); if (b) b.classList.remove('pressed');
        if (app.keys.space) return;
        this._finishAction(intentional);
      },
      releaseGlobe() {
        this.globePointerId = null;
        if (!app.draggingGlobe) return;
        app.draggingGlobe = false;
        GlobeSpin.release();
      },
      cancelAction() {
        PhysicsArena.lastSpaceTapMs = -9999; PhysicsArena.secondPressArmed = false;
        PhysicsArena.secondPressHoldSec = 0; PhysicsArena.holdDashActive = false;
      },
      bindings: { up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] },
      direction(code, down) {
        for (const [action, keys] of Object.entries(this.bindings)) {
          if (!keys.includes(code)) continue;
          if (down) this.held.add(code); else this.held.delete(code);
          const steering = action === 'left' || action === 'right';
          const before = steering && this._steerMask();
          app.keys[action] = keys.some(key => this.held.has(key));
          if (steering) this._steerTransition(before, down, false);
          return;
        }
      },
      // Drop both keyboard and touch throttle/brake without touching steering or action, keeping the held-input records consistent
      // (a cinematic that must not drive on afterwards; the player presses again to go).
      releaseThrottle() {
        for (const action of ['up', 'down']) {
          this.bindings[action].forEach((k) => this.held.delete(k));
          app.keys[action] = false;
          app.touch[action] = false;
        }
        this.gas.clear();
      },
      reset() {
        this.releaseGlobe();
        this.held.clear(); this.pointers.clear(); this.gas.clear(); this.jump.clear();
        for (const states of [app.keys, app.touch]) for (const key of Object.keys(states)) states[key] = false;
        for (const id of ['mLeftBtn', 'mRightBtn', 'mJumpBtn']) {
          const el = document.getElementById(id); if (el) el.classList.remove('pressed');
        }
        this._forgetTap();
        this.cancelAction();
      }
    };

    // Backing out of a wall. Touch has no reverse control and auto-gas keeps the ride pressed into
    // a building after a head-on hit, where it is too slow to turn. Once the ride has sat against a
    // wall under throttle for a moment, it reverses with the wheel turned until its nose no longer
    // points into the wall, then drives on. It only steers the game loop's own throttle and steering
    // for those frames (held input stays the player's); pressing reverse yourself cancels it.
    // State belongs to one attempt (`this.m`), released at every run boundary (RUN_RELEASES).
    const WallUnstick = {
      PIN_SEC: 0.45,     // time pressed into a wall, nearly stopped, before backing out
      MAX_SEC: 1.3,      // longest back-out
      MIN_SEC: 0.4,      // shortest back-out, so it clears the wall before turning back in
      pinSec: 0, sinceWall: 9, m: null,
      reset() { this.pinSec = 0; this.sinceWall = 9; this.m = null; },
      // Called once a driving frame with the player's own throttle; returns null (no change) or
      // { steer } for a back-out frame (throttle off, reverse on, steering given).
      update(dt, up, down) {
        const push = PhysicsArena.wallPush;
        PhysicsArena.wallPush = null;
        if (push) { this.sinceWall = 0; this.lastNx = push.nx; this.lastNz = push.nz; }
        else this.sinceWall += dt;
        if (down) { this.reset(); return null; }   // the player is reversing on their own
        const m = this.m;
        if (m) {
          m.t += dt;
          const fdn = Math.sin(app.heading) * m.nx + Math.cos(app.heading) * m.nz;   // -1: nose into the wall
          if (m.t >= this.MAX_SEC || (m.t >= this.MIN_SEC && fdn > -0.35)) { this.m = null; this.pinSec = 0; return null; }
          return { steer: m.steer };
        }
        const pinned = up && this.sinceWall < 0.3 && Math.abs(app.speed) < 3 && PhysicsArena.grounded;
        this.pinSec = pinned ? this.pinSec + dt : 0;
        if (this.pinSec < this.PIN_SEC) return null;
        // Turn the nose toward the open side: reversing, steering one way swings the nose the other.
        let da = Math.atan2(this.lastNx, this.lastNz) - app.heading;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const steer = Math.abs(Math.abs(da) - Math.PI) < 0.08 ? 1 : -Math.sign(da || 1);
        this.m = { t: 0, nx: this.lastNx, nz: this.lastNz, steer };
        return { steer };
      }
    };

    function openOptionsModal() {
      if (app.cityLoading) return;
      if (app.mode !== 'globe' && app.mode !== 'driving') return;
      app._backAt = null;
      // Training completion owns its pause until the player picks a destination.
      if (app.mode === 'driving' && app.paused) return;
      DrivingInput.reset();
      SoundStudio.playUiTick();
      if (app.mode === 'driving') app.paused = true;
      document.getElementById('optBgmToggleBtn').textContent = SoundStudio.bgmOn ? 'ON' : 'OFF';
      document.getElementById('optSfxToggleBtn').textContent = (SoundStudio.sfxOn && !SoundStudio.muted) ? 'ON' : 'OFF';
      { const cb = document.getElementById('optComfortBtn'); if (cb && typeof Comfort !== 'undefined') cb.textContent = Comfort.isReduced() ? 'ON' : 'OFF'; }
      document.getElementById('optRestartBtn').classList.toggle('hidden', app.mode === 'globe' || !!app.cityDrive);
      document.getElementById('optExitBtn').classList.toggle('hidden', app.mode === 'globe');
      const ngb = document.getElementById('optNewGameBtn');
      const qb = document.getElementById('optQuitBtn');
      if (qb) { qb.classList.toggle('hidden', app.mode !== 'globe' || !isNativeApp()); qb.textContent = app.lang === 'en' ? '🚪 QUIT GAME' : '🚪 게임 종료'; }
      if (ngb) { ngb.classList.toggle('hidden', app.mode !== 'globe'); ngb.textContent = app.lang === 'en' ? '🔄 NEW GAME' : '🔄 처음부터 다시'; }
      // Difficulty can be changed on the globe, not in the middle of a stage.
      { const mr = document.getElementById('optModeRow'); if (mr) mr.classList.toggle('hidden', app.mode !== 'globe'); GameMode.syncUI(); }
      const oc = document.getElementById('optCamBtn'); if (oc) oc.textContent = app.camMode === 0 ? '3D' : '1P';
      if (typeof ControlsHelp !== 'undefined') ControlsHelp.show(false);
      document.getElementById('optionsModal').classList.remove('hidden');
    }

    // Yes/no card for an action that cannot be undone. Cancel, a tap outside and closing it do nothing.
    function dismissConfirm() {
      const el = document.getElementById('confirmCard');
      if (!el || el.classList.contains('hidden')) return false;
      el.classList.add('hidden'); el.innerHTML = ''; el.onclick = null;
      const previous = el.returnFocus;
      el.returnFocus = null;
      if (previous && previous.isConnected) previous.focus();
      return true;
    }
    function askConfirm(o, onYes) {
      let el = document.getElementById('confirmCard');
      if (!el) { el = document.createElement('div'); el.id = 'confirmCard'; document.body.appendChild(el); }
      el.innerHTML = `<div class="er-card" role="alertdialog" aria-modal="true"><b>${o.title}</b><p>${o.body}</p>`
        + `<div class="er-actions"><button type="button" class="wood-round-btn rounded-2xl px-5 py-2 font-arcade text-sm text-amber-100" data-c-no>${o.no}</button>`
        + `<button type="button" class="gold-btn rounded-2xl px-5 py-2 font-arcade text-sm" data-c-yes>${o.yes}</button></div></div>`;
      el.classList.remove('hidden');
      el.returnFocus = document.activeElement;
      const cancel = el.querySelector('[data-c-no]');
      cancel.addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); dismissConfirm(); }));
      cancel.focus();
      el.onclick = Gate.onInput((e) => { if (e.target === el) dismissConfirm(); });
      el.querySelector('[data-c-yes]').addEventListener('click', Gate.onInput(() => { if (dismissConfirm()) onYes(); }));
    }

    // Escape and native Back close the same foreground UI. Only an unobstructed
    // globe should ever reach the native double-Back-to-quit handler.
    function handleGameBack(keyboard = false) {
      if (typeof Gate !== 'undefined' && !Gate.interact()) return true;   // consume rejected Back without resuming or exiting
      const visible = id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      };
      if (dismissConfirm() || app.cityLoading) return true;
      if (app.mode === 'endingCredits') closeGrandEndingCreditsModal();
      else if (visible('optionsModal')) { if (typeof ControlsHelp !== 'undefined' && ControlsHelp.open) ControlsHelp.show(false); else closeOptionsModal(); }
      else if (visible('modeModal')) GameMode.dismissPicker();
      else if (visible('shopModal')) StarShop.close();
      else if (visible('passportModal')) Passport.close();
      else if (visible('conquestModal')) document.getElementById('conquestModal').classList.add('hidden');
      else if (visible('endingResume')) document.getElementById('endingResume').classList.add('hidden');
      else if (typeof Story !== 'undefined' && Story.active) return true;
      else if (typeof FreezeCine !== 'undefined' && FreezeCine.active) return true;
      else if (typeof ThawCine !== 'undefined' && ThawCine.active) return true;
      else if (app.mode === 'flightTransit') StageTransit.requestAbort('globe');
      else if (app.mode === 'mountPick') returnToEarthGlobe();
      else if (app.mode === 'globe') return false;
      else if (app.mode === 'driving') openOptionsModal();
      else if (keyboard && (app.mode === 'highlightReplay' || app.mode === 'finalTakedownCam')) finishHighlightReplayToPoster();
      else if (keyboard && app.mode === 'bossIntro') returnToEarthGlobe();
      return true;
    }

    function closeOptionsModal() {
      dismissConfirm();
      SoundStudio.playUiTick();
      app.paused = false;
      document.getElementById('optionsModal').classList.add('hidden');
      lastFrameMs = performance.now();
    }

    function showResultPoster(starsEarned, stampText, titleText, curVal, deltaMsg, won) {
      app.paused = false;
      AutoAdvance.cancel();
      const dbx = document.getElementById('resDebrief');
      if (dbx) dbx.classList.add('hidden');
      const pbx = document.getElementById('resultPosterBox');
      if (pbx) pbx.classList.remove('has-debrief');
      SoundStudio.updateTensionTempo(50, false);
      if (playerWaterWakeGroup) playerWaterWakeGroup.visible = false;
      document.getElementById('highlightReplayOverlay').classList.add('hidden');

      [1, 2, 3].forEach((sIdx) => {
        const st = document.getElementById(`resStar${sIdx}`);
        if (st) {
          st.textContent = sIdx <= starsEarned ? '⭐' : '☆';
          st.style.opacity = sIdx <= starsEarned ? '1' : '0.35';
        }
      });
      // Two choices only: after a loss, a big RETRY play button and the globe; after a win, NEXT and the globe.
      const rb = document.getElementById('retryStageBtn'), nb = document.getElementById('nextDestContinueBtn');
      if (rb && nb) {
        rb.classList.toggle('hidden', !!won);
        nb.classList.toggle('hidden', !won);
        rb.className = won ? rb.className : 'luxury-start-btn w-16 h-16 rounded-full font-arcade text-2xl flex items-center justify-center';
        rb.textContent = '▶';
        rb.setAttribute('aria-label', app.lang === 'en' ? 'Retry' : '다시 도전');
      }
      // Garage shortcut once stars can buy something.
      const pg = document.getElementById('posterGarageBtn');
      if (pg) {
        const show = typeof Parts !== 'undefined' && Parts.open() && StarShop.canBuyAny();
        pg.classList.toggle('hidden', !show);
        const lbl = pg.querySelector('[data-ko]');
        if (lbl) lbl.textContent = app.lang === 'en' ? `⭐${Parts.balance()} · GARAGE` : `⭐${Parts.balance()} 정비소`;
      }
      let ask = document.getElementById('resRetryAsk');
      if (!ask) { ask = document.createElement('div'); ask.id = 'resRetryAsk'; const row = rb && rb.parentElement; if (row) row.parentElement.insertBefore(ask, row); }
      ask.textContent = won ? '' : (app.lang === 'en' ? 'Try again?' : '다시 도전할까요?');
      ask.classList.toggle('hidden', !!won);
      const rules = document.getElementById('resStarRules');
      if (rules) {
        const en = app.lang === 'en';
        const lines = [
          en ? 'Take the monster down in time' : '시간 안에 몬스터 격파',
          en ? 'Lose less than half your hearts' : '하트를 절반보다 적게 잃기',
          en ? 'PERFECT: no heart lost' : '퍼펙트: 하트 하나도 안 잃기'
        ];
        rules.innerHTML = lines.map((t, i) => `<div class="sr-row ${i < starsEarned ? '' : 'off'}"><span class="sr-mark">${i < starsEarned ? '✔' : '·'}</span><span>${'★'.repeat(i + 1)} ${t}</span></div>`).join('');
        rules.classList.toggle('hidden', !won);
      }

      const stampEl = document.getElementById('resStampBadge');
      stampEl.textContent = stampText;
      stampEl.className = won
        ? 'font-arcade text-2xl sm:text-3xl text-amber-300 drop-shadow-[0_3px_0_#3b1704]'
        : 'font-arcade text-2xl sm:text-3xl text-rose-400 drop-shadow-[0_3px_0_#3b1704]';
      document.getElementById('resTitle').textContent = titleText;
      document.getElementById('resCurTime').textContent = curVal;
      const curLbl = document.getElementById('resCurLabel');
      if (curLbl) curLbl.textContent = app.lang === 'en' ? curLbl.dataset.en : curLbl.dataset.ko;
      const bestRow = document.getElementById('resBestRow');
      if (bestRow) bestRow.classList.remove('hidden');

      const best = app.records[currentStageKey()];
      document.getElementById('resBestTime').textContent = (isFinite(best) && best > 0) ? fmtSec(best) : '--:--.--';
      document.getElementById('resDeltaBox').textContent = deltaMsg;
      const nextBanner = document.getElementById('resNextRandomBanner');
      if (nextBanner) {
        if (won && app.pendingWinPoster && app.pendingWinPoster.nextRandText) {
          nextBanner.textContent = app.pendingWinPoster.nextRandText;
          nextBanner.classList.remove('hidden');
        } else {
          nextBanner.classList.add('hidden');
        }
      }
      document.getElementById('stageFinishModal').classList.remove('hidden');
      fitResultPoster();
    }

    // The whole ending. It counts as seen when the credits start, and a seen ending closes the tour: back
    // on the globe AfterEnding starts a new one. Watched again from the passport in a later tour it changes
    // nothing. The ending holds the game still: no result card, no auto-flight, no clock.
    function playFullEnding() {
      const step = Ending.begin();
      const won = SpecialStages.state.finalBeaten;
      app.mode = 'endingStory'; app.paused = false; app.timeLeft = Math.max(app.timeLeft || 0, 1); AutoAdvance.cancel();
      ['globeLobbyUI', 'stageFinishModal', 'drivingHud'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
      const credits = step(() => {
        if (won) { SpecialStages.state.endingSeen = true; SpecialStages.save(); }
        openGrandEndingCreditsModal();
      });
      // The numbers read back are the finished tour's; there are none to show in a later one.
      const tour = step(() => EndingTour.play(won ? step(() => JourneyRecap.play(credits)) : credits));
      // The world's ice melts on the globe before the trip is revisited.
      const thaw = step(() => ThawCine.play(tour));
      if (window.__qaSkipFlow || window.__qaSkipPick) thaw(); else Story.play('ending', thaw);
    }

    function openGrandEndingCreditsModal() {
      // The credits alone (from the conquest list) are an ending session of their own.
      if (!Ending.current()) Ending.begin();
      const modal = document.getElementById('grandEndingCreditsModal');
      // Credits/thanks belong to this ending, not to the lifetime of the page.
      // Release the visible scene at a run/tour boundary, before deferred globe cleanup.
      TourScope.releaseRunEffect(modal);
      TourScope.runEffect(modal, releaseEndingCredits);
      app.mode = 'endingCredits';
      app.paused = false;
      document.getElementById('highlightReplayOverlay').classList.add('hidden');
      document.getElementById('stageFinishModal').classList.add('hidden');
      document.getElementById('drivingHud').classList.add('hidden');
      document.getElementById('globeLobbyUI').classList.add('hidden');
      const roll = document.getElementById('creditsRollContainer');
      if (roll) {
        roll.classList.remove('credits-roll-track');
        void roll.offsetWidth;
        roll.classList.add('credits-roll-track');
      }
      document.getElementById('grandEndingCreditsModal').classList.remove('hidden');
      // The roll plays once; then a thank-you card lingers and the game returns to its title screen.
      if (roll) {
        TourScope.cancel(app._endingTimer);
        const onEnd = TourScope.bind(() => {
          if (roll.onanimationend !== onEnd) return;
          roll.onanimationend = null;
          showEndingThanks();
        }, 'run');
        roll.onanimationend = onEnd;
        app._endingTimer = TourScope.later(onEnd, 36000, 'run');
      }
      SoundStudio.switchBgmMode('ending');
      SoundStudio.playMissionCompleteTrill();
      SoundStudio.playFemalePraise('world_hero');
    }

    // Quit the Android app after saving. In a browser a page cannot close itself, so callers
    // only offer this in the app.
    function isNativeApp() { const C = window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); }
    async function exitGame() {
      try { savePbRecords(); } catch (e) {}
      try { if (typeof CloudSave !== 'undefined' && CloudSave.flush) await Promise.race([CloudSave.flush(), new Promise((r) => setTimeout(r, 1500))]); } catch (e) {}
      const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (App && App.exitApp) App.exitApp(); else location.reload();
    }

    // The last card of the ending. It offers no choices: after the thank-you line the game goes back
    // to its very first screen, the HERSOFT ident and the title (THANKS_RETURN_MS), where a new tour is
    // waiting (AfterEnding).
    const THANKS_RETURN_MS = 9500;
    function showEndingThanks() {
      if (app.mode !== 'endingCredits') return;
      if (!Ending.current()) { if (Ending.stale()) Ending.abandon(); return; }
      TourScope.cancel(app._endingTimer);
      const en = app.lang === 'en';
      if (document.getElementById('endingThanks')) return;
      const el = document.createElement('div'); el.id = 'endingThanks'; document.body.appendChild(el);
      el.innerHTML = `<b>${en ? 'Thank you' : '감사합니다'}</b><span>${en ? 'for playing GlobeRun' : 'GlobeRun을 플레이해 주셔서'}</span><small>HERSOFT</small>`
        + (GameMode.endingLine() ? `<em class="ending-mode">${GameMode.endingLine()}</em>` : '')
        + (SpecialStages.state.endingSeen === true ? `<p class="ending-keep">${en ? 'Your best times and trophies are kept. A new journey starts from the first city.' : '최고 기록과 업적은 그대로 남아요. 이제 첫 도시부터 새 여행이 시작돼요.'}</p>` : '');
      app._thanksFrame = requestAnimationFrame(TourScope.bind(() => el.classList.add('on'), 'run'));
      app._thanksVoice = TourScope.later(() => HQVoice.say('ending_thanks', { prio: 2, cd: 0, maxDelay: 3000, noSub: true }), 1200, 'run');
      // Fade the ending music out under the card, then go back to the very first screen.
      const au = SoundStudio.endingAudioEl;
      if (au) {
        let v = au.volume;
        app._thanksFade = TourScope.every(() => {
          v = Math.max(0, v - 0.02); au.volume = v;
          if (v <= 0) TourScope.cancel(app._thanksFade);
        }, 120, 'run');
      }
      try { savePbRecords(); } catch (e) {}
      // Nothing is reset here: the new tour starts once the ending is over (AfterEnding).
      TourScope.later(() => { if (typeof CloudSave !== 'undefined' && CloudSave.flush) CloudSave.flush(); }, 1500, 'run');
      app._endingReload = TourScope.later(() => { location.reload(); }, THANKS_RETURN_MS, 'run');
    }

    function releaseEndingCredits() {
      TourScope.cancel(app._endingTimer);
      TourScope.cancel(app._endingReload);
      TourScope.cancel(app._thanksVoice);
      TourScope.cancel(app._thanksFade);
      cancelAnimationFrame(app._thanksFrame);
      const roll = document.getElementById('creditsRollContainer');
      if (roll) roll.onanimationend = null;
      const thanks = document.getElementById('endingThanks');
      if (thanks) thanks.remove();
      document.getElementById('grandEndingCreditsModal').classList.add('hidden');
      SoundStudio.switchBgmMode('combat');
    }

    function closeGrandEndingCreditsModal() {
      TourScope.releaseRunEffect(document.getElementById('grandEndingCreditsModal'));
      returnToEarthGlobe();
    }

    // ---------------------------------------------------------------------------------------
    // THE ENDING SESSION. One owner for the whole ending: the ending scene, the tour revisited, the
    // player's own trip read back, the credits and the thank-you card. Started by playFullEnding (after
    // the final, from the passport, or offered again when it was cut short) or by the credits alone.
    //   begin()    starts it as a run of its own (TourScope.newRun), so whatever ran before is released
    //              and everything the ending schedules is 'run'-scoped and ends with it. It returns the
    //              session's step(): every phase is entered through it.
    //   current()  same session, same tour, owner tab. The only ending check; nothing else compares tours.
    //   stale()    abandonStaleRun asks this; abandon() ends the ending's run, which releases every phase
    //              at once (RUN_RELEASES, run effects), and sends the player back to the globe.
    // A run boundary ends the session (RUN_RELEASES: Ending); a new tour makes it stale.
    // ---------------------------------------------------------------------------------------
    const Ending = {
      session: 0, active: false, tour: null,
      begin() {
        TourScope.newRun();
        this.session++; this.active = true; this.tour = currentTourId();
        const s = this.session;
        // A phase of this session runs only while it is current; one from a stale session sends it back.
        return (fn) => (...args) => {
          if (this.current(s)) return fn(...args);
          if (s === this.session && this.active) this.abandon();
        };
      },
      current(s = this.session) {
        return this.active && s === this.session && this.tour === currentTourId()
          && !(typeof CloudSave !== 'undefined' && CloudSave.staleTab());
      },
      stale() { return this.active && !this.current(); },
      release() { this.active = false; this.session++; },
      // The ending's run ends here (every phase is released by that one boundary), then the globe.
      abandon() { this.release(); TourScope.newRun(); returnFromOldTour(); }
    };

    // Bridge knockout: the monster is shoved over the railing, tumbles into the river with a big
    // splash and sinks, filmed in slow motion from the bank side. Then the usual result card.
    const BridgeFallFX = {
      t: 0, b: null,
      start(b) {
        this.b = b; this.t = 0; this.splashed = false;
        b.defeated = false; b.bridgeFalling = true;
        const dx = b.ringOutDirX || 1, dz = b.ringOutDirZ || 0, n = Math.hypot(dx, dz) || 1;
        this.dx = dx / n; this.dz = dz / n;
        this.x0 = b.x; this.z0 = b.z; this.y0 = b.y || 0.26;
        // How far it has to travel sideways to clear the bridge edge.
        const e = world.edges[b.edgeIdx], na = e && world.nodes[e.a];
        let clear = 16;
        if (e && na) {
          const nrmS = Math.sign(this.dx * e.nx + this.dz * e.nz) || 1;
          const lat = ((b.x - na.x) * e.nx + (b.z - na.z) * e.nz) * nrmS;
          clear = Math.max(6, e.halfW - lat + (b.hitR || 4) + 3);
        }
        this.clear = clear;
        const ud = b.mesh && b.mesh.userData;
        if (ud) ['bossArrow', 'bossSkyPillar', 'bossSkyCore', 'bossGroundRing'].forEach((k) => { if (ud[k]) ud[k].visible = false; });
        // Camera out over the water on the side it falls to, a little along the bridge, looking back.
        this.camX = b.x + this.dx * (this.clear + 20) + this.dz * 12; this.camZ = b.z + this.dz * (this.clear + 20) - this.dx * 12;
        camera.position.set(this.camX, 6, this.camZ);
        document.getElementById('drivingHud').classList.add('hidden');
        FXPool.addFloatingText('🌉 BRIDGE KNOCKOUT!!', '#38bdf8');
        app.mode = 'bridgeFallCam';
      },
      update(rawDt) {
        const b = this.b; if (!b || !b.mesh) { app.mode = 'highlightReplay'; finishHighlightReplayToPoster(); return; }
        this.t += rawDt;
        const t = this.t, slow = t < 1.4 ? 0.55 : 1.0, st = Math.min(t, 1.4) * 0.55 + Math.max(0, t - 1.4);
        // Over the railing: sideways shove with a small hop, then gravity takes it into the water.
        const push = Math.min(1, st / 0.7);
        const side = this.clear * (1 - Math.pow(1 - push, 2)) + Math.max(0, st - 0.7) * 3;
        // Hop over the railing while sliding, then free fall once it is past the edge.
        const fallT = Math.max(0, st - 0.7);
        let y = st < 0.7 ? this.y0 + 2.4 * Math.sin((st / 0.7) * Math.PI * 0.5) : this.y0 + 2.4 - fallT * fallT * 9.8;
        if (y < -0.2 && !this.splashed) {
          this.splashed = true;
          const sx = b.x, sz = b.z;
          // A monster-sized splash: three overlapping crowns of real spray, mist and spreading rings.
          WaterSplashFX.burst(sx, sz, 1.6, this.dx * 0.4, this.dz * 0.4);
          WaterSplashFX.burst(sx + this.dz * 2.5, sz - this.dx * 2.5, 1.4, 0, 0);
          WaterSplashFX.burst(sx - this.dz * 2.5, sz + this.dx * 2.5, 1.4, 0, 0);
          FXPool.spawnGroundKick(sx, 0.05, sz, 18);
          SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.8, false);
          FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + 0.6);
          SoundStudio.playMaleCommentary && SoundStudio.playMaleCommentary('bridge_ko', true);
          SoundStudio.playFemalePraise && SoundStudio.playFemalePraise('bridge_ko');
        }
        if (this.splashed) { y = Math.max(-9, y); if (Math.random() < 0.3) WaterSplashFX._ring(b.x + (Math.random() - 0.5) * 5, b.z + (Math.random() - 0.5) * 5, 1 + Math.random() * 1.5, 1.2, 4); }
        WaterSplashFX.update(rawDt);
        b.x = this.x0 + this.dx * side; b.z = this.z0 + this.dz * side; b.y = y;
        b.mesh.position.set(b.x, y, b.z);
        // Tip over the railing toward the water.
        const tip = Math.min(1.9, st * 1.6);
        b.mesh.rotation.x = this.dz * tip; b.mesh.rotation.z = -this.dx * tip;
        FXPool.update(rawDt * slow, 0);
        // Camera on the bank side of the bridge, looking at the drop.
        const lookY = Math.max(-1.5, y + 1.5);
        camera.position.y += (4.5 - camera.position.y) * followK(1.5, rawDt);
        camera.lookAt(b.x, lookY, b.z);
        if (t > 3.6) {
          b.mesh.visible = false; b.bridgeFalling = false; b.defeated = true;
          app.mode = 'highlightReplay';
          finishHighlightReplayToPoster();
        }
      }
    };

    function finishHighlightReplayToPoster() {
      if (app.mode !== 'highlightReplay' && app.mode !== 'finalTakedownCam') return;
      WinClips.stop();
      // A cloud reset can arrive one tick before the previous tour's replay ends.
      if (staleRun()) { abandonStaleRun(); return; }
      if (!app.missionBannerShown) {
        app.missionBannerShown = true;
        SoundStudio.playMissionCompleteTrill();
        SoundStudio.playFemalePraise('takedown');
      }
      if (app.justCompletedAllRegions || (app.activeCity && app.activeCity.isFinal)) {
        app.justCompletedAllRegions = false;
        // The final battle ends the tour; clearing the last regular city leads to it instead.
        if (app.activeCity && app.activeCity.isFinal && app.finalJustWon) {
          // The win was saved at the takedown; endingSeen stays false until the credits start, so
          // quitting half-way offers the ending again.
          app.finalJustWon = false;
          Trophies.checkState();
          playFullEnding();
          return;
        }
      }
      const p = app.pendingWinPoster;
      app.mode = 'stageClear';
      if (p) {
        showResultPoster(p.stars, p.stamp, p.title, p.curVal, p.deltaMsg, true);
        if (p.first && typeof FirstRun !== 'undefined') FirstRun.celebrate(app.activeCity);
        ResultBrief.show('win');
      }
      if (p && app.lastRunWon && !p.first && !p.replay && app.autoFly !== false) {
        // Debrief card first (time left, hearts), then straight on to the next city by plane.
        // Not after the first conquest (time to take in the result and the garage gift) and
        // not after replaying a conquered city (the player chose where to be).
        const nextC = nextStopAfterWin();
        if (nextC && nextC.id !== app.activeCity.id) AutoAdvance.start(nextC, 6.5);
      }
      if (p && p.replay && p.starsGained > 0 && typeof CloudSave !== 'undefined' && CloudSave._toast) CloudSave._toast(app.lang === 'en' ? `⭐ +${p.starsGained} star${p.starsGained > 1 ? 's' : ''} for this city` : `⭐ 이 도시의 별 +${p.starsGained}`);
    }

    // ---------------------------------------------------------------------------------------
    // One outcome per run. Every way a run can end (monster down, hearts gone, clock out, a bonus
    // stage's own end) asks RunEnd first; the first outcome stands and later ones are dropped, so
    // two systems can never both finish the same run. One old rule is kept: a monster taken down
    // in the same frame as the racer's last heart (or the clock's last tick) is still a win.
    // Every run starts in placePlayerOnStartingStreet(), which opens a fresh outcome.
    // ---------------------------------------------------------------------------------------
    const RunEnd = {
      run: 0, outcome: null, frame: 0, _settledFrame: -1,
      begin() { this.run++; this.outcome = null; this._settledFrame = -1; },
      over() { return this.outcome != null; },
      tick() { this.frame++; },
      // True only for the caller that decides this run's outcome ('superseded' for a same-frame win).
      settle(kind) {
        if (this.outcome == null) { this.outcome = kind; this._settledFrame = this.frame; return true; }
        if (kind === 'win' && this.outcome !== 'win' && this._settledFrame === this.frame) { this.outcome = 'win'; return 'superseded'; }
        return false;
      },
      // An ending already decided carrying on (the slow-motion K.O. finishing, a podium closing).
      is(kind) { return this.outcome === kind; }
    };

    // ---------------------------------------------------------------------------------------
    // THE RUN CLOCK. One place moves a run's time: the mission countdown (app.timeLeft) and the
    // time played (app.elapsedSec: personal bests, pace curves, result times) advance together,
    // by the frame time of frames in which the run is actually played (driving, not paused, the
    // stage flow not holding the clock), scaled by the coach's slow-down. Cinematics, rescues,
    // pauses, flights, a backgrounded app and graphics recovery therefore count for neither.
    // Nothing else advances these two values (pickups and stage rules may still add or cap time);
    // a test in tools/qa/save_and_controls.cjs keeps it that way.
    // ---------------------------------------------------------------------------------------
    const RunClock = {
      // No suspended interval belongs to the first resumed frame, even if a
      // WebView delivered no RAF at all while it was in the background.
      syncFrameTime() { lastFrameMs = Math.max(lastFrameMs, performance.now()); },
      running() { return (typeof Gate === 'undefined' || Gate.foreground()) && app.mode === 'driving' && !app.paused && !StageFlow.holdsClock() && !FinalDuel.holdsClock(); },
      // A run's clock starts full and at zero played.
      start() { app.timeLeft = app.stageMaxSec; app.elapsedSec = 0; },
      advance(rawDt) {
        if (!this.running() || !(rawDt > 0)) return 0;
        const d = rawDt * CoachTutorial.timeScale();
        app.elapsedSec += d;
        app.timeLeft = Math.max(0, app.timeLeft - d);
        return d;
      }
    };

    function onBossBustedVictory() {
      const maxFinish = (app.superDashTimer > 0 || app.hyperWarpTimer > 0);
      if (typeof RamCombo !== 'undefined') { RamCombo.reset(); const cp = document.getElementById('comboPrompt'); if (cp) cp.classList.add('hidden'); }
      if (PhysicsArena.grind) PhysicsArena.grind = null;
      if (TrainingRun.active) { if (TrainingRun.monsterLive) TrainingRun.onDummyDown(); return; }
      if (staleRun()) { abandonStaleRun(); return; }
      const decided = typeof RunEnd === 'undefined' ? true : RunEnd.settle('win');
      if (!decided) return;
      // The racer's last heart (or the clock) went in this same frame: drop the K.O. that had started.
      if (decided === 'superseded' && TimeUpFX.active) TimeUpFX.cancel();
      const d = I18N[app.lang] || I18N.ko;
      SoundStudio.updateTensionTempo(60, false);
      SkyShow.celebrate(9);   // the city celebrates
      PhysicsArena.hitStopTimer = 0;

      // Stage intact Monster + charging Rider 20.5m back so Act 1 shows PRE-IMPACT CHARGE before Bullet-Time Impact & Shatter!
      const impactYaw = app.heading;
      const fwdX = Math.sin(impactYaw), fwdZ = Math.cos(impactYaw);
      let impX = app.px + fwdX * 12.0, impZ = app.pz + fwdZ * 12.0, impY = 0.04;

      const ringOut = Boolean(world.boss && world.boss.bridgeRingOut);
      if (world.boss && !ringOut) {
        const b = world.boss;
        impX = b.x;
        impZ = b.z;
        impY = b.y || 0.04;
        b.defeated = false;
        b.shatteredCompletely = false;
        if (b.mesh) {
          b.mesh.visible = true;
          b.mesh.rotation.set(0, impactYaw, 0);
          if (b.mesh.userData) {
            if (b.mesh.userData.bossArrow) b.mesh.userData.bossArrow.visible = false;
            if (b.mesh.userData.bossSkyPillar) b.mesh.userData.bossSkyPillar.visible = false;
            if (b.mesh.userData.bossSkyCore) b.mesh.userData.bossSkyCore.visible = false;
            if (b.mesh.userData.bossGroundRing) b.mesh.userData.bossGroundRing.visible = false;
          }
        }
        b.yaw = impactYaw;
        b.knockVx = 0; b.knockVz = 0; b.knockDispX = 0; b.knockDispZ = 0;
        // Start Monster 4.4m behind impact point, desperately fleeing into the collision point during Act 1!
        b.x = impX - fwdX * 4.4;
        b.z = impZ - fwdZ * 4.4;
        if (b.mesh) b.mesh.position.set(b.x, impY, b.z);
      }

      // Clear nearby civilian cars around the Matrix collision stage so nothing blocks the 300-deg camera orbit!
      if (Array.isArray(world.aiCars)) {
        world.aiCars.forEach((ac) => {
          if (ac.mesh && Math.hypot(ac.mesh.position.x - impX, ac.mesh.position.z - impZ) < 26.0) {
            ac.mesh.position.x += 120;
          }
        });
      }

      app.takedownYaw = impactYaw;
      app.takedownImpactX = impX;
      app.takedownImpactZ = impZ;
      app.takedownBaseY = impY;
      app.takedownBossStartX = impX - fwdX * 4.4;
      app.takedownBossStartZ = impZ - fwdZ * 4.4;
      app.takedownPlayerStartX = impX - fwdX * 21.5;
      app.takedownPlayerStartZ = impZ - fwdZ * 21.5;
      if (!ringOut) {
        app.px = app.takedownPlayerStartX;
        app.pz = app.takedownPlayerStartZ;
        if (playerRoot) {
          playerRoot.position.set(app.px, impY + 0.02, app.pz);
          playerRoot.rotation.set(0, impactYaw, 0);
        }
      }
      SoundStudio.playVoiceOrBoost(app.mountId);
      app.lastRunWon = true;

      refreshStoredTourProgress();
      const wasAlreadyCleared = Boolean(app.clearedRegions[app.activeCity.id]);
      if (!wasAlreadyCleared && !app.activeCity.isBonus && !app.activeCity.isFinal && !app.activeCity.isTutorial) {
        const nShard = countClearedWorldRegions() + 1;
        // Counts that open a bonus stage play that stage's story scene instead.
        if (![3, 7, 11].includes(nShard)) TourStory.onShard(nShard);
      }
      const firstConquest = !wasAlreadyCleared && countClearedWorldRegions() === 0;
      RetryCushion.won(app.activeCity.id);
      GameMode.noteWin();
      Journey.won(app.activeCity, wasAlreadyCleared);
      app.clearedRegions[app.activeCity.id] = true;
      const clearSec = Math.max(1.0, app.elapsedSec);
      const key = currentStageKey();
      const prevBest = app.records[key];
      const isNew = (!isFinite(prevBest) || prevBest <= 0 || clearSec < prevBest);
      if (isNew) {
        app.records[key] = Math.round(clearSec * 100) / 100;
      }
      PaceBook.onWin(isNew);
      savePbRecords();
      syncWorldTourProgressUI();
      renderCityChips();
      refreshLobbyBestLabel();

      // Automatically assign RANDOM next region (no manual user region selection after clearing 1 stage!)
      const nextRandCity = pickRandomNextRegionObject(app.activeCity.id);
      app.lockedNextCityId = nextRandCity.id;
      savePbRecords();
      syncWorldTourProgressUI();

      // If this victory completes ALL regions in GLOBE_CITIES, queue HERSOFT Grand Ending Credits!
      if (!wasAlreadyCleared && countClearedWorldRegions() >= GLOBE_CITIES.length) {
        app.justCompletedAllRegions = true;
      }

      const hpFrac = app.hearts / Math.max(1, app.maxHearts);
      const timeFrac = app.timeLeft / Math.max(1, app.stageMaxSec);
      // Stars: 1 = monster down in time, 2 = took less than half your hearts in damage,
      // 3 = PERFECT, not a single heart lost.
      const dmg = app.damageTaken || 0;
      const stars = dmg <= 0.001 ? 3 : (dmg < app.maxHearts / 2 ? 2 : 1);
      app.lastStarInfo = { stars, dmg };
      if (!app.cityStars) app.cityStars = {};
      const starsBefore = app.cityStars[app.activeCity.id] || 0;
      app.cityStars[app.activeCity.id] = Math.max(starsBefore, stars);
      // First conquest gift: two stars, so the garage always has a first part to offer (the
      // cheapest costs two, and a first win can earn just one).
      if (firstConquest && !app.cityStars[CARRY_KEY]) app.cityStars[FIRST_GIFT_KEY] = 2;
      savePbRecords();
      Trophies.onWin({ stars, maxFinish, timeLeft: app.timeLeft, replayGain: wasAlreadyCleared ? Math.max(0, stars - starsBefore) : 0 });
      const bTitle = world.boss ? getBossDisplayName(world.boss.spec) : '';

      app.pendingWinPoster = {
        stars,
        stamp: d.winStamp,
        title: `${app.activeCity.flag} ${bTitle}`,
        curVal: fmtSec(clearSec),
        deltaMsg: isNew ? d.newBest : d.clearTag,
        nextRandText: (() => { const nx = nextStopAfterWin(); return nx ? `${d.nextRandomLabel} ${nx.flag} ${getCityDisplayName(nx)}` : ''; })(),
        first: firstConquest,
        replay: (wasAlreadyCleared && !app.activeCity.isBonus && !app.activeCity.isFinal) || (!!app.activeCity.isFinal && SpecialStages.state.finalBeaten),
        starsGained: Math.max(0, stars - starsBefore)
      };
      // The final counts the moment it falls, not after the replay: quit during the takedown and
      // the game reopens with the ending to watch, not the battle to fight again (BUG-19).
      if (app.activeCity.isFinal && !SpecialStages.state.finalBeaten) {
        SpecialStages.completeFinal();
        app.finalJustWon = true;
        if (typeof CloudSave !== 'undefined') { CloudSave.markDirty(); CloudSave.flush && CloudSave.flush(); }
      }

      // Launch 4-Act Matrix Bullet-Time Highlight Finale (5.65s): Pre-Impact Charge -> 300-deg Bullet-Time Freeze -> 50-Part Shatter -> MISSION COMPLETE!
      app.takedownCamElapsed = 0;
      app.takedownCamDuration = 5.65;
      app.takedownImpactDone = false;
      app.takedownStage2Done = false;
      app.takedownStage3Done = false;
      app.missionBannerShown = false;

      if (ringOut) { BridgeFallFX.start(world.boss); return; }

      document.getElementById('drivingHud').classList.add('hidden');
      const mcWrap = document.getElementById('missionCompleteEmblemWrap');
      if (mcWrap) mcWrap.classList.add('hidden');
      const camTag = document.getElementById('replayCameraTag');
      if (camTag) camTag.textContent = app.lang === 'en' ? '🎬 HIGHLIGHT · PRE-IMPACT CHARGE' : '🎬 하이라이트 · 충돌 직전 돌격';
      const progBar = document.getElementById('replayProgressBar');
      if (progBar) progBar.style.width = '0%';
      document.getElementById('highlightReplayOverlay').classList.remove('hidden');
      app.mode = 'finalTakedownCam';
      WinClips.start();   // record the takedown for the ending's tour
    }

    function onHeartsZeroFinishRun() {
      if (typeof RamCombo !== 'undefined') RamCombo.reset();  // never carry a combo label into another screen or run
      if (BonusRunner.active) {
        if (!(typeof RunEnd === 'undefined' || RunEnd.settle('loss'))) return;
        // Out of hearts in a bonus stage: the same slow-motion wreck as any other stage, then the retry poster.
        const en = app.lang === 'en';
        BonusRunner._hud(false);
        TimeUpFX.start(() => { if (BonusRunner.active) BonusRunner.finish(false); }, 'ko',
          BonusRunner.active === BonusEscape ? (en ? 'The Titan caught you. Get away this time!' : '타이탄에게 잡혔어요. 이번엔 꼭 벗어나요!') : undefined);
        return;
      }
      if (typeof FirstRun !== 'undefined' && FirstRun.tryLastStand()) return;
      if (!(typeof RunEnd === 'undefined' || RunEnd.settle('loss'))) return;
      app.lastRunWon = false;
      // Like losing a fighting-game round: a slow-motion K.O. first, then the retry question.
      TimeUpFX.start(() => showWreckResult(), 'ko');
    }

    function showWreckResult() {
      if (staleRun()) { abandonStaleRun(); return; }
      if (!(typeof RunEnd === 'undefined' || RunEnd.is('loss'))) return;   // the run ended another way after all
      const d = I18N[app.lang] || I18N.ko;
      if (app.activeCity) RetryCushion.lost(app.activeCity.id);
      if (app.activeCity) Journey.lost(app.activeCity.id);
      app.mode = 'stageClear';
      app.lastRunWon = false;
      app.speed = 0;
      showResultPoster(
        0,
        d.loseHeartStamp,
        `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`,
        '0 ❤️',
        d.retryTag,
        false
      );
      ResultBrief.show('wreck');
    }

    // Damage that builds up hit by hit on animal and bike mounts (the car has its own crumple):
    // the coat or paint gets darker and scuffed, and the gait starts to limp and lean.
    const MountWear = {
      _cache: new Map(), _shade: new THREE.Color(0x3b2f2a),
      update(m, nowSec, move) {
        if (!m) return;
        const isCar = app.mountId === 'car';
        const dmg = isCar ? 0 : Math.min(1, Math.max(0, 1 - app.hearts / Math.max(1, app.maxHearts)));
        let c = this._cache.get(m);
        if (!c) {
          c = { mats: [], last: -1 };
          const seen = new Set();
          m.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            if (m.userData.rider && (o === m.userData.rider || isDescendant(o, m.userData.rider))) return;
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((mt) => {
              if (mt && mt.color && !seen.has(mt)) { seen.add(mt); c.mats.push([mt, mt.color.clone()]); }
            });
          });
          this._cache.set(m, c);
        }
        const q = Math.round(dmg * 20) / 20;
        if (q !== c.last) {
          c.last = q;
          const k = q * 0.52;
          c.mats.forEach(([mt, base]) => mt.color.copy(base).lerp(this._shade, k));
        }
        // Limp: a hitch in the stride that grows with damage, plus a slight lean to one side.
        m.rotation.z = isCar ? 0 : dmg * (0.05 + 0.09 * Math.max(0, Math.sin(nowSec * 7.5)) * move);
      }
    };
    function isDescendant(o, root) { for (let p = o.parent; p; p = p.parent) if (p === root) return true; return false; }

    // TIME UP: the world slows to a stop and drains of colour, a falling buzzer rings out under a
    // big TIME UP slam, the monster rolls away, and then the retry question appears.
    const TimeUpFX = {
      active: false, t: 0, done: null,
      start(done, kind, subText) {
        this.active = true; this.t = 0; this.done = done; this.kind = kind || 'time';
        app.mode = 'timeUp';
        const ko = this.kind === 'ko';
        if (ko) {
          // The wreck itself: sparks and smoke at the car, a hard shake, then everything slows down.
          FXPool.spawnBurst && FXPool.spawnBurst(app.px, 1.2, app.pz, 0xf97316, 40);
          FXPool.spawnMetalDebris && FXPool.spawnMetalDebris(app.px, 1.0, app.pz, 0x94a3b8, 0xf8fafc, 10);
          FeelFX.rollTrauma = 1;
          SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.0, true);
          if (navigator.vibrate) { try { navigator.vibrate([90, 60, 160]); } catch (e) {} }
        }
        document.getElementById('drivingHud').classList.add('hidden');
        let el = document.getElementById('timeUpOverlay');
        if (!el) { el = document.createElement('div'); el.id = 'timeUpOverlay'; document.body.appendChild(el); }
        const en = app.lang === 'en';
        const b = world.boss, hpPct = b ? Math.round(b.hp / Math.max(1, b.maxHp) * 100) : 0;
        const close = hpPct <= 30;
        const sub = subText ? subText : ko
          ? (en ? (close ? `So close! Only ${hpPct}% left on the monster` : `The monster still has ${hpPct}%. Again!`) : (close ? `아깝다! 몬스터 체력 ${hpPct}%만 남았어요` : `몬스터 체력 ${hpPct}%. 다시 붙어 봐요!`))
          : (en ? (close ? `So close! The monster escaped with ${hpPct}%` : `The monster got away with ${hpPct}% left...`) : (close ? `아깝다! 몬스터가 체력 ${hpPct}%로 겨우 도망쳤어요` : `몬스터가 체력 ${hpPct}%를 남기고 달아났어요...`));
        el.innerHTML = `<div class="tu-word">${ko ? 'K.O.' : 'TIME UP'}</div><div class="tu-sub">${sub}</div>`;
        el.className = ''; void el.offsetWidth; el.classList.add('tu-show');
        if (ko) el.classList.add('tu-ko');
        this._sound();
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        if (SoundStudio.duckMusic) SoundStudio.duckMusic(0.15, 3.0);
      },
      _sound() {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const ctx = ss.ctx, t = ctx.currentTime + 0.02;
        const verb = TitleIntro._longVerb ? TitleIntro._longVerb(ctx) : null;
        const out = ctx.createGain(); out.gain.value = 0.8; out.connect(ss.sfxGain); if (verb) out.connect(verb);
        // Falling two-tone buzzer.
        [[523.25, 0], [392, 0.32]].forEach(([f, d]) => {
          const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
          o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 1800;
          o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + d + 1.4);
          g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0.09, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 1.5);
          o.connect(lp).connect(g).connect(out); o.start(t + d); o.stop(t + d + 1.55);
        });
        // Low hit and a long, fading minor chord.
        const boom = ctx.createOscillator(), bg = ctx.createGain();
        boom.type = 'sine'; boom.frequency.setValueAtTime(90, t); boom.frequency.exponentialRampToValueAtTime(32, t + 1.2);
        bg.gain.setValueAtTime(0.5, t); bg.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
        boom.connect(bg).connect(ss.sfxGain); boom.start(t); boom.stop(t + 1.45);
        const pg = ctx.createGain(); pg.gain.setValueAtTime(0.0001, t + 0.6); pg.gain.linearRampToValueAtTime(0.045, t + 1.0); pg.gain.exponentialRampToValueAtTime(0.0005, t + 3.4);
        pg.connect(out);
        [220, 261.63, 329.63].forEach((f) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(pg); o.start(t + 0.6); o.stop(t + 3.5); });
      },
      update(rawDt) {
        if (!this.active) return;
        this.t += rawDt;
        const k = Math.min(1, this.t / 1.2);
        if (this.kind === 'ko' && typeof playerRoot !== 'undefined' && playerRoot) {
          // Slow-motion tumble of the wrecked car.
          playerRoot.rotation.z += rawDt * 0.9 * Math.max(0, 1 - this.t / 2);
          if (Math.random() < 0.25) FXPool.spawnDriftPuff && FXPool.spawnDriftPuff(app.px, 1.4, app.pz, 0x334155);
        }
        // Slow push-in on the frozen scene, colour draining away.
        FeelFX.desat = Math.max(FeelFX.desat, 0.85 * k);
        camera.fov = Math.max(38, camera.fov - rawDt * 6); camera.updateProjectionMatrix();
        const b = world.boss;
        if (b && b.mesh && !b.defeated) {
          const sp = (b.curSpd || 20) * Math.max(0, 1 - k * 0.7) * 0.6;
          b.x += Math.sin(b.yaw) * sp * rawDt; b.z += Math.cos(b.yaw) * sp * rawDt;
          b.mesh.position.x = b.x; b.mesh.position.z = b.z;
        }
        if (this.t > (this.kind === 'ko' ? 3.0 : 2.6)) {
          this.active = false;
          if (this.kind === 'ko' && typeof playerRoot !== 'undefined' && playerRoot) playerRoot.rotation.z = 0;
          const el = document.getElementById('timeUpOverlay'); if (el) el.className = 'hidden';
          const f = this.done; this.done = null;
          if (f) f();
        }
      },
      cancel() { this.active = false; this.done = null; const el = document.getElementById('timeUpOverlay'); if (el) el.className = 'hidden'; }
    };

    function onTimeUpFinishRun() {
      if (staleRun()) { abandonStaleRun(); return; }
      if (typeof RamCombo !== 'undefined') RamCombo.reset();  // never carry a combo label into another screen or run
      if (BonusRunner.active) { BonusRunner.finish(true); return; }
      if (!TimeUpFX.active && app.mode === 'driving') {
        if (!(typeof RunEnd === 'undefined' || RunEnd.settle('time'))) return;
        TimeUpFX.start(() => onTimeUpFinishRun());
        return;
      }
      if (!(typeof RunEnd === 'undefined' || RunEnd.is('time'))) return;   // the run ended another way after all
      const d = I18N[app.lang] || I18N.ko;
      app.mode = 'stageClear';
      app.lastRunWon = false;
      if (app.activeCity) RetryCushion.lost(app.activeCity.id);
      if (app.activeCity) Journey.lost(app.activeCity.id);
      app.speed = 0;
      showResultPoster(
        0,
        d.loseTimeStamp,
        `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`,
        '00.0',
        d.retryTag,
        false
      );
      ResultBrief.show('time');
    }

    function placePlayerOnStartingStreet() {
      PaceBook.stop();
      MonsterKit.reset();
      CityEvents.reset();
      SeaRun.reset();
      FinalDuel.cleanup();
      if (typeof FirstRun !== 'undefined') FirstRun.reset();
      if (typeof RamCombo !== 'undefined') RamCombo.reset();  // never carry a combo label into another screen or run
      let startEdge = world.edges[0];
      let bestScore = Infinity;
      // Start on the city's main road network, never on a cut-off fragment of map data.
      if (typeof BossNav !== 'undefined') BossNav.build();
      const mainOnly = typeof BossNav !== 'undefined' && world.edges.some((e) => !e.isBridge && e.len >= 95 && BossNav.inMain(e));
      // Start facing the city's signature landmark, so the first thing on screen says where you are.
      const spots = world.landmarkSpots || [];
      const mark = spots.find((s) => s.model) || spots[0] || null;
      world.edges.forEach((e) => {
        if (e.isBridge) return;
        if (mainOnly && !BossNav.inMain(e)) return;
        const d = Math.hypot((e.ax + e.bx) * 0.5, (e.az + e.bz) * 0.5);
        const lenPenalty = e.len >= 95 ? 0 : 480;
        let lookPenalty = 0;
        if (mark) {
          const lx = mark.x - e.ax, lz = mark.z - e.az, ll = Math.hypot(lx, lz), el = Math.hypot(e.dx, e.dz) || 1;
          if (ll > 40) lookPenalty = 150 * Math.max(0, 1 - (lx * e.dx + lz * e.dz) / (ll * el) - 0.18);
        }
        if (d + lenPenalty + lookPenalty < bestScore) {
          bestScore = d + lenPenalty + lookPenalty;
          startEdge = e;
        }
      });
      world.startEdgeRef = startEdge;
      SunRig.axis = startEdge ? Math.atan2(startEdge.dx, startEdge.dz) : null;
      if (startEdge) {
        // The first clear spot along the road from its start: never inside or against a solid.
        const r0 = ((MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.25) + 1.5;
        let t0 = 0.06;
        for (let t = 0.06; t <= 0.5; t += 0.02) {
          if (!PhysicsArena.wallAt(startEdge.ax + startEdge.dx * t, startEdge.az + startEdge.dz * t, r0, 0.5)) { t0 = t; break; }
        }
        app.px = startEdge.ax + startEdge.dx * t0;
        app.pz = startEdge.az + startEdge.dz * t0;
        app.heading = Math.atan2(startEdge.dx, startEdge.dz);
      } else {
        app.px = 0; app.pz = 0; app.heading = 0;
      }

      if (typeof RunEnd !== 'undefined') RunEnd.begin();   // every run starts here: a fresh outcome
      const m = MOUNTS[app.mountId];
      const affM = (typeof CITY_MOUNT_AFFINITY !== 'undefined' && app.activeCity) ? CITY_MOUNT_AFFINITY[app.activeCity.id] : null;
      const cityMatch = !!(affM && affM[0] === app.mountId);
      const perkHearts = (typeof SpecialStages !== 'undefined' && app.activeCity && !app.activeCity.isTutorial) ? (SpecialStages.perks().hearts || 0) : 0;
      app.maxHearts = GameMode.hearts(m.maxHearts + (cityMatch ? 1 : 0) + perkHearts + ((app.activeCity && !app.activeCity.isTutorial) ? Parts.extraHearts() : 0), app.activeCity);
      app.hearts = app.maxHearts;
      app.invulnTimer = 0;
      app.hurtWinceTimer = 0;
      app.damageSlowTimer = 0;
      app.waterSubmergeOffset = 0;
      app.wasInWater = false;
      app.py = 0.0;
      app.speed = 0;
      app.throttleHoldSec = 0;
      app.boostGauge = cityMatch ? 40 : 16;
      app.damageTaken = 0;
      app.hitCombo = 0;
      app.boostRechargeDelay = 0;
      app.superDashTimer = 0;
      app.hyperWarpTimer = 0;
      app.boostTimer = 0;
      app.reflexSlowTimer = 0;
      app.reflexSlowCooldown = 0;
      app.stageMaxSec = (app.activeCity && app.activeCity.stageSec) || CHALLENGE_PROFILE.stageSec;
      // Onboarding: the first five regular cities give a few extra seconds (8, 8, 6, 4, 2), so new players
      // learn to chase at full speed instead of being slowed down. The second city keeps the full 8:
      // new players mostly lose it on the clock. Retries after a loss add 3 s each (max 3).
      if (app.activeCity && !app.activeCity.isBonus && !app.activeCity.isFinal && !app.activeCity.isTutorial && !app.activeCity.stageSec) {
        // The step is counted here: app.currentStageStep is only set later in the city build, so
        // reading it gave the previous stage's value (and +8 s on the first stage after every app start).
        const st = stageStepFor(app.activeCity), n = (typeof RetryCushion !== 'undefined') ? (RetryCushion.streak[app.activeCity.id] || 0) : 0;
        app.stageMaxSec += (st <= 1 ? 8 : Math.max(0, 10 - 2 * st)) + 3 * Math.min(3, n);
      }
      app.stageMaxSec = GameMode.seconds(app.stageMaxSec, app.activeCity);
      if (app.activeCity && app.activeCity.isFinal && typeof RetryCushion !== 'undefined') app.stageMaxSec += 5 * Math.min(3, RetryCushion.streak[app.activeCity.id] || 0);
      app.timeLeft = app.stageMaxSec;
      // Reward from a cleared bonus stage applies to the next real stage.
      if (app.bonusReward && app.activeCity && !app.activeCity.isBonus && !app.activeCity.isTutorial) {
        app.maxHearts += app.bonusReward.hearts || 0;
        app.hearts = app.maxHearts;
        app.boostGauge = Math.min(100, app.boostGauge + (app.bonusReward.bp || 0));
        app.bonusRewardShow = app.bonusReward;
        app.bonusReward = null;
      }
      app.lastUrgentSec = -1;
      app.telemetry = { avgSpeedRatio: 0.88, cleanHits: 0, crashesTaken: 0, boostsUsed: 0 };

      RideDamage.mend(1); FXPool.sweepDebris();
      syncMascotExpressionAndHeartDamage(false, 0);
      SoundStudio.updateTensionTempo(50, false);
      renderTopRightHearts();
      renderSegmentedBoostBar(app.boostGauge, false);
      app.elapsedSec = 0;
    }

    // =========================================================================
    // 9D. 3D GLOBE CITY SELECTION WITH LEVER LIGHT + TRANSLUCENT HALO CIRCLE!
    // =========================================================================
    // Three-star badge (earned stars gold, the rest dim) for the globe levers.
    function makeStarBadgeSprite(n) {
      const c = document.createElement('canvas'); c.width = 192; c.height = 64;
      const x = c.getContext('2d');
      x.font = '900 52px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (let i = 0; i < 3; i++) {
        x.lineWidth = 7; x.strokeStyle = '#422006'; x.strokeText('★', 32 + i * 64, 34);
        x.fillStyle = i < n ? '#facc15' : 'rgba(148,163,184,0.55)';
        x.fillText('★', 32 + i * 64, 34);
      }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: true }));
      sp.scale.set(2.7, 0.9, 1);
      return sp;
    }
    function starText(n) { return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n)); }

    // A conquered city stays open: it can be picked again to raise its stars and its best time.
    // "Done" only decides where the lobby looks by itself (the next city still to conquer).
    function isCityDone(c) { return !!(c && app.clearedRegions[c.id]) && countClearedWorldRegions() < GLOBE_CITIES.length; }
    // Where the lobby looks by itself: the city drawn for the last win (the one the result card and the
    // automatic flight announced), else the first city still to conquer.
    function firstOpenCity() {
      const drawn = GLOBE_CITIES.find((c) => c.id === app.lockedNextCityId);
      if (drawn && !app.clearedRegions[drawn.id]) return drawn;
      return GLOBE_CITIES.find((c) => !isCityDone(c)) || GLOBE_CITIES[0];
    }
    // The stage that START will launch no matter which city is picked: the Antarctic final once
    // every city is cleared, or the mandatory Titan escape. The lobby must show that stage, not
    // a city the player cannot actually go to (it used to say Gwanghwamun and then fly to Antarctica).
    // The stage that comes after a win: a bonus stage when one is due, the final or the escape when
    // it is waiting, otherwise the random city picked for this win. The result card, the auto-flight
    // and the continue button all ask here, so they agree (BUG-09).
    function nextStopAfterWin() {
      refreshStoredTourProgress();
      return SpecialStages.pickNext() || pendingSpecialCity() || ensureLockedRandomRegion();
    }

    function pendingSpecialCity() {
      // the Titan escape comes before the final, however the 15 cities were gathered
      const must = SpecialStages.mandatory();
      if (must) return must;
      if (countClearedWorldRegions() >= GLOBE_CITIES.length && !SpecialStages.state.finalBeaten) return FINAL_CITY;
      return null;
    }

    // Match the cloud-merge lobby rules when progress instead arrives through
    // browser storage. Do not redirect a city build or an in-progress race.
    function refreshLocalLobbyProgress() {
      if (!lobbyEntryAvailable() || !refreshStoredTourProgress() || !Parts.refreshLocal()) return false;
      const pending = pendingSpecialCity(), selected = app.activeCity;
      const replay = pending === FINAL_CITY && GLOBE_CITIES.includes(selected)
        && app._replayPick === selected.id;
      if (pending && !replay && selected !== pending) focusGlobeOnCity(pending, false, true);
      else if (!pending && (selected === BONUS_CITY || (selected === FINAL_CITY && countClearedWorldRegions() < GLOBE_CITIES.length))) {
        focusGlobeOnCity(firstOpenCity(), false, true);
      }
      else syncDriveBtn();
      syncWorldTourProgressUI();
      renderCityChips();
      refreshLobbyBestLabel();
      return true;
    }

    function focusGlobeOnCity(city, playConfirmSfx, allowProgrammatic) {
      if (app.cityLoading || (!allowProgrammatic && !lobbyEntryAvailable())) return;   // the city being loaded stays the one picked
      // Only the Titan escape is forced. With the final waiting, conquered cities can still be
      // replayed first (for stars), and the final has its own chip to come back to.
      const must = SpecialStages.mandatory();
      if (!allowProgrammatic && must && city.id !== must.id) {
        SoundStudio.playBoostEmptyClick && SoundStudio.playBoostEmptyClick();
        if (typeof CloudSave !== 'undefined' && CloudSave._toast) CloudSave._toast(app.lang === 'en' ? `${must.flag} ${getCityDisplayName(must)} comes first!` : `${must.flag} ${getCityDisplayName(must)}부터 통과해야 해요!`);
        city = must;
      }
      if (allowProgrammatic && isCityDone(city) && app.mode === 'globe') city = firstOpenCity();
      app._replayPick = allowProgrammatic ? null : city.id;   // a city the player chose by hand
      if (isRandomTourLocked() && !allowProgrammatic) {
        const lockedC = ensureLockedRandomRegion();
        if (city.id !== lockedC.id) {
          SoundStudio.playUiTick();
          return;
        }
      }
      app.activeCity = city;
      const foundIdx = GLOBE_CITIES.findIndex((x) => x.id === city.id);
      if (foundIdx >= 0) app.cityIndex = foundIdx;
      if (playConfirmSfx) SoundStudio.playUiConfirmSweep();
      SoundStudio.setCityBgmProfile(city);

      app.targetGlobeRotY = -(city.lon + 90) * (Math.PI / 180);
      app.targetGlobeRotX = Math.max(-0.8, Math.min(0.85, city.lat * (Math.PI / 180) * 0.65));
      try { GlobeSpin.vy = 0; GlobeSpin.vx = 0; GlobeSpin.idle = 0; } catch (e) { /* not ready during boot */ }

      document.getElementById('selectedCoordsText').textContent = `${Math.abs(city.lat).toFixed(1)}°${city.lat >= 0 ? 'N' : 'S'} ${Math.abs(city.lon).toFixed(1)}°${city.lon >= 0 ? 'E' : 'W'}`;
      document.getElementById('selectedCityTitle').textContent = `${city.flag} ${getCityDisplayName(city)}`;

      const bSpec = getEffectiveBossSpec(city);
      document.getElementById('lobbyBossEmoji').textContent = bSpec.emoji;
      document.getElementById('lobbyBossName').textContent = getBossDisplayName(bSpec);
      updateBossCardStats(city);
      refreshLobbyBestLabel();
      Passport.lobbyTip(city);

      document.querySelectorAll('.city-chip').forEach((ch) => {
        const isAct = ch.dataset.cityId === city.id;
        ch.classList.toggle('active', isAct);
        if (isAct && ch.scrollIntoView) ch.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });

      // Position Lever Light + Translucent Halo Circle right on Selected Lever!
      const surfPos = latLonToSphereVec3(city.lat, city.lon, 22.0);
      const normal = surfPos.clone().normalize();
      if (globeGroup && globeGroup.userData.selectorAura) {
        const aura = globeGroup.userData.selectorAura;
        aura.position.copy(surfPos);
        aura.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        aura.userData.popPhase = 1.0;
        aura.visible = true;
      }

      refreshGlobePins(city);
      syncDriveBtn();
      syncLiveCityWeatherAndTime(city, app.liveSyncEnabled);
    }

    // The globe levers show the tour at a glance: a city still held by its monster stands up red; a
    // conquered city's lever is thrown (bent over and pushed down into its collar) with a grey knob,
    // under its earned stars; the selected city glows yellow (thrown or not). Called whenever the
    // selection or the tour's progress changes (syncWorldTourProgressUI), so progress that arrives
    // from another tab or device, or a new tour, shows at once.
    function refreshGlobePins(sel = app.activeCity) {
      if (typeof pinMeshes === 'undefined' || !Array.isArray(pinMeshes) || !pinMeshes.length) return;
      pinMeshes.forEach((pm, idx) => {
        const cItem = GLOBE_CITIES[idx];
        if (!cItem || !pm.userData.headMat) return;
        const isSel = !!sel && cItem.id === sel.id;
        const isClr = Boolean(app.clearedRegions[cItem.id]);
        pm.userData.headMat.color.setHex(isSel ? 0xfef08a : (isClr ? 0x64748b : 0xf43f5e));
        pm.userData.headMat.emissive.setHex(isSel ? 0xfacc15 : (isClr ? 0x000000 : 0x881337));
        pm.userData.headMat.emissiveIntensity = isSel ? 1.28 : (isClr ? 0 : 0.22);
        pm.scale.setScalar(isSel ? 1.24 : 1.0);
        const lp = pm.userData.leverPivot;
        if (lp) {
          lp.rotation.set(0, 0, isClr ? 1.25 : 0);
          lp.position.y = isClr ? 0.1 : 0.24;
          lp.scale.set(1, isClr ? 0.7 : 1, 1);
        }
        // Earned stars float over a conquered city's lever.
        const nStars = isClr ? Math.max(1, (app.cityStars || {})[cItem.id] || 1) : 0;
        if (nStars && pm.userData.starCount !== nStars) {
          if (pm.userData.starMark) pm.remove(pm.userData.starMark);
          pm.userData.starMark = makeStarBadgeSprite(nStars);
          pm.userData.starMark.position.y = 1.9;
          pm.add(pm.userData.starMark);
          pm.userData.starCount = nStars;
        }
        if (pm.userData.starMark) pm.userData.starMark.visible = !!nStars;
      });
    }

    function refreshLobbyBestLabel() {
      const goals = document.getElementById('lobbyStarGoals');
      if (goals && app.activeCity) {
        const got = (app.cityStars || {})[app.activeCity.id] || 0, en = app.lang === 'en';
        const items = [[1, en ? 'Clear' : '격파'], [2, en ? 'Half ❤️' : '하트 절반'], [3, en ? 'No damage' : '무피해']];
        goals.innerHTML = items.map(([n, t]) => `<span class="${got >= n ? 'text-amber-600' : 'text-amber-950/35'}">${'★'.repeat(n)} ${t}</span>`).join('');
      }
      const best = app.records[currentStageKey()];
      document.getElementById('selectedBestRecord').textContent = (isFinite(best) && best > 0) ? fmtSec(best) : '--:--.--';
      const hudBest = document.getElementById('hudBestTime');
      if (hudBest) hudBest.textContent = (isFinite(best) && best > 0) ? `⭐ ${fmtSec(best)}` : '⭐ --';
    }

    // Touch controls follow the input device, not the screen width (landscape phones are > 768px wide).
    function applyInputLayout() {
      const touch = CoachTutorial.isTouch();
      const steer = document.getElementById('mSteerPad');
      const act = document.getElementById('mActionPad');
      const sk = document.getElementById('hudSkillBtn');
      if (steer) { steer.classList.toggle('hidden', !touch); steer.classList.toggle('flex', touch); }
      if (act) { act.classList.remove('hidden'); act.classList.add('grid'); }
      const chord = document.querySelector('#mSkillBtn .skill-chord');
      if (chord) chord.textContent = '';
      if (sk) { sk.classList.toggle('hidden', touch); sk.classList.toggle('flex', !touch); }
      document.body.classList.toggle('touch-ui', touch);
      document.body.classList.toggle('short-h', window.innerHeight < 560);
    }

    // Short landscape screens: shrink lobby panels so START stays on screen.
    function fitLobbyToViewport() {
      const ui = document.getElementById('globeLobbyUI');
      if (!ui) return;
      const kids = Array.from(ui.children);
      kids.forEach((k) => { k.style.zoom = ''; });
      const mid = kids[1];
      if (mid) mid.classList.remove('hidden');
      const need = kids.reduce((s, k) => s + k.getBoundingClientRect().height, 0) + 24;
      const avail = window.innerHeight;
      if (need <= avail) return;
      let z = avail / need;
      if (z < 0.78 && mid) {
        mid.classList.add('hidden');
        const need2 = kids.reduce((s, k) => s + (k === mid ? 0 : k.getBoundingClientRect().height), 0) + 24;
        z = Math.min(1, avail / need2);
      }
      z = Math.max(0.6, z);
      kids.forEach((k) => { if (k !== mid || !mid.classList.contains('hidden')) k.style.zoom = String(z.toFixed(3)); });
    }

    function syncAutoGasUI() {
      const gas = document.getElementById('mGasBtn');
      if (gas) gas.classList.toggle('hidden', !!app.autoGas);
      const opt = document.getElementById('optAutoGasBtn');
      if (opt) opt.textContent = app.autoGas ? 'ON' : 'OFF';
    }

    function syncMountSkillInfo() {
      const box = document.getElementById('mountSkillInfo');
      const d = MOUNT_SKILLS[app.mountId];
      if (!box || !d) return;
      const en = app.lang === 'en';
      box.querySelector('[data-msi-skill]').textContent = `${d.icon} ${en ? 'MAX DASH' : '게이지 MAX 대시'}: ${en ? d.en : d.ko}`;
      box.querySelector('[data-msi-desc]').textContent = en ? d.descEn : d.descKo;
      box.querySelector('[data-msi-passive]').textContent = `★ ${en ? d.passiveEn : d.passiveKo} · ⚠️ ${en ? d.weakEn : d.weakKo}`;
      box.querySelector('[data-msi-stat]').textContent = en ? d.statEn : d.statKo;
      // Fitted parts for this mount, plus a shortcut into the garage.
      let pr = box.querySelector('[data-msi-parts]');
      if (!pr) {
        pr = document.createElement('span'); pr.setAttribute('data-msi-parts', '');
        pr.className = 'flex items-center gap-1.5 text-amber-200';
        box.appendChild(pr);
        pr.addEventListener('click', Gate.onInput((ev) => { if (ev.target.closest('button')) { ev.stopPropagation(); StarShop.open(); } }));
      }
      if (typeof Parts === 'undefined' || !Parts.open()) { pr.innerHTML = ''; return; }
      const star = (n, max) => '●'.repeat(n) + '○'.repeat(max - n);
      pr.innerHTML = `<span>🔥${star(Parts.lv('engine'), 3)}</span><span>🛡️${star(Parts.lv('body'), 3)}</span><span>🔱${star(Parts.lv('ram'), 3)}</span><span>💠${star(Parts.core(app.mountId), 2)}</span>` +
        `<button type="button" class="gold-btn rounded-full px-2 py-0.5 text-[11px] font-arcade">🔧 ${en ? 'UPGRADE' : '부품 강화'}</button>`;
    }

    function pickMount(mId, playSfx) {
      if (!MOUNTS[mId]) return;
      app.mountId = mId;
      syncMountSkillInfo();
      MountSkills.syncButton();
      Object.keys(mountMeshes).forEach((k) => { mountMeshes[k].visible = (k === mId); });
      try { ShadowCasters.trim(mountMeshes[mId]); } catch (e) {}
      document.querySelectorAll('.mount-choice').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mount === mId);
      });
      refreshLobbyBestLabel();
      if (playSfx) {
        SoundStudio.playUiConfirmSweep();
        SoundStudio.playVoiceOrBoost(mId);
      }
    }

    // One city load at a time: a second START (or a city tap) while a city is loading does nothing,
    // and START is disabled until the load ends, whether it worked or not.
    let cityLoadRun = null;
    // Lobby START, DRIVE and TRAINING share the same entry slot. A flight
    // loads behind the animation, so cityLoading alone does not own the slot.
    function lobbyEntryAvailable() {
      // The difficulty picker, opening story and freeze cinematic also own
      // lobby continuation even though their mode remains 'globe'.
      return app.mode === 'globe' && !app.cityLoading && !cityLoadRun && !StageTransit.active
        && !(typeof GameMode !== 'undefined' && GameMode._onPick)
        && !(typeof Story !== 'undefined' && Story.active)
        && !(typeof FreezeCine !== 'undefined' && FreezeCine.active);
    }
    // City drive: a freed city can be driven freely, with no monster, from the lobby's DRIVE button.
    function canCityDrive(c) { return !!(c && app.clearedRegions[c.id] && !c.isBonus && !c.isFinal && !c.isTutorial && GLOBE_CITIES.indexOf(c) >= 0); }
    function syncDriveBtn() {
      const btn = document.getElementById('lobbyDriveBtn');
      if (btn) btn.classList.toggle('hidden', !canCityDrive(app.activeCity));
    }
    function startCityDrive() {
      if (!lobbyEntryAvailable() || !refreshStoredTourProgress() || !canCityDrive(app.activeCity)) return;
      app.cityDriveNext = app.activeCity.id;
      return flyIntoCity();
    }

    // START and DRIVE on the globe: the jet flies to the city picked while it loads (StageTransit), as after a win.
    function flyIntoCity() {
      if (!lobbyEntryAvailable()) return;
      const from = StageTransit.comesFrom(app.activeCity);
      if (!from) return launchDiveIntoCity();
      if (!refreshStoredTourProgress() || !Parts.refreshLocal()) return;
      const drive = app.cityDriveNext;
      prepareCityRun();
      app.cityDriveNext = drive;
      StageTransit.begin(from, app.activeCity, true);
    }

    function launchDiveIntoCity() {
      if (cityLoadRun) return cityLoadRun;
      if (!refreshStoredTourProgress() || !Parts.refreshLocal()) return;
      const buttons = ['launchOpenWorldBtn', 'lobbyTrainingBtn', 'lobbyDriveBtn'].map(id => document.getElementById(id)).filter(Boolean);
      app.cityLoading = true;
      buttons.forEach(btn => { btn.disabled = true; });
      cityLoadRun = (async () => {
        let failed = false;
        try { await loadAndDiveIntoCity(); }
        catch (err) { failed = true; console.warn('City load failed', err); }
        finally {
          cityLoadRun = null; app.cityLoading = false;
          buttons.forEach(btn => { btn.disabled = false; });
        }
        // Unlock focusGlobeOnCity before returning to the lobby.
        if (failed || staleRun()) recoverCityLoad();
      })();
      return cityLoadRun;
    }

    function recoverCityLoad() {
      app.cityDriveNext = null;
      const banner = document.getElementById('osmLoadingBanner');
      if (banner) banner.classList.add('hidden');
      if (staleRun()) { returnFromOldTour(); return; }
      returnToEarthGlobe();
      CloudSave._toast(app.lang === 'en' ? 'Could not load the city. Please try again.' : '도시를 불러오지 못했어요. 다시 시도해 주세요.');
    }

    // Everything of the last run ends and the next one starts clean, before its city loads.
    function prepareCityRun() {
      TourScope.newRun();
      Journey.flushPending();
      app.runTour = currentTourId();   // the tour this run belongs to (BUG-20)
      if (app.activeCity && app.activeCity.forceWeather) syncLiveCityWeatherAndTime(app.activeCity, true);
      StageFlow.abort();
      WaterSplashFX.clear();
      if (!(app.activeCity && app.activeCity.isTutorial)) TrainingRun.abort();
      else { TrainingRun.active = false; document.body.classList.remove('phase-training'); }
      AutoAdvance.cancel();
      FeelFX.resetForStage();
      { const tip = document.getElementById('uiHoverTooltip'); if (tip) { tip.style.opacity = '0'; tip.classList.add('hidden'); } }
      app.paused = false;
      document.getElementById('optionsModal').classList.add('hidden');
      document.getElementById('highlightReplayOverlay').classList.add('hidden');
    }

    async function loadAndDiveIntoCity() {
      prepareCityRun();
      SoundStudio.playUiConfirmSweep();
      if (app.activeCity && !app.activeCity.isTutorial) StageTransit.at = app.activeCity;
      // The dive goes on only while this run is current (not left, not replaced by a newer tour).
      const task = TourScope.task('run', () => !staleRun());
      try { await task.until(buildCityOpenWorld(app.activeCity, task.valid)); }
      catch (e) { if (TourScope.ended(e)) return; throw e; }

      document.getElementById('globeLobbyUI').classList.add('hidden');
      document.getElementById('stageFinishModal').classList.add('hidden');
      app.mode = 'diving';
      app.dive = null; app.diveStarted = false;
      TourStory.playNext();   // a story line still waiting (no flight and no globe since the last win)
    }

    // =========================================================================
    // 9E. 2-ACT STAGE INTRO CINEMA:
    //     Act 1 (0..2.8s): Villain Monster Rampage + English Announcer Briefing!
    //     Act 2 (2.8..4.35s): Camera Swoop to Your Rider + Signature Roar (`부르릉!`)!
    // =========================================================================
    function enterBossIntroCutscene(quiet) {   // quiet: straight on into the chase, so no alarm call
      const d = I18N[app.lang] || I18N.ko;
      globeGroup.visible = false;
      cityWorldGroup.visible = true;
      playerRoot.visible = true;
      skyMesh.visible = true;
      playerRoot.position.set(app.px, 0.04, app.pz);
      playerRoot.rotation.set(0, app.heading, 0);
      applyTimeAndWeatherVisuals();

      const bSpec = getEffectiveBossSpec(app.activeCity);
      document.getElementById('introActBadge').textContent = d.introAct1;
      document.getElementById('introBossIcon').textContent = bSpec.emoji;
      document.getElementById('introCityBadge').textContent = `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`;
      document.getElementById('introBossTitle').textContent = getBossDisplayName(bSpec);
      document.getElementById('introMissionCallout').textContent = `${d.introMission} · ⚠️ ${MonsterKit.introLine(bSpec) || BossLife.trait(bSpec)}`;
      document.getElementById('introPhaseTag').textContent = `STAGE ${(app.currentStageStep || 0) + 1}`;
      document.getElementById('bossIntroOverlay').classList.remove('hidden');

      document.getElementById('hudDestNameText').textContent = `💀 ${getBossDisplayName(bSpec)}`;
      document.getElementById('hudBossHpBar').style.width = '100%';
      const bGhost = document.getElementById('hudBossHpGhostBar');
      if (bGhost) bGhost.style.width = '100%';
      document.getElementById('hudBossHitsLeft').textContent = 'MONSTER HP 100%';
      const bRaw = document.getElementById('hudBossRawHpText');
      if (bRaw && world.boss) bRaw.textContent = `${Math.round(world.boss.hp)} / ${Math.round(world.boss.maxHp)}`;
      syncHudActionPills();
      renderTopRightHearts();

      // Road tutorial boards are depth-test-free sprites; keep them out of the intro shot.
      [OpeningActionGuide.jumpPad, OpeningActionGuide.boostPad].forEach((pd) => { if (pd && pd.sign) pd.sign.visible = false; });
      app.mode = 'bossIntro';
      // StageFlow shows the rampage longer (with the "take it down" caption) and a short rider shot.
      app.introAct1Sec = StageFlow.active ? 5.4 : 2.85;
      app.bossIntroDuration = app.introAct1Sec + (StageFlow.active ? 1.25 : 1.5);
      app.bossIntroTimer = app.bossIntroDuration;
      app.introCaptionShown = false;
      app.bossIntroElapsed = 0;
      app.riderRevTriggered = false;
      app.readyVoiceTriggered = false;

      // Thrilling English Announcer Voiceover: "Alert! The city monster is on a rampage! Chase it down and smash it!"
      // Not for the final duel: it opens with its own standoff, not a city-monster alarm.
      if (!quiet && !(app.activeCity && app.activeCity.isFinal)) { SoundStudio.playVoiceClip('vo_monster_intro', 0.98); SoundStudio.playBossNitroSurge(); }
    }

    // Compile every shader the stage can use (pooled sparks, flares, debris) before the chase, so the
    // first hit on the monster does not stall on a shader compile.
    function warmUpShaders() {
      try { const rp = RenderFX.composer && RenderFX.composer.passes[0]; if (rp) RenderFX.renderer.compile(rp.scene, rp.camera); } catch (e) {}
    }

    function finishBossIntroAndStartChase() {
      warmUpShaders();
      if (app.mode !== 'bossIntro') return;
      MountSkills.reset(); ItemRoulette.reset(); WaterAlert.reset();
      PlayerCondition.reset();
      [OpeningActionGuide.jumpPad, OpeningActionGuide.boostPad].forEach((pd) => { if (pd && pd.sign) pd.sign.visible = true; });
      document.getElementById('bossIntroOverlay').classList.add('hidden');
      document.getElementById('drivingHud').classList.remove('hidden');
      app.mode = 'driving';
      app.paused = false;
      RunClock.start();
      PaceBook.start();
      // Starts gently from 0 km/h and builds exhilarating speed as you hold throttle!
      app.speed = 0;
      app.throttleHoldSec = 0;
      PhysicsArena.vx = 0;
      PhysicsArena.vz = 0;
      PhysicsArena.vLat = 0;
      refreshLobbyBestLabel();
      SoundStudio.playVoiceOrBoost(app.mountId);
      if (StageFlow.active) {
        // Resume rolling: the cutscene does not stop the bike/car dead.
        app.speed = Math.min(StageFlow.savedSpeed || 0, MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 0.38);
        // Final battle: a western-style standoff before the count.
        if (app.activeCity && app.activeCity.isFinal && FinalDuel.beginStandoff(() => StageFlow.beginCountdown(), StageFlow.finalQuick)) return;
        StageFlow.beginCountdown();
        return;
      }
      app.phase = 'chase';
      ChaseCallouts.reset();
      SoundStudio.playMaleCommentary('launch', true);
      FXPool.addFloatingText('🔥 START!!', '#fde047');
    }

    function returnToEarthGlobe() {
      if (typeof TourScope !== 'undefined') TourScope.newRun();
      const fromWin = app.mode === 'stageClear' && app.lastRunWon;   // leaving a won run's result card
      Journey.flushPending();
      FinalDuel.cleanup();
      CityEvents.reset();
      const radioTour = currentTourId();
      TourScope.later(() => { if (radioTour === currentTourId()) TourStory.onGlobe(); }, 1400);
      StageFlow.abort();
      StageFlow.quickRetry = false;
      TrainingRun.abort();
      TimeUpFX.cancel();
      ItemRoulette.reset();
      MountPick.cancel();
      WaterSplashFX.clear();
      WaterAlert.reset();   // a deep-water warning must not stay up over the globe or the next stage
      app.paused = false;
      AutoAdvance.cancel();
      HQVoice.stop();
      SoundStudio.playUiTick();
      SoundStudio.switchBgmMode('combat');
      document.getElementById('grandEndingCreditsModal').classList.add('hidden');
      document.getElementById('liveCommentaryBar').classList.add('hidden');
      app.mode = 'globe';
      app.paused = false;
      app.speed = 0;
      app.superDashTimer = 0;
      SoundStudio.updateTensionTempo(50, false);
      SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);

      globeGroup.visible = true;
      cityWorldGroup.visible = false;
      playerRoot.visible = false;
      if (playerWaterWakeGroup) playerWaterWakeGroup.visible = false;
      skyMesh.visible = false;
      if (sunOrbMesh) sunOrbMesh.visible = false;
      if (sunHaloSprite) sunHaloSprite.visible = false;
      if (weatherPointsMesh) weatherPointsMesh.visible = false;
      scene.fog = null;
      scene.background = new THREE.Color(0x061428);

      document.getElementById('optionsModal').classList.add('hidden');
      document.getElementById('bossIntroOverlay').classList.add('hidden');
      document.getElementById('highlightReplayOverlay').classList.add('hidden');
      document.getElementById('drivingHud').classList.add('hidden');
      document.getElementById('stageFinishModal').classList.add('hidden');
      document.getElementById('globeLobbyUI').classList.remove('hidden');
      refreshStoredTourProgress();
      Parts.refreshLocal();
      if (pendingSpecialCity()) {
        focusGlobeOnCity(pendingSpecialCity(), false, true);
      } else if (isRandomTourLocked()) {
        const lockedC = ensureLockedRandomRegion();
        focusGlobeOnCity(lockedC, false, true);
      } else if (fromWin && !staleRun()) {
        focusGlobeOnCity(nextStopAfterWin(), false, true);   // what the card said comes next, bonus stages too
      } else if (isCityDone(app.activeCity) || SpecialStages.isSpecial(app.activeCity)) {
        focusGlobeOnCity(firstOpenCity(), false, true);
      }
      renderCityChips();
      syncWorldTourProgressUI();
      refreshLobbyBestLabel();
    }

    // =========================================================================
    // 10. HIGH-SPEED WARP LINES + CINEMA REPLAY POST-FX + 2D CRASH STARBURSTS!
    // =========================================================================
    const _projVec = new THREE.Vector3();

    // The monster's gauge over its head: the red chunk of a hit holds for 0.55 s, then drains to the
    // yellow; the bar flashes white for 0.18 s. Stepped by time, so it looks the same at any frame rate.
    function stepBossGauge(hpFrac, dt) {
      if (app.bossCanvasGhost === undefined) app.bossCanvasGhost = hpFrac;
      const seen = app._bossGhostSeen === undefined ? hpFrac : app._bossGhostSeen;
      app._bossGhostHold = Math.max(0, (app._bossGhostHold || 0) - dt);
      app._bossHitFlash = Math.max(0, (app._bossHitFlash || 0) - dt);
      if (hpFrac < seen - 0.0005) { app._bossGhostHold = 0.55; app._bossHitFlash = 0.18; }
      app._bossGhostSeen = hpFrac;
      if (app._bossGhostHold <= 0) app.bossCanvasGhost += (hpFrac - app.bossCanvasGhost) * followK(4.2, dt);
      if (hpFrac > app.bossCanvasGhost) app.bossCanvasGhost = hpFrac;
    }

    // Where the off-screen monster badge sits: on the left or right edge at mid-height, clear of the car,
    // the road, the minimap above and the steering buttons below. Its pointer still turns all the way
    // round. Straight behind it keeps the side it was on, so it does not jump from edge to edge.
    function radarSpot(relYaw, w, h) {
      const s = Math.sin(relYaw);   // > 0: the monster is to the left
      if (!app._radarSide || Math.abs(s) > 0.2) app._radarSide = s > 0 ? -1 : 1;
      return [w * 0.5 + app._radarSide * (w * 0.5 - 88), h * 0.5];
    }

    function renderSpeedStreaksAndPopups(kmh, inWaterNow) {
      const c = document.getElementById('speedFXCanvas');
      if (!c) return;
      // DPR-aware overlay: backing store at device pixels (capped), drawing in CSS pixels via `cw`.
      const targetW = Math.max(2, window.innerWidth || 2);
      const targetH = Math.max(2, window.innerHeight || 2);
      const odpr = (RenderFX.tier === 'low') ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      const bw = Math.round(targetW * odpr), bh = Math.round(targetH * odpr);
      if (c.width !== bw || c.height !== bh) {
        c.width = bw; c.height = bh;
      }
      const cw = { width: targetW, height: targetH };
      const ctx = c.getContext('2d');
      ctx.setTransform(odpr, 0, 0, odpr, 0, 0);
      ctx.clearRect(0, 0, cw.width, cw.height);
      const _lensNow = performance.now();
      const _lensDt = Math.min(0.05, (_lensNow - (RainFX._lastLens || _lensNow)) / 1000);
      RainFX.drawLens(ctx, cw.width, cw.height, _lensDt);
      RainFX._lastLens = _lensNow;

      // Matrix Bullet-Time & Broadcast Cinema Post-FX during Highlight Finale!
      if (app.mode === 'highlightReplay' || app.mode === 'finalTakedownCam') {
        ctx.save();
        const isMatrixBulletAct = (app.mode === 'finalTakedownCam' && app.takedownCamElapsed >= 1.32 && app.takedownCamElapsed < 2.88);
        const vg = ctx.createRadialGradient(cw.width * 0.5, cw.height * 0.5, Math.max(1, cw.width * 0.18), cw.width * 0.5, cw.height * 0.5, Math.max(2, cw.width * 0.74));
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(0.72, isMatrixBulletAct ? 'rgba(16, 185, 129, 0.20)' : 'rgba(14, 116, 144, 0.14)');
        vg.addColorStop(1, isMatrixBulletAct ? 'rgba(2, 24, 18, 0.64)' : 'rgba(0, 0, 0, 0.52)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, cw.width, cw.height);

        // Subtle Broadcast Scanlines
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        for (let y = 0; y < cw.height; y += 5) {
          ctx.fillRect(0, y, cw.width, 1);
        }

        // Sweeping Anamorphic Lens Flare Streak
        const flareY = cw.height * 0.28 + Math.sin(performance.now() * 0.0025) * 35;
        const fg = ctx.createLinearGradient(0, flareY, cw.width, flareY);
        fg.addColorStop(0, 'rgba(56, 189, 248, 0)');
        fg.addColorStop(0.5, 'rgba(253, 224, 71, 0.24)');
        fg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = fg;
        ctx.fillRect(0, flareY - 3, cw.width, 6);
        ctx.restore();
      }

      WaterSplashFX.drawLens(ctx, cw.width, cw.height, _lensDt);
      if (inWaterNow && app.mode === 'driving') {
        const wg = ctx.createLinearGradient(0, cw.height * 0.72, 0, cw.height);
        wg.addColorStop(0, 'rgba(6, 182, 212, 0)');
        wg.addColorStop(1, 'rgba(34, 211, 238, 0.26)');
        ctx.fillStyle = wg;
        ctx.fillRect(0, cw.height * 0.72, cw.width, cw.height * 0.28);
      }

      ScreenFlash.draw(ctx, cw.width, cw.height, _lensDt);

      if (FXPool.impactBursts2D.length > 0 && camera) {
        ctx.save();
        FXPool.impactBursts2D.forEach((ib) => {
          const p = Math.max(0, Math.min(1, 1.0 - ib.life / Math.max(0.01, ib.maxLife)));
          let sx = cw.width * 0.5, sy = cw.height * 0.50;
          if (isFinite(ib.wx)) {
            _projVec.set(ib.wx, ib.wy || 1.2, ib.wz).project(camera);
            if (_projVec.z < 1.0) {
              sx = (_projVec.x * 0.5 + 0.5) * cw.width;
              sy = (-_projVec.y * 0.5 + 0.5) * cw.height;
            }
          }
          // Thin spark lines only (the old white filled starburst hid the monster).
          if (p < 0.5) {
            ctx.globalAlpha = (1 - p / 0.5) * 0.85;
            ctx.strokeStyle = ib.color; ctx.lineWidth = 2.5;
            const r0 = 18 + p * 60, r1 = r0 + 16 + ib.mag * 14;
            ctx.beginPath();
            for (let k = 0; k < 10; k++) {
              const ang = (k / 10) * Math.PI * 2 + 0.3;
              ctx.moveTo(sx + Math.cos(ang) * r0, sy + Math.sin(ang) * r0);
              ctx.lineTo(sx + Math.cos(ang) * r1, sy + Math.sin(ang) * r1);
            }
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      // BULLET-TIME REFLEX DODGE CHRONO VIGNETTE (`⏱️ 결정적 순간 슬로우 모션`)!
      if (app.mode === 'driving' && app.reflexSlowTimer > 0) {
        // Dodge slow-mo keeps the view clear (no dark edges); a thin cyan rim only.
        ctx.save();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.35)';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, cw.width - 6, cw.height - 6);
        ctx.font = '900 18px "Russo One", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#67e8f9';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        const slowMsg = app.lang === 'en' ? '⏱️ SLOW-MO! STEER TO DODGE' : '⏱️ 슬로모션! 좌우로 피해요';
        ctx.strokeText(slowMsg, cw.width * 0.5, cw.height * 0.22);
        ctx.fillText(slowMsg, cw.width * 0.5, cw.height * 0.22);
        ctx.restore();
      }

      // COSMIC LIGHTSPEED SPACE-WARP TUNNEL (Active on BOTH 100 MAX BP Super Dash & Star Hyper-Warp!)
      if (app.mode === 'driving' && (app.hyperWarpTimer > 0 || app.superDashTimer > 0)) {
        ctx.save();
        const cx = cw.width * 0.5, cy = cw.height * 0.46;
        const maxR = Math.hypot(cx, cy) * 1.15;
        // The middle stays clear: the road ahead and the monster are what the player steers by.
        // Streaks and tint start outside CLEAR (a share of the shorter half-side), so on a
        // phone in landscape they fill the left and right edges and the corners.
        const clearR = Math.min(cx, cy) * 1.05;
        const warpGrad = ctx.createRadialGradient(cx, cy, clearR, cx, cy, maxR);
        warpGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0.0)');
        warpGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
        warpGrad.addColorStop(0.8, 'rgba(168, 85, 247, 0.34)');
        warpGrad.addColorStop(1.0, 'rgba(15, 23, 42, 0.62)');
        ctx.fillStyle = warpGrad;
        ctx.fillRect(0, 0, cw.width, cw.height);

        const nowT = performance.now() * 0.0065;
        for (let i = 0; i < 64; i++) {
          const ang = (i * 137.508) * (Math.PI / 180);
          const prog = ((nowT + i * 0.073) % 1.0);
          const rStart = clearR + prog * prog * (maxR - clearR) * 0.8;
          const rEnd = rStart + 45 + prog * 235;
          ctx.lineWidth = 1.6 + prog * 3.8;
          ctx.strokeStyle = i % 3 === 0 ? 'rgba(253, 224, 71, 0.90)' : (i % 3 === 1 ? 'rgba(103, 232, 249, 0.92)' : 'rgba(244, 114, 182, 0.88)');
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * rStart, cy + Math.sin(ang) * rStart);
          ctx.lineTo(cx + Math.cos(ang) * rEnd, cy + Math.sin(ang) * rEnd);
          ctx.stroke();
        }
        ctx.restore();
      }

      const isSuper = app.superDashTimer > 0 || app.mode === 'highlightReplay';
      const isDash = app.boostTimer > 0;
      if ((app.mode === 'driving' || app.mode === 'highlightReplay') && (kmh > 48 || isSuper || isDash)) {
        const intensity = isSuper ? 1.25 : Math.min(1.18, (kmh - 48) / 85 + (isDash ? 0.25 : 0));
        const cx = cw.width * 0.5, cy = cw.height * 0.48;
        // Outside invincible modes keep the streaks thin and at the screen edge so the road stays readable.
        const lines = isSuper ? Math.floor(22 + intensity * 40) : Math.floor(10 + intensity * 16);
        const t = performance.now() * 0.038;
        ctx.lineWidth = isSuper ? 3.0 : 1.4;
        for (let i = 0; i < lines; i++) {
          ctx.strokeStyle = isSuper
            ? (i % 2 === 0 ? 'rgba(253, 224, 71, 0.58)' : 'rgba(56, 189, 248, 0.52)')
            : `rgba(224, 242, 254, ${(0.08 + intensity * 0.16).toFixed(2)})`;
          const ang = ((i * 137.5 + t * 11) % 360) * (Math.PI / 180);
          const r0 = Math.min(cx, cy) * ((isSuper ? 1.05 : 0.78) + ((i * 19) % 28) / 100);
          const r1 = r0 + 68 + intensity * 145;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          ctx.stroke();
        }
      }

      // HYPER-VISIBLE 2D BOSS TARGET LOCK-ON RETICLE & OFF-SCREEN DIRECTIONAL RADAR!
      if (app.mode === 'driving' && world.boss && !world.boss.defeated && camera) {
        const b = world.boss;
        const distM = Math.round(Math.hypot(b.x - app.px, b.z - app.pz));
        // The final boss is huge and always in view: no lock-on diamond, and its gauge sits at its shoulders.
        const duelBoss = typeof FinalDuel !== 'undefined' && FinalDuel.b === b;
        _projVec.set(b.x, (b.y || 0) + (duelBoss ? FinalDuel._dims(b).h * 0.72 : 2.85), b.z).project(camera);
        const inFront = _projVec.z < 1.0;
        const rawSx = (_projVec.x * 0.5 + 0.5) * cw.width;
        const rawSy = (-_projVec.y * 0.5 + 0.5) * cw.height;
        const margin = 64;
        const onScreen = inFront && rawSx >= margin && rawSx <= cw.width - margin && (duelBoss || (rawSy >= margin + 28 && rawSy <= cw.height - margin));
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);

        ctx.save();
        if (onScreen) {
          // Subtle holographic tracker beam from player lower-center to Boss target when > 28m
          if (distM > 28 && !duelBoss) {
            ctx.save();
            ctx.setLineDash([8, 8]);
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
            ctx.beginPath();
            ctx.moveTo(cw.width * 0.5, cw.height * 0.78);
            ctx.lineTo(rawSx, rawSy + 22);
            ctx.stroke();
            ctx.restore();
          }

          // Through-Wall Glowing Target Diamond + Corner Lock-On Brackets!
          const rSize = duelBoss ? 0 : 26 + pulse * 6;
          if (!duelBoss) {
          ctx.strokeStyle = '#ff1e42';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(rawSx, rawSy - rSize);
          ctx.lineTo(rawSx + rSize, rawSy);
          ctx.lineTo(rawSx, rawSy + rSize);
          ctx.lineTo(rawSx - rSize, rawSy);
          ctx.closePath();
          ctx.stroke();

          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          const bk = rSize + 7, bl = 10;
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([ sxSign, sySign ]) => {
            ctx.beginPath();
            ctx.moveTo(rawSx + sxSign * bk, rawSy + sySign * (bk - bl));
            ctx.lineTo(rawSx + sxSign * bk, rawSy + sySign * bk);
            ctx.lineTo(rawSx + sxSign * (bk - bl), rawSy + sySign * bk);
            ctx.stroke();
          });

          }

          // PROMINENT DIEGETIC MONSTER HP GAUGE FLOATING RIGHT ABOVE THE MONSTER!
          const tagY = Math.max(duelBoss ? 100 : 54, rawSy - rSize - 34);
          const hpFrac = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
          stepBossGauge(hpFrac, _lensDt);

          // Fighting-game style bar over the monster: slanted frame, yellow = HP left, red = damage just
          // taken (drains after a beat), a white flash on each hit. No panel, name or numbers.
          const barW = 132, barH = 10, sk = 6;
          const bx0 = rawSx - barW * 0.5, by0 = tagY;
          const para = (x, w, inset) => {
            ctx.beginPath();
            ctx.moveTo(x + sk - inset, by0 - inset); ctx.lineTo(x + w + sk + inset, by0 - inset);
            ctx.lineTo(x + w - sk + inset, by0 + barH + inset); ctx.lineTo(x - sk - inset, by0 + barH + inset); ctx.closePath();
          };
          ctx.save();
          para(bx0, barW, 2.5); ctx.fillStyle = 'rgba(10,10,20,0.82)'; ctx.fill();
          para(bx0, barW, 0); ctx.clip();
          ctx.fillStyle = '#3b0d12'; ctx.fillRect(bx0 - sk, by0, barW + sk * 2, barH);
          ctx.fillStyle = '#e11d2e'; ctx.fillRect(bx0 - sk, by0, (barW + sk) * app.bossCanvasGhost, barH);
          const yg = ctx.createLinearGradient(0, by0, 0, by0 + barH);
          yg.addColorStop(0, '#fff7ae'); yg.addColorStop(0.45, '#facc15'); yg.addColorStop(1, '#ca8a04');
          ctx.fillStyle = app._bossHitFlash > 0 ? '#ffffff' : yg;
          ctx.fillRect(bx0 - sk, by0, (barW + sk) * hpFrac, barH);
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(bx0 - sk, by0 + 1, barW + sk * 2, 2);
          ctx.restore();
          ctx.save(); para(bx0, barW, 0); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
        } else {
          // Off-Screen High-Contrast Edge Radar Arrow so you immediately know which way to turn!
          const targetYaw = Math.atan2(b.x - app.px, b.z - app.pz);
          const relYaw = Math.atan2(Math.sin(targetYaw - app.heading), Math.cos(targetYaw - app.heading));
          // relYaw > 0 means Boss is to the LEFT (since heading is clockwise/Three.js sin/cos convention: check relDeg in compass)
          const ang2D = Math.atan2(-Math.cos(relYaw), -Math.sin(relYaw));
          const [ex, ey] = radarSpot(relYaw, cw.width, cw.height);

          ctx.translate(ex, ey);
          // Pulsing Crimson-Gold Radar Badge
          const scaleP = 1.0 + pulse * 0.12;
          ctx.scale(scaleP, scaleP);
          ctx.fillStyle = 'rgba(153, 27, 27, 0.94)';
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, 34, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Directional Pointer Triangle around edge
          ctx.save();
          ctx.rotate(ang2D);
          ctx.fillStyle = '#fde047';
          ctx.strokeStyle = '#450a0a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(50, 0);
          ctx.lineTo(33, -13);
          ctx.lineTo(33, 13);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          ctx.font = '900 16px "Russo One", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.fillText('💀', 0, -3);
          // Circular Monster HP Ring wrapped right around Off-Screen Edge Radar!
          const offHpFrac = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
          ctx.strokeStyle = '#22c55e';
          if (offHpFrac < 0.58) ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(0, 0, 38, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * offHpFrac);
          ctx.stroke();

          ctx.font = '900 12px "Russo One", sans-serif';
          ctx.fillStyle = '#fde047';
          ctx.fillText(`${distM}m`, 0, 15);
        }
        ctx.restore();
      }

      // DIEGETIC PLAYER MOUNT HEARTS & HP/BP HALO FLOATING DIRECTLY ABOVE YOUR RIDER!
      // (Touch HUD shows hearts top-right only, so the badge over the rider is skipped there.)
      if (false && app.mode === 'driving' && camera) {  // rider badge retired: hearts sit top-right
        const mCur = MOUNTS[app.mountId] || MOUNTS.car;
        let pxScreen = cw.width * 0.5, pyScreen = cw.height * 0.28;
        if (app.camMode === 0 && playerRoot) {
          const headAnchorY = playerRoot.position.y + (mCur.lookY || 1.6) + 1.55;
          _projVec.set(playerRoot.position.x, headAnchorY, playerRoot.position.z).project(camera);
          if (_projVec.z < 1.0) {
            pxScreen = Math.max(120, Math.min(cw.width - 120, (_projVec.x * 0.5 + 0.5) * cw.width));
            pyScreen = Math.max(92, Math.min(cw.height * 0.70, (-_projVec.y * 0.5 + 0.5) * cw.height - 16));
          }
        }
        const maxH = Math.max(1, app.maxHearts || 4);
        const curH = Math.max(0, app.hearts || 0);
        const myFrac = Math.max(0, Math.min(1, curH / maxH));
        const bpFrac = Math.max(0, Math.min(1, (app.boostGauge || 0) / 100));
        const hurtFlash = app.hurtWinceTimer > 0.85;

        ctx.save();
        const pillW = Math.max(126, maxH * 20 + 30), pillH = 36;
        const boxTop = pyScreen - 16;
        ctx.fillStyle = hurtFlash ? 'rgba(153, 27, 27, 0.90)' : 'rgba(15, 23, 42, 0.84)';
        ctx.strokeStyle = myFrac <= 0.30 ? '#ef4444' : (bpFrac >= 0.995 ? '#e879f9' : '#fde68a');
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(pxScreen - pillW * 0.5, boxTop, pillW, pillH, 18);
        else ctx.rect(pxScreen - pillW * 0.5, boxTop, pillW, pillH);
        ctx.fill();
        ctx.stroke();

        // Downward Pointer Caret anchoring the Overhead Heart Badge cleanly to your Rider's head!
        ctx.beginPath();
        ctx.moveTo(pxScreen - 6, boxTop + pillH);
        ctx.lineTo(pxScreen + 6, boxTop + pillH);
        ctx.lineTo(pxScreen, boxTop + pillH + 7);
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();

        // Crisp Overhead Heart Icons Row (`❤️×3~5`)!
        const hStep = 19;
        const startHx = pxScreen - ((maxH - 1) * hStep) * 0.5;
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let hi = 0; hi < maxH; hi++) {
          const rem = curH - hi;
          ctx.globalAlpha = rem >= 0.20 ? 1.0 : 0.28;
          ctx.fillText(rem >= 0.90 ? '❤️' : (rem >= 0.20 ? '💔' : '🖤'), startHx + hi * hStep, pyScreen - 3);
        }
        ctx.globalAlpha = 1.0;

        // Compact Dual Bar directly beneath Hearts (Green/Red HP + Cyan/Magenta Boost Point)
        const innerW = pillW - 24, ix0 = pxScreen - innerW * 0.5;
        ctx.fillStyle = 'rgba(255,255,255,0.20)';
        ctx.fillRect(ix0, pyScreen + 8, innerW, 4);
        ctx.fillStyle = myFrac > 0.55 ? '#4ade80' : (myFrac > 0.30 ? '#facc15' : '#ef4444');
        ctx.fillRect(ix0, pyScreen + 8, innerW * myFrac, 4);

        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(ix0, pyScreen + 14, innerW, 3.5);
        ctx.fillStyle = bpFrac >= 0.995 ? '#e879f9' : (bpFrac >= 0.30 ? '#38bdf8' : '#fb923c');
        ctx.fillRect(ix0, pyScreen + 14, innerW * bpFrac, 3.5);

        if ((app.hitCombo || 0) >= 2) {
          ctx.font = '900 11px "Russo One", sans-serif';
          ctx.fillStyle = '#fde047';
          ctx.strokeStyle = '#0b1235';
          ctx.lineWidth = 3;
          const cTxt = `🔥 COMBO x${app.hitCombo}`;
          ctx.strokeText(cTxt, pxScreen, boxTop - 7);
          ctx.fillText(cTxt, pxScreen, boxTop - 7);
        }
        ctx.restore();

        // Nail-biting Critical Survival Vignette when down to <= 1.0 Heart!
        if (curH > 0 && curH <= 1.0) {
          ctx.save();
          const hb = 0.5 + 0.5 * Math.sin(performance.now() * 0.011);
          const cg = ctx.createRadialGradient(cw.width * 0.5, cw.height * 0.5, Math.max(1, cw.width * 0.28), cw.width * 0.5, cw.height * 0.5, Math.max(2, cw.width * 0.72));
          cg.addColorStop(0, 'rgba(0,0,0,0)');
          cg.addColorStop(1, `rgba(220, 38, 38, ${(0.12 + hb * 0.22).toFixed(3)})`);
          ctx.fillStyle = cg;
          ctx.fillRect(0, 0, cw.width, cw.height);
          ctx.restore();
        }
      }

      // One line in the middle at a time (CenterStage decides which and when).
      const ft = app.mode === 'driving' ? CenterStage.current() : null;
      if (ft) {
        ctx.save();
        const p = 1 - ft.life / ft.maxLife;
        // Pop-in with overshoot, settle, then drift up and fade.
        const pop = p < 0.12 ? (0.35 + (p / 0.12) * 0.95) : (p < 0.22 ? 1.3 - ((p - 0.12) / 0.1) * 0.3 : 1.0);
        ctx.globalAlpha = Math.min(1, ft.life * 2.4);
        // In a bonus stage its counter pill sits under the clock, so the line goes a little lower.
        ctx.translate(cw.width * 0.5 + ft.offX * 0.5, cw.height * (document.body.classList.contains('phase-bonus') ? 0.37 : 0.30) - p * 30);
        ctx.scale(pop, pop);
        ctx.rotate((ft.offX || 0) * 0.0012);
        // Drawn once into its own small canvas, then stamped: outlined text (emoji above all) is
        // slow to draw, and redrawing it every frame showed up as a hitch on rams.
        if (!ft._img) {
          const c2 = document.createElement('canvas'), g2 = c2.getContext('2d'), font = '900 19px "Russo One", "Black Han Sans", sans-serif';
          g2.font = font; const w = Math.ceil(g2.measureText(ft.text).width) + 14;
          c2.width = w; c2.height = 34;
          g2.font = font; g2.textAlign = 'center'; g2.textBaseline = 'alphabetic'; g2.lineJoin = 'round';
          g2.strokeStyle = 'rgba(20, 8, 2, 0.92)'; g2.lineWidth = 5; g2.strokeText(ft.text, w / 2, 25);
          g2.fillStyle = ft.color; g2.fillText(ft.text, w / 2, 25);
          ft._img = c2;
        }
        ctx.drawImage(ft._img, -ft._img.width / 2, -25);
        ctx.restore();
      }
    }

    let _miniClock = 0;
    const _textCache = new Map();
    function setTextIfChanged(id, txt) {
      if (_textCache.get(id) === txt) return;
      const el = document.getElementById(id);
      if (el) { el.textContent = txt; _textCache.set(id, txt); }
    }

    function renderOpenWorldMinimap() {
      const c = document.getElementById('openWorldMapCanvas');
      const ctx = c.getContext('2d');
      const w = c.width, h = c.height, half = w * 0.5;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, half - 1, 0, Math.PI * 2);
      ctx.clip();

      // The final duel is fought on a rink: the map shows the ice, not the roads under it.
      const rink = app.activeCity && app.activeCity.isFinal && typeof FinalDuel !== 'undefined' && FinalDuel.arena ? FinalDuel : null;
      ctx.fillStyle = rink ? '#46566e' : '#182b20';
      ctx.fillRect(0, 0, w, h);

      // The escape grid is shown wider so the Titan and the next junctions fit on the map. The Grand
      // Prix is shown closer: the pack races within a few car lengths, and at the usual scale every
      // rival sat under the player's own arrow.
      const gpMap = typeof GrandPrix !== 'undefined' && GrandPrix.active;
      const scale = (typeof BonusEscape !== 'undefined' && BonusRunner.active === BonusEscape) ? 0.13 : (gpMap ? 0.55 : 0.22);
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(app.heading - Math.PI);

      world.waterRects.forEach((wr) => {
        ctx.fillStyle = wr.isOcean ? '#0284c7' : '#0d9488';
        ctx.fillRect((wr.cx - wr.hw - app.px) * scale, (wr.cz - wr.hd - app.pz) * scale, wr.hw * 2 * scale, wr.hd * 2 * scale);
      });
      if (world.bay) {
        const B = world.bay;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath(); ctx.ellipse((B.cx - app.px) * scale, (B.cz - app.pz) * scale, B.rx * scale, B.rz * scale, 0, 0, Math.PI * 2); ctx.fill();
      }

      ctx.lineCap = 'round';
      if (rink) {
        ctx.fillStyle = '#dbeafe'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc((rink.cx - app.px) * scale, (rink.cz - app.pz) * scale, rink.R * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      else world.edges.forEach((e) => {
        if (Math.abs(e.ax - app.px) > 450 && Math.abs(e.bx - app.px) > 450) return;
        ctx.strokeStyle = e.isBridge ? '#38bdf8' : (e.isNarrow ? '#34d399' : (e.surface === 'gravel' ? '#d97706' : '#a8a29e'));
        ctx.lineWidth = Math.max(1.8, e.halfW * 0.36);
        ctx.beginPath();
        ctx.moveTo((e.ax - app.px) * scale, (e.az - app.pz) * scale);
        ctx.lineTo((e.bx - app.px) * scale, (e.bz - app.pz) * scale);
        ctx.stroke();
      });

      // Ring Rush: every ring still to collect shows as a gold dot; the nearest one is pinned to the
      // edge with a pulse when it is off the map, so the next ring is always easy to find.
      if (typeof RingRush !== 'undefined' && BonusRunner.active === RingRush) {
        let near = null, nd = Infinity;
        const lim = half - 8, pulse = 1 + Math.sin(performance.now() * 0.012) * 0.25;
        RingRush.rings.forEach((r) => {
          if (r.got) return;
          const rx = (r.x - app.px) * scale, rz = (r.z - app.pz) * scale, d = Math.hypot(rx, rz);
          if (d < nd) { nd = d; near = { rx, rz, d }; }
          if (d > lim) return;
          ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#0b1235'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(rx, rz, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
        if (near) {
          let { rx, rz } = near;
          if (near.d > lim) { rx = rx / near.d * lim; rz = rz / near.d * lim; }
          ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(rx, rz, 6.5 * pulse, 0, Math.PI * 2); ctx.stroke();
        }
      }

      // Grand Prix: every rival monster as its own marker, a coloured disc with a white rim and the
      // monster's emoji (kept upright as the map turns), big enough to read at a glance.
      if (typeof GrandPrix !== 'undefined' && GrandPrix.active) {
        const cols = ['#ef4444', '#3b82f6', '#84cc16', '#ec4899', '#f59e0b'];
        GrandPrix.racers.forEach((r, i) => {
          let rx = (r.x - app.px) * scale, rz = (r.z - app.pz) * scale;
          const rd = Math.hypot(rx, rz), lim = half - 10, off = rd > lim;
          if (off) { rx = rx / rd * lim; rz = rz / rd * lim; }  // off the map: pinned to the rim
          const rad = off ? 6.5 : 8.5;
          ctx.globalAlpha = off ? 0.8 : 1;
          ctx.fillStyle = cols[i % cols.length]; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(rx, rz, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          const emoji = r.spec && r.spec.emoji;
          if (emoji) {
            ctx.save(); ctx.translate(rx, rz); ctx.rotate(Math.PI - app.heading);
            ctx.font = `${Math.round(rad * 1.25)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(emoji, 0, 0.5);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        });
      }

      // Titan escape: the chaser as a big pulsing marker (pinned to the rim when far) and the
      // red circle where a leap will land.
      if (typeof BonusEscape !== 'undefined' && BonusRunner.active === BonusEscape && BonusEscape.b) {
        const lp = BonusEscape.leap;
        if (lp && lp.mark) {
          ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc((lp.x1 - app.px) * scale, (lp.z1 - app.pz) * scale, BonusEscape.P.leap.r * scale + 2, 0, Math.PI * 2); ctx.stroke();
        }
        const tb = BonusEscape.b;
        let tx = (tb.x - app.px) * scale, tz = (tb.z - app.pz) * scale;
        let td = Math.hypot(tx, tz);
        const lim = half - 13, minR = 26;  // never hidden under your own marker
        if (td > lim) { tx = tx / td * lim; tz = tz / td * lim; td = lim; }
        else if (td < minR && td > 0.01) { tx = tx / td * minR; tz = tz / td * minR; td = minR; }
        const near = tb && Math.hypot(tb.x - app.px, tb.z - app.pz) < 20;
        ctx.strokeStyle = near ? 'rgba(239,68,68,0.9)' : 'rgba(248,113,113,0.6)'; ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(tx, tz); ctx.stroke(); ctx.setLineDash([]);
        const pr = 13 + Math.sin(performance.now() * (near ? 0.03 : 0.015)) * 3;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath(); ctx.arc(tx, tz, pr + 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(tx, tz, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.save(); ctx.translate(tx, tz); ctx.rotate(-(app.heading - Math.PI));
        ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🧊', 0, 0.5);
        ctx.restore();
      }

      SeaRun.drawMini(ctx, scale);
      if (world.boss && !world.boss.defeated) {
        let bx = (world.boss.x - app.px) * scale;
        let bz = (world.boss.z - app.pz) * scale;
        const dist = Math.hypot(bx, bz);
        if (dist > half - 11) {
          bx = (bx / dist) * (half - 11);
          bz = (bz / dist) * (half - 11);
        }
        ctx.save();
        if (world.gpsPathPoints && world.gpsPathPoints.length >= 2) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          world.gpsPathPoints.forEach((pt, pIdx) => {
            const gx = (pt.x - app.px) * scale, gz = (pt.z - app.pz) * scale;
            if (pIdx === 0) ctx.moveTo(gx, gz); else ctx.lineTo(gx, gz);
          });
          ctx.stroke();
        } else {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(bx, bz); ctx.stroke();
        }
        ctx.restore();
        const pulseR = 8.5 + Math.sin(performance.now() * 0.015) * 2.8;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
        ctx.beginPath(); ctx.arc(bx, bz, pulseR + 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff2222';
        ctx.strokeStyle = '#fff8eb';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(bx, bz, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      ctx.restore();

      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0b1235';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(half, half - 8);
      ctx.lineTo(half + 6, half + 6);
      ctx.lineTo(half - 6, half + 6);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      ctx.restore();
    }

    // =========================================================================
    // 11. MAIN 60FPS UPDATE LOOP
    // =========================================================================
    let lastFrameMs = performance.now();

    // Final per-frame presentation: update sparks + feel layer, apply transient
    // camera offsets (roll shake, recoil, FOV punch) only for this render, then restore
    // so game camera logic never sees them.
    const _camSave = { p: null, q: null, fov: 45 };
    // ?fps: small on-screen meter (FPS, 1% low, frame CPU time, draw calls, triangles, tier).
    const PerfHUD = {
      on: (() => { try { return new URLSearchParams(location.search).has('fps'); } catch (e) { return false; } })(),
      el: null, frames: [], cpu: [], rcpu: [], calls: 0, tris: 0, last: 0, tickStart: 0,
      // Called first thing in tick(); the microtask runs right after tick() returns, whichever path it took.
      beginTick(nowMs) {
        if (!this.on) return;
        if (this._prevNow) this._dt = (nowMs - this._prevNow) / 1000;
        this._prevNow = nowMs;
        this.tickStart = performance.now();
        queueMicrotask(() => this.endTick(this._dt || 0));
      },
      beginRender() {
        if (!this.on) return;
        const r = RenderFX.renderer; r.info.autoReset = false; r.info.reset();
        this._r0 = performance.now();
      },
      endRender() {
        if (!this.on) return;
        const r = RenderFX.renderer;
        this.rcpu.push(performance.now() - this._r0);
        this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
      },
      endTick(rawDt) {
        if (!this.on) return;
        const now = performance.now();
        this.cpu.push(now - this.tickStart);
        if (rawDt > 0 && rawDt < 1) this.frames.push(rawDt * 1000);
        if (now - this.last < 500) return;
        this.last = now;
        if (!this.el) {
          this.el = document.createElement('div');
          this.el.id = 'perfHud';
          this.el.style.cssText = 'position:fixed;left:max(8px,env(safe-area-inset-left));top:38%;z-index:99999;pointer-events:none;font:600 11px/1.35 ui-monospace,Menlo,monospace;color:#e2e8f0;background:rgba(2,6,23,.72);padding:4px 8px;border-radius:6px;white-space:pre;text-align:left';
          document.body.appendChild(this.el);
        }
        const f = this.frames.slice().sort((a, b) => a - b);
        const avg = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 16.7;
        const worst = f.length ? f[Math.min(f.length - 1, Math.floor(f.length * 0.99))] : avg;
        const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
        const fps = 1000 / avg, low = 1000 / worst;
        const col = fps >= 55 ? '#4ade80' : (fps >= 40 ? '#facc15' : '#f87171');
        const r = RenderFX.renderer, c = r.domElement;
        this.el.innerHTML = `<b style="color:${col}">${fps.toFixed(0)} FPS</b>  1% low ${low.toFixed(0)}\n` +
          `CPU ${mean(this.cpu).toFixed(1)}ms (render ${mean(this.rcpu).toFixed(1)})\n` +
          `draw ${this.calls}  tris ${(this.tris / 1000).toFixed(0)}k\n` +
          `tier ${RenderFX.tier}  ${c.width}x${c.height} @${r.getPixelRatio().toFixed(2)}`;
        // Keep about 2 s of frames for the 1% low.
        if (this.frames.length > 120) this.frames.splice(0, this.frames.length - 120);
        this.cpu.length = 0; this.rcpu.length = 0;
      }
    };
    window.PerfHUD = PerfHUD;

    // Globe touch feel: the surface follows the finger, a flick keeps it spinning and slows down smoothly,
    // and the slow idle spin waits a moment after you let go.
    const GlobeSpin = {
      k: 0.0065, vy: 0, vx: 0, travel: 0, idle: 0, _t: 0,
      _radiusPx() {
        if (!earthSphereMesh || !camera) return 0;
        const g = earthSphereMesh.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const c = new THREE.Vector3(); earthSphereMesh.getWorldPosition(c);
        const wr = g.boundingSphere.radius * earthSphereMesh.getWorldScale(new THREE.Vector3()).x;
        const d = c.distanceTo(camera.position);
        const fov = camera.fov * Math.PI / 180;
        return (wr / (d * Math.tan(fov / 2))) * (window.innerHeight / 2);
      },
      grab(e) {
        const r = this._radiusPx();
        const touch = e.pointerType === 'touch';
        this.k = r > 40 ? (touch ? 1.6 : 1.3) / r : 0.0065;   // a swipe across the globe turns it about 180°
        this.vy = 0; this.vx = 0; this.travel = 0; this.idle = 0; this._t = e.timeStamp || performance.now();
        app.targetGlobeRotY = app.globeRotY; app.targetGlobeRotX = app.globeRotX;
      },
      drag(dx, dy, t) {
        this.travel += Math.abs(dx) + Math.abs(dy);
        const ry = dx * this.k, rx = dy * this.k * 0.8;
        app.targetGlobeRotY += ry;
        app.targetGlobeRotX = Math.max(-1.0, Math.min(1.0, app.targetGlobeRotX + rx));
        const dt = Math.max(1, t - this._t) / 1000; this._t = t;
        const a = followK(18, dt);   // smoothed finger speed, in radians per second
        this.vy += (ry / dt - this.vy) * a; this.vx += (rx / dt - this.vx) * a;
      },
      release() {
        // A finger that stopped before lifting should not fling.
        if (performance.now() - this._t > 90) { this.vy = 0; this.vx = 0; }
        this.vy = Math.max(-7, Math.min(7, this.vy)); this.vx = Math.max(-3, Math.min(3, this.vx)) * 0.5;
        this.idle = 0;
      },
      update(dt) {
        if (app.draggingGlobe) {
          const a = followK(30, dt);   // close to 1:1 while the finger is down
          app.globeRotY += (app.targetGlobeRotY - app.globeRotY) * a;
          app.globeRotX += (app.targetGlobeRotX - app.globeRotX) * a;
          return;
        }
        if (Math.abs(this.vy) > 0.01 || Math.abs(this.vx) > 0.01) {
          app.targetGlobeRotY += this.vy * dt;
          app.targetGlobeRotX = Math.max(-1.0, Math.min(1.0, app.targetGlobeRotX + this.vx * dt));
          const f = Math.exp(-dt * 2.4); this.vy *= f; this.vx *= f;
        } else {
          this.vy = 0; this.vx = 0;
          this.idle += dt;
          if (this.idle > 2.5) app.targetGlobeRotY += dt * 0.08 * Math.min(1, (this.idle - 2.5) / 1.5);
        }
        const a = followK(10, dt);
        app.globeRotY += (app.targetGlobeRotY - app.globeRotY) * a;
        app.globeRotX += (app.targetGlobeRotX - app.globeRotX) * a;
      },
    };

    // The dive into a stage: the globe turns the stage's city to the front (from wherever the player left
    // it) while the camera comes round the globe and down onto that city. The camera moves on a sphere
    // round the globe (direction and distance eased apart), so its way in never cuts through it. It always starts from
    // the lobby's view, where the lobby and the flight between cities both leave the camera.
    const GlobeDive = {
      SEC: 1.15, R: 22, LOW: 7,
      // The dive's own state is one fresh object, app.dive (null when a dive is about to start).
      begin(city) {
        const D = Math.PI / 180, ry0 = app.globeRotY;
        let turn = -(city.lon + 90) * D - ry0;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));   // the short way round
        const s = app.dive = { t: 0, city: latLonToSphereVec3(city.lat, city.lon, this.R), ry0, turn, rx0: app.globeRotX, rx1: Math.max(-1.2, Math.min(1.2, city.lat * D)) };
        globeGroup.updateMatrixWorld(true);
        const c = s.c = globeGroup.getWorldPosition(new THREE.Vector3());
        s.from = new THREE.Vector3(0, 2, 58).sub(c); s.d0 = s.from.length(); s.from.normalize();
        return s;
      },
      // Moves the globe and the camera; true once the camera has arrived.
      update(dt, nowSec) {
        const s = app.dive || this.begin(app.activeCity);
        s.t = Math.min(1, s.t + dt / this.SEC);
        const smooth = (x) => x * x * (3 - 2 * x), spin = smooth(Math.min(1, s.t / 0.7)), k = smooth(s.t);
        StageTransit.raiseLevers(smooth(Math.min(1, s.t / 0.5)));
        app.targetGlobeRotY = app.globeRotY = s.ry0 + s.turn * spin;
        app.targetGlobeRotX = app.globeRotX = s.rx0 + (s.rx1 - s.rx0) * spin;
        earthSphereMesh.rotation.set(app.globeRotX, app.globeRotY, 0);
        if (globeGroup.userData.cloudShell) globeGroup.userData.cloudShell.rotation.set(app.globeRotX, app.globeRotY + nowSec * 0.012, 0);
        earthSphereMesh.updateMatrixWorld(true);
        const city = earthSphereMesh.localToWorld(s.city.clone()), out = city.clone().sub(s.c).normalize();
        out.y -= 0.17; out.normalize();   // from a little below, so the city's lever stands up in the picture instead of covering it
        const dir = s.from.clone().lerp(out, k).normalize(), dist = s.d0 + (this.R + this.LOW - s.d0) * k * k;
        camera.position.copy(s.c).addScaledVector(dir, dist);
        camera.lookAt(new THREE.Vector3(5, 0, 0).lerp(city, smooth(Math.min(1, s.t / 0.6))));
        return s.t >= 1;
      }
    };

    // Falling into deep water: a splash and sink, then the car is visibly carried back through the air to
    // the nearest road (a glowing ring marks where it lands), lands with a ring burst and blinks for a moment.
    const WaterRescue = {
      t: 0, from: null, to: null, ring: null,
      SINK: 0.55, FLY: 0.95,
      start(env) {
        app.mode = 'respawning';
        this.t = 0;
        this.from = { x: app.px, z: app.pz, h: app.heading };
        // Closest point on any road (not bridges), so the car comes back right next to where it fell in.
        let e = null, bestD = Infinity, bestT = 0.5;
        world.edges.forEach((ed) => {
          if (ed.isBridge) return;
          let t = ((app.px - ed.ax) * ed.dx + (app.pz - ed.az) * ed.dz) / ed.lenSq;
          t = Math.max(0.05, Math.min(0.95, t));
          const d = Math.hypot(app.px - (ed.ax + ed.dx * t), app.pz - (ed.az + ed.dz * t));
          if (d < bestD) { bestD = d; e = ed; bestT = t; }
        });
        let x = app.px, z = app.pz, h = app.heading;
        if (e) {
          const t = bestT;
          x = e.ax + e.dx * t; z = e.az + e.dz * t;
          h = Math.atan2(e.dx, e.dz);
          // Face along the road in the direction we were going.
          if (Math.cos(h - app.heading) < 0) h += Math.PI;
        }
        this.to = { x, z, h };
        this.FLY = Math.max(0.8, Math.min(1.8, 0.8 + Math.hypot(x - app.px, z - app.pz) / 150));  // longer trips fly a little slower
        WaterSplashFX.burst(app.px, app.pz, 1.0, 0, 0);
        FXPool.addFloatingText(app.lang === 'en' ? '💦 SPLASH!' : '💦 풍덩!', '#7dd3fc');
        // Landing marker on the road. Never reuse a ring whose parent city graph was swept.
        if (this.ring && this.ring.parent !== cityWorldGroup) this.ring = null;
        if (!this.ring) {
          this.ring = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.4, 40), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
          this.ring.rotation.x = -Math.PI / 2;
        }
        this.ring.position.set(x, 0.08, z); this.ring.visible = true;
        if (this.ring.parent !== cityWorldGroup) cityWorldGroup.add(this.ring);
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = PhysicsArena.vLat = 0;
      },
      update(dt) {
        this.t += dt;
        const pulse = 1 + Math.sin(this.t * 12) * 0.12;
        if (this.ring) { this.ring.scale.setScalar(pulse); this.ring.material.opacity = 0.6 + Math.sin(this.t * 12) * 0.3; }
        WaterSplashFX.drive(dt, false); WaterSplashFX.update(dt);
        if (this.t < this.SINK) {
          // Sink: rings spread where it went down and bubbles break the surface.
          app.py = -this.t * 2.2;
          if (Math.random() < 0.25) WaterSplashFX._ring(this.from.x + (Math.random() - 0.5) * 2, this.from.z + (Math.random() - 0.5) * 2, 0.4 + Math.random() * 0.5, 0.8, 1.6);
          if (Math.random() < 0.5) WaterSplashFX._emit(this.from.x + (Math.random() - 0.5) * 1.6, 0.05, this.from.z + (Math.random() - 0.5) * 1.6, 0, 1.2 + Math.random(), 0, 0.3);
        } else {
          // Carried back along an arc to the road, turning to face along it.
          const k = Math.min(1, (this.t - this.SINK) / this.FLY), e = k * k * (3 - 2 * k);
          app.px = this.from.x + (this.to.x - this.from.x) * e;
          app.pz = this.from.z + (this.to.z - this.from.z) * e;
          app.py = Math.sin(k * Math.PI) * 6 - (1 - k) * 0.4 * (1 - Math.min(1, k * 4));
          let dh = this.to.h - this.from.h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
          app.heading = this.from.h + dh * e;
          if (Math.random() < 0.6) FXPool.spawnDriftPuff(app.px, app.py + 0.6, app.pz, 0x67e8f9);
          if (k >= 1) this.land();
        }
        playerRoot.position.set(app.px, app.py, app.pz);
        playerRoot.rotation.y = app.heading;
      },
      land() {
        app.px = this.to.x; app.pz = this.to.z; app.heading = this.to.h;
        app.py = 0.0; app.waterSubmergeOffset = 0; PhysicsArena.vy = 0; PhysicsArena.grounded = true;
        app.speed = 12.0;
        PhysicsArena.vx = Math.sin(app.heading) * app.speed;
        PhysicsArena.vz = Math.cos(app.heading) * app.speed;
        PhysicsArena.vLat = 0;
        app.invulnTimer = Math.max(app.invulnTimer || 0, 1.5);
        FXPool.spawnGroundKick(app.px, 0.15, app.pz, 9);
        SoundStudio.playJumpSpring && SoundStudio.playJumpSpring();
        if (this.ring) this.ring.visible = false;
        app.mode = 'driving';
      },
      reset() {
        if (this.ring) {
          if (typeof retireCityObjects === 'function') retireCityObjects([this.ring], [], typeof cityWorldGroup !== 'undefined' ? cityWorldGroup : null);
          else if (this.ring.parent) this.ring.parent.remove(this.ring);
          this.ring = null;
        }
        this.t = 0; this.from = null; this.to = null; this.FLY = 0.95;
      }
    };

    function presentFrame(rawDt) {
      FloraLOD.update(camera);
      ExhaustFX.tick(Math.min(0.1, rawDt || 0.016));
      ImpactFeel.update(Math.min(0.1, rawDt || 0.016)); RideDamage.update(Math.min(0.1, rawDt || 0.016));
      if (app.mode !== 'driving' && RoadFeel.veilOn > 0) RoadFeel.reset();
      if (app.mode !== 'driving' && FinalDuel.b) FinalDuel._hud();   // the form label only shows while fighting
      Parts.update(rawDt || 0.016);
      TensionFX.update(rawDt || 0.016);
      const dt = rawDt || 0.016;
      const slow = (PhysicsArena.hitStopTimer > 0) ? 0.12 : ((app.reflexSlowTimer > 0) ? 0.36 : 1);
      CityLife.view(dt * slow);
      if (cityWorldGroup.visible && !app.paused) { HorizonView.update(dt); SkyShow.update(dt); }
      SparkFX.update(dt * slow, renderer.domElement.width, renderer.domElement.height, renderer.getPixelRatio());
      FeelFX.update(dt, app.paused ? 'paused' : app.mode);
      if (!_camSave.p) { _camSave.p = new THREE.Vector3(); _camSave.q = new THREE.Quaternion(); }
      _camSave.p.copy(camera.position); _camSave.q.copy(camera.quaternion); _camSave.fov = camera.fov;
      const moved = FeelFX.applyCamera(camera, app.paused ? 'paused' : app.mode);
      InstanceMirror.update(camera);
      GroundContact.update();
      StageWarm.step();
      PerfHUD.beginRender();
      RenderFX.render(dt);
      PerfHUD.endRender();
      ImpactFeel.restore();
      if (moved) {
        camera.position.copy(_camSave.p); camera.quaternion.copy(_camSave.q);
        if (camera.fov !== _camSave.fov) { camera.fov = _camSave.fov; camera.updateProjectionMatrix(); }
      }
    }

    function tick(nowMs) {
      requestAnimationFrame(tick);
      FrameGuard.run(frameWork, nowMs);
    }

    // A frame that throws must not leave a frozen picture. tick asks for the next frame before it
    // does anything, so one bad frame is skipped and the next one runs. When frames keep failing
    // (LIMIT in a row, under a second at full speed) the game cannot go on by itself: it stops,
    // says so and offers to start again (GfxTrouble.show('stuck')). What the player earned is on
    // the device already, so starting again loses only the run in hand. A start-up that fails
    // ends on the same card (see the load listener) instead of a dead title screen.
    const FrameGuard = {
      LIMIT: 45, bad: 0, stuck: false,
      run(work, nowMs) {
        if (this.stuck) return;
        try { if (work(nowMs) !== false) this.bad = 0; }
        catch (e) {
          if (++this.bad === 1) console.error('[GlobeRun] a frame failed', e);
          if (this.bad >= this.LIMIT) this.fail(e);
        }
      },
      fail(e) {
        if (this.stuck) return;
        this.stuck = true;
        console.error('[GlobeRun] the game stopped', e);
        const quiet = (fn) => { try { fn(); } catch (err) {} };
        quiet(() => DrivingInput.reset());
        quiet(() => SoundStudio.setAway(true));
        quiet(() => CloudSave.flush().catch(() => {}));
        quiet(() => GfxTrouble.show('stuck'));
      }
    };

    // The whole frame, including admission, is guarded. A denied frame is not a healthy frame.
    function frameWork(nowMs) {
      // One admission for every frame (see Gate): this tab owns the game, the graphics are up,
      // the page/app is in front (throttled background frames are dropped), and the scene still
      // belongs to the current tour.
      if (typeof Gate !== 'undefined' && !Gate.frame()) return false;
      if (typeof RunEnd !== 'undefined') RunEnd.tick();
      // Driving sound plays only in frames that drive it (an engine never runs on into a podium or a menu).
      if (SoundStudio.beginFrame) SoundStudio.beginFrame();
      PerfHUD.beginTick(nowMs);
      // A RAF timestamp may precede performance.now() recorded by a resume handler.
      // Never reverse time or count a suspended gap as played frames.
      const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = Math.max(lastFrameMs, nowMs);
      const nowSec = nowMs * 0.001;
      AutoAdvance.update(rawDt);
      CloudSave.update(rawDt);
      Celebration.update(rawDt);
      // A restart can still be in driving mode while the old world is being replaced.
      if (app.cityLoading && app.mode !== 'globe') return;
      if (app.mode !== 'driving') HeroActing.idleAll(allRiderRoots);

      if (app.paused) {
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'flightTransit') {
        StageTransit.update(rawDt, nowSec);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      // The ending's thaw: the globe alone, its ice melting (ThawCine).
      if (app.mode === 'endingThaw') {
        GlobeSpin.update(rawDt);
        earthSphereMesh.rotation.y = app.globeRotY;
        earthSphereMesh.rotation.x = app.globeRotX;
        if (globeGroup.userData.cloudShell) { globeGroup.userData.cloudShell.rotation.x = app.globeRotX; globeGroup.userData.cloudShell.rotation.y = app.globeRotY + nowSec * 0.012; }
        Chapter.update(nowSec);
        camera.fov = 45; camera.updateProjectionMatrix();
        ThawCine.update(rawDt);
        ThawCine.camera();
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'globe') {
        GlobeSpin.update(rawDt);
        earthSphereMesh.rotation.y = app.globeRotY;
        earthSphereMesh.rotation.x = app.globeRotX;
        if (globeGroup.userData.cloudShell) { globeGroup.userData.cloudShell.rotation.x = app.globeRotX; globeGroup.userData.cloudShell.rotation.y = app.globeRotY + nowSec * 0.012; }
        Chapter.update(nowSec);

        // Animate Selected Lever Light Glow + Translucent Expanding Circle!
        if (globeGroup && globeGroup.userData.selectorAura) {
          const au = globeGroup.userData.selectorAura.userData;
          if (au.popPhase > 0) au.popPhase = Math.max(0, au.popPhase - rawDt * 2.5);
          const breathe = 1.0 + Math.sin(nowSec * 3.8) * 0.08 + au.popPhase * 0.35;
          au.transCircle.scale.setScalar(breathe);
          au.rimRing.scale.setScalar(breathe);
          const waveP = (nowSec * 0.9) % 1.0;
          au.pulseRing.scale.setScalar(0.55 + waveP * 1.45);
          au.pulseRing.material.opacity = (1.0 - waveP) * 0.65;
          au.leverGlowSprite.scale.setScalar(4.4 + Math.sin(nowSec * 6.0) * 0.55);
        }

        camera.fov = 45;
        camera.updateProjectionMatrix();
        camera.position.set(0, 2, 58);
        camera.lookAt(5, 0, 0);
        FreezeCine.update(rawDt);
        FreezeCine.camera();
        TitleIntro.update(rawDt);
        TitleIntro.camera(rawDt);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'diving') {
        // A retry does not fly in again: the globe dive is for arriving.
        const arrived = !app.diveStarted && (StageFlow.quickRetry || GlobeDive.update(rawDt, nowSec));
        // Once: the city's story scene (or the mount pick) takes over from here. Calling it every
        // frame restarted a story that was still playing (BUG-01).
        if (arrived) { app.diveStarted = true; StageFlow.startCity(); }
        presentFrame(rawDt);
        return;
      }

      if (world.waterShaderMats.length > 0) {
        world.waterShaderMats.forEach((wm) => { wm.uniforms.uTime.value = nowSec; });
      }
      if (world.animatedAttractions.length > 0) {
        world.animatedAttractions.forEach((an) => {
          if (an.type === 'glb') { an.tick(rawDt, nowSec); return; }
          if (an.type === 'ferris_wheel' && an.wheel) {
            an.wheel.rotation.z += rawDt * 0.30;
            an.parts.forEach((podHolder) => { podHolder.rotation.z = -an.wheel.rotation.z; });
          } else if (an.type === 'sky_capsule') {
            an.parts.forEach((cp) => {
              cp.mesh.position.x += cp.dir * 5.5 * rawDt;
              if (cp.mesh.position.x > 30) cp.dir = -1;
              if (cp.mesh.position.x < -30) cp.dir = 1;
            });
          } else if (an.type === 'cable_car') {
            an.parts.forEach((gon) => {
              gon.t = (gon.t + rawDt * 0.12) % 1;
              gon.mesh.position.lerpVectors(gon.pA, gon.pB, gon.t < 0.5 ? gon.t * 2 : (1 - gon.t) * 2);
            });
          } else if (an.type === 'fountain') {
            an.parts.forEach((jet) => { jet.mesh.scale.set(1, 0.55 + 0.55 * Math.abs(Math.sin(nowSec * 3.4 + jet.phase)), 1); });
          } else if (an.type === 'windmill' && an.wheel) {
            an.wheel.rotation.z += rawDt * 1.0;
          }
        });
      }

      if (app.mode === 'gpIntro') {
        GrandPrix.updateFlyby(rawDt);
        FXPool.update(rawDt, 0);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'gpPodium') {
        // The race is over: no engine, wind or tyre loop carries on under the ceremony.
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        GrandPrix.updateCeremony(rawDt);
        FXPool.update(rawDt, 0);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'bridgeFallCam') {
        BridgeFallFX.update(rawDt);
        RainFX.update(rawDt);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'timeUp') {
        TimeUpFX.update(rawDt);
        FXPool.update(rawDt * 0.3, 0);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'duelStandoff') {
        FinalDuel.updateStandoff(rawDt);
        FXPool.update(rawDt, 0);
        RainFX.update(rawDt);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'endingTour') {
        // The ending's look back at a few cities. Nothing is drawn while the next one is built.
        if (EndingTour.update(rawDt)) { FXPool.update(rawDt, 0); RainFX.update(rawDt); renderSpeedStreaksAndPopups(0, false); presentFrame(rawDt); }
        return;
      }

      if (app.mode === 'mountPick') {
        MountPick.update(rawDt);
        FXPool.update(rawDt, 0);
        RainFX.update(rawDt);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      // =======================================================================
      // 2-ACT STAGE INTRO CINEMA: Villain Rampage -> Camera Swoop to Your Rider!
      // =======================================================================
      if (app.mode === 'bossIntro') {
        app.bossIntroTimer -= rawDt;
        app.bossIntroElapsed += rawDt;
        updateRunawayBossAI(rawDt, nowSec);
        FXPool.update(rawDt, 0);
        RainFX.update(rawDt);
        // Monster cutscene: mute the player's mount (engine, tyres, wind) so the monster is the focus.
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);

        const d = I18N[app.lang] || I18N.ko;
        const b = world.boss;

        const act1 = app.introAct1Sec || 2.85;
        if (StageFlow.active && !app.introCaptionShown && app.bossIntroElapsed > 2.4) {
          app.introCaptionShown = true;
          const cap = document.getElementById('introMissionCallout');
          if (cap) {
            cap.textContent = app.lang === 'en' ? '💢 It is wrecking the city. TAKE IT DOWN before time runs out!' : '💢 도시를 부수고 있다! 시간 안에 몬스터를 해치워라!';
            restartAnim(cap, 'intro-caption-pop');
          }
          FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.3);
        }
        if (app.bossIntroElapsed < act1 && b) {
          // ACT 1: Dramatic Action Camera Tracking Villain Monster Smashing Cars & Pedestrians!
          // Low "villain charging at the lens" shot: camera stays over the road ahead of the
          // monster, eases in and rises while looking up at it (the 1.92x boss filled the frame before).
          const t1 = Math.min(1, app.bossIntroElapsed / act1);
          const e1 = t1 * t1 * (3 - 2 * t1);
          const ahead = 17.5 - e1 * 5.0, side = 3.6 - e1 * 1.4;
          camera.fov = 50 - e1 * 5;
          camera.updateProjectionMatrix();
          // Frame against the monster's actual travel direction (its yaw follows the road edge,
          // which can point backwards relative to motion).
          if (!app._introDir || app.bossIntroElapsed < 0.05) app._introDir = { x: Math.sin(b.yaw), z: Math.cos(b.yaw), px: b.x, pz: b.z };
          const mvx = b.x - app._introDir.px, mvz = b.z - app._introDir.pz, mvl = Math.hypot(mvx, mvz);
          if (mvl > 0.02) {
            const k = followK(3.0, rawDt);
            app._introDir.x += (mvx / mvl - app._introDir.x) * k; app._introDir.z += (mvz / mvl - app._introDir.z) * k;
            const nl = Math.hypot(app._introDir.x, app._introDir.z) || 1; app._introDir.x /= nl; app._introDir.z /= nl;
          }
          app._introDir.px = b.x; app._introDir.pz = b.z;
          const fx = app._introDir.x, fz = app._introDir.z, rx = fz, rz = -fx;
          const hand = Math.sin(nowSec * 2.3) * 0.06;
          // Crane down: starts high (clears road-side tutorial boards and item boxes), settles low.
          camera.position.set(b.x + fx * ahead + rx * side, 10.5 - e1 * 6.2 + hand, b.z + fz * ahead + rz * side);
          camera.lookAt(b.x + fx * 1.5, 2.2, b.z + fz * 1.5);
        } else {
          // ACT 2: Whip-Pan Back to YOUR Rider + Signature Mount Roar (`부르릉—부르르릉!!`)!
          if (!app.riderRevTriggered) {
            app.riderRevTriggered = true;
            document.getElementById('introActBadge').textContent = d.introAct2;
            document.getElementById('introPhaseTag').textContent = 'START!';
            if (!StageFlow.active) SoundStudio.playMountHeroIntroSFX(app.mountId);
          }
          if (app.bossIntroTimer <= 0.85 && !app.readyVoiceTriggered) {
            app.readyVoiceTriggered = true;
            if (!StageFlow.active) SoundStudio.playVoiceClip('vo_ready_start', 0.96);
          }

          // Animate Hero Mount Revving / Rearing in place!
          const revPhase = app.bossIntroElapsed - act1;
          if (app.mountId === 'car' && mountMeshes.car) {
            mountMeshes.car.userData.flameMat.opacity = 0.95;
            mountMeshes.car.userData.superFlameMat.opacity = Math.abs(Math.sin(revPhase * 12));
            playerRoot.rotation.z = Math.sin(revPhase * 28) * 0.045; // V8 chassis torque rock!
            mountMeshes.car.userData.wheelSpins.forEach((ws) => { ws.rotation.x += rawDt * 26; });
          } else if (app.mountId === 'dino' && mountMeshes.dino) {
            mountMeshes.dino.userData.dJawPivot.rotation.x = 0.55; // Raptor roaring!
          } else if (app.mountId === 'hippo' && mountMeshes.hippo) {
            mountMeshes.hippo.userData.spoutMat.opacity = 0.9; // Hippo twin water geysers!
          }
          syncMascotExpressionAndHeartDamage(true, nowSec);

          const m = MOUNTS[app.mountId];
          const tSwoop = Math.min(1.0, revPhase / Math.max(0.8, app.bossIntroDuration - act1));
          const orbitYaw = app.heading + Math.PI * (0.35 + tSwoop * 0.65);
          const camR = 5.4;
          camera.fov = 58;
          camera.updateProjectionMatrix();
          camera.position.set(app.px + Math.sin(orbitYaw) * camR, m.camHeight * 0.95, app.pz + Math.cos(orbitYaw) * camR);
          camera.lookAt(app.px, m.lookY, app.pz);
        }

        if (app.bossIntroTimer <= 0) finishBossIntroAndStartChase();
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'endingCredits' || app.mode === 'endingStory' || app.mode === 'endingRecap') {
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        FXPool.update(rawDt, 0);
        camera.fov = 52;
        camera.updateProjectionMatrix();
        const orbitA = nowSec * 0.34;
        camera.position.set(app.px + Math.cos(orbitA) * 18.5, 9.2, app.pz + Math.sin(orbitA) * 18.5);
        camera.lookAt(app.px, 2.1, app.pz);
        presentFrame(rawDt);
        return;
      }

      // =======================================================================
      // 4-ACT MATRIX BULLET-TIME HIGHLIGHT FINALE (`5.65s`):
      //   Act 1 (0.00..1.35s): Pre-Impact Slow-Mo Charge (`부딪히기 전 돌격`)
      //   Act 2 (1.35..2.85s): Matrix 0.04x Bullet-Time Impact Freeze + 300° Camera Orbit!
      //   Act 3 (2.85..4.25s): Time Release & 50+ Piece Catastrophic Shatter (`산산조각 파괴`)!
      //   Act 4 (4.25..5.65s): Gleaming MISSION COMPLETE Reveal over Raining Debris!
      // =======================================================================
      if (app.mode === 'finalTakedownCam') {
        app.takedownCamElapsed = (app.takedownCamElapsed || 0) + rawDt;
        const el = app.takedownCamElapsed;
        const dur = app.takedownCamDuration || 5.65;
        const b = world.boss;
        const yaw = app.takedownYaw !== undefined ? app.takedownYaw : app.heading;
        const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
        const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
        const baseY = app.takedownBaseY || 0.04;
        const impX = app.takedownImpactX !== undefined ? app.takedownImpactX : (b ? b.x : app.px);
        const impZ = app.takedownImpactZ !== undefined ? app.takedownImpactZ : (b ? b.z : app.pz);
        const camTag = document.getElementById('replayCameraTag');

        // Time-dilation scale per Act: 0.32x Charge -> 0.04x Matrix Bullet-Time -> 0.28x Shatter!
        const timeScale = el < 1.35 ? 0.34 : (el < 2.85 ? 0.042 : 0.28);
        const slowDt = rawDt * timeScale;

        SoundStudio.updateFrame(app.mountId, el < 1.35 ? 210 : (el < 2.85 ? 28 : 135), el < 1.35, 0, false, true, 0.2);
        updateBossProjectilesAndFlyingArmor(slowDt);
        FXPool.update(slowDt, el < 1.35 ? 215 : 140);

        // Animate Player Mount wheels/flames/legs cleanly in slow-motion
        if (app.mountId === 'car' && mountMeshes.car) {
          mountMeshes.car.userData.wheelSpins.forEach((ws) => { ws.rotation.x += slowDt * 42; });
          mountMeshes.car.userData.flameMat.opacity = 0.95;
          if (mountMeshes.car.userData.superFlameMat) mountMeshes.car.userData.superFlameMat.opacity = 0.98;
        } else if (app.mountId === 'bike' && mountMeshes.bike) {
          mountMeshes.bike.userData.wheels.forEach((w) => { w.rotation.x += slowDt * 36; });
        }
        // Remember where the mount stood, so the animal's legs can stride with how far it moves.
        const gaitFromX = app.px, gaitFromZ = app.pz;

        let camX = impX, camY = 3.2, camZ = impZ, lookX = impX, lookY = baseY + 1.9, lookZ = impZ;

        if (el < 1.35) {
          // ACT 1: PRE-IMPACT CHARGE — Rider rockets from 21.5m back right into the fleeing Colossal Monster!
          const p1 = Math.min(1.0, el / 1.35);
          const easeCharge = p1 * p1 * (3.0 - 2.0 * p1) * 0.45 + p1 * 0.55;
          if (b && b.mesh) {
            b.x = app.takedownBossStartX + (impX - app.takedownBossStartX) * p1;
            b.z = app.takedownBossStartZ + (impZ - app.takedownBossStartZ) * p1;
            b.y = baseY;
            b.walkPhase = (b.walkPhase || 0) + slowDt * 12.0;
            const ud = b.mesh.userData || {};
            const wBob = (ud.legs && ud.legs.length > 0) ? Math.abs(Math.sin(b.walkPhase)) * 0.22 : 0;
            b.mesh.position.set(b.x, baseY + wBob, b.z);
            b.mesh.rotation.set(0, yaw + Math.sin(el * 11.0) * 0.04, Math.sin(el * 14.0) * 0.05);
            if (ud.wheels) ud.wheels.forEach((w) => { w.rotation.x += slowDt * 24; });
            if (ud.spinRotors) ud.spinRotors.forEach((sr) => { sr.mesh.rotation[sr.axis] += sr.speed * slowDt; });
            if (Math.random() < 0.55) FXPool.spawnDamageSmoke(b.x, baseY + 1.8, b.z, 0x1e293b);
          }

          const endPlayerX = impX - fwdX * 2.55;
          const endPlayerZ = impZ - fwdZ * 2.55;
          app.px = app.takedownPlayerStartX + (endPlayerX - app.takedownPlayerStartX) * easeCharge;
          app.pz = app.takedownPlayerStartZ + (endPlayerZ - app.takedownPlayerStartZ) * easeCharge;
          if (playerRoot) {
            playerRoot.position.set(app.px, baseY + 0.04, app.pz);
            playerRoot.rotation.set(-0.04 * p1, yaw, 0);
          }
          if (Math.random() < 0.80) {
            FXPool.spawnDriftPuff(app.px - fwdX * 1.6, baseY + 0.55, app.pz - fwdZ * 1.6, Math.random() > 0.5 ? 0x38bdf8 : 0xfacc15);
          }

          // Low-angle dramatic tracking camera sweeping alongside the closing gap between Rider & Monster!
          const sideDist = 8.8 - p1 * 1.6;
          const backOff = -11.5 + p1 * 7.5;
          camX = impX + fwdX * backOff + rightX * sideDist;
          camZ = impZ + fwdZ * backOff + rightZ * sideDist;
          camY = baseY + 1.75 + p1 * 0.65;
          lookX = app.px * (0.45 - p1 * 0.25) + impX * (0.55 + p1 * 0.25);
          lookZ = app.pz * (0.45 - p1 * 0.25) + impZ * (0.55 + p1 * 0.25);
          lookY = baseY + 1.65;
        } else if (el < 2.85) {
          // ACT 2: MATRIX 0.04x BULLET-TIME IMPACT & 300° CIRCULAR CAMERA ORBIT!
          if (!app.takedownImpactDone) {
            app.takedownImpactDone = true;
            if (camTag) camTag.textContent = app.lang === 'en' ? '🕶️ MATRIX BULLET-TIME · IMPACT' : '🕶️ 매트릭스 불릿타임 · 격돌 순간';
            SoundStudio.playMatrixBulletTimeDrop();
            SoundStudio.playHeavyMetalCrash(1.65, false);
            if (b && b.mesh) {
              if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, true);
              CrumpleEngine.deformVehicle(b.mesh, app.px, app.pz, 2.25, 0.92);
              FXPool.spawnMetalDebris(impX, baseY + 2.1, impZ, b.spec.primaryHex, b.spec.accentHex, 34);
            }
            FXPool.spawnBurst(impX - fwdX * 1.2, baseY + 1.8, impZ - fwdZ * 1.2, 0x67e8f9, 52);
            FXPool.spawnBurst(impX, baseY + 2.2, impZ, 0xfef08a, 48);
            FXPool.spawnGroundKick(impX, baseY + 0.35, impZ, 16.0);
          }

          const p2 = Math.min(1.0, (el - 1.35) / 1.50);
          // Smooth S-curve 300-degree Matrix Bullet-Time whip-orbit around the frozen collision!
          const smoothOrbit = p2 < 0.5 ? 2 * p2 * p2 : 1 - Math.pow(-2 * p2 + 2, 2) / 2;
          if (b && b.mesh) {
            b.x = impX + fwdX * (p2 * 0.48);
            b.z = impZ + fwdZ * (p2 * 0.48);
            b.y = baseY + p2 * 0.42;
            b.mesh.position.set(b.x, b.y, b.z);
            b.mesh.rotation.set(-0.08 * p2, yaw + 0.06 * p2, 0.11 * p2);
          }
          app.px = impX - fwdX * (2.35 - p2 * 0.75);
          app.pz = impZ - fwdZ * (2.35 - p2 * 0.75);
          if (playerRoot) {
            playerRoot.position.set(app.px, baseY + 0.14 * Math.sin(p2 * Math.PI), app.pz);
            playerRoot.rotation.set(-0.10 * Math.sin(p2 * Math.PI), yaw, 0.06 * Math.sin(p2 * Math.PI));
          }

          const startAng = Math.atan2(rightX * 7.2 - fwdX * 4.0, rightZ * 7.2 - fwdZ * 4.0);
          const orbitAng = startAng + smoothOrbit * (Math.PI * 1.68); // ~302° Matrix circle!
          const orbitR = 11.2 + Math.sin(p2 * Math.PI) * 2.4;
          camX = impX + Math.sin(orbitAng) * orbitR;
          camZ = impZ + Math.cos(orbitAng) * orbitR;
          camY = baseY + 2.05 + Math.sin(p2 * Math.PI) * 2.65;
          lookX = impX - fwdX * 0.65;
          lookZ = impZ - fwdZ * 0.65;
          lookY = baseY + 1.85;
        } else {
          // ACT 3 & ACT 4: TIME RELEASE -> 50+ PART CATASTROPHIC SHATTER -> MISSION COMPLETE!
          if (!app.takedownStage2Done) {
            app.takedownStage2Done = true;
            if (camTag) camTag.textContent = app.lang === 'en' ? '💥 CATASTROPHIC SHATTER · TAKEDOWN!!' : '💥 초대형 산산조각 격파!!';
            if (b) {
              b.defeated = true;
              b.flyVy = 18.5;
              if (typeof shatterBossIntoPieces === 'function') shatterBossIntoPieces(b);
            }
            SoundStudio.playCatastrophicBossShatter();
          }

          if (el >= 3.45 && !app.takedownStage3Done) {
            app.takedownStage3Done = true;
            FXPool.spawnBurst(impX, baseY + 2.6, impZ, 0xfef08a, 70);
            FXPool.spawnGroundKick(impX, baseY + 0.35, impZ, 22.0);
            SoundStudio.playHeavyMetalCrash(1.65, true);
          }

          if (el >= 4.22 && !app.missionBannerShown) {
            app.missionBannerShown = true;
            const mcWrap = document.getElementById('missionCompleteEmblemWrap');
            if (mcWrap) mcWrap.classList.remove('hidden');
            SoundStudio.playMissionCompleteTrill();
            SoundStudio.playFemalePraise('takedown');
          }

          // Hero Rider blasts victoriously right through the expanding fireball & raining wreckage,
          // pulling up at a wall rather than running through a building.
          const runX = app.px + fwdX * 22.0 * slowDt, runZ = app.pz + fwdZ * 22.0 * slowDt;
          if (!PhysicsArena.wallAt(runX, runZ, (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.25, 0.5) && !PhysicsArena.propAt(runX, runZ, (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.25, 0.5)) { app.px = runX; app.pz = runZ; }
          if (playerRoot) {
            playerRoot.position.set(app.px, baseY + 0.05, app.pz);
            playerRoot.rotation.set(0, yaw, 0);
          }

          const p3 = Math.min(1.0, (el - 2.85) / Math.max(0.5, dur - 2.85));
          const endStartAng = Math.atan2(rightX * 7.2 - fwdX * 4.0, rightZ * 7.2 - fwdZ * 4.0) + Math.PI * 1.68;
          const postAng = endStartAng + p3 * 0.58;
          const postDist = 14.5 + p3 * 4.2;
          const shake = el < 3.55 ? (Math.random() - 0.5) * 0.42 : 0;
          // The shot goes with the racer as it rides out of the blast, and ends on it (under the banner).
          const heroK = Math.min(1, p3 * 1.5), heroS = heroK * heroK * (3 - 2 * heroK);
          const cx0 = impX + (app.px - impX) * heroS * 0.85, cz0 = impZ + (app.pz - impZ) * heroS * 0.85;
          camX = cx0 + Math.sin(postAng) * (postDist - heroS * 6.5) + shake;
          camZ = cz0 + Math.cos(postAng) * (postDist - heroS * 6.5);
          camY = baseY + 3.2 + p3 * 1.6 + shake * 0.5;
          lookX = impX + (app.px - impX) * (0.38 + 0.62 * heroS);
          lookZ = impZ + (app.pz - impZ) * (0.38 + 0.62 * heroS);
          lookY = baseY + 2.05 + heroS * 1.9;
        }

        // A hippo or dino gallops into the hit and runs on through the wreckage (in slow motion).
        if (playerRoot && slowDt > 0) {
          const g = MountGait.animate(app.mountId, slowDt, Math.hypot(app.px - gaitFromX, app.pz - gaitFromZ) / slowDt);
          playerRoot.position.y += g.bob; playerRoot.rotation.z += g.roll;
        }

        const progBar = document.getElementById('replayProgressBar');
        if (progBar) progBar.style.width = `${Math.min(100, (el / dur) * 100).toFixed(1)}%`;

        camera.fov = (el >= 1.35 && el < 2.85) ? 46 : 52;
        camera.updateProjectionMatrix();
        camera.position.set(camX, camY, camZ);
        camera.lookAt(lookX, lookY, lookZ);

        renderSpeedStreaksAndPopups(el < 1.35 ? 185 : (el < 2.85 ? 0 : 155), false);
        presentFrame(rawDt);
        if (el >= dur) finishHighlightReplayToPoster();
        return;
      }

      if (app.mode === 'highlightReplay') {
        SoundStudio.updateFrame(app.mountId, 165, true, 0, false, true, 0.3);
        const done = ReplayDirector.stepReplay(rawDt, nowSec);
        renderSpeedStreaksAndPopups(195, false);
        presentFrame(rawDt);
        if (done) finishHighlightReplayToPoster();
        return;
      }

      if (PhysicsArena.hitStopTimer > 0) {
        PhysicsArena.hitStopTimer -= rawDt;
        FXPool.update(rawDt * 0.28, 160);
        renderSpeedStreaksAndPopups(160, false);
        presentFrame(rawDt);
        return;
      }

      if (app.reflexSlowCooldown > 0) app.reflexSlowCooldown = Math.max(0, app.reflexSlowCooldown - rawDt);
      if (app.reflexSlowTimer > 0) {
        const prevRef = app.reflexSlowTimer;
        app.reflexSlowTimer = Math.max(0, app.reflexSlowTimer - rawDt);
        if (prevRef > 0 && app.reflexSlowTimer <= 0 && app.hurtWinceTimer <= 0 && app.superDashTimer <= 0 && app.boostTimer <= 0) {
          app.boostGauge = Math.min(100, app.boostGauge + 4);
        }
      } else if (
        app.mode === 'driving' &&
        (app.boostTimer > 0.05 || app.superDashTimer > 0.05 || app.hyperWarpTimer > 0.05) &&
        app.reflexSlowCooldown <= 0 &&
        Math.abs(app.speed) > 18.0
      ) {
        const fwdX0 = Math.sin(app.heading), fwdZ0 = Math.cos(app.heading);
        const rgtX0 = Math.cos(app.heading), rgtZ0 = -Math.sin(app.heading);
        let dangerFound = false;
        for (let ci = 0; ci < world.aiCars.length; ci++) {
          const ac = world.aiCars[ci];
          if (ac.stunTimer > 0) continue;
          const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
          const fwdD = dx * fwdX0 + dz * fwdZ0;
          const latD = Math.abs(dx * rgtX0 + dz * rgtZ0);
          if (fwdD > 6.5 && fwdD < 20.5 && latD < (ac.isBus ? 3.1 : 2.65)) {
            dangerFound = true;
            break;
          }
        }
        if (!dangerFound && Array.isArray(world.trams)) {
          for (let ti = 0; ti < world.trams.length; ti++) {
            const tr = world.trams[ti];
            const dx = tr.mesh.position.x - app.px, dz = tr.mesh.position.z - app.pz;
            const fwdD = dx * fwdX0 + dz * fwdZ0;
            const latD = Math.abs(dx * rgtX0 + dz * rgtZ0);
            if (fwdD > 7.5 && fwdD < 23.0 && latD < 3.2) {
              dangerFound = true;
              break;
            }
          }
        }
        if (dangerFound) {
          app.reflexSlowTimer = 0.78;
          app.reflexSlowCooldown = 2.45;
          SoundStudio.playReflexBulletTimeCue();
        }
      }

      CoachTutorial.update(rawDt);
      LiveAtmosphere.update(rawDt);
      // A controller can end the stage, start a cinematic or pause training
      // midway through this tick. Do not update another driving system afterwards.
      const controllerMode = app.mode;
      StageFlow.update(rawDt);
      if (app.mode !== controllerMode || app.paused) { presentFrame(rawDt); return; }
      BonusRunner.update(rawDt);
      if (app.mode !== controllerMode || app.paused) { presentFrame(rawDt); return; }
      FinalBossDirector.update(rawDt);
      if (app.mode !== controllerMode || app.paused) { presentFrame(rawDt); return; }
      TrainingRun.update(rawDt);
      if (app.mode !== controllerMode || app.paused) { presentFrame(rawDt); return; }
      ChaseCallouts.update(rawDt);
      const dt = ((app.mode === 'driving' && app.reflexSlowTimer > 0) ? (rawDt * 0.36) : rawDt) * CoachTutorial.timeScale();

      if (Array.isArray(world.skyBirds) && world.skyBirds.length > 0) {
        world.skyBirds.forEach((bd) => {
          bd.ang += bd.spd * rawDt;
          bd.grp.position.set(app.px + Math.cos(bd.ang) * bd.rad, bd.y + Math.sin(nowSec * 1.8 + bd.phase) * 2.2, app.pz + Math.sin(bd.ang) * bd.rad);
          bd.grp.rotation.y = -bd.ang;
          const flap = Math.sin(nowSec * 9.5 + bd.phase * 1.7) * 0.48;
          bd.wL.rotation.z = flap;
          bd.wR.rotation.z = -flap;
        });
      }
      if (world.watercraft.length > 0) {
        world.watercraft.forEach((wc) => {
          wc.mesh.position.x += wc.speed * wc.dir * dt;
          if (wc.mesh.position.x > wc.maxX) { wc.mesh.position.x = wc.maxX; wc.dir = -1; }
          if (wc.mesh.position.x < wc.minX) { wc.mesh.position.x = wc.minX; wc.dir = 1; }
          const heading = wc.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          wc.mesh.rotation.y += (heading - wc.mesh.rotation.y) * followK(1.5, dt);
          wc.mesh.position.y = -0.02 + Math.sin(nowSec * 2.1 + wc.phase) * 0.14;
        });
      }

      // The run clock (mission countdown and time played together) moves before the AI can settle
      // a win in this frame, so the win records this frame too; time-up is checked further down.
      RunClock.advance(rawDt);

      if (world.boss && !StageFlow.holdsBoss()) {
        const bossMode = app.mode;
        updateRunawayBossAI(dt, nowSec);
        BossLife.voice(world.boss);
        // A wall slam, duel attack or form change may have already settled the
        // outcome. In particular, expiry of the clock must not overwrite it.
        if (app.mode !== bossMode || app.paused) { presentFrame(rawDt); return; }
      }

      const trafficDiff = StageDifficulty.current();
      world.aiCars.forEach((ac) => {
        if (ac.baseSpeed) ac.speed = ac.baseSpeed * (ac.speedMul || 1);
        if (ac.stunTimer > 0) {
          ac.stunTimer -= dt; ac.knockVy -= 26 * dt;
          ac.mesh.position.x += ac.knockVx * dt;
          ac.mesh.position.y = Math.max(0.04, ac.mesh.position.y + ac.knockVy * dt);
          ac.mesh.position.z += ac.knockVz * dt;
          ac.mesh.rotation.y += ac.spinVel * dt;
          ac.mesh.rotation.z = Math.sin(ac.stunTimer * 12) * (ac.isBus ? 0.09 * Math.min(1, ac.stunTimer) : 0.28);
          if (ac.mesh.position.y <= 0.05 && ac.knockVy < 0) { ac.knockVy = -ac.knockVy * 0.35; ac.knockVx *= 0.72; ac.knockVz *= 0.72; }
          if (ac.stunTimer <= 0) ac.mesh.rotation.z = 0;
          return;
        }
        advanceGraphAgent(ac, dt);
        let e = world.edges[ac.edgeIdx];
        if (!e) return;
        let laneOff = TrafficDirector.laneOffset(ac, e, dt);
        let x = e.ax + e.dx * ac.t + e.nx * laneOff, z = e.az + e.dz * ac.t + e.nz * laneOff;
        // Keep traffic dense & lively around player's active neighborhood!
        const distFromP = Math.hypot(x - app.px, z - app.pz);
        if (app.mode === 'driving' && distFromP > 330 && world.edges.length > 4) {
          for (let tryK = 0; tryK < 4; tryK++) {
            const candIdx = Math.floor(Math.random() * world.edges.length);
            const ce = world.edges[candIdx];
            if (!ce || ce.isNarrow || ce.halfW < 4.5) continue;
            const ct = 0.18 + Math.random() * 0.64;
            const cx = ce.ax + ce.dx * ct, cz = ce.az + ce.dz * ct;
            const cd = Math.hypot(cx - app.px, cz - app.pz);
            if (cd > 68 && cd < 195 && TrafficDirector.respawnOk(cx, cz)) {
              ac.edgeIdx = candIdx;
              ac.t = ct;
              ac.dir = Math.random() > 0.5 ? 1 : -1;
              e = ce;
              ac.latCur = undefined; ac.yieldTimer = 0; ac.speedMul = 1; ac.yieldRolled = false;
              laneOff = TrafficDirector.laneOffset(ac, e, 0);
              x = e.ax + e.dx * ac.t + e.nx * laneOff;
              z = e.az + e.dz * ac.t + e.nz * laneOff;
              break;
            }
          }
        } else if (app.mode === 'driving' && distFromP < 5.6 && app.speed > 21.0 && Math.random() < 0.03) {
          SoundStudio.playMaleCommentary('traffic');
        }
        TrafficDirector.considerYield(ac, e, x, z, trafficDiff);
        ac.mesh.position.set(x, e.isBridge ? 0.26 : 0.04, z);
        ac.mesh.rotation.y = Math.atan2(e.dx * ac.dir, e.dz * ac.dir) + (ac.yieldTimer > 0 ? 0.12 * Math.sign((ac.yieldTarget || 0) - (ac.latCur || 0)) * -ac.dir : 0);
        if (ac.legs) CityTraffic.animate(ac, dt);
        if (ac.wheels) ac.wheels.forEach((w) => { w.rotation.x += ac.speed * dt * 2.4; });
      });

      if (Array.isArray(world.trams) && world.trams.length > 0) {
        world.trams.forEach((tr) => {
          advanceGraphAgent(tr, dt);
          const e = world.edges[tr.edgeIdx];
          if (!e) return;
          const railOff = (e.halfW * 0.22) * tr.dir;
          const tx = e.ax + e.dx * tr.t + e.nx * railOff;
          const tz = e.az + e.dz * tr.t + e.nz * railOff;
          tr.mesh.position.set(tx, e.isBridge ? 0.28 : 0.06, tz);
          tr.mesh.rotation.y = Math.atan2(e.dx * tr.dir, e.dz * tr.dir);
          if (tr.rock > 0) { tr.rock = Math.max(0, tr.rock - dt / 1.4); tr.mesh.rotation.z = Math.sin((1 - tr.rock) * 17) * 0.055 * tr.rock * tr.rock * tr.rockSide; }
          if (tr.wheels) tr.wheels.forEach((w) => { w.rotation.x += tr.speed * dt * 2.2; });
        });
      }

      world.aiPeds.forEach((ap) => {
        const near = ap.x === undefined || (Math.abs(ap.x - app.px) < 140 && Math.abs(ap.z - app.pz) < 140);
        if (!ap.dodge && !PedWalk.step(ap, dt, near)) return;          // a person diving aside stops walking
        const e = world.edges[ap.edgeIdx];
        ap.mesh.position.set(ap.x, e && e.isBridge ? 0.27 : 0.05, ap.z);
        if (near) PedDodge.start(ap, ap.x, ap.z);
        if (ap.dodge) { ap.dodge.t += dt; if (PedDodge.pose(ap)) return; }
        ap.mesh.rotation.y = ap.yaw;
        if (ap.rig && near) PedFactory.animate(ap, dt);
      });
      if (typeof StreetProps !== 'undefined' && app.mode !== 'driving') StreetProps.update(dt);

      if (app.mode === 'stageClear') {
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        FXPool.update(dt, 0);
        renderSpeedStreaksAndPopups(0, false);
        presentFrame(rawDt);
        return;
      }

      if (app.mode === 'respawning') {
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 1.0);
        WaterRescue.update(dt);
        presentFrame(rawDt);
        return;
      }

      // =======================================================================
      // ACTIVE HIGH-SPEED COMBAT CHASE!
      // =======================================================================
      if (app.invulnTimer > 0) app.invulnTimer = Math.max(0, app.invulnTimer - dt);
      if (app.hurtWinceTimer > 0) app.hurtWinceTimer = Math.max(0, app.hurtWinceTimer - dt);

      // (The mission countdown already moved with RunClock.advance above.)
      const curWholeSec = Math.ceil(app.timeLeft);

      const normalPill = document.getElementById('topTimeNormalPill');
      const redStage = document.getElementById('topRedUrgentStage');
      const redNum = document.getElementById('topGiantRedNum');

      if (app.timeLeft > 0 && app.timeLeft <= 20.0) {
        normalPill.classList.add('hidden');
        redStage.classList.remove('hidden');
        redNum.textContent = String(curWholeSec);
        if (curWholeSec !== app.lastUrgentSec) {
          app.lastUrgentSec = curWholeSec;
          SoundStudio.playStopwatchTickTock(curWholeSec, app.timeLeft);
          restartAnim(redNum, 'red-countdown-pop');
        }
        SoundStudio.updateTensionTempo(app.timeLeft, true);
      } else {
        normalPill.classList.remove('hidden');
        redStage.classList.add('hidden');
        document.getElementById('hudTimeLeftNum').textContent = app.timeLeft.toFixed(1);
        const timePct = Math.max(0, Math.min(100, (app.timeLeft / Math.max(1, app.stageMaxSec)) * 100));
        document.getElementById('hudTimeBlueBar').style.width = `${timePct.toFixed(1)}%`;
        SoundStudio.updateTensionTempo(50, false);
      }

      if (app.timeLeft <= 0) {
        onTimeUpFinishRun();
        return;
      }

      const mount = MOUNTS[app.mountId];
      MountSkills.update(dt);
      if (PhysicsArena.halted()) { presentFrame(rawDt); return; }
      PlayerCondition.update(dt);
      const heldDown = app.keys.down || app.touch.down;
      // Auto-gas (default on touch devices): hold nothing, just steer. Sputtering engines cut power.
      const heldUp = (app.keys.up || app.touch.up || (app.autoGas && !heldDown)) && !PlayerCondition.throttleCut() && !StageFlow.holdsThrottle();
      // Pressed into a wall under throttle: back out by itself for a moment (WallUnstick).
      const unstick = WallUnstick.update(dt, heldUp, heldDown);
      const down = heldDown || !!unstick;
      const up = heldUp && !unstick;
      const left = unstick ? unstick.steer > 0 : (app.keys.left || app.touch.left);
      const right = unstick ? unstick.steer < 0 : (app.keys.right || app.touch.right);
      // Ram assist: when the player is lined up on the monster and not steering, nudge the last few degrees.
      let ramAssist = 0;
      const bAs = world.boss;
      // Its reach is measured in time, not metres: at dash and hyper speed it starts further out,
      // so the assist still gets about 0.8 s to line the shot up.
      const assistReach = Math.max(34, Math.abs(app.speed) * 0.8);
      if (bAs && !bAs.defeated && !left && !right && Math.abs(app.speed) > 10) {
        const adx = bAs.x - app.px, adz = bAs.z - app.pz, ad = Math.hypot(adx, adz);
        if (ad > 3 && ad < assistReach) {
          let da = Math.atan2(adx, adz) - app.heading;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          if (Math.abs(da) < 0.5) ramAssist = Math.max(-0.6, Math.min(0.6, da * 2.2));
        }
      }
      // Steering eases in instead of snapping to full lock: a quick tap is a small correction,
      // holding reaches full lock in about 0.18 s, and letting go recentres fast. At high speed
      // the same press turns a little less, so the car does not twitch on straights.
      const rawSteer = (left ? 1 : 0) - (right ? 1 : 0);
      let sa = app.steerAxis || 0;
      if (rawSteer === 0) sa = Math.sign(sa) * Math.max(0, Math.abs(sa) - dt * 11);
      else if (Math.sign(sa) !== rawSteer && sa !== 0) sa = rawSteer * Math.min(1, dt * 5.5);  // reversing: start from centre
      else sa = rawSteer * Math.min(1, Math.abs(sa) + dt * 5.5);
      app.steerAxis = sa;
      const spdR = Math.abs(app.speed) / Math.max(10, MOUNTS[app.mountId].maxKmh * KMH_TO_MPS);
      const isCarFeel = app.mountId === 'car';
      // Car: a soft start to the steering curve, so small taps are fine corrections; its speed
      // response lives in CarSteer below. Other mounts keep a flat trim near top speed.
      const hiSpeedTrim = isCarFeel ? 1 : 1 - 0.22 * Math.min(1, Math.max(0, (spdR - 0.45) / 0.55));
      const saOut = isCarFeel ? Math.sign(sa) * Math.pow(Math.abs(sa), 1.5) : sa;
      const steer = MonsterKit.steerMult() * Math.max(-1, Math.min(1, saOut * hiSpeedTrim + ramAssist + (Math.abs(app.speed) > 8 ? PlayerCondition.steerPull() : 0)));

      const env = queryEnvironmentAt(app.px, app.pz);
      WaterAlert.update(env, rawDt);
      // Super dash / hyper warp skim over water: treat the surface as solid while they last.
      const skimWater = WaterAlert.hovering();
      if (skimWater && env.waterDepth > 0.08) { env.waterDepth = 0; env.roadSurface = 'asphalt'; }
      // HIPPO IS 100% AMPHIBIOUS (`하마는 깊은 물에서도 자유롭게 다닌다!`) — Never resets in water!
      if (app.mountId !== 'hippo' && !skimWater && !env.onBridge && env.waterDepth >= 2.45 && app.py <= 0.18) {
        PhysicsArena.losePlayerHearts(0.5, app.px, app.pz, 0.7);
        if (app.mode !== 'driving') return;
        WaterRescue.start(env);
        return;
      }
      // Shore guard: shallow water near the bank pushes the car back to the road instead of letting it
      // sink, so a small slip off a waterfront road does not cost a heart. Jumps and dashes still fly over.
      if (app.mountId !== 'hippo' && !skimWater && !env.onBridge && env.waterDepth >= 1.25 && app.py <= 0.18 && env.nearestEdge) {
        const e = env.nearestEdge;
        let t = ((app.px - e.ax) * e.dx + (app.pz - e.az) * e.dz) / e.lenSq; t = Math.max(0, Math.min(1, t));
        const rx = e.ax + e.dx * t - app.px, rz = e.az + e.dz * t - app.pz, rd = Math.hypot(rx, rz) || 1;
        const ux = rx / rd, uz = rz / rd;
        app.px += ux * Math.min(rd, 1.6); app.pz += uz * Math.min(rd, 1.6);
        const vIn = -(PhysicsArena.vx * ux + PhysicsArena.vz * uz);
        if (vIn > 0) { PhysicsArena.vx += ux * vIn * 1.4; PhysicsArena.vz += uz * vIn * 1.4; }
        app.speed *= 0.9;
        const nowShore = performance.now();
        if (!app._shoreT || nowShore - app._shoreT > 900) {
          app._shoreT = nowShore;
          SoundStudio.playSplash && SoundStudio.playSplash();
          FXPool.addFloatingText(app.lang === 'en' ? '🌊 Back to the road!' : '🌊 도로로!', '#7dd3fc');
        }
        if (Math.random() < 0.5) WaterSplashFX._puff(app.px - ux * 2, 0.5, app.pz - uz * 2, -ux * 2, 1.5, -uz * 2, 0.6);
      }

      if (app.damageSlowTimer > 0) app.damageSlowTimer = Math.max(0, app.damageSlowTimer - dt);
      if (app.boostRechargeDelay > 0) app.boostRechargeDelay = Math.max(0, app.boostRechargeDelay - rawDt);
      if (app.boostTimer > 0) app.boostTimer = Math.max(0, app.boostTimer - dt);
      if (
        !PhysicsArena.holdDashActive &&
        app.boostTimer <= 0 &&
        app.superDashTimer <= 0 &&
        app.boostRechargeDelay <= 0 &&
        Math.abs(app.speed) > 3.0
      ) {
        // Slow trickle only: chasing the monster is what really fills the gauge.
        app.boostGauge = Math.min(100, app.boostGauge + (app.isDrifting ? 3.4 : 1.2) * MountSkills.gaugeMult() * dt);
      }

      if (app.hyperWarpTimer > 0) {
        const warpWas = app.hyperWarpTimer;
        app.hyperWarpTimer = Math.max(0, app.hyperWarpTimer - dt);
        // The last second and a half counts itself out, three beats, each a glint and a falling tone: time to
        // get back over a road before the ride can be hurt, or sink, again.
        const beat = Math.ceil(app.hyperWarpTimer / 0.5);
        if (beat < Math.ceil(warpWas / 0.5) && beat <= 3 && beat > 0) {
          ScreenFlash.set(0.16, '#e879f9');
          SfxBank.play('ui_select', { gain: 0.6, rate: 0.75 + beat * 0.2 });
          FeelFX.vibrate(18);
        }
        app.invulnTimer = Math.max(app.invulnTimer, 0.15);
        if (Math.random() < 0.90) {
          FXPool.spawnDriftPuff(app.px - Math.sin(app.heading) * 1.8, app.py + 0.72, app.pz - Math.cos(app.heading) * 1.8, Math.random() > 0.5 ? 0xe879f9 : 0x38bdf8);
        }
      }

      if (app.superDashTimer > 0) {
        const prevSD = app.superDashTimer;
        app.superDashTimer = Math.max(0, app.superDashTimer - dt);
        if (prevSD > 1.75 && app.superDashTimer <= 1.75) {
        }
        if (Math.random() < 0.85) {
          FXPool.spawnDriftPuff(app.px - Math.sin(app.heading) * 1.6, app.py + 0.65, app.pz - Math.cos(app.heading) * 1.6, Math.random() > 0.45 ? 0xfacc15 : 0x38bdf8);
        }
      }

      if (app.hearts <= 1.0 && app.elapsedSec > 4.0 && Math.random() < 0.008) {
        SoundStudio.playMaleCommentary('critical');
      }

      const inWaterSurface = !env.onBridge && env.waterDepth > 0.08 && app.py <= 0.25;
      // 0 ankle deep (fords, the first metres from the bank) .. 1 hull deep
      const waterDepthK = inWaterSurface ? Math.max(0, Math.min(1, (env.waterDepth - 0.08) / 1.0)) : 0;
      const hullW = (mount.radius || 1.2) * 0.85, hullL = (mount.radius || 1.2) * 1.5;
      if (inWaterSurface && !app.wasInWater) {
        // Hitting the water: a wall of spray, the nose digs in and the water takes a bite out of the speed.
        const vIn = Math.abs(app.speed), fall = Math.max(0, -PhysicsArena.vy);
        // (bouncing between a bank and the water must not fire a full splash every time)
        const nowW = performance.now(), again = nowW - (app._splashAt || 0) < 1200;
        app._splashAt = nowW;
        const power = Math.min(1.6, (vIn / 22 + fall / 10) * (0.55 + 0.45 * waterDepthK)) * (again ? 0.3 : 1);
        WaterSplashFX.burst(app.px, app.pz, power, Math.sin(app.heading) * Math.sign(app.speed || 1), Math.cos(app.heading) * Math.sign(app.speed || 1));
        const skim = app.superDashTimer > 0 || app.hyperWarpTimer > 0;
        if (app.mountId !== 'hippo' && !skim && vIn > 8) {
          app.speed *= 1 - 0.3 * Math.min(1, vIn / 30) * (0.5 + 0.5 * waterDepthK);
          PhysicsArena.suspPitchVel += 2.2 * Math.min(1, power);
          PhysicsArena.squash = Math.max(PhysicsArena.squash, 0.12 + 0.12 * Math.min(1, power));
        }
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.25 + 0.3 * Math.min(1, power));
        FeelFX.vibrate(power > 0.8 ? [0, 45, 25, 30] : 25);
        if (app.mountId === 'hippo') SoundStudio.playFemalePraise('drift');
      }
      if (!inWaterSurface && app.wasInWater && PhysicsArena.grounded) {
        // Climbing out: water pours off the mount and the tyres leave wet tracks for a moment.
        WaterSplashFX.startDrip(1.6);
        app._wetTrackT = 2.2;
      }
      if (app._wetTrackT > 0) {
        app._wetTrackT -= dt;
        if (!inWaterSurface && PhysicsArena.grounded && Math.abs(app.speed) > 3 && Math.random() < 0.6) FXPool.spawnSkidMark(app.px, app.pz, app.heading, 0x1e3a5f, 0.3 * Math.min(1, app._wetTrackT / 1.2));
      }
      app.wasInWater = inWaterSurface;
      WaterSplashFX.drive(rawDt, inWaterSurface, app.speed, app.heading, waterDepthK, hullW, hullL);
      WaterSplashFX.update(rawDt);

      // The deeper the water, the lower the mount rides in it.
      const targetSink = inWaterSurface ? (-0.1 + ((mount.waterSinkY || -0.55) * 1.2 + 0.1) * (0.25 + 0.75 * waterDepthK)) : 0.0;
      app.waterSubmergeOffset += (targetSink - app.waterSubmergeOffset) * Math.min(1, dt * (inWaterSurface ? 5.5 : 8.5));

      // The old flat rings and wake wings are replaced by WaterSplashFX's collar and wake ribbons.
      if (playerWaterWakeGroup) playerWaterWakeGroup.visible = false;

      const isHyperWarp = app.hyperWarpTimer > 0;
      const isSuperDash = isHyperWarp || app.superDashTimer > 0;
      const isDashing = isSuperDash || app.boostTimer > 0;
      const tDict = I18N[app.lang] || I18N.ko;

      let maxKmh = topKmh(mount);
      // City Drive: every top speed is scaled down, and a dash or a boost pad that kicks the speed
      // straight up is held to it too (here and again after the physics step), so the ride stays
      // an easy cruise.
      if (app.cityDrive) { maxKmh *= DRIVE_SPEED_MULT; app.speed = Math.min(app.speed, maxKmh * KMH_TO_MPS); }

      const isGravelRoad = (!inWaterSurface && env.onRoad && env.roadSurface === 'gravel');

      let penaltyText = '';
      if (app.damageSlowTimer > 0 && !isSuperDash) {
        maxKmh *= 0.72;
        penaltyText = tDict.slow;
      }
      const onIce = !!(app.activeCity && app.activeCity.isFinal);
      if (inWaterSurface && !isSuperDash) {
        if (app.mountId === 'hippo') {
          maxKmh = Math.max(maxKmh, mount.shallowSwimKmh);
          penaltyText = tDict.aqua;
        } else {
          // Ankle-deep water barely slows you; hull-deep water drags hard (a wheeled mount ploughs,
          // it does not plane), so a short cut through deep water costs real time.
          maxKmh *= 0.9 + (mount.shallowWaterMult * 0.74 - 0.9) * waterDepthK;
          if (!penaltyText) penaltyText = tDict.slow;
        }
      } else if (onIce) {
        // The whole arena is ice: no road, so no off-road penalty either.
      } else if (!env.onRoad && !isSuperDash) {
        maxKmh *= mount.offroadMult;
      } else if (isGravelRoad && !isSuperDash) {
        maxKmh *= (mount.gravelMult || 0.90);
      }
      if (!isSuperDash) maxKmh *= PlayerCondition.speedMult() * TensionFX.draftMult();

      if (app._penaltyShown !== penaltyText) {
        app._penaltyShown = penaltyText;
        const penPill = document.getElementById('hudPenaltyPill');
        if (penPill) {
          penPill.classList.toggle('hidden', !penaltyText);
          if (penaltyText) penPill.textContent = penaltyText;
        }
      }

      // =======================================================================
      // 4 DISTINCT TERRAIN SURFACES (`일반 도로`, `자갈길`, `물길`, `도로 밖`)!
      // =======================================================================
      const wmCur = WEATHER_MODES[app.weatherIdx] || WEATHER_MODES[0];
      const isWetRoad = (wmCur.id === 'rain' || wmCur.id === 'snow');
      let surfMu = 1.16, rollRes = 0.011, surfAccelMult = 1.0, surfKind = 'asphalt';
      let surfBadgeText = tDict.surfAsphalt, surfBadgeCls = 'text-sky-200 border-sky-400/50';

      if (inWaterSurface) {
        surfMu = app.mountId === 'hippo' ? 1.12 : 0.56;
        rollRes = app.mountId === 'hippo' ? 0.010 : 0.064;
        surfAccelMult = app.mountId === 'hippo' ? 1.14 : 0.62;
        surfKind = 'water';
        surfBadgeText = app.mountId === 'hippo' ? tDict.aqua : tDict.surfWater;
        surfBadgeCls = 'text-cyan-200 border-cyan-400/70';
      } else if (onIce) {
        // Sheet ice (the final arena): almost no side grip, so a turn carries on sideways, and it
        // coasts a long way off the throttle. Hooves and claws bite a little better than tyres.
        const isWheeled = (app.mountId === 'car' || app.mountId === 'bike');
        surfMu = isWheeled ? 0.2 : 0.27;
        rollRes = 0.005;
        surfAccelMult = 0.92;
        surfKind = 'ice';
        surfBadgeText = tDict.surfIce || (app.lang === 'en' ? 'ICE' : '빙판');
        surfBadgeCls = 'text-sky-100 border-sky-300/80';
      } else if (!env.onRoad) {
        const isWheeled = (app.mountId === 'car' || app.mountId === 'bike');
        surfMu = isWheeled ? 0.66 : 0.94;
        rollRes = isWheeled ? 0.085 : 0.028;
        surfAccelMult = isWheeled ? 0.62 : 0.92;
        surfKind = 'offroad';
        surfBadgeText = '';   // off the road: no text, the arrow pill points back to the road
      } else if (isGravelRoad) {
        surfMu = 0.74;
        rollRes = 0.028;
        surfAccelMult = 0.86;
        surfKind = 'gravel';
        surfBadgeText = tDict.surfGravel;
        surfBadgeCls = 'text-amber-200 border-amber-400/70';
        if (PhysicsArena.grounded && Math.abs(app.speed) > 13.0) {
          if (Math.random() < 0.22) SoundStudio.playGravelPebblePing(Math.abs(app.speed) * 3.6);
          if (Math.abs(steer) > 0.25 && Math.random() < 0.016) SoundStudio.playMaleCommentary('gravel');
        }
      } else if (isWetRoad) {
        surfMu = 0.80;
        rollRes = 0.017;
        surfAccelMult = 0.93;
        surfKind = 'wet';
      }
      if (isHyperWarp) {
        surfBadgeText = tDict.surfWarp;
        surfBadgeCls = 'text-fuchsia-200 border-fuchsia-400/90 warp-pill-glow';
      }
      // Only touch the badge when it changes: rewriting its class every frame forces a style pass.
      if (app._surfBadgeKey !== surfBadgeText + surfBadgeCls) {
        app._surfBadgeKey = surfBadgeText + surfBadgeCls;
        const surfBadgeEl = document.getElementById('hudSurfaceBadge');
        if (surfBadgeEl) {
          surfBadgeEl.textContent = surfBadgeText;
          surfBadgeEl.className = `text-[9px] font-black px-1.5 py-0.5 rounded bg-black/45 border ${surfBadgeCls}${surfBadgeText ? '' : ' hidden'}`;
        }
      }

      PhysicsArena.surfaceMu = surfMu;
      PhysicsArena.rollingRes = rollRes;
      PhysicsArena.surfKind = surfKind;
      RoadFeel.update(dt, env, inWaterSurface, isSuperDash);

      // Progressive Throttle Hold: starts calmly, builds exhilarating torque as you keep holding gas!
      if (up || isSuperDash) {
        const prevHold = app.throttleHoldSec;
        app.throttleHoldSec = Math.min(6.0, app.throttleHoldSec + dt * (isSuperDash ? 2.4 : 1.0));
        if (prevHold < 3.4 && app.throttleHoldSec >= 3.4 && Math.random() < 0.45) {
          SoundStudio.playFemalePraise('keep_pushing');
        }
      } else {
        app.throttleHoldSec = Math.max(0, app.throttleHoldSec - dt * 1.85);
      }

      // Corner feel: holding a direction bleeds throttle (up to -24% target speed after ~0.75 s of steering);
      // a long hard turn at speed tips the mount into a drift (BP charge, mini-turbo on release).
      const steerInput = (left ? 1 : 0) - (right ? 1 : 0);
      app.steerHoldSec = steerInput ? Math.min(1.5, (app.steerHoldSec || 0) + dt) : Math.max(0, (app.steerHoldSec || 0) - dt * 3);
      const cornerK = Math.min(1, Math.max(0, ((app.steerHoldSec || 0) - 0.15) / 0.6));
      if (!isDashing) maxKmh *= 1 - 0.16 * cornerK;

      let targetMps = 0, rate = 2.6;
      if (up || isSuperDash) {
        targetMps = maxKmh * KMH_TO_MPS;
        rate = mount.accel * (0.72 + 0.28 * Math.min(1.15, surfMu));
      } else if (down) {
        targetMps = app.speed > 1.2 ? 0 : -20 * KMH_TO_MPS;
        rate = mount.brake * (0.68 + 0.32 * Math.min(1.15, surfMu)) * (surfKind === 'ice' ? 0.55 : 1);
      }
      const prevSpdStep = app.speed;
      if (surfKind === 'ice' && !up && !down && !isDashing && !isSuperDash && !isHyperWarp) {
        // Off the throttle on ice it glides: only a little drag, nothing like a road's engine braking.
        const dec = (0.3 + 0.0014 * app.speed * app.speed) * dt;
        app.speed = Math.abs(app.speed) <= dec ? 0 : app.speed - Math.sign(app.speed) * dec;
      } else if (surfKind === 'ice' && down && !up && app.speed > 1.2 && !isSuperDash && !isHyperWarp) {
        // Brakes barely bite on ice: a steady, long stop instead of the road's instant one.
        app.speed = Math.max(0, app.speed - 26 * dt);
      } else {
        app.speed = stepVehicleSpeedSmooth(app.speed, targetMps, rate, down, isDashing, isSuperDash, dt, rollRes, app.throttleHoldSec, surfAccelMult, isHyperWarp);
      }

      const curSpdRatio = Math.abs(app.speed) / Math.max(10, mount.maxKmh * KMH_TO_MPS);
      app.telemetry.avgSpeedRatio += (curSpdRatio - app.telemetry.avgSpeedRatio) * followK(0.6, dt);

      const isHandbrakeTurn = down && Math.abs(steer) > 0.15 && app.speed > 9.0 && PhysicsArena.grounded;
      const cornerDrift = cornerK > 0.6 && !isSuperDash && app.speed > mount.maxKmh * KMH_TO_MPS * 0.5 && PhysicsArena.grounded;
      app._cornerDriftOnly = cornerDrift && !isHandbrakeTurn && !((app.keys.space || app.touch.boost || isGravelRoad) && Math.abs(steer) > 0.22);
      app.isDrifting = (isHandbrakeTurn || cornerDrift || ((app.keys.space || app.touch.boost || isGravelRoad) && Math.abs(steer) > 0.22 && app.speed > 11.5 && PhysicsArena.grounded));
      const airTurnPenalty = PhysicsArena.grounded ? 1.0 : 0.52;
      const reflexSteerBoost = app.reflexSlowTimer > 0 ? 2.35 : 1.0;
      const turnMult = (isHandbrakeTurn ? 2.35 : (app.isDrifting ? 1.42 : 1.0)) * (isDashing ? (mount.dashTurnMult || 1.24) : 1.0) * reflexSteerBoost * airTurnPenalty;
      if (isCarFeel) {
        // Car: yaw rate follows a speed curve (nimble when slow, steady at top speed, like a
        // kart racer) and builds up with a little inertia instead of snapping on and off.
        const spdK = Math.min(1, Math.max(0, (spdR - 0.22) / 0.78));
        // Dash and hyper keep more of the car's turn, so a dash can still be aimed at the monster.
        const dashNow = app.boostTimer > 0 || app.superDashTimer > 0 || app.hyperWarpTimer > 0;
        const speedCurve = 1 - (dashNow ? 0.26 : 0.46) * spdK * spdK * (3 - 2 * spdK);
        const lowSpeedFade = Math.min(1, Math.abs(app.speed) / 4);
        const targetYaw = Math.abs(app.speed) > 0.3 ? steer * mount.turnRate * turnMult * speedCurve * lowSpeedFade * (app.speed >= 0 ? 1 : -1) : 0;
        const yv = app.yawVel || 0;
        const k = (Math.abs(targetYaw) < Math.abs(yv) || Math.sign(targetYaw) !== Math.sign(yv)) ? 18 : 13;
        app.yawVel = yv + (targetYaw - yv) * followK(k, dt);
        app.heading += app.yawVel * dt;
      } else if (Math.abs(app.speed) > 0.3) {
        app.yawVel = 0;
        app.heading += steer * mount.turnRate * turnMult * (app.speed >= 0 ? 1 : -1) * dt;
      }

      updateRoadChasePathToBoss(dt, nowSec, env);

      let avoidanceSteerApplied = false;
      if (app.speed > 6.0 && PhysicsArena.grounded) {
        const fX = Math.sin(app.heading), fZ = Math.cos(app.heading);
        const rX = Math.cos(app.heading), rZ = -Math.sin(app.heading);

        let nearestCarFwd = 22.0, nearestCarLat = 0, foundBlockingCar = false;
        for (let ci = 0; ci < world.aiCars.length; ci++) {
          const ac = world.aiCars[ci];
          if (ac.stunTimer > 0) continue;
          const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
          const fwdD = dx * fX + dz * fZ;
          if (fwdD > 3.2 && fwdD < nearestCarFwd) {
            const latD = dx * rX + dz * rZ;
            const safeW = ac.isBus ? 2.95 : 2.35;
            if (Math.abs(latD) < safeW) {
              nearestCarFwd = fwdD;
              nearestCarLat = latD;
              foundBlockingCar = true;
            }
          }
        }
        if (foundBlockingCar && app.hyperWarpTimer <= 0) {
          const testAng = app.heading + 0.08;
          const dotPlus = (Math.sin(testAng) - fX) * rX + (Math.cos(testAng) - fZ) * rZ;
          const awayFromPlusR = dotPlus > 0 ? -1 : 1;
          const dodgeSign = nearestCarLat >= 0 ? awayFromPlusR : -awayFromPlusR;
          if (steer === 0 || Math.sign(steer) === dodgeSign) {
            const urgency = Math.max(0.25, 1.0 - nearestCarFwd / 22.5);
            app.heading += dodgeSign * (steer === 0 ? 1.55 : 0.75) * urgency * dt;
            avoidanceSteerApplied = true;
          }
        }

        const feelDist = 7.8;
        const lAng = app.heading + 0.44, rAng = app.heading - 0.44;
        const lx = app.px + Math.sin(lAng) * feelDist, lz = app.pz + Math.cos(lAng) * feelDist;
        const rx = app.px + Math.sin(rAng) * feelDist, rz = app.pz + Math.cos(rAng) * feelDist;
        let hitLeftBldg = false, hitRightBldg = false;
        const bCell = 75;
        const bgx = Math.floor(app.px / bCell), bgz = Math.floor(app.pz / bCell);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const bList = PhysicsArena.buildingGrid[`${bgx + ox},${bgz + oz}`];
            if (!bList) continue;
            for (let k = 0; k < bList.length; k++) {
              const bb = PhysicsArena.buildings[bList[k]];
              if (PhysicsArena.bldOverlap(bb, lx, lz, 1.4)) hitLeftBldg = true;
              if (PhysicsArena.bldOverlap(bb, rx, rz, 1.4)) hitRightBldg = true;
            }
          }
        }
        if (hitLeftBldg && !hitRightBldg && steer >= 0) {
          app.heading -= 1.85 * dt;
          avoidanceSteerApplied = true;
        } else if (hitRightBldg && !hitLeftBldg && steer <= 0) {
          app.heading += 1.85 * dt;
          avoidanceSteerApplied = true;
        }
      }

      if (world.boss && !world.boss.defeated && app.speed > 5.0) {
        const b = world.boss;
        const toBx = b.x - app.px, toBz = b.z - app.pz;
        const distB = Math.hypot(toBx, toBz);
        // Homing window in time rather than metres: about 0.75 s of travel, never less than 30 m.
        const homeRange = isDashing ? Math.max(30, Math.min(80, Math.abs(app.speed) * 0.75)) : 30;
        if (distB > 0.5 && distB < homeRange && b.hitCooldown <= 0.2 && !avoidanceSteerApplied) {
          // A hyper charge is earned: the monster's dodge does not shake the homing off it.
          const bossEvadingNow = Boolean(b.evadeTimer && b.evadeTimer > 0) && !isHyperWarp;
          const desiredYaw = Math.atan2(toBx, toBz);
          const yawErr = Math.atan2(Math.sin(desiredYaw - app.heading), Math.cos(desiredYaw - app.heading));
          const maxCone = bossEvadingNow ? 0.38 : 0.56;
          if (Math.abs(yawErr) < maxCone) {
            const userFighting = (steer !== 0 && Math.sign(steer) !== Math.sign(yawErr));
            const evadeDamp = bossEvadingNow ? 0.38 : 0.78;
            const conePull = (userFighting ? 0.25 : evadeDamp) * (isHyperWarp ? 3.1 : (isDashing ? 2.0 : 1.55)) * (1.0 - distB / homeRange);
            app.heading += yawErr * followK(conePull, dt);
          }
          const magnetR = isDashing ? 6.4 + Math.abs(app.speed) * 0.05 : 6.4;
          if (!bossEvadingNow && distB < magnetR && Math.abs(yawErr) < 0.48) {
            const pullRate = Math.min(1, (isHyperWarp ? 5.2 : 2.8) * dt);
            app.px += toBx * pullRate * 0.10;
            app.pz += toBz * pullRate * 0.10;
          }
          const fwdDot = toBx * Math.sin(app.heading) + toBz * Math.cos(app.heading);
          if (fwdDot < -2.2 && distB < 22.0) {
            b.speed = Math.max(b.speed, app.speed * 0.94);
          }
        } else if (steer === 0 && !avoidanceSteerApplied && app.speed > 6.5) {
          const wx = app.navNextX - app.px, wz = app.navNextZ - app.pz;
          if (Math.hypot(wx, wz) > 3.0) {
            const roadYaw = Math.atan2(wx, wz);
            const rErr = Math.atan2(Math.sin(roadYaw - app.heading), Math.cos(roadYaw - app.heading));
            if (Math.abs(rErr) < 0.55) {
              app.heading += rErr * followK(1.25, dt);
            }
          }
        }
      }

      // Decompose 2D world momentum into forward drive & lateral tire/hoof slip (`vLat`)!
      const fwdX = Math.sin(app.heading), fwdZ = Math.cos(app.heading);
      const rightX = Math.cos(app.heading), rightZ = -Math.sin(app.heading);
      if (!PhysicsArena.grounded) {
        // Preserve ballistic horizontal momentum in mid-air!
        PhysicsArena.vLat = (PhysicsArena.vx * rightX + PhysicsArena.vz * rightZ) * Math.exp(-1.4 * dt);
      } else {
        const prevLat = PhysicsArena.vx * rightX + PhysicsArena.vz * rightZ;
        const normalLoad = Math.max(0.70, Math.min(1.42, 1.0 - PhysicsArena.suspVertVel * 0.05));
        let latStiffness = (isHandbrakeTurn ? 3.9 : (app.isDrifting ? 4.8 : 12.8)) * surfMu * (mount.gripFactor || 1.08) * normalLoad * (app.wetGrip || 1);
        // Tyre saturation: past the grip limit the contact patch slides and kinetic friction is
        // much lower than static, so wet, gravel and grass let the mount slide wide in fast turns.
        const gripLimit = 4.2 + surfMu * surfMu * 6.0;
        const sliding = Math.abs(prevLat) > gripLimit && !app.isDrifting && !isHandbrakeTurn;
        if (sliding) latStiffness *= (surfKind === 'asphalt' ? 0.7 : (surfKind === 'ice' ? 0.6 : 0.42));
        PhysicsArena.vLat = prevLat * Math.exp(-latStiffness * dt);
        if (sliding && surfKind !== 'asphalt' && surfKind !== 'ice' && Math.abs(app.speed) > 12) {
          PhysicsArena._slideNoteT = (PhysicsArena._slideNoteT || 0) - dt;
          if (PhysicsArena._slideNoteT <= 0) {
            PhysicsArena._slideNoteT = 2.5;
            FXPool.addFloatingText(app.lang === 'en' ? (surfKind === 'wet' ? '💧 SLIDING ON WET ROAD!' : '🌿 LOSING GRIP!') : (surfKind === 'wet' ? '💧 빗길 미끄러짐!' : '🌿 접지력 상실!'), '#bae6fd');
            SoundStudio.playTireScreechUTurn && SoundStudio.playTireScreechUTurn();
          }
          if (Math.random() < 0.5) FXPool.spawnSkidMark(app.px, app.pz, app.heading + PhysicsArena.driftSlip, surfKind === 'offroad' ? 0x57534e : 0x111827, 0.45);
        }

        // Drift-exit traction bite: straightening out after a slide snaps lateral energy forward!
        if (PhysicsArena.wasDriftingPrev && !app.isDrifting && Math.abs(prevLat) > 2.4 && up) {
          app.speed = Math.min((mount.boostKmh || mount.maxKmh) * KMH_TO_MPS, app.speed + Math.min(3.2, Math.abs(prevLat) * 0.24));
        }

        // Physical cornering tire-scrub energy loss on deep slides
        const scrubDrag = Math.min(0.12, Math.pow(Math.abs(PhysicsArena.vLat) / 20.0, 2) * 0.10) * dt;
        app.speed *= (1.0 - scrubDrag);
      }
      PhysicsArena.wasDriftingPrev = app.isDrifting;

      // Compute unified physical tire/foot slipRatio (lateral slip + launch wheelspin + hard brake lockup)
      const longAccelInstant = (app.speed - prevSpdStep) / Math.max(0.008, dt);
      // Launch wheelspin stays under the smoke/skid thresholds: no dust cloud around the mount at a start.
      const wheelspinSlip = (PhysicsArena.grounded && up && app.speed < 16.0 && longAccelInstant > 12.0 * surfMu) ? 0.2 : 0;
      const brakeLockSlip = (PhysicsArena.grounded && down && app.speed > 9.0) ? Math.min(0.65, Math.abs(longAccelInstant) / 28.0) : 0;
      const latSlipNorm = Math.abs(PhysicsArena.vLat) / Math.max(6.5, Math.abs(app.speed) * 0.55 + 4.0);
      PhysicsArena.slipRatio = PhysicsArena.grounded
        ? Math.min(1.35, Math.hypot(latSlipNorm, Math.max(wheelspinSlip, brakeLockSlip)) + (app.isDrifting && !app._cornerDriftOnly ? 0.35 : 0))
        : 0;

      const targetVisualSlip = PhysicsArena.grounded
        ? Math.max(-0.42, Math.min(0.42, -Math.atan2(PhysicsArena.vLat, Math.max(4.0, Math.abs(app.speed))) * 0.85 + (app.isDrifting ? steer * 0.16 : 0)))
        : 0;
      PhysicsArena.driftSlip += (targetVisualSlip - PhysicsArena.driftSlip) * followK(11.0, dt);

      if (app.isDrifting && PhysicsArena.grounded) {
        FXPool.spawnDriftPuff(app.px - fwdX * 1.2, app.py + 0.2, app.pz - fwdZ * 1.2, isHandbrakeTurn ? 0xf8fafc : 0x38bdf8);
        FXPool.spawnSkidMark(app.px, app.pz, app.heading, surfKind === 'offroad' ? 0x57534e : 0x111827, 0.68);
      }

      PhysicsArena.vx = fwdX * app.speed + rightX * PhysicsArena.vLat;
      PhysicsArena.vz = fwdZ * app.speed + rightZ * PhysicsArena.vLat;
      app.px += (PhysicsArena.vx + PhysicsArena.impVx) * dt;
      app.pz += (PhysicsArena.vz + PhysicsArena.impVz) * dt;

      const floorY = env.onBridge ? 0.24 : 0.0;
      // Recover the start of this physical move before a landing or collision
      // changes velocity. The pole sweep ends at the resolved position below.
      const stepX = app.px - (PhysicsArena.vx + PhysicsArena.impVx) * dt;
      const stepZ = app.pz - (PhysicsArena.vz + PhysicsArena.impVz) * dt;
      const stepSpeed = app.speed;
      if (!PhysicsArena.grounded || app.py > floorY + 0.02 || PhysicsArena.vy > 0) {
        PhysicsArena.vy -= 26.5 * dt;
        app.py += PhysicsArena.vy * dt;
        if (app.py <= floorY) {
          const impactVy = Math.abs(PhysicsArena.vy);
          app.py = floorY; PhysicsArena.vy = 0; PhysicsArena.grounded = true;
          PhysicsArena.airJumpsLeft = 0;
          PhysicsArena.onMountLanded(impactVy, inWaterSurface);
        }
      } else {
        app.py = floorY;
      }

      // Landing damage and collisions can both end the run. Do not move the
      // player again, including bonus-stage barriers, once that has happened.
      if (PhysicsArena.halted()) return;
      PhysicsArena.stepPhysics(dt, mount, steer, env);
      if (PhysicsArena.halted()) return;
      if (typeof StreetProps !== 'undefined') StreetProps.update(dt, stepX, stepZ, stepSpeed);
      if (GrandPrix.active) GrandPrix.afterPhysics(dt);
      if (BonusRunner.active === BonusEscape) BonusEscape.afterPhysics(dt);
      if (app.mode !== 'driving') return;
      if (app.cityDrive) app.speed = Math.min(app.speed, topKmh(mount) * DRIVE_SPEED_MULT * KMH_TO_MPS);

      const kmh = Math.max(0, Math.round(Math.abs(app.speed) / KMH_TO_MPS));
      const nearWaterFactor = inWaterSurface ? 1.50 : Math.max(0, 1.08 - env.distToWater / 170);
      // While the monster is being introduced (WARNING), the player's mount stays silent.
      const mountAudible = app.phase !== 'warning';
      SoundStudio.updateFrame(app.mountId, kmh, up, steer, app.isDrifting && !app._cornerDriftOnly, mountAudible, nearWaterFactor, PhysicsArena.slipRatio, PhysicsArena.surfKind, PhysicsArena.grounded);
      FXPool.update(dt, kmh);

      if (world.boss && !world.boss.defeated) {
        const b = world.boss;
        const dBoss = Math.hypot(b.x - app.px, b.z - app.pz);
        document.getElementById('hudDestDistText').textContent = `${Math.round(dBoss)}m`;
        const targetAng = Math.atan2(b.x - app.px, b.z - app.pz);
        const relDeg = ((app.heading - targetAng) * 180) / Math.PI;
        document.getElementById('hudRedCompassSvg').style.transform = `rotate(${relDeg.toFixed(1)}deg)`;
        const armorPct = Math.max(0, Math.round((b.hp / Math.max(1, b.maxHp)) * 100));
        document.getElementById('hudBossHpBar').style.width = `${armorPct}%`;
        const bGhostEl = document.getElementById('hudBossHpGhostBar');
        if (bGhostEl) bGhostEl.style.width = `${armorPct}%`;
        document.getElementById('hudBossHitsLeft').textContent = `MONSTER HP ${armorPct}%`;
        const bRawEl = document.getElementById('hudBossRawHpText');
        if (bRawEl) bRawEl.textContent = `${Math.max(0, Math.ceil(b.hp))} / ${Math.round(b.maxHp)}`;
      }

      const moveFactor = Math.min(1.35, Math.abs(app.speed) / 9.5);
      // Afloat: the hull rides the waves that are drawn. It rises and falls with the surface under it and
      // tips with its slope (eased, as a hull has weight), with a little chop on top at speed.
      const wk = waterDepthK, chop = Math.min(1, Math.abs(app.speed) / 20);
      let wavePitch = 0, waveRoll = 0, waveY = 0;
      if (inWaterSurface) {
        const fwX = Math.sin(app.heading), fwZ = Math.cos(app.heading), ride = 0.35 + 0.65 * wk;
        const hC = WaterSurface.heightAt(app.px, app.pz);
        const hF = WaterSurface.heightAt(app.px + fwX * hullL, app.pz + fwZ * hullL), hB = WaterSurface.heightAt(app.px - fwX * hullL, app.pz - fwZ * hullL);
        const hR = WaterSurface.heightAt(app.px + fwZ * hullW, app.pz - fwX * hullW), hLft = WaterSurface.heightAt(app.px - fwZ * hullW, app.pz + fwX * hullW);
        waveY = (hC + 0.04) * ride + Math.sin(nowSec * 7.3) * 0.025 * chop;
        wavePitch = Math.max(-0.2, Math.min(0.2, Math.atan2(hB - hF, hullL * 2))) * ride - 0.03 * chop * wk + (app.mountId === 'hippo' ? -0.06 : 0);
        waveRoll = Math.max(-0.22, Math.min(0.22, Math.atan2(hR - hLft, hullW * 2))) * ride;
      }
      const wEase = followK(6, dt);
      app._waveY = (app._waveY || 0) + (waveY - (app._waveY || 0)) * followK(16, dt);   // heave follows closely; the tilt lags
      app._wavePitch = (app._wavePitch || 0) + (wavePitch - (app._wavePitch || 0)) * wEase;
      app._waveRoll = (app._waveRoll || 0) + (waveRoll - (app._waveRoll || 0)) * wEase;
      const swimBob = app._waveY;
      let bobY = swimBob;
      let pitch = PhysicsArena.suspPitch + app._wavePitch;
      let roll = PhysicsArena.suspRoll + (PhysicsArena.barrelRollActive ? PhysicsArena.barrelRollAngle : 0) + MountSkills.dodgeRoll() + app._waveRoll;
      const extraYaw = (PhysicsArena.trickSpinActive ? PhysicsArena.trickSpinAngle : 0) + ((typeof MonsterKit !== 'undefined' && MonsterKit.spinYaw) || 0);

      if (app.mountId === 'car') {
        const c = mountMeshes.car;
        c.userData.wheelSpins.forEach((ws) => { ws.rotation.x += app.speed * dt * 3.0; });
        c.userData.frontWheels.forEach((fw) => { fw.rotation.y = steer * 0.44; });
        c.userData.steerPivot.rotation.z = steer * 0.65;
        // A short blue lick when you floor it, the full plume on a dash.
        c.userData.flameMat.opacity = isDashing ? 1 : (up && app.speed > 3 && app.throttleHoldSec < 0.6 ? 0.35 : 0);
        if (c.userData.superFlameMat) c.userData.superFlameMat.opacity = isSuperDash ? 0.95 : 0;
      } else if (app.mountId === 'bike') {
        const b = mountMeshes.bike;
        b.userData.wheels.forEach((w) => { w.rotation.x += app.speed * dt * 2.6; });
        if (up && Math.abs(app.speed) > 0.4) {
          const prevSin = Math.sin(b.userData.pedalA);
          b.userData.pedalA += (5.2 + Math.abs(app.speed) * 0.58) * dt;
          if (prevSin < 0 && Math.sin(b.userData.pedalA) >= 0) SoundStudio.playBikeAction(true);
        }
        b.userData.crank.rotation.x = b.userData.pedalA;
        if (isDashing) { roll += Math.sin(nowSec * 18) * 0.16; bobY += 0.12; }
        roll += steer * 0.22 * Math.min(1, kmh / 25);
      } else if (app.mountId === 'hippo') {
        const hp = mountMeshes.hippo;
        const g = MountGait.animate('hippo', dt, app.speed, { inWater: inWaterSurface, onStep: (alt) => {
          if (PhysicsArena.grounded && app.phase !== 'warning') SoundStudio.playFootstep('hippo', !env.onRoad, inWaterSurface, alt, PhysicsArena.surfKind);
        } });
        bobY += g.bob; roll += g.roll;
        if (hp.userData.spoutMat) {
          hp.userData.spoutMat.opacity = inWaterSurface ? (0.58 + Math.abs(Math.sin(nowSec * 10)) * 0.40) : 0.0;
          if (inWaterSurface && hp.userData.spoutL && hp.userData.spoutR) {
            const sY = 0.75 + Math.abs(Math.sin(nowSec * 10)) * 0.75;
            hp.userData.spoutL.scale.set(1, sY, 1);
            hp.userData.spoutR.scale.set(1, sY, 1);
          }
        }
      } else if (app.mountId === 'dino') {
        const dn = mountMeshes.dino;
        const g = MountGait.animate('dino', dt, app.speed, { inWater: inWaterSurface, onStep: (alt) => {
          if (PhysicsArena.grounded && app.phase !== 'warning') SoundStudio.playFootstep('dino', !env.onRoad, inWaterSurface, alt, PhysicsArena.surfKind);
        } });
        bobY += g.bob;
        const targetT1 = Math.sin(dn.userData.phase * 0.4) * 0.015 * moveFactor - steer * 0.032;
        const targetT2 = Math.cos(dn.userData.phase * 0.4) * 0.020 * moveFactor - steer * 0.032;
        dn.userData.tailYaw1 += (targetT1 - dn.userData.tailYaw1) * followK(5.0, dt);
        dn.userData.tailYaw2 += (targetT2 - dn.userData.tailYaw2) * followK(4.5, dt);
        dn.userData.tail1.rotation.y = dn.userData.tailYaw1;
        dn.userData.tail2.rotation.y = dn.userData.tailYaw2;
        if (dn.userData.dJawPivot) dn.userData.dJawPivot.rotation.x = (PhysicsArena.actionAnimTimer > 0 || isSuperDash) ? 0.52 : 0.04;
      }

      const activeMountObj = mountMeshes[app.mountId];
      if (activeMountObj && activeMountObj.userData.rider) {
        const rUd = activeMountObj.userData.rider.userData;
        const sq = PhysicsArena.squash + Math.sin(nowSec * 9.5) * 0.03 * moveFactor;
        const bs = rUd.baseScale || 1.0;
        const dizzyWobble = (app.hearts <= 1.0) ? Math.sin(nowSec * 12.0) * 0.18 : 0;
        rUd.bouncePivot.scale.set(bs * (1 + sq * 0.55), bs * (1 - sq * 0.75), bs * (1 + sq * 0.55));
        const trunk = RiderBody.step(rUd, dt, { mount: app.mountId, steer, speed: app.speed, dash: isDashing, grounded: PhysicsArena.grounded,
          vy: PhysicsArena.vy, heading: app.heading, ix: PhysicsArena.impVx, iz: PhysicsArena.impVz });
        rUd.bouncePivot.rotation.z = trunk.roll + dizzyWobble; rUd.bouncePivot.rotation.y = trunk.twist;
        // Riding posture: lean into the ride (more on the bike, more with speed).
        // A rider holding a grip keeps close to its rest lean, or the hands would leave the grip.
        const leanBase = RIDER_LEAN[app.mountId] || 0.12;
        setRiderLean(rUd, leanBase + Math.min(0.22, kmh / 600) * ((app.mountId === 'car' || rUd.gripOn) ? 0.2 : 1) + trunk.pitch);
        rUd.bouncePivot.position.y += trunk.rise * bs;

        const cheer = (isDashing || !PhysicsArena.grounded || PhysicsArena.actionAnimTimer > 0);
        rUd.act = {
          steer, kmh, mount: app.mountId, move: moveFactor, air: !PhysicsArena.grounded, dash: isDashing,
          pedal: (mountMeshes.bike && mountMeshes.bike.userData.pedalA) || 0, stamp: performance.now()
        };
        syncMascotExpressionAndHeartDamage(cheer, nowSec);
        if (rUd.pink && rUd.pink.userData) {
          const pud = rUd.pink.userData;
          pud.armL.rotation.x = cheer ? (-2.3 + Math.sin(nowSec * 18) * 0.35) : -0.55;
          pud.armR.rotation.x = cheer ? (-2.3 - Math.sin(nowSec * 18) * 0.35) : -0.55;
          if (pud.scarfPivot) pud.scarfPivot.rotation.x = Math.min(0.75, kmh / 180) + Math.sin(nowSec * 22) * 0.12;
        }
      }
      MountWear.update(activeMountObj, nowSec, moveFactor);

      const effectiveVisualY = app.py + (PhysicsArena.grounded ? (app.waterSubmergeOffset + PhysicsArena.suspDisp) : 0) + bobY + 0.04;
      playerRoot.position.set(app.px, effectiveVisualY, app.pz);
      playerRoot.rotation.set(pitch, app.heading + PhysicsArena.driftSlip + extraYaw, roll);
      if (activeMountObj && activeMountObj.userData.rider) {
        updateRiderLimbs(activeMountObj.userData.rider, isDashing || !PhysicsArena.grounded || PhysicsArena.actionAnimTimer > 0);
      }
      skyMesh.position.set(app.px, 0, app.pz);
      if (skyMesh.material.uniforms) skyMesh.material.uniforms.uTime.value = nowSec;
      updateDynamicSunAndSky();

      const speedNorm = Math.min(1.5, kmh / mount.maxKmh);
      // Camera shake: smooth summed waves scaled by the decaying trauma (not a fresh random
      // jump every frame, which buzzes), plus the whip of a hard turn and a faint road rumble at
      // speed. It is an offset laid on after the follow, so the follow never chases its own shake.
      const traumaPow = PhysicsArena.camTrauma * PhysicsArena.camTrauma * Comfort.shake();
      const st = nowSec;
      const shakeX = traumaPow * 0.95 * (Math.sin(st * 41.3) * 0.6 + Math.sin(st * 67.9 + 1.7) * 0.4) + PhysicsArena.camWhipX * 0.18
        + (kmh > 70 ? 0.022 * speedNorm * Math.sin(st * 23.1 + 0.6) : 0);
      const shakeY = traumaPow * 0.8 * (Math.sin(st * 47.7 + 0.9) * 0.6 + Math.sin(st * 73.3) * 0.4) + PhysicsArena.camWhipY * 0.15
        + (kmh > 70 ? 0.03 * speedNorm * Math.sin(st * 31.9 + 2.2) : 0);
      // take last frame's shake back out before the follow moves the camera
      // (only if it was laid on in the frame just before; another camera may have moved it since)
      if (app._camShake && nowSec - app._camShake.t < 0.25) { camera.position.x -= app._camShake.x; camera.position.z -= app._camShake.z; camera.position.y -= app._camShake.y; }
      app._camShake = null;

      if (app.camMode === 1) {
        camera.fov = Math.min(115, 68 + speedNorm * 20 + (isHyperWarp ? 26 : (isSuperDash ? 14 : 0)) + PhysicsArena.camFovKick);
        camera.updateProjectionMatrix();
        camera.position.set(app.px + Math.sin(app.heading) * mount.pov.z, effectiveVisualY + mount.pov.y, app.pz + Math.cos(app.heading) * mount.pov.z);
        camera.lookAt(camera.position.x + Math.sin(app.heading) * 32, camera.position.y - 0.25, camera.position.z + Math.cos(app.heading) * 32);
      } else {
        const boostFovAdd = (isHyperWarp || app.superDashTimer > 0) ? 28 : (app.boostTimer > 0 ? 9 : 0);
        const escFov = (typeof BonusEscape !== 'undefined' && BonusEscape.camView && BonusEscape.camView()) ? BonusEscape.CAM.fov + boostFovAdd * 0.3 + PhysicsArena.camFovKick : 0;
        app._duelPounce = (app._duelPounce || 0) + (((typeof FinalDuel !== 'undefined' && FinalDuel.b) ? FinalDuel.camPounce() : 0) - (app._duelPounce || 0)) * followK(7, dt);
        const pounce = app._duelPounce;
        // Narrow at a crawl, wide open flat out: the wider the range, the more the speed is felt.
        const targetFov = escFov || Math.min(116, 60 + 30 * Math.pow(speedNorm, 1.25) + boostFovAdd + pounce * FinalDuel.CAM.fov + PhysicsArena.camFovKick);
        camera.fov += (targetFov - camera.fov) * followK(10.0, dt);
        camera.updateProjectionMatrix();
        // The chase camera sits higher and looks down the road, so the car is in the lower third
        // of the screen and the road ahead fills the middle instead of hiding behind the mount.
        // Final duel: the Titan stands 20 m tall, so near it the camera drops back and tips up.
        app._duelLift = (app._duelLift || 0) + (((typeof FinalDuel !== 'undefined' && FinalDuel.b) ? FinalDuel.camLift() : 0) - (app._duelLift || 0)) * followK(3, dt);
        const duelLift = app._duelLift;
        // Titan escape: the camera rises behind the car so the Titan chasing you is in view below
        // it; the car sits higher on the screen and the road ahead above it.
        app._escView = (app._escView || 0) + (((typeof BonusEscape !== 'undefined' && BonusEscape.camView) ? BonusEscape.camView() : 0) - (app._escView || 0)) * followK(2.5, dt);
        const escView = app._escView;
        app._escTilt = (app._escTilt || 0) + (((typeof BonusEscape !== 'undefined' && BonusEscape.camTilt) ? BonusEscape.camTilt() : 0) - (app._escTilt || 0)) * followK(3, dt);
        // ...and backs off with the Titan when it falls further behind, so it never passes under the camera.
        // The Titan's body (2 m up) must be at least (camera height - 2) / steep in front of the camera.
        const escC = BonusEscape.CAM, escBase = mount.camDist + 0.15 + escC.back, escH0 = mount.camHeight + 1.15 + escC.up;
        const escWant = (typeof BonusEscape !== 'undefined' && BonusEscape.camBehind)
          ? Math.min(escC.maxExtra, Math.max(0, (BonusEscape.camBehind() - escBase + (escH0 - 2) / escC.steep + escC.margin) / (1 - escC.rise / escC.steep))) : 0;
        app._escExtra = stepToward(app._escExtra || 0, escWant, escWant > (app._escExtra || 0) ? 12 : 3.5, dt);   // backs off at once, comes back in more gently
        const escExtra = app._escExtra * escView;
        // Under power the car runs away from the camera for a moment; under the brakes it comes back at it.
        const pull = Math.max(-0.7, Math.min(1.5, (app.speed - (app._camV ?? app.speed)) * 0.11));
        app._camV = (app._camV ?? app.speed) + (app.speed - (app._camV ?? app.speed)) * followK(1.8, dt);
        app._camPull = (app._camPull || 0) + (pull - (app._camPull || 0)) * followK(5, dt);
        const dist = mount.camDist + 0.15 - speedNorm * 0.62 * (1 - escView) + (isSuperDash ? 0.55 : 0) + (app._camPull || 0) * (1 - escView) + duelLift * 3.6 + pounce * FinalDuel.CAM.back + escView * BonusEscape.CAM.back + escExtra;
        // Car: the camera's yaw trails the car's heading, so a turn shows the car rotating on
        // screen first and the world follows smoothly, instead of the whole view snapping.
        let cy = app.heading;
        if (app.mountId === 'car') {
          let e = Math.atan2(Math.sin(app.heading - (app.camYaw ?? app.heading)), Math.cos(app.heading - (app.camYaw ?? app.heading)));
          const rate = Math.abs(e) > 0.7 ? 12 : 5.5;
          app.camYaw = (app.camYaw ?? app.heading) + e * followK(rate, dt);
          cy = app.camYaw;
        } else app.camYaw = app.heading;
        const swingX = Math.cos(cy) * PhysicsArena.camSwingX;
        const swingZ = -Math.sin(cy) * PhysicsArena.camSwingX;
        const camH = mount.camHeight + 1.15 + escView * BonusEscape.CAM.up + escExtra * BonusEscape.CAM.rise;
        const ty = Math.max(1.25, effectiveVisualY + camH - speedNorm * 0.5 * (1 - escView));   // closer to the road, the faster
        // Keep the camera out of buildings: walk the line from the car back to where the camera
        // wants to be, and if a building stands on it, bring the camera in front of that wall
        // (at once, so the inside of a building never shows), easing back out once clear.
        const clear = CameraClear.reach(app.px, effectiveVisualY + 1.2, app.pz, app.px - Math.sin(cy) * dist + swingX, ty, app.pz - Math.cos(cy) * dist + swingZ);
        app._camReach = clear < (app._camReach ?? 1) ? clear : (app._camReach ?? 1) + (clear - (app._camReach ?? 1)) * followK(3, dt);
        const reach = app._camReach;
        const tx = app.px + (-Math.sin(cy) * dist + swingX) * reach;
        const tz = app.pz + (-Math.cos(cy) * dist + swingZ) * reach;
        camera.position.x += (tx - camera.position.x) * followK(14, dt);
        camera.position.z += (tz - camera.position.z) * followK(14, dt);
        camera.position.y += (ty - camera.position.y) * followK(12, dt);
        // the follow lags a little behind its target: if that lag left it inside a wall, it jumps
        if (CameraClear.inside(camera.position.x, camera.position.y, camera.position.z)) camera.position.set(tx, ty, tz);
        // Look at a point well down the road, and a little into the turn: the view leads the
        // corner instead of trailing it.
        const LOOK_AHEAD = 15;
        let lead = app.heading - cy; lead = Math.atan2(Math.sin(lead), Math.cos(lead));
        const ly = cy + lead * 0.75 + Math.max(-0.16, Math.min(0.16, (app.yawVel || 0) * 0.09));
        const pitch = 0.2 - speedNorm * 0.025 - duelLift * 0.31 - pounce * FinalDuel.CAM.up + escView * (BonusEscape.CAM.pitch - app._escTilt * BonusEscape.CAM.leapTilt);   // about 11.5 degrees down on the road
        camera.lookAt(app.px + Math.sin(ly) * LOOK_AHEAD - swingX * 0.4, effectiveVisualY + camH - Math.tan(pitch) * (dist + LOOK_AHEAD), app.pz + Math.cos(ly) * LOOK_AHEAD - swingZ * 0.4);
      }
      // the shake goes on last, sideways and up in the camera's own frame (the view direction stays)
      {
        const rx = Math.cos(app.camYaw ?? app.heading), rz = -Math.sin(app.camYaw ?? app.heading);
        const sx = rx * shakeX, sz = rz * shakeX;
        const pos = camera.position;
        // Shake happens after the chase clearance check. Clip its offset too
        // when it would put the camera back inside the very same wall.
        const scale = app.camMode !== 1 && (shakeX || shakeY) && CameraClear.inside(pos.x + sx, pos.y + shakeY, pos.z + sz)
          ? CameraClear.reach(pos.x, pos.y, pos.z, pos.x + sx, pos.y + shakeY, pos.z + sz) : 1;
        app._camShake = { x: sx * scale, z: sz * scale, y: shakeY * scale, t: nowSec };
        pos.x += app._camShake.x; pos.z += app._camShake.z; pos.y += app._camShake.y;
      }

      setTextIfChanged('hudSpeedNum', String(kmh));
      setTextIfChanged('hudSpeedMiniNum', String(kmh));
      setTextIfChanged('hudRunTime', fmtSec(app.elapsedSec));
      PaceBook.tick();
      Journey.tick(rawDt);
      SeaRun.tick();
      renderSegmentedBoostBar(app.boostGauge, isSuperDash);

      renderSpeedStreaksAndPopups(kmh, inWaterSurface);
      // The minimap moves slowly on screen: 20 redraws a second are enough.
      _miniClock -= rawDt;
      if (_miniClock <= 0) { _miniClock = 0.05; renderOpenWorldMinimap(); }
      presentFrame(rawDt);
    }

    // =========================================================================
    // 12. SMART HOVER TOOLTIPS + TACTILE BUTTON HOVER CLICKS & BOOTSTRAP!
    // =========================================================================
    function initSmartHoverTooltipsAndTactileClicks() {
      const tipEl = document.getElementById('uiHoverTooltip');
      let activeTarget = null;
      let lastHoverBtn = null;

      function positionTooltip(clientX, clientY) {
        if (!tipEl || tipEl.classList.contains('hidden')) return;
        const rect = tipEl.getBoundingClientRect();
        let lx = clientX + 14;
        let ly = clientY - rect.height - 14;
        if (lx + rect.width > window.innerWidth - 10) lx = window.innerWidth - rect.width - 10;
        if (lx < 10) lx = 10;
        if (ly < 10) ly = clientY + 18;
        tipEl.style.left = `${Math.round(lx)}px`;
        tipEl.style.top = `${Math.round(ly)}px`;
      }

      document.addEventListener('pointerover', (e) => {
        const btn = e.target.closest('button');
        if (btn && btn !== lastHoverBtn) {
          lastHoverBtn = btn;
          if (SoundStudio.ready) SoundStudio.playUiTick();
        }
        const tipTarget = e.target.closest('[data-tip-ko], [data-tip-en]');
        // HUD tooltips only in menus/pause: during play the cursor often rests over the HUD
        // right after pressing START, which used to pin a tooltip over the speedometer.
        const tipsAllowed = (app.mode === 'globe' || app.paused || app.mode === 'stageClear');
        if (tipTarget && tipEl && tipsAllowed) {
          activeTarget = tipTarget;
          const msg = app.lang === 'en'
            ? (tipTarget.getAttribute('data-tip-en') || tipTarget.getAttribute('data-tip-ko'))
            : (tipTarget.getAttribute('data-tip-ko') || tipTarget.getAttribute('data-tip-en'));
          if (msg) {
            tipEl.textContent = msg;
            tipEl.classList.remove('hidden');
            tipEl.style.opacity = '1';
            positionTooltip(e.clientX, e.clientY);
          }
        }
      });

      document.addEventListener('pointermove', (e) => {
        if (activeTarget && tipEl && !tipEl.classList.contains('hidden')) {
          positionTooltip(e.clientX, e.clientY);
        }
      });

      document.addEventListener('pointerout', (e) => {
        if (activeTarget && !activeTarget.contains(e.relatedTarget)) {
          activeTarget = null;
          if (tipEl) {
            tipEl.style.opacity = '0';
            tipEl.classList.add('hidden');
          }
        }
        if (lastHoverBtn && !lastHoverBtn.contains(e.relatedTarget)) {
          lastHoverBtn = null;
        }
      });
    }

    // Shown when the 3D graphics cannot start, or stop while playing.
    const GfxTrouble = {
      lost: false, kind: null,
      onLost(e) {
        e.preventDefault();
        if (this.lost) return;
        this.lost = true;
        DrivingInput.reset();
        this.show('lost');
      },
      onRestored() {
        if (!this.lost) return;
        const now = performance.now();
        lastFrameMs = now;
        this.lost = false;
        if (this.kind === 'stuck') return;  // a restored GPU cannot restart a failed game
        this.hide();
        // Resume only when the player is ready. Preserve an existing pause.
        if (app.mode === 'driving' && !app.paused) openOptionsModal();
      },
      show(kind) {
        if (this.kind === 'stuck' && kind !== 'stuck') return;
        this.kind = kind;
        // The recovery UI must still work if the browser denies storage.
        let savedLang = null;
        try { savedLang = localStorage.getItem('globerun_lang_v6'); } catch (e) {}
        const en = app.lang === 'en' || (!savedLang && !/^ko/i.test(navigator.language || 'ko'));
        let el = document.getElementById('gfxTrouble');
        if (!el) { el = document.createElement('div'); el.id = 'gfxTrouble'; document.body.appendChild(el); }
        const start = kind === 'start';
        // 'start': no graphics at all. 'lost': the device took them away. 'stuck': the game's own
        // code keeps failing (FrameGuard) or could not start. Each names what happened and what to do.
        const T = {
          start: ['🛠️', en ? 'The 3D graphics could not start' : '3D 그래픽을 시작하지 못했어요',
            en ? 'This game needs WebGL. Check that hardware acceleration is on in your browser settings, close other heavy tabs or apps, or try a recent Chrome, Edge or Safari.' : '이 게임은 WebGL이 필요해요. 브라우저 설정에서 하드웨어 가속이 켜져 있는지 확인하고, 무거운 탭이나 앱을 닫거나, 최신 Chrome, Edge, Safari에서 열어 보세요.'],
          lost: ['⚠️', en ? 'The graphics stopped' : '그래픽이 멈췄어요',
            en ? 'The device took the graphics away, usually because memory ran short. Your progress is saved.' : '기기가 그래픽 연결을 끊었어요. 대개 메모리가 부족할 때 생겨요. 진행 상황은 저장되어 있어요.'],
          stuck: ['⚠️', en ? 'The game stopped' : '게임이 멈췄어요',
            en ? 'Something went wrong inside the game and it cannot go on. Your saved progress is kept.' : '게임 안에서 문제가 생겨 이어 갈 수 없어요. 저장된 진행 상황은 그대로예요.']
        }[kind] || [];
        el.innerHTML = `<div class="gt-box"><div class="gt-icon">${T[0]}</div>
          <b>${T[1]}</b>
          <p>${T[2]}</p>
          <button type="button" class="gt-btn">${kind === 'stuck' ? (en ? 'Start again' : '다시 시작') : (en ? 'Try again' : '다시 시도')}</button></div>`;
        el.querySelector('.gt-btn').addEventListener('click', Gate.ungated('the graphics-lost screen must still reload the page', () => location.reload()));
        el.classList.add('on');
        const ti = document.getElementById('titleIntro'); if (ti && start) ti.classList.add('hidden');
      },
      hide() { const el = document.getElementById('gfxTrouble'); if (el) el.classList.remove('on'); }
    };

    async function bootstrap() {
      if (!TabLock.prepareBoot()) return;   // only an activated owner with a current snapshot boots
      if (SaveVault.pending()) {
        const task = TourScope.task('page');
        let again;
        try { again = await task.until(SaveVault.recover()); }
        catch (e) { if (TourScope.ended(e)) return; throw e; }   // another tab claimed the game meanwhile
        if (again) { location.reload(); return; }                // localStorage had lost the last save
      }
      SaveStore.notice();
      refreshStoredTourProgress(); // recover a split final-win save before the lobby or cloud sync
      await initWasmKernel();
      if (!Gate.owner()) return;   // another tab may have claimed the game during initialization
      PhysicsArena.init();
      buildTextures();
      KayKitAssetVault.init();
      MonsterModelVault.init();

      const container = document.getElementById('viewport3D');
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x061428);

      camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.75, 2800);
      // Graphics start-up can fail (no WebGL, a blocked GPU, a crashed driver). Try once more with
      // plain settings, and if that fails too, say so instead of leaving a dead title screen.
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      } catch (err1) {
        try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false }); }
        catch (err2) { GfxTrouble.show('start'); return; }
      }
      renderer.domElement.addEventListener('webglcontextlost', (e) => GfxTrouble.onLost(e));
      renderer.domElement.addEventListener('webglcontextrestored', () => GfxTrouble.onRestored());
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.physicallyCorrectLights = false;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x2f6f44, 0.94);
      dirLight = new THREE.DirectionalLight(0xfffef0, 1.54);
      dirLight.position.set(140, 220, 120);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 2048;
      dirLight.shadow.mapSize.height = 2048;
      dirLight.shadow.camera.near = 10;
      dirLight.shadow.camera.far = 480;
      const shBound = 95;
      dirLight.shadow.camera.left = -shBound; dirLight.shadow.camera.right = shBound;
      dirLight.shadow.camera.top = shBound; dirLight.shadow.camera.bottom = -shBound;
      dirLight.shadow.bias = -0.0005; dirLight.shadow.normalBias = 0.03;
      scene.add(hemiLight, dirLight, dirLight.target);

      sunOrbMesh = new THREE.Mesh(new THREE.SphereGeometry(56, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfffef0, fog: false }));
      sunOrbMesh.visible = false; scene.add(sunOrbMesh);

      sunHaloSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.sunCorona, transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false }));
      sunHaloSprite.scale.set(420, 420, 1); sunHaloSprite.visible = false; scene.add(sunHaloSprite);

      const wPos = new Float32Array(650 * 3);
      for (let i = 0; i < 650; i++) {
        wPos[i * 3] = (Math.random() - 0.5) * 95;
        wPos[i * 3 + 1] = Math.random() * 35;
        wPos[i * 3 + 2] = (Math.random() - 0.5) * 95;
      }
      const wGeo = new THREE.BufferGeometry(); wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
      weatherPointsMesh = new THREE.Points(wGeo, new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.46, transparent: true, opacity: 0.86 }));
      weatherPointsMesh.visible = false; scene.add(weatherPointsMesh);

      skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2300, 48, 24), createProceduralSkyMaterial());
      skyMesh.frustumCulled = false; skyMesh.renderOrder = -10;
      skyMesh.visible = false; scene.add(skyMesh);

      createEarthGlobeScene();
      globeGroup.position.set(-7, 0, 0);
      scene.add(globeGroup);

      cityWorldGroup = new THREE.Group();
      cityWorldGroup.visible = false;
      scene.add(cityWorldGroup);

      FXPool.init(scene);
      RenderFX.init(renderer, scene, camera);
      SparkFX.init(scene);

      playerRoot = buildPlayerMountsGroup();
      Parts.hookBoostGauge();
      Parts.applyMount();
      playerRoot.traverse((ch) => { if (ch.isMesh) ch.castShadow = !ch.userData.noShadow; });
      try { ShadowCasters.trim(playerRoot); } catch (e) {}
      playerRoot.visible = false;
      scene.add(playerRoot);

      playerWaterWakeGroup = buildPlayerWaterSubmergeWakeGroup();
      scene.add(playerWaterWakeGroup);

      initSmartHoverTooltipsAndTactileClicks();
      applyLanguageUI();
      if (pendingSpecialCity()) {
        focusGlobeOnCity(pendingSpecialCity(), false, true);
      } else if (isRandomTourLocked()) {
        focusGlobeOnCity(ensureLockedRandomRegion(), false, true);
      } else {
        focusGlobeOnCity(firstOpenCity(), false, true);
      }
      syncRandomTourLockUI();

      document.getElementById('langBtnKo').addEventListener('click', Gate.onInput(() => { SoundStudio.unlock(); setLanguage('ko'); }));
      document.getElementById('langBtnEn').addEventListener('click', Gate.onInput(() => { SoundStudio.unlock(); setLanguage('en'); }));

      const raycaster = new THREE.Raycaster();
      const mouseNDC = new THREE.Vector2();
      // Keep the drag origin and pin selection tied to the same finger.
      container.addEventListener('pointerdown', Gate.onInput((e) => {
        if (!DrivingInput.acceptsPress()) return;
        SoundStudio.unlock();
        if (app.mode === 'bossIntro') { finishBossIntroAndStartChase(); return; }
        if (app.mode !== 'globe' || app.draggingGlobe) return;
        DrivingInput.globePointerId = e.pointerId;
        app.draggingGlobe = true; app.dragMoved = false;
        app.lastPtrX = e.clientX; app.lastPtrY = e.clientY;
        GlobeSpin.grab(e);
      }));
      window.addEventListener('pointermove', (e) => {
        if (!app.draggingGlobe || e.pointerId !== DrivingInput.globePointerId || app.mode !== 'globe') return;
        if (!DrivingInput.acceptsPress()) { DrivingInput.releaseGlobe(); return; }
        const evs = (e.getCoalescedEvents && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
        for (const ev of evs) {
          const dx = ev.clientX - app.lastPtrX, dy = ev.clientY - app.lastPtrY;
          app.lastPtrX = ev.clientX; app.lastPtrY = ev.clientY;
          GlobeSpin.drag(dx, dy, ev.timeStamp || performance.now());
        }
        if (GlobeSpin.travel > 6) app.dragMoved = true;
      });
      window.addEventListener('pointercancel', (e) => {
        if (e.pointerId === DrivingInput.globePointerId) DrivingInput.releaseGlobe();
      });
      window.addEventListener('pointerup', (e) => {
        if (!app.draggingGlobe || e.pointerId !== DrivingInput.globePointerId) return;
        DrivingInput.releaseGlobe();
        if (!DrivingInput.acceptsPress()) return;
        if (app.mode === 'globe' && !app.dragMoved) {
          const rect = container.getBoundingClientRect();
          mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(mouseNDC, camera);
          // Arbitrary Earth-surface clicking is disabled; only preset pins respond BEFORE 1st clear!
          if (!isRandomTourLocked()) {
            const pinHits = raycaster.intersectObjects(pinMeshes, true);
            if (pinHits.length > 0) {
              let obj = pinHits[0].object;
              while (obj && obj.userData.cityIndex === undefined) obj = obj.parent;
              if (obj && GLOBE_CITIES[obj.userData.cityIndex]) { focusGlobeOnCity(GLOBE_CITIES[obj.userData.cityIndex], true); return; }
            }
          }
        }
      });

      document.getElementById('garageBtn').addEventListener('click', Gate.onInput(() => StarShop.open()));
      document.getElementById('optModeBtn').addEventListener('click', Gate.onInput(() => GameMode.cycle()));
      GameMode.syncUI();
      document.getElementById('posterGarageBtn').addEventListener('click', Gate.onInput(() => {
        if (app.cityLoading) return;
        // From the result card: back to the globe, then straight into the garage.
        document.getElementById('modalGlobeBtn').click();
        StarShop.open();
      }));
      document.getElementById('shopCloseBtn').addEventListener('click', Gate.onInput(() => StarShop.close()));
      document.getElementById('shopModal').addEventListener('click', Gate.onInput((e) => { if (e.target.id === 'shopModal') StarShop.close(); }));
      StarShop.syncButton();
      document.getElementById('worldTourProgressBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        SoundStudio.playUiTick();
        Passport.open();
      }));
      document.getElementById('conquestCloseBtn').addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); document.getElementById('conquestModal').classList.add('hidden'); }));
      document.getElementById('conquestModal').addEventListener('click', Gate.onInput((e) => { if (e.target.id === 'conquestModal') e.currentTarget.classList.add('hidden'); }));
      {
        const ng = document.getElementById('optNewGameBtn');
        if (ng) {
          ng.textContent = app.lang === 'en' ? '🔄 NEW GAME' : '🔄 처음부터 다시';
          // Erasing the tour takes its own yes on a card that says what goes; nothing is armed
          // on the button, so closing and reopening the settings cannot leave a one-tap reset.
          ng.addEventListener('click', Gate.onInput(() => {
            if (CloudSave.staleTab()) return;
            const requestedTour = currentTourId();
            const en = app.lang === 'en';
            askConfirm({
              title: en ? 'Start over?' : '처음부터 다시 할까요?',
              body: en ? 'Your conquered cities, stars, parts and story progress will be erased. Trophies and best times stay. The controls guide will be shown again.'
                       : '정복한 도시와 별, 부품, 스토리 진행이 모두 지워져요. 업적과 최고 기록은 남고, 조작 안내는 처음처럼 다시 나와요.',
              yes: en ? 'START OVER' : '처음부터 다시', no: en ? 'CANCEL' : '취소',
            }, () => {
              // The prompt only applies to the tour open when the player requested a reset.
              if (requestedTour !== currentTourId() || CloudSave.staleTab()) return;
              resetProgressForNewGame();
              // Starting over by hand: the first tour is guided again (free-ride lesson, mission card).
              if (typeof FirstGuide !== 'undefined') FirstGuide.again();
              TourScope.later(() => { if (typeof CloudSave !== 'undefined' && CloudSave.flush) CloudSave.flush(); }, 300, 'page');
              TourScope.later(() => location.reload(), 1200, 'page');
            });
          }));
        }
      }
      { const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener('click', Gate.onInput(() => exitGame())); }
      // Skips the roll to the thank-you card; the ending then goes back to the title by itself.
      document.getElementById('closeEndingCreditsBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        if (app.mode === 'endingCredits') showEndingThanks();
      }));
      const chipsRowEl = document.getElementById('cityChipsRow');
      document.getElementById('cityScrollLeftBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.playUiTick();
        if (chipsRowEl) chipsRowEl.scrollBy({ left: -240, behavior: 'smooth' });
      }));
      document.getElementById('cityScrollRightBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.playUiTick();
        if (chipsRowEl) chipsRowEl.scrollBy({ left: 240, behavior: 'smooth' });
      }));
      if (chipsRowEl) {
        chipsRowEl.addEventListener('wheel', (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            chipsRowEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
      }

      document.querySelectorAll('.mount-choice').forEach((btn) => { btn.addEventListener('click', Gate.onInput(() => pickMount(btn.dataset.mount, true))); });

      document.getElementById('lobbyBgmBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        SoundStudio.playUiTick();
        SoundStudio.setBgmOn(!SoundStudio.bgmOn);
        document.getElementById('lobbyBgmIcon').textContent = SoundStudio.bgmOn ? '🎵' : '🔇';
        syncHudActionPills();
      }));

      document.getElementById('lobbyOptionsBtn').addEventListener('click', Gate.onInput(openOptionsModal));
      document.getElementById('hudPauseBtn').addEventListener('click', Gate.onInput(openOptionsModal));
      document.getElementById('optResumeBtn').addEventListener('click', Gate.onInput(closeOptionsModal));
      document.getElementById('optControlsBtn').addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); ControlsHelp.show(true); }));
      document.getElementById('controlsBackBtn').addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); ControlsHelp.show(false); }));
      document.getElementById('chaseBriefGo').addEventListener('click', Gate.onInput(() => ChaseBrief.go()));
      const introSkip = document.getElementById('introSkipBtn');
      if (introSkip) introSkip.addEventListener('click', Gate.onInput((e) => { e.stopPropagation(); if (app.mode === 'bossIntro') { SoundStudio.playUiTick(); finishBossIntroAndStartChase(); } }));
      document.getElementById('optRestartBtn').addEventListener('click', Gate.onInput(async () => {
        closeOptionsModal();
        await launchDiveIntoCity();
      }));
      document.getElementById('optExitBtn').addEventListener('click', Gate.onInput(returnToEarthGlobe));
      document.getElementById('optBgmToggleBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        SoundStudio.playUiTick();
        SoundStudio.setBgmOn(!SoundStudio.bgmOn);
        document.getElementById('optBgmToggleBtn').textContent = SoundStudio.bgmOn ? 'ON' : 'OFF';
        document.getElementById('lobbyBgmIcon').textContent = SoundStudio.bgmOn ? '🎵' : '🔇';
        syncHudActionPills();
      }));
      document.getElementById('optSfxToggleBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        const nextSfx = !(SoundStudio.sfxOn && !SoundStudio.muted);
        SoundStudio.setMuted(false);
        SoundStudio.setSfxOn(nextSfx);
        SoundStudio.playUiTick();
        document.getElementById('optSfxToggleBtn').textContent = nextSfx ? 'ON' : 'OFF';
        syncHudActionPills();
      }));
      // Reduce shake and flashes (Comfort): for players who feel unwell with a moving camera.
      document.getElementById('optComfortBtn').addEventListener('click', Gate.onInput(() => {
        Comfort.set(!Comfort.isReduced());
        SoundStudio.playUiTick();
        document.getElementById('optComfortBtn').textContent = Comfort.isReduced() ? 'ON' : 'OFF';
      }));
      const afBtn = document.getElementById('optAutoFlyBtn');
      const syncAutoFly = () => { if (afBtn) afBtn.textContent = app.autoFly === false ? 'OFF' : 'ON'; };
      try { if (localStorage.getItem('globerun_autofly') === '0') app.autoFly = false; } catch (e) {}
      syncAutoFly();
      if (afBtn) afBtn.addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock(); SoundStudio.playUiTick();
        app.autoFly = app.autoFly === false;
        SaveStore.write('globerun_autofly', app.autoFly ? '1' : '0');
        syncAutoFly();
      }));
      const agBtn = document.getElementById('optAutoGasBtn');
      if (agBtn) agBtn.addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock(); SoundStudio.playUiTick();
        app.autoGas = !app.autoGas;
        SaveStore.write('globerun_autogas', app.autoGas ? '1' : '0');
        syncAutoGasUI();
      }));
      const gfxBtn = document.getElementById('optGfxToggleBtn');
      if (gfxBtn) {
        gfxBtn.addEventListener('click', Gate.onInput(() => { SoundStudio.unlock(); SoundStudio.playUiTick(); RenderFX.cycleUserTier(); }));
        RenderFX._syncOptionLabel();
      }
      document.getElementById('optLangToggleBtn').addEventListener('click', Gate.onInput(() => {
        setLanguage(app.lang === 'ko' ? 'en' : 'ko');
      }));

      document.getElementById('launchOpenWorldBtn').addEventListener('click', Gate.onInput(() => TrainingRun.launchFromLobby()));
      document.getElementById('lobbyTrainingBtn').addEventListener('click', Gate.onInput(() => { SoundStudio.unlock(); SoundStudio.playUiTick(); TrainingRun.start(); }));
      document.getElementById('lobbyDriveBtn').addEventListener('click', Gate.onInput(() => { SoundStudio.unlock(); SoundStudio.playUiTick(); startCityDrive(); }));
      document.getElementById('trainingSkipBtn').addEventListener('click', Gate.onInput((e) => { e.stopPropagation(); TrainingRun.skip(); }));
      document.getElementById('trainingGoBtn').addEventListener('click', Gate.onInput(() => TrainingRun.goPickCity()));
      document.getElementById('trainingLobbyBtn').addEventListener('click', Gate.onInput(() => TrainingRun.retrain()));
      document.getElementById('skipReplayBtn').addEventListener('click', Gate.onInput(finishHighlightReplayToPoster));

      const optCam = document.getElementById('optCamBtn');
      if (optCam) optCam.addEventListener('click', Gate.onInput(() => { document.getElementById('camSwitchBtn').click(); optCam.textContent = app.camMode === 0 ? '3D' : '1P'; }));
      document.getElementById('camSwitchBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.playUiTick();
        app.camMode = (app.camMode + 1) % 2;
        syncHudActionPills();
      }));
      document.getElementById('muteSwitchBtn').addEventListener('click', Gate.onInput(() => {
        SoundStudio.unlock();
        SoundStudio.setMuted(!SoundStudio.muted);
        if (!SoundStudio.muted) SoundStudio.playUiTick();
        syncHudActionPills();
      }));

      document.getElementById('nextDestContinueBtn').addEventListener('click', Gate.onInput(async () => {
        if (AutoAdvance.target) { AutoAdvance.go(); return; }
        document.getElementById('stageFinishModal').classList.add('hidden');
        if (app.lastRunWon || isRandomTourLocked()) {
          // After the last city the next stage is the final (or the escape), never a random city.
          const randNext = app.lastRunWon ? nextStopAfterWin() : (pendingSpecialCity() || ensureLockedRandomRegion());
          focusGlobeOnCity(randNext, false, true);
        }
        await launchDiveIntoCity();
      }));
      document.getElementById('cruiseSkipBtn').addEventListener('click', Gate.onInput((e) => { e.stopPropagation(); SoundStudio.playUiTick(); StageFlow.skipCruise(); }));
      HQVoice.init();
      document.getElementById('retryStageBtn').addEventListener('click', Gate.onInput(async () => {
        AutoAdvance.cancel();
        StageFlow.quickRetry = true;
        document.getElementById('stageFinishModal').classList.add('hidden');
        await launchDiveIntoCity();
      }));
      document.getElementById('modalGlobeBtn').addEventListener('click', Gate.onInput(returnToEarthGlobe));

      window.addEventListener('blur', () => DrivingInput.reset());
      // A flow that a run boundary ended (TourScope.task) is not an error, even where no caller waits on it.
      window.addEventListener('unhandledrejection', (e) => { if (TourScope.ended(e.reason)) e.preventDefault(); });
      document.addEventListener('visibilitychange', () => {
        RunClock.syncFrameTime();
        if (document.hidden) DrivingInput.reset();
        SoundStudio.setAway(document.hidden);
      });
      window.addEventListener('pagehide', () => DrivingInput.reset());
      window.addEventListener('keydown', (e) => {
        if (typeof Gate !== 'undefined' && !Gate.interact()) return;
        if (document.activeElement && document.activeElement.tagName === 'INPUT') {
          return;
        }
        SoundStudio.unlock();
        const c = e.code;
        if (c === 'Escape') {
          if (!e.repeat && handleGameBack(true)) app._backAt = null;
          return;
        }
        if (app.cityLoading || app.mode === 'globe' || (typeof Story !== 'undefined' && Story.active)) return;
        if (app.mode === 'mountPick') { if (!e.repeat) MountPick.onKey(c); e.preventDefault(); return; }
        if (e.repeat) {
          if (c === 'Space') e.preventDefault();
          return;
        }
        // globe, loading and story already returned; cutscenes and respawns keep a key for when driving resumes
        if (!DrivingInput.keyDown(c)) return;
        if (c === 'Space') e.preventDefault();
        if (c === 'KeyV' && app.mode === 'driving') {
          app.camMode = (app.camMode + 1) % 2;
          SoundStudio.playUiTick();
          syncHudActionPills();
        }
      });

      window.addEventListener('keyup', (e) => DrivingInput.keyUp(e.code));

      function bindTouch(id, prop) {   // prop 'up': the gas button is the one held touch control
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', Gate.onInput((e) => {
          e.preventDefault();
          if (DrivingInput.gasDown(e.pointerId)) SoundStudio.unlock();
        }));
        const end = (e) => DrivingInput.gasUp(e.pointerId);
        for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
      }
      // Steering pad: zone-based multi-touch; sliding the thumb across steers without lifting.
      // A quick double tap on one side (◀◀ or ▶▶) is the side dash.
      (function bindSteerPad() {
        const lb = document.getElementById('mLeftBtn'), rb = document.getElementById('mRightBtn');
        if (!lb || !rb) return;
        const row = lb.parentElement;
        const zoneAt = (x) => {
          const a = lb.getBoundingClientRect(), b = rb.getBoundingClientRect();
          const mid = (a.right + b.left) / 2;
          // A thumb resting on the seam between the two buttons presses both (skill chord with 🔴).
          if (Math.abs(x - mid) < 20) return 'both';
          return x < mid ? 'left' : 'right';
        };
        row.style.touchAction = 'none';
        row.addEventListener('pointerdown', Gate.onInput((e) => {
          e.preventDefault();
          if (!DrivingInput.steerSet(e.pointerId, zoneAt(e.clientX), true)) return;
          SoundStudio.unlock();
          try { row.setPointerCapture(e.pointerId); } catch (err) {}
        }));
        row.addEventListener('pointermove', (e) => { DrivingInput.steerSet(e.pointerId, zoneAt(e.clientX), false); });
        const end = (e) => DrivingInput.steerEnd(e.pointerId, e.type === 'pointerup');
        row.addEventListener('pointerup', end);
        row.addEventListener('pointercancel', end);
        row.addEventListener('lostpointercapture', end);
      })();
      bindTouch('mGasBtn', 'up');

      const tcRetry = document.getElementById('transitRetryBtn');
      if (tcRetry) tcRetry.addEventListener('click', Gate.onInput(() => StageTransit.requestAbort('retry')));
      const tcGlobe = document.getElementById('transitGlobeBtn');
      if (tcGlobe) tcGlobe.addEventListener('click', Gate.onInput(() => StageTransit.requestAbort('globe')));
      const coachSkip = document.getElementById('coachSkipBtn');
      if (coachSkip) coachSkip.addEventListener('click', Gate.onInput(() => CoachTutorial.skip()));
      // Touch devices drive with auto-gas unless the player turned it off in options.
      try {
        const ag = localStorage.getItem('globerun_autogas');
        app.autoGas = ag === null ? CoachTutorial.isTouch() : ag === '1';
      } catch (e) { app.autoGas = CoachTutorial.isTouch(); }
      syncAutoGasUI();
      applyInputLayout();
      window.addEventListener('resize', () => { fitLobbyToViewport(); applyInputLayout(); });
      fitLobbyToViewport();
      const jumpBtn = document.getElementById('mJumpBtn');
      if (jumpBtn) {
        // One button: tap = jump, double-tap and hold = dash (same as SPACE on a keyboard).
        jumpBtn.addEventListener('pointerdown', Gate.onInput((e) => {
          e.preventDefault();
          if (!DrivingInput.actionDown(e.pointerId)) return;
          try { jumpBtn.setPointerCapture(e.pointerId); } catch (err) {}
        }));
        // Only an intentional release can trigger the quick double-tap dash.
        const end = (e) => DrivingInput.actionUp(e.pointerId, e.type === 'pointerup');
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) jumpBtn.addEventListener(type, end);
      }

      window.addEventListener('resize', () => {
        const w = container.clientWidth, h = container.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        RenderFX.resize();
      });

      // Android app shell (Capacitor): back button pauses or closes the pause menu, leaving the
      // app pauses the run and silences audio. No effect in the browser.
      (function initNativeShell() {
        const C = window.Capacitor;
        if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
        document.body.classList.add('native-app');
        const App = C.Plugins && C.Plugins.App;
        if (!App) return;
        App.addListener('backButton', () => {
          if (handleGameBack()) { app._backAt = null; return; }
          if (app._backAt != null && performance.now() - app._backAt < 2000) { app._backAt = null; exitGame(); return; }
          app._backAt = performance.now();
          CloudSave._toast(app.lang === 'en' ? 'Press back again to quit' : '한 번 더 누르면 종료돼요');
        });
        App.addListener('appStateChange', (st) => {
          Gate.nativeActive = st.isActive; RunClock.syncFrameTime();
          if (!st.isActive) {
            CloudSave.flush();
            DrivingInput.reset();
            if (app.mode === 'driving' && !app.paused) openOptionsModal();
          }
          SoundStudio.setAway(!st.isActive);
        });
      })();

      window.addEventListener('storage', (e) => {
        if (e.key === 'globerun_newgame_at' && CloudSave.staleTab()) {
          Story.cancel(); GameMode.dismissPicker(); FreezeCine.cancel();
          abandonStaleRun();
          return;
        }
        if (['globerun_cleared_v7', 'globerun_stars_v1', SpecialStages.KEY, Parts.KEY].includes(e.key)) refreshLocalLobbyProgress();
      });

      TitleIntro.begin();
      Trophies.catchUp();
      document.getElementById('mpPrev').addEventListener('click', Gate.onInput(() => MountPick.step(-1)));
      document.getElementById('mpNext').addEventListener('click', Gate.onInput(() => MountPick.step(1)));
      SoundStudio.loadCityMusicManifest();
      document.getElementById('cloudLoginBtn').addEventListener('click', Gate.onInput(() => CloudSave.onButton()));
      CloudSave.init();
      lastFrameMs = performance.now();
      requestAnimationFrame(tick);
    }

    // A start-up that throws ends on the recovery card, not on a title screen that never answers.
    window.addEventListener('load', () => {
      bootstrap().catch((e) => { console.error('[GlobeRun] start-up failed', e); FrameGuard.fail(e); });
    });
  </script>
</body>
</html>
