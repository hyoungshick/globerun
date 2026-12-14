    // =========================================================================
    // 8W. DAILY CHALLENGE
    //     One challenge a day, the same all day: a city the player has already conquered, a set
    //     mount and one rule that changes how the chase plays. The first win of the day pays one
    //     bonus star (stars buy parts in the garage), and every third day in a row pays one more.
    //     It gives a reason to come back tomorrow and something to play after the ending.
    //     Bonus stars and the day streak are kept through "new game" and travel with the cloud save.
    //     The tour itself (conquered cities, next city, story) is never changed by a daily run.
    // =========================================================================
    const DailyChallenge = {
      KEY: 'globerun_daily_v1',
      state: { lastWin: '', streak: 0, best: 0, bonus: 0, wins: 0 },
      active: false, cur: null, _prevCity: null, _prevMount: null, justWon: null,

      // Rules: each one changes a single thing so it can be explained in one line.
      RULES: {
        time:  { icon: '⏱️', ko: '시간 압박', en: 'Time pressure', subKo: '제한 시간 6초 감소', subEn: '6 seconds less on the clock' },
        rage:  { icon: '😡', ko: '분노한 몬스터', en: 'Furious monster', subKo: '몬스터 체력 +20%, 더 빠르게 도주', subEn: 'Monster has +20% health and runs faster' },
        rush:  { icon: '🚗', ko: '출퇴근 시간', en: 'Rush hour', subKo: '도로 위 차량 40% 증가', subEn: '40% more traffic on the roads' },
        glass: { icon: '💔', ko: '유리 차체', en: 'Glass body', subKo: '하트 1개 적게 시작', subEn: 'Start with one heart less' }
      },
      MOUNT_IDS: ['car', 'bike', 'horse', 'hippo', 'dino'],

      load() {
        try { const v = JSON.parse(localStorage.getItem(this.KEY) || 'null'); if (v) Object.assign(this.state, v); } catch (e) {}
      },
      save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch (e) {}
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      // Cloud merge: the copy with more wins is the newer one; bonus stars never go down.
      merge(o) {
        if (!o) return;
        const s = this.state;
        if ((o.wins || 0) > (s.wins || 0)) { s.lastWin = o.lastWin || s.lastWin; s.streak = o.streak || 0; s.wins = o.wins; }
        s.bonus = Math.max(s.bonus || 0, o.bonus || 0);
        s.best = Math.max(s.best || 0, o.best || 0);
        try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) {}
        this.syncButton();
      },

      // ---- the day ---------------------------------------------------------------------------
      _dayNum(d) { const t = d || new Date(); return Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 86400000); },
      _dayKey(n) { const t = new Date(n * 86400000); return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0'); },
      today() { return this._dayKey(this._dayNum()); },
      // Deterministic number in [0, 1) for a day and a slot (city, mount, rule), well mixed so
      // neighbouring days do not give similar picks.
      _rand(day, slot) {
        let h = (Math.imul(day, 0x9E3779B1) ^ Math.imul(slot + 1, 0x85EBCA6B)) >>> 0;
        h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
      },
      // Cities the player has conquered at least once (best times are kept through "new game").
      eligible() {
        const rec = Object.keys(app.records || {});
        return GLOBE_CITIES.filter((c) => !c.isBonus && !c.isFinal && !c.isTutorial && (app.clearedRegions[c.id] || rec.some((k) => k.indexOf(c.id + '__') === 0)));
      },
      unlocked() { return this.eligible().length >= 2; },
      _pick(dayNum, pool) {
        const rules = Object.keys(this.RULES);
        return { city: pool[Math.floor(this._rand(dayNum, 0) * pool.length)], mount: this.MOUNT_IDS[Math.floor(this._rand(dayNum, 1) * this.MOUNT_IDS.length)], rule: rules[Math.floor(this._rand(dayNum, 2) * rules.length)] };
      },
      // Today's challenge. Never the same city or the same rule two days running.
      pick() {
        const pool = this.eligible();
        if (pool.length < 2) return null;
        const n = this._dayNum(), t = this._pick(n, pool), y = this._pick(n - 1, pool);
        if (t.city === y.city) t.city = pool[(pool.indexOf(t.city) + 1) % pool.length];
        if (t.rule === y.rule) { const rules = Object.keys(this.RULES); t.rule = rules[(rules.indexOf(t.rule) + 1) % rules.length]; }
        return t;
      },
      doneToday() { return this.state.lastWin === this.today(); },
      // The streak as it stands today: still alive if the last win was today or yesterday.
      liveStreak() {
        const n = this._dayNum(), lw = this.state.lastWin;
        return (lw === this._dayKey(n) || lw === this._dayKey(n - 1)) ? (this.state.streak || 0) : 0;
      },

      // ---- what the rule changes -------------------------------------------------------------
      rule() { return this.active && this.cur ? this.cur.rule : null; },
      tune(d) {
        const r = this.rule();
        if (r === 'rage') return Object.assign({}, d, { bossHpMult: d.bossHpMult * 1.2, bossSpeedMult: d.bossSpeedMult * 1.05, bossMoveCd: d.bossMoveCd * 0.85 });
        if (r === 'rush') return Object.assign({}, d, { trafficUrban: Math.round(d.trafficUrban * 1.4), trafficRural: Math.round(d.trafficRural * 1.4) });
        return d;
      },
      hearts(n) { return this.rule() === 'glass' ? Math.max(2, n - 1) : n; },
      seconds(s) { return this.rule() === 'time' ? Math.max(30, s - 6) : s; },

      // ---- run -------------------------------------------------------------------------------
      async start() {
        const c = this.pick();
        if (!c || app.mode !== 'globe') return;
        this.close();
        this._prevCity = app.activeCity; this._prevMount = app.mountId;
        this.cur = c; this.active = true; this.justWon = null;
        app.activeCity = c.city;
        pickMount(c.mount, false);
        await launchDiveIntoCity();
      },
      // Called when the monster goes down. Pays the reward once a day.
      onWin() {
        if (!this.active) return null;
        const s = this.state, n = this._dayNum(), today = this._dayKey(n);
        if (s.lastWin === today) { this.justWon = { stars: 0, streak: s.streak, again: true }; return this.justWon; }
        s.streak = (s.lastWin === this._dayKey(n - 1)) ? (s.streak || 0) + 1 : 1;
        s.best = Math.max(s.best || 0, s.streak);
        s.lastWin = today; s.wins = (s.wins || 0) + 1;
        const stars = 1 + (s.streak % 3 === 0 ? 1 : 0);
        s.bonus = (s.bonus || 0) + stars;
        this.save();
        this.justWon = { stars, streak: s.streak, again: false };
        return this.justWon;
      },
      // One line for the result card.
      resultLine() {
        const w = this.justWon, en = app.lang === 'en';
        if (!w) return '';
        if (w.again) return en ? '📅 Daily challenge: already cleared today' : '📅 오늘의 도전: 오늘은 이미 완료했어요';
        return en ? `📅 Daily challenge cleared! ⭐ +${w.stars} · ${w.streak} day${w.streak > 1 ? 's' : ''} in a row`
                  : `📅 오늘의 도전 성공! ⭐ +${w.stars} · 연속 ${w.streak}일`;
      },
      // Back on the globe: the lobby shows the tour again, with the mount the player had before.
      exit() {
        if (!this.active) return;
        this.active = false;
        if (this._prevCity) app.activeCity = this._prevCity;
        if (this._prevMount) pickMount(this._prevMount, false);
        this._prevCity = this._prevMount = null;
        this.syncButton();
        if (typeof StarShop !== 'undefined') StarShop.syncButton();
      },

      // ---- lobby button and card -------------------------------------------------------------
      syncButton() {
        const b = document.getElementById('dailyBtn');
        if (!b) return;
        const on = this.unlocked(), done = this.doneToday(), en = app.lang === 'en';
        b.classList.toggle('hidden', !on);
        b.classList.toggle('daily-new', on && !done);
        b.classList.toggle('daily-done', on && done);
        const sub = b.querySelector('[data-daily-sub]');
        if (sub) sub.textContent = done ? (en ? '✔ DONE' : '✔ 완료') : '⭐ +1';
        const lbl = b.querySelector('[data-daily-label]');
        if (lbl) lbl.textContent = en ? 'DAILY' : '오늘의 도전';
      },
      _untilMidnight() {
        const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const m = Math.max(1, Math.round((next - now) / 60000));
        return { h: Math.floor(m / 60), m: m % 60 };
      },
      open() {
        const c = this.pick(), m = document.getElementById('dailyModal');
        if (!c || !m) return;
        SoundStudio.unlock(); SoundStudio.playUiTick();
        const en = app.lang === 'en', R = this.RULES[c.rule], done = this.doneToday(), st = this.liveStreak();
        const q = (s) => m.querySelector(s);
        q('[data-dc-title]').textContent = en ? '📅 Daily challenge' : '📅 오늘의 도전';
        q('[data-dc-streak]').textContent = st > 0 ? (en ? `🔥 ${st} day${st > 1 ? 's' : ''} in a row` : `🔥 연속 ${st}일`) : '';
        q('[data-dc-city]').textContent = `${c.city.flag || '🌏'} ${getCityDisplayName(c.city)}`;
        q('[data-dc-boss]').textContent = c.city.boss ? `${c.city.boss.emoji || '👾'} ${getBossDisplayName(c.city.boss)}` : '';
        q('[data-dc-mount]').textContent = `${MOUNTS[c.mount].emoji} ${en ? MOUNT_NAMES_EN[c.mount] : MOUNTS[c.mount].name}`;
        q('[data-dc-mount-cap]').textContent = en ? "Today's ride" : '오늘의 탈것';
        q('[data-dc-rule]').textContent = `${R.icon} ${en ? R.en : R.ko}`;
        q('[data-dc-rule-sub]').textContent = en ? R.subEn : R.subKo;
        // Next streak bonus: every third day in a row.
        const nextDay = (done ? st : st + 1), toBonus = (3 - (nextDay % 3)) % 3;
        const rw = q('[data-dc-reward]');
        if (done) {
          const t = this._untilMidnight();
          rw.textContent = en ? `Cleared today. Next challenge in ${t.h}h ${t.m}m.` : `오늘은 완료했어요. 다음 도전까지 ${t.h}시간 ${t.m}분`;
        } else {
          const bonus = (nextDay % 3 === 0);
          rw.textContent = en
            ? `Reward: ⭐ +${bonus ? 2 : 1}${bonus ? ' (3-day streak bonus)' : (toBonus ? ` · streak bonus in ${toBonus} more day${toBonus > 1 ? 's' : ''}` : '')}`
            : `보상: ⭐ +${bonus ? 2 : 1}${bonus ? ' (연속 3일 보너스 포함)' : (toBonus ? ` · ${toBonus}일 더 이어 가면 보너스 ⭐` : '')}`;
        }
        const go = q('#dailyGoBtn');
        go.textContent = done ? (en ? 'PLAY AGAIN ▶' : '다시 하기 ▶') : (en ? 'GO ▶' : '도전 ▶');
        q('#dailyCloseBtn').textContent = en ? 'Close' : '닫기';
        m.classList.remove('hidden');
      },
      close() { const m = document.getElementById('dailyModal'); if (m) m.classList.add('hidden'); },
      bind() {
        const b = document.getElementById('dailyBtn'), m = document.getElementById('dailyModal');
        if (!b || !m) return;
        b.addEventListener('click', () => this.open());
        m.addEventListener('click', (e) => { if (e.target.id === 'dailyModal') this.close(); });
        m.querySelector('#dailyCloseBtn').addEventListener('click', () => { SoundStudio.playUiTick(); this.close(); });
        m.querySelector('#dailyGoBtn').addEventListener('click', () => this.start());
        this.syncButton();
      }
    };
    DailyChallenge.load();

