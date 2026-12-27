    // =====================================================================================
    // TOUR STORY: keeps the story moving between the illustrated scenes.
    //  - Every conquered city gives back one Core shard (the lobby counter is the shard count).
    //  - After each new shard Echo radios a line on the globe; the Titan breaks in twice to
    //    hint that something is watching, without saying where or what (the final is a twist). Counts that open a bonus stage are skipped
    //    because that stage's own story scene plays instead.
    //  - A line waits in a saved queue until it has been shown: on the globe, or over the flight
    //    when the game flies straight on to the next city (it used to play on the globe only, and
    //    one waiting line replaced another, so automatic flights lost the Titan's lines).
    // =====================================================================================
    const TourStory = {
      LINES: {
        1: ['echo', 'First shard recovered! The Core reacted the moment you touched it.', '첫 번째 조각 회수! 조각에 손이 닿자마자 코어가 반응했어요.'],
        2: ['echo', 'Two shards. Every monster you stop gives a city its landmark back.', '조각 두 개. 몬스터를 멈출 때마다 도시의 상징물이 제자리로 돌아와요.'],
        4: ['echo', 'The shards grow colder the more of them we hold. Keep moving.', '조각이 모일수록 점점 차가워져요. 멈추지 말아요.'],
        5: ['titan', '...Little racer. Gather my shards if you like. They will lead you to me.', '...작은 레이서여. 내 조각을 모아 보아라. 결국 그 조각이 너를 내게 데려올 것이다.'],
        6: ['echo', "I couldn't trace that voice. Whatever it is, it knows about you now.", "그 목소리, 어디서 온 건지 추적이 안 돼요. 그게 뭐든 이제 당신을 알아요."],
        8: ['echo', "Eight shards. They hum louder every time we add one.", "조각 여덟 개. 하나 모을 때마다 울림이 커져요."],
        9: ['titan', 'You are fast. I have seen enough. Soon I will come to see you myself.', '빠르구나. 충분히 지켜보았다. 곧 내가 직접 너를 보러 가겠다.'],
        10: ['echo', 'Racer, it is moving. Stay sharp out there.', '레이서, 그게 움직이기 시작했어요. 정신 바짝 차려요.'],
        12: ['echo', "You got away from that thing. Let's finish this before it comes back.", "그것에게서 빠져나왔어요. 다시 오기 전에 끝내요."],
        13: ['echo', 'Two left. The Core is almost whole again.', '두 개 남았어요. 코어가 거의 다 모였어요.'],
        14: ['titan', "One shard left. Then you will see what you have been gathering them for.", "하나 남았구나. 그러면 알게 될 것이다. 네가 무엇을 위해 조각을 모았는지."],
        15: ['echo', "All fifteen! The Core is whole... wait. Something is pulling the shards south. Hold on!", "열다섯 개 전부! 코어가 다... 잠깐, 뭔가 조각을 끌어당기고 있어요. 꽉 잡아요!"]
      },

      // A regular city was conquered for the first time.
      KEY: 'globerun_tourstory_v1', queue: null, _changes: new Map(),
      // The queue is shared by tabs, but belongs only to the current tour.
      _sameTour(tour = currentTourId()) {
        return tour === currentTourId() && CloudSave._localNewGame() <= tour;
      },
      _load() {
        if (!this._sameTour()) return false;
        // Re-read on every operation: another tab can append or consume a line
        // before its storage event reaches us.
        // Keep the in-memory queue if storage cannot be read, but never reuse
        // an old snapshot after a successful read of malformed saved JSON.
        const stored = SaveStore.local(this.KEY);
        this.queue = SaveStore.join(this.KEY, stored === undefined ? this.queue : stored);
        // A radio line is an ordered, consumable value, not a union save.
        // Retry only the unconfirmed additions/removals, not the last whole
        // queue (which could resurrect a consumed line or erase a sibling).
        for (const [n, add] of this._changes) {
          if (!add) this.queue = this.queue.filter(x => x !== n);
          else if (!this.queue.includes(n)) {
            // Shard counts are in story order; an older failed append still
            // goes before a later successfully stored shard.
            const i = this.queue.findIndex(x => x > n);
            this.queue.splice(i < 0 ? this.queue.length : i, 0, n);
          }
        }
        // A failed read is not an empty queue and is not safe to overwrite.
        if (stored !== undefined && this._changes.size && SaveStore.write(this.KEY, this.queue)) this._changes.clear();
        return true;
      },
      // Join for the radio queue: the stored line IDs in order, once each. A bad entry at the head
      // must not block the valid lines behind it; numeric-string IDs from older saves are read as numbers.
      _join(...queues) {
        const out = [];
        for (const q of queues) {
          if (!Array.isArray(q)) continue;
          for (const raw of q) {
            const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
            if (Number.isInteger(n) && Object.prototype.hasOwnProperty.call(this.LINES, n) && !out.includes(n)) out.push(n);
          }
        }
        return out;
      },
      _change(n, add) {
        this._changes.set(n, add);
        this._load();
      },
      flushPending() {
        return !this._changes.size || (this._load() && !this._changes.size);
      },
      reset() {
        TourScope.cancel(this._pending); this._pending = null;
        TourScope.cancel(this._typer); this._typer = null;
        TourScope.cancel(this._hide);
        const el = document.getElementById('radioLine'); if (el) el.classList.remove('on');
        this._changes.clear();
        this.queue = [];
        if (this._sameTour()) SaveStore.write(this.KEY, this.queue);
      },
      onShard(count) {
        if (this._load() && this.LINES[count] && !this.queue.includes(count)) this._change(count, true);
      },
      _next() { return this._load() && this.queue.length ? this.queue[0] : 0; },
      // Show the oldest waiting line; it leaves the queue once it is on screen.
      _play(n) {
        if (!this._load() || !this.queue.includes(n)) return;
        const L = this.LINES[n];
        this._change(n, false);
        if (!L) return;
        this.radio(L[0], app.lang === 'en' ? L[1] : L[2]);
        HQVoice.say('tour_' + n, { prio: 2, cd: 0, maxDelay: 4000, noSub: true, scope: 'tour' });
      },

      // Globe, flight and dive triggers can overlap. Keep one pending delivery,
      // and never let a callback from the previous tour consume this tour's queue.
      _schedule(delay, canPlay) {
        if (!this._next()) return false;
        TourScope.cancel(this._pending);
        const tour = currentTourId();
        this._pending = TourScope.later(() => {
          this._pending = null;
          if (!this._sameTour(tour) || !canPlay() || (typeof Story !== 'undefined' && Story.active)) return;
          const n = this._next(); if (n) this._play(n);
        }, delay);
        return true;
      },
      // Back on the globe.
      onGlobe() {
        if (app.mode === 'globe') this._schedule(900, () => app.mode === 'globe');
      },
      // The plane has taken off for the next city. Returns true when a line will play.
      onFlight() { return this.playNext(); },
      // A waiting line plays now if the screen is calm: the flight, the dive into the next city
      // or its mount pick (the continue button skips both the flight and the globe), never over a
      // story scene. Returns true when a line will play.
      playNext() {
        return this._schedule(700, () => ['flightTransit', 'globe', 'diving', 'mountPick'].includes(app.mode));
      },

      radio(who, text) {
        let el = document.getElementById('radioLine');
        if (!el) { el = document.createElement('div'); el.id = 'radioLine'; document.body.appendChild(el); el.addEventListener('pointerdown', Gate.onInput(() => el.classList.remove('on'))); }
        const en = app.lang === 'en';
        const titan = who === 'titan';
        el.className = titan ? 'rl-titan' : 'rl-echo';
        el.innerHTML = `<div class="rl-ava">${titan ? '🧊' : '📡'}</div><div class="rl-body"><div class="rl-who">${titan ? (en ? '??? (intercepted)' : '??? (혼선)') : (en ? 'ECHO' : '에코')}</div><div class="rl-text"></div></div>`;
        void el.offsetWidth; el.classList.add('on');
        const t = el.querySelector('.rl-text');
        let i = 0;
        TourScope.cancel(this._typer);
        this._typer = TourScope.every(() => { i++; t.textContent = text.slice(0, i); if (i >= text.length) TourScope.cancel(this._typer); }, titan ? 55 : 32, 'tour');
        if (typeof SfxBank !== 'undefined') SfxBank.play(titan ? 'lowboom_1' : 'forcefield_0', { gain: titan ? 0.35 : 0.15, rate: titan ? 0.55 : 2.4 });
        TourScope.cancel(this._hide);
        this._hide = TourScope.later(() => el.classList.remove('on'), 4200 + text.length * (titan ? 60 : 40), 'tour');
      }
    };
    SaveStore.bind(TourStory.KEY, (...q) => TourStory._join(...q));
