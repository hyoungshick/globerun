    // =====================================================================================
    // PASSPORT: records per difficulty, the pace against your best run, trophies, and the
    // travel passport (city stamps, a monster album with 3D models, and how each city plays).
    // =====================================================================================

    // ---- Pace against your best run ------------------------------------------------------
    // The monster's HP is sampled once a second during a chase. When a run sets a new best,
    // its curve is kept, and the next run on the same city, mount and difficulty shows whether
    // the monster is lower (ahead) or higher (behind) than it was at the same moment.
    // (A ghost car would not help here: the monster roams a different way every run, so the
    // route of the best run means little. The monster's HP over time does compare.)
    const PaceBook = {
      KEY: 'globerun_pace_v1', MAX: 140,
      book: null, curve: null, ref: null, nextT: 0, _shown: '',

      // Join for the pace book: one curve per stage, valid curves only; of two, the newer PB.
      _valid(e) { return !!e && typeof e === 'object' && Array.isArray(e.hp) && e.hp.length >= 3 && e.hp.every(n => Number.isFinite(n) && n >= 0 && n <= 1000); },
      _join(...books) {
        const out = {};
        // a time stamp from this century or none (a corrupted far-future one must not win for good)
        const stamp = e => (Number.isFinite(e.at) && e.at >= 0 && e.at < 4e12 ? e.at : null);
        const at = e => stamp(e) ?? 0;
        for (const b of books) {
          if (!b || typeof b !== 'object' || Array.isArray(b)) continue;
          for (const [k, e] of Object.entries(b)) {
            if (!k || Object.prototype.hasOwnProperty.call(Object.prototype, k) || !this._valid(e)) continue;
            const cur = out[k];
            if (!cur || at(e) > at(cur) || (at(e) === at(cur) && JSON.stringify(e.hp) < JSON.stringify(cur.hp))) out[k] = stamp(e) !== null ? { hp: e.hp.slice(), at: e.at } : { hp: e.hp.slice() };
          }
        }
        return out;
      },
      _load() {
        // Another tab can set a PB since this tab last read its pace book.
        // Refresh before both choosing the reference and adding a new curve.
        this.book = SaveStore.read(this.KEY, this.book);
      },
      _bounded(book) {
        const keys = Object.keys(book);
        if (keys.length <= this.MAX) return book;
        const at = k => Number.isFinite(book[k].at) ? book[k].at : 0;
        keys.sort((a, b) => at(a) - at(b) || (a < b ? -1 : a > b ? 1 : 0));
        return Object.fromEntries(keys.slice(-this.MAX).map(k => [k, book[k]]));
      },
      _save() {
        // Use one retention policy for the live book and for the final
        // checked write, after SaveStore joins late siblings and retries.
        this.book = this._bounded(this.book);
        SaveStore.write(this.KEY, this.book);
      },
      // Called when a chase starts.
      start() {
        this._load();
        this.curve = [];
        this.nextT = 0;
        const c = app.activeCity;
        const e = (c && !c.isTutorial) ? this.book[currentStageKey()] : null;
        this.ref = e && Array.isArray(e.hp) && e.hp.length >= 3 ? e.hp : null;
        this._set('');
      },
      // Called every frame of a chase.
      tick() {
        const b = world.boss;
        if (!this.curve || !b || app.phase !== 'chase') return;
        const t = app.elapsedSec || 0;
        const frac = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
        while (t >= this.nextT && this.curve.length < 400) { this.curve.push(Math.round(frac * 1000)); this.nextT += 1; }
        if (!this.ref || t < 4) { this._set(''); return; }
        const i = Math.min(this.ref.length - 1, Math.floor(t)), j = Math.min(this.ref.length - 1, i + 1), f = t - Math.floor(t);
        const refFrac = (this.ref[i] + (this.ref[j] - this.ref[i]) * f) / 1000;
        const d = Math.round((refFrac - frac) * 100);   // > 0: the monster is lower than in your best run
        const en = app.lang === 'en';
        this._set(Math.abs(d) <= 2 ? (en ? '= even' : '= 비슷') : (d > 0 ? `▲ ${d}%` : `▼ ${-d}%`), d > 2 ? 'ahead' : (d < -2 ? 'behind' : 'even'));
      },
      _set(txt, cls) {
        const el = document.getElementById('hudPace');
        if (!el) return;
        const key = txt + '|' + (cls || '');
        if (key === this._shown) return;
        this._shown = key;
        const en = app.lang === 'en';
        el.textContent = txt ? (en ? 'vs PB ' : '최고 기록 대비 ') + txt : '';
        el.className = 'hud-pace' + (cls ? ' ' + cls : '') + (txt ? '' : ' hidden');
        el.title = en ? 'Monster HP against your best run at the same moment' : '같은 시각 최고 기록 판과 비교한 몬스터 체력';
      },
      // A win that set a new best keeps its curve.
      onWin(isNew) {
        if (!this.curve) return;
        if (isNew) {
          this._load();
          const hp = this.curve.slice(); hp.push(0);
          this.book[currentStageKey()] = { hp, at: Date.now() };
          this._save();
        }
        this.curve = null;
        this._set('');
      },
      stop() { this.curve = null; this._set(''); }
    };
    SaveStore.bind(PaceBook.KEY, (...m) => PaceBook._join(...m), book => PaceBook._bounded(book));

    // ---- Trophies ------------------------------------------------------------------------
    // A fixed list, like a console game's. Kept for good (a new tour does not take them away)
    // and merged across devices.
    const Trophies = {
      KEY: 'globerun_trophies_v1',
      WITNESS_KEY: 'globerun_trophy_witness_v1',
      got: null,
      LIST: [
        { id: 'first', icon: '🗺️', ko: '첫 정복', en: 'First Conquest', dko: '첫 도시를 지켜내요', den: 'Free your first city' },
        { id: 'perfect', icon: '⭐', ko: '무피해 승리', en: 'Flawless', dko: '하트를 하나도 잃지 않고 이겨요', den: 'Win without losing a heart' },
        { id: 'combo5', icon: '💥', ko: '5연속 박치기', en: 'Five-Hit Combo', dko: '콤보가 끊기기 전에 다섯 번 들이받아요', den: 'Land five rams in one combo' },
        { id: 'maxfinish', icon: '🚀', ko: 'MAX 마무리', en: 'MAX Finish', dko: 'MAX 대시로 마지막 일격을 넣어요', den: 'Land the final blow with a MAX dash' },
        { id: 'clutch', icon: '⏱️', ko: '아슬아슬', en: 'Photo Finish', dko: '3초 이하를 남기고 이겨요', den: 'Win with 3 seconds or less left' },
        { id: 'swift', icon: '⚡', ko: '번개 추격', en: 'Lightning Chase', dko: '30초 이상 남기고 이겨요', den: 'Win with 30 seconds or more left' },
        { id: 'better', icon: '🔁', ko: '한 번 더', en: 'One More Time', dko: '정복한 도시에 다시 도전해 별을 올려요', den: 'Replay a city and earn more stars' },
        { id: 'allmounts', icon: '🦖', ko: '네 탈것의 기수', en: 'Rider of Four', dko: '네 탈것 모두로 도시를 정복해요', den: 'Win a city on each of the four mounts' },
        { id: 'half', icon: '🧭', ko: '반환점', en: 'Halfway Round', dko: '도시 8곳을 정복해요', den: 'Free eight cities' },
        { id: 'gp', icon: '🏁', ko: '그랑프리 챔피언', en: 'Grand Prix Champion', dko: '몬스터 그랑프리에서 우승해요', den: 'Win the monster Grand Prix' },
        { id: 'rings', icon: '💍', ko: '링 마스터', en: 'Ring Master', dko: '링 러시에서 별 세 개를 받아요', den: 'Three stars in the ring race' },
        { id: 'escape', icon: '🏃', ko: '대탈출', en: 'Great Escape', dko: '끝까지 쫓아오는 거인에게서 벗어나요', den: 'Get away from the giant on your tail', hidden: true },
        { id: 'tour', icon: '🌍', ko: '세계 일주', en: 'Round the World', dko: '최종 결전에서 이겨요', den: 'Win the final battle' },
        { id: 'hard', icon: '💀', ko: '강철 심장', en: 'Heart of Steel', dko: '어려움 난이도로 세계 일주를 마쳐요', den: 'Finish the tour on Hard' },
        { id: 'allstars', icon: '🌟', ko: '별 수집가', en: 'Star Collector', dko: '15개 도시 모두 별 세 개를 받아요', den: 'Three stars in all 15 cities' },
        { id: 'garage', icon: '🔧', ko: '풀 튜닝', en: 'Fully Tuned', dko: '탈것 하나의 엔진, 장갑, 램을 모두 끝까지 강화해요', den: 'Max out engine, armor and ram on one ride' }
      ],

      // Join for earned trophies: a trophy earned anywhere stays earned, with its earliest time.
      // Only listed trophies count, and only with a time (or the legacy true).
      _join(...maps) {
        const out = {};
        const ok = v => v === true || (Number.isFinite(v) && v > 0);
        for (const m of maps) {
          if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
          for (const t of this.LIST) {
            if (!Object.prototype.hasOwnProperty.call(m, t.id) || !ok(m[t.id])) continue;
            const v = m[t.id], cur = out[t.id];
            if (cur === undefined || (v !== true && (cur === true || v < cur))) out[t.id] = v;
          }
        }
        return out;
      },
      // Event-only achievements need their own durable receipt; legacy stars
      // are not proof of an actual flawless win.
      _joinWitness(...maps) {
        const out = {};
        for (const m of maps) {
          if (!m || typeof m !== 'object' || Array.isArray(m) ||
              !Object.prototype.hasOwnProperty.call(m, 'perfect')) continue;
          const at = m.perfect;
          if (Number.isFinite(at) && at > 0 && (out.perfect === undefined || at < out.perfect)) out.perfect = at;
        }
        return out;
      },
      witness(remote) { return SaveStore.read(this.WITNESS_KEY, remote); },
      _recoverWitness(remote) {
        const receipt = this.witness(remote);
        if (!receipt.perfect) return;
        if (remote) SaveStore.write(this.WITNESS_KEY, receipt);
        this.merge(receipt);
      },
      snapshot() { return SaveStore.read(this.KEY, this.got); },
      load() { this.got = this.snapshot(); },
      _save() {
        this.load();
        SaveStore.write(this.KEY, this.got);
      },
      has(id) { this.load(); return !!this.got[id]; },
      count() { this.load(); return this.LIST.filter((t) => this.got[t.id]).length; },
      merge(other) {
        this.load();
        if (this._include(other)) this._save();
      },
      _include(other) {
        const next = SaveStore.join(this.KEY, this.got, other);
        const changed = JSON.stringify(next) !== JSON.stringify(SaveStore.join(this.KEY, this.got));
        this.got = next;
        return changed;
      },

      award(id, at = Date.now()) {
        this.load();
        if (this.got[id]) return false;
        const t = this.LIST.find((x) => x.id === id);
        if (!t) return false;
        this.got[id] = at;
        this._save();
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
        if (this._quiet) return true;
        this._queue = (this._queue || []).concat([t]);
        if (!this._showing) this._next();
        return true;
      },
      _next() {
        // Keep the ceremony and ending uncluttered: trophies wait for their result/recap.
        if ((this._queue || []).length && (app.mode === 'gpPodium' || app.mode === 'endingStory' || app.mode === 'endingTour' || (typeof Story !== 'undefined' && Story.active))) {
          this._showing = true; TourScope.cancel(this._holdT); this._holdT = TourScope.later(() => this._next(), 600, 'page'); return;
        }
        const t = (this._queue || []).shift();
        let el = document.getElementById('trophyToast');
        if (!t) { this._showing = false; if (el) el.classList.remove('on'); return; }
        this._showing = true;
        if (!el) { el = document.createElement('div'); el.id = 'trophyToast'; document.body.appendChild(el); }
        const en = app.lang === 'en';
        el.innerHTML = `<span class="tt-icon">${t.icon}</span><span class="tt-txt"><b>${en ? 'TROPHY' : '업적 달성'}</b>${en ? t.en : t.ko}</span>`;
        el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
        if (typeof SfxBank !== 'undefined') SfxBank.play('coin_0', { gain: 0.3, rate: 1.25 });
        TourScope.later(() => { el.classList.remove('on'); TourScope.later(() => this._next(), 450, 'page'); }, 3200, 'page');
      },

      // A trophy is lifetime data. Recover any trophy that has a precise
      // durable witness, both on boot and from another device's snapshot.
      // A foreign tour may prove an achievement without importing its
      // cities/stars/upgrades into the current tour.
      catchUp(remote) {
        const quiet = this._quiet;
        this._quiet = true;
        try { if (remote) this._fromEvidence(remote); else this.checkState(); } catch (e) {}
        finally { this._quiet = quiet; }
      },
      checkState() {
        this._fromEvidence({
          cleared: app.clearedRegions, stars: app.cityStars, records: app.records,
          special: SpecialStages.snapshot(), mode: GameMode.snapshot(), parts: Parts.snapshot()
        });
      },
      _fromEvidence(data) {
        // Use the save owners' typed joins, not truthy malformed fields or
        // the active difficulty, a best time, or partial podium stars.
        const cleared = SaveStore.join(ProgressMaps.KEYS.cleared, data.cleared);
        const stars = SaveStore.join(ProgressMaps.KEYS.stars, data.stars);
        const records = SaveStore.join(ProgressMaps.KEYS.records, data.records);
        const special = SaveStore.join(SpecialStages.KEY, data.special);
        const mode = SaveStore.join(GameMode.KEY, data.mode);
        const parts = SaveStore.join(Parts.KEY, data.parts);
        const n = GLOBE_CITIES.filter(c => cleared[c.id]).length;
        if (n >= 1) this.award('first');
        if (n >= 8) this.award('half');
        if (GLOBE_CITIES.every(c => stars[c.id] === 3)) this.award('allstars');
        this._recoverWitness(data.trophyWitness);
        if (stars[RING_CITY.id] === 3) this.award('rings');
        if (stars[GP_CITY.id] === 3) this.award('gp');
        if (special.done[BONUS_CITY.id]) this.award('escape');
        if (special.finalBeaten || GameMode.ORDER.some(k => mode.cleared[k] > 0)) this.award('tour');
        if (mode.cleared.hard > 0) this.award('hard');
        if (Object.keys(PART_CORES).some(m => Parts.SLOTS.every(k => parts[k][m] >= PART_SLOTS[k].prices.length))) this.award('garage');
        // a regular city won on each mount (best times are kept per city and mount)
        const ids = new Set(GLOBE_CITIES.map(c => c.id)), mounts = new Set();
        Object.keys(records).forEach(k => { const p = k.split('__'); if (ids.has(p[0]) && p[1]) mounts.add(p[1]); });
        if (['car', 'bike', 'hippo', 'dino'].every(m => mounts.has(m))) this.award('allmounts');
      },
      // Called from the victory code, with what only the moment knows.
      onWin(ctx) {
        const c = app.activeCity;
        if (!c || c.isTutorial) return;
        if (ctx.stars >= 3 && !c.isBonus) {
          this.load();
          const at = Number.isFinite(this.got.perfect) ? this.got.perfect : Date.now();
          SaveStore.write(this.WITNESS_KEY, { perfect: at });
          this.award('perfect', at);
        }
        if (ctx.maxFinish) this.award('maxfinish');
        if (!c.isBonus) {
          if (ctx.timeLeft <= 3) this.award('clutch');
          if (ctx.timeLeft >= 30) this.award('swift');
        }
        if (ctx.replayGain > 0) this.award('better');
        if (c.isFinal && (GameMode.state.tourMin || GameMode.state.id) === 'hard') this.award('hard');
        this.checkState();
      },
      onCombo(count) { if (count >= 5) this.award('combo5'); }
    };
    SaveStore.bind(Trophies.KEY, (...m) => Trophies._join(...m));
    SaveStore.bind(Trophies.WITNESS_KEY, (...m) => Trophies._joinWitness(...m));

    // ---- Passport ------------------------------------------------------------------------
    const Passport = {
      tab: 'cities', sel: null, _thumbs: {}, _r: null,
      SANDSTORM: { ko: '🏜️ 모래폭풍', en: '🏜️ SANDSTORM', subKo: '시야가 흐려져요, 미니맵으로 쫓아요', subEn: 'Sight drops: chase it by the minimap' },
      // Cities with a second trick of their own (shown after the city event).
      EXTRA: {
        'busan-haeundae': { ko: '🦈 바다 지름길', en: '🦈 SEA SHORTCUT', subKo: '상어가 해운대 만을 돌아 달릴 때 하마는 부표 길로 만을 가로질러 앞질러요', subEn: 'When the shark runs round Haeundae bay, the hippo swims the buoy line across and cuts it off' }
      },

      cityEvent(c) {
        if (!c) return null;
        const d = (typeof CityEvents !== 'undefined') ? CityEvents.DEFS[c.id] : null;
        if (d) return d;
        return (c.id === 'dubai-downtown' || c.id === 'cairo-giza') ? this.SANDSTORM : null;
      },
      // One line on the lobby card: what happens in this city and which ride suits it.
      lobbyTip(c) {
        const el = document.getElementById('lobbyCityTip');
        if (!el) return;
        const en = app.lang === 'en', ev = this.cityEvent(c);
        const aff = (typeof CITY_MOUNT_AFFINITY !== 'undefined' && c) ? CITY_MOUNT_AFFINITY[c.id] : null;
        const parts = [];
        if (ev) parts.push(en ? ev.en : ev.ko);
        const ex = c && this.EXTRA[c.id];
        if (ex) parts.push(en ? ex.en : ex.ko);
        if (aff && MOUNTS[aff[0]]) parts.push(`${en ? 'Best ride' : '추천'} ${MOUNTS[aff[0]].emoji}`);
        el.textContent = parts.length ? '🎯 ' + parts.join(' · ') : '';
        el.title = ev ? (en ? ev.subEn : ev.subKo) : '';
        el.classList.toggle('hidden', !parts.length);
      },

      _modeKeys() { return ['easy', 'normal', 'hard']; },
      // Best times for a city: { mode: { sec, mount } } over every mount.
      bests(cityId) {
        const out = {};
        Object.keys(app.records || {}).forEach((k) => {
          const p = k.split('__');
          if (p[0] !== cityId || !p[1]) return;
          const mode = p[2] || 'normal', v = app.records[k];
          if (!(isFinite(v) && v > 0)) return;
          if (!out[mode] || v < out[mode].sec) out[mode] = { sec: v, mount: p[1] };
        });
        return out;
      },
      cities() {
        const list = GLOBE_CITIES.slice();
        if (SpecialStages.state.finalBeaten) list.push(FINAL_CITY);
        return list;
      },

      open() {
        Trophies.checkState();
        let m = document.getElementById('passportModal');
        if (!m) {
          m = document.createElement('div');
          m.id = 'passportModal';
          m.className = 'hidden';
          m.innerHTML = `<div class="pp-box wood-panel rounded-3xl">
            <div class="pp-head"><span class="pp-title" data-pp-title></span><span class="pp-count" data-pp-count></span><button type="button" class="pp-x" data-pp-close>✕</button></div>
            <div class="pp-tabs"><button type="button" data-pp-tab="cities"></button><button type="button" data-pp-tab="trophies"></button></div>
            <div class="pp-body" data-pp-body></div></div>`;
          document.body.appendChild(m);
          m.addEventListener('click', Gate.onInput((e) => { if (e.target === m) this.close(); }));
          m.querySelector('[data-pp-close]').addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); this.close(); }));
          m.querySelectorAll('[data-pp-tab]').forEach((b) => b.addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); this.tab = b.dataset.ppTab; this.sel = null; this.render(); })));
        }
        this.tab = 'cities'; this.sel = null;
        m.classList.remove('hidden');
        this.render();
      },
      close() {
        const m = document.getElementById('passportModal');
        if (m) m.classList.add('hidden');
        this._stopSpin();
        if (this._r) { try { this._r.dispose(); this._r.forceContextLoss(); } catch (e) {} this._r = null; }
      },

      render() {
        const m = document.getElementById('passportModal');
        if (!m) return;
        const en = app.lang === 'en';
        const done = countClearedWorldRegions(), total = GLOBE_CITIES.length;
        m.querySelector('[data-pp-title]').textContent = en ? '🛂 Travel Passport' : '🛂 세계 여행 여권';
        m.querySelector('[data-pp-count]').textContent = this.tab === 'cities' ? `${done} / ${total}` : `🏆 ${Trophies.count()} / ${Trophies.LIST.length}`;
        m.querySelectorAll('[data-pp-tab]').forEach((b) => {
          b.classList.toggle('on', b.dataset.ppTab === this.tab);
          b.textContent = b.dataset.ppTab === 'cities' ? (en ? 'Cities & Monsters' : '도시와 몬스터') : (en ? 'Trophies' : '업적');
        });
        const body = m.querySelector('[data-pp-body]');
        this._stopSpin();
        if (this.tab === 'trophies') { body.innerHTML = this._trophiesHtml(); return; }
        if (this.sel) { this._detail(body, this.sel); return; }
        body.innerHTML = `<div class="pp-grid">${this.cities().map((c) => this._cardHtml(c)).join('')}</div>`
          + (SpecialStages.state.finalBeaten || GameMode.everCleared() ? `<button type="button" class="pp-credits" data-pp-credits>${en ? '🎬 Watch the ending again' : '🎬 엔딩 다시 보기'}</button>` : '');
        body.querySelectorAll('[data-pp-city]').forEach((b) => b.addEventListener('click', Gate.onInput(() => {
          SoundStudio.playUiTick();
          this.sel = b.dataset.ppCity; this.render();
        })));
        const cr = body.querySelector('[data-pp-credits]');
        if (cr) cr.addEventListener('click', Gate.onInput(() => { this.close(); playFullEnding(); }));
        this._fillThumbs(body);
      },

      _city(id) { return id === FINAL_CITY.id ? FINAL_CITY : GLOBE_CITIES.find((c) => c.id === id); },
      _ok(c) { return c.isFinal ? SpecialStages.state.finalBeaten : !!app.clearedRegions[c.id]; },

      _cardHtml(c) {
        const ok = this._ok(c), en = app.lang === 'en';
        const spec = getEffectiveBossSpec(c);
        const sc = (app.cityStars || {})[c.id] || 0;
        const b = this.bests(c.id), top = b.normal || b.hard || b.easy;
        return `<button type="button" class="pp-card ${ok ? 'done' : ''}" data-pp-city="${c.id}">
          <span class="pp-thumb" data-pp-thumb="${c.id}"><i>${ok ? spec.emoji : '?'}</i></span>
          <span class="pp-cname">${c.flag} ${getCityShortName(c)}</span>
          <span class="pp-mname">${ok ? getBossDisplayName(spec) : (top ? (en ? 'Not yet this tour' : '이번 여행에서는 아직') : (en ? 'Not met yet' : '아직 만나지 못함'))}</span>
          <span class="pp-meta">${ok ? `<em>${starText(Math.max(1, sc))}</em>` : ''}${top ? ' ' + fmtSec(top.sec) : ''}</span>
          ${ok ? `<span class="pp-stamp">${en ? 'FREED' : '정복'}</span>` : ''}
        </button>`;
      },

      _detail(body, id) {
        const c = this._city(id), en = app.lang === 'en';
        if (!c) { this.sel = null; this.render(); return; }
        const ok = this._ok(c), spec = getEffectiveBossSpec(c), persona = getBossPersona(spec);
        const ev = this.cityEvent(c);
        const aff = (typeof CITY_MOUNT_AFFINITY !== 'undefined') ? CITY_MOUNT_AFFINITY[c.id] : null;
        const b = this.bests(c.id);
        const modeName = (k) => { const md = GameMode.MODES[k]; return `${md.icon} ${en ? md.en : md.ko}`; };
        const rows = this._modeKeys().map((k) => `<div class="pp-rec"><span>${modeName(k)}</span><b>${b[k] ? `${MOUNTS[b[k].mount] ? MOUNTS[b[k].mount].emoji : ''} ${fmtSec(b[k].sec)}` : '--:--.--'}</b></div>`).join('');
        const sc = (app.cityStars || {})[c.id] || 0;
        body.innerHTML = `<div class="pp-detail">
          <div class="pp-view"><canvas data-pp-view></canvas>${ok ? '' : `<div class="pp-lock">${en ? 'Free this city to meet its monster' : '이 도시를 정복하면 몬스터를 볼 수 있어요'}</div>`}<div class="pp-hint">${ok ? (en ? 'Drag to turn' : '끌어서 돌려 보기') : ''}</div></div>
          <div class="pp-info">
            <div class="pp-dcity">${c.flag} ${getCityDisplayName(c)} ${ok ? `<em>${starText(Math.max(1, sc))}</em>` : ''}</div>
            <div class="pp-dname">${ok ? `${spec.emoji} ${getBossDisplayName(spec)}` : '❓ ???'}</div>
            ${ok ? `<div class="pp-line"><b>${en ? 'Signature' : '필살기'}</b> ${en ? persona.en : persona.ko}: ${en ? persona.traitEn : persona.traitKo}</div>` : ''}
            ${ev ? `<div class="pp-line"><b>${en ? 'City event' : '도시 이벤트'}</b> ${en ? ev.en : ev.ko} ${en ? ev.subEn : ev.subKo}</div>` : ''}
            ${this.EXTRA[c.id] ? `<div class="pp-line"><b>${en ? 'Shortcut' : '지름길'}</b> ${en ? this.EXTRA[c.id].en : this.EXTRA[c.id].ko}: ${en ? this.EXTRA[c.id].subEn : this.EXTRA[c.id].subKo}</div>` : ''}
            ${aff ? `<div class="pp-line"><b>${en ? 'Best ride' : '추천 탈것'}</b> ${MOUNTS[aff[0]].emoji} ${en ? aff[2] : aff[1]}</div>` : ''}
            <div class="pp-recs">${rows}</div>
            <button type="button" class="pp-back" data-pp-back>${en ? '◀ Back' : '◀ 목록'}</button>
          </div></div>`;
        body.querySelector('[data-pp-back]').addEventListener('click', Gate.onInput(() => { SoundStudio.playUiTick(); this.sel = null; this.render(); }));
        this._spin(body.querySelector('[data-pp-view]'), c, ok);
      },

      _trophiesHtml() {
        const en = app.lang === 'en';
        Trophies.load();
        return `<div class="pp-trophies">${Trophies.LIST.map((t) => {
          const got = !!Trophies.got[t.id], secret = t.hidden && !got;
          return `<div class="pp-tro ${got ? 'got' : ''}"><span class="pt-icon">${secret ? '🔒' : t.icon}</span><span class="pt-txt"><b>${secret ? '???' : (en ? t.en : t.ko)}</b><i>${secret ? (en ? 'A secret trophy' : '숨겨진 업적') : (en ? t.den : t.dko)}</i></span>${got ? '<span class="pt-ok">✓</span>' : ''}</div>`;
        }).join('')}</div>`;
      },

      // ---- 3D: one small renderer for the album, closed with the passport ----
      _renderer() {
        if (this._r) return this._r;
        try {
          const cv = document.createElement('canvas');
          this._r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
          this._r.outputEncoding = THREE.sRGBEncoding;
          this._r.setPixelRatio(1);
          this._scene = new THREE.Scene();
          this._scene.add(new THREE.HemisphereLight(0xfff7e6, 0x2a1a40, 1.05));
          const key = new THREE.DirectionalLight(0xffffff, 1.25); key.position.set(4, 6, 5); this._scene.add(key);
          const rim = new THREE.DirectionalLight(0x67e8f9, 0.7); rim.position.set(-5, 3, -4); this._scene.add(rim);
          this._cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
          this._shadow = new THREE.MeshBasicMaterial({ color: 0x0f172a });
        } catch (e) { this._r = null; }
        return this._r;
      },
      _theme(c) { const s = getEffectiveBossSpec(c); return s && s.cityTheme; },
      // Frames the model: a three-quarter view that fits it.
      _frame(obj, yaw) {
        obj.rotation.y = yaw;
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj), size = new THREE.Vector3(), mid = new THREE.Vector3();
        box.getSize(size); box.getCenter(mid);
        const r = Math.max(size.x, size.y, size.z) * 0.62;
        const d = r / Math.sin(this._cam.fov * Math.PI / 360) * 0.95;
        this._cam.position.set(mid.x + d * 0.55, mid.y + d * 0.42, mid.z + d * 0.72);
        this._cam.lookAt(mid);
      },
      _draw(obj, w, h, dark) {
        const r = this._r;
        if (!r) return false;
        const previous = this._scene.overrideMaterial;
        try {
          r.setSize(w, h, false);
          this._cam.aspect = w / h; this._cam.updateProjectionMatrix();
          return RenderFX.withSceneObject(obj, this._scene, () => {
            this._scene.overrideMaterial = dark ? this._shadow : null;
            return RenderFX.withTarget(r, null, () => {
              r.setClearColor(0x000000, 0);
              r.render(this._scene, this._cam);
              return true;
            });
          });
        } catch (e) { return false; }
        finally { this._scene.overrideMaterial = previous; }
      },
      // Thumbnails are drawn once per session, conquered monsters in colour, the rest as silhouettes.
      async _fillThumbs(body) {
        const list = this.cities();
        const before = new Set(Object.keys(MonsterModelVault.templates));
        for (const c of list) {
          const theme = this._theme(c), ok = this._ok(c), key = c.id + (ok ? '' : ':dark');
          const slot = body.querySelector(`[data-pp-thumb="${c.id}"]`);
          if (!slot || !theme) continue;
          if (!this._thumbs[key]) {
            if (!this._renderer()) return;
            // The album lives as long as it is open: closed or redrawn while the model loaded ends it.
            const task = TourScope.task('page', () => this._r && document.body.contains(slot));
            try { await task.until(MonsterModelVault.ensure(theme, 8000)); } catch (e) { if (TourScope.ended(e)) return; throw e; }
            const t = MonsterModelVault.templates[theme];
            if (!t) continue;
            const holder = new THREE.Group();
            try {
              const drawn = RenderFX.withSceneObject(t, holder, () => {
                this._frame(holder, -0.6);
                return this._draw(holder, 160, 120, !ok);
              });
              if (!drawn) continue;
              this._thumbs[key] = this._r.domElement.toDataURL('image/png');
            } catch (e) { continue; }
          }
          if (!document.body.contains(slot)) return;   // the passport was closed or redrawn
          slot.style.backgroundImage = `url(${this._thumbs[key]})`;
          slot.classList.add('pic');
        }
        // drop models that were loaded only for the album
        const need = new Set(before);
        if (world.boss && world.boss.spec && world.boss.spec.cityTheme) need.add(world.boss.spec.cityTheme);
        MonsterModelVault.keepOnly(Array.from(need));
      },
      // The detail view: the model turns slowly and can be dragged round.
      async _spin(cv, c, ok) {
        const theme = this._theme(c);
        if (!cv || !theme || !this._renderer()) return;
        // The album page lives as long as it is open: closed or redrawn while the model loaded ends it.
        const task = TourScope.task('page', () => this._r && document.body.contains(cv));
        try { await task.until(MonsterModelVault.ensure(theme, 8000)); } catch (e) { if (TourScope.ended(e)) return; throw e; }
        const t = MonsterModelVault.templates[theme];
        if (!t) return;
        const holder = new THREE.Group();
        const ctx = cv.getContext('2d');
        let yaw = -0.6, drag = null, vel = 0.25;
        const down = (e) => { drag = e.clientX; vel = 0; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); };
        const move = (e) => { if (drag == null) return; const dx = e.clientX - drag; drag = e.clientX; yaw += dx * 0.012; vel = dx * 0.6; };
        const up = () => { drag = null; };
        cv.addEventListener('pointerdown', Gate.onInput(down)); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
        let last = performance.now();
        const loop = (now) => {
          if (!document.body.contains(cv) || !this._r) return;
          const dt = Math.min(0.05, (now - last) / 1000); last = now;
          if (drag == null) { vel += (0.25 - vel) * followK(2, dt); yaw += vel * dt; }
          const w = Math.max(80, cv.clientWidth | 0), h = Math.max(80, cv.clientHeight | 0);
          if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
          const drawn = RenderFX.withSceneObject(t, holder, () => {
            this._frame(holder, yaw);
            return this._draw(holder, w, h, !ok);
          });
          if (drawn) {
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(this._r.domElement, 0, 0, w, h);
          }
          this._raf = requestAnimationFrame(loop);
        };
        this._raf = requestAnimationFrame(loop);
      },
      _stopSpin() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = 0; }
    };
