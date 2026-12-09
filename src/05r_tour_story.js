    // =====================================================================================
    // TOUR STORY: keeps the story moving between the illustrated scenes.
    //  - A mission card right after the opening: what the game is about, in one look.
    //  - Every conquered city gives back one Core shard (the lobby counter is the shard count).
    //  - After each new shard Echo radios a line on the globe; the Titan breaks in twice to
    //    foreshadow the escape and the final duel. Counts that open a bonus stage are skipped
    //    because that stage's own story scene plays instead.
    // =====================================================================================
    const TourStory = {
      LINES: {
        1: ['echo', 'First shard recovered! The Core reacted the moment you touched it.', '첫 번째 조각 회수! 조각에 손이 닿자마자 코어가 반응했어요.'],
        2: ['echo', 'Two shards. Every monster you stop gives a city its landmark back.', '조각 두 개. 괴물을 멈출 때마다 도시의 상징물이 제자리로 돌아와요.'],
        4: ['echo', 'The shards grow colder the more of them we hold. Keep moving.', '조각이 모일수록 점점 차가워져요. 멈추지 말아요.'],
        5: ['titan', '...Little racer. Gather my shards if you like. They will lead you to me.', '...작은 레이서여. 내 조각을 모아 보아라. 결국 그 조각이 너를 내게 데려올 것이다.'],
        6: ['echo', 'That voice came from Antarctica. Whatever it is, it knows about you now.', '방금 그 목소리, 남극에서 왔어요. 그게 뭐든 이제 당신을 알아요.'],
        8: ['echo', 'Eight shards. The signal from the south is getting stronger.', '조각 여덟 개. 남쪽에서 오는 신호가 점점 강해지고 있어요.'],
        9: ['titan', 'You are fast. I have seen enough. Soon I will come to see you myself.', '빠르구나. 충분히 지켜보았다. 곧 내가 직접 너를 보러 가겠다.'],
        10: ['echo', 'Racer, it is moving. Stay sharp out there.', '레이서, 그게 움직이기 시작했어요. 정신 바짝 차려요.'],
        12: ['echo', 'You outran the Titan itself. Three more shards and we can face it.', '타이탄에게서 살아 돌아왔어요. 조각 세 개만 더 모으면 맞설 수 있어요.'],
        13: ['echo', 'Two left. The Core is almost whole again.', '두 개 남았어요. 코어가 거의 다 모였어요.'],
        14: ['titan', 'One shard left. Come to the ice, racer. I will be waiting.', '조각 하나 남았구나. 얼음으로 오라, 레이서여. 기다리고 있겠다.'],
        15: ['echo', 'All fifteen! The Core is whole. Next stop: Antarctica.', '열다섯 개 전부! 코어가 다 모였어요. 다음 목적지는 남극이에요.']
      },

      // After the opening: the goal in one card.
      mission(done) {
        const en = app.lang === 'en';
        let el = document.getElementById('missionCard');
        if (!el) { el = document.createElement('div'); el.id = 'missionCard'; document.body.appendChild(el); }
        el.innerHTML = `
          <div class="mc-box">
            <div class="mc-kicker">${en ? 'MISSION' : '임무'}</div>
            <div class="mc-row"><span class="mc-ico">🌍</span><span>${en ? 'A landmark monster is wrecking each of 15 cities' : '15개 도시마다 상징물 괴물이 날뛰고 있어요'}</span></div>
            <div class="mc-row"><span class="mc-ico">💥</span><span>${en ? 'Chase it and ram it down before the clock runs out' : '제한 시간 안에 쫓아가 들이받아 쓰러뜨려요'}</span></div>
            <div class="mc-row"><span class="mc-ico">💠</span><span>${en ? 'Each monster drops a Core shard: collect all 15' : '쓰러뜨리면 코어 조각 하나, 15개를 모아요'}</span></div>
            <div class="mc-row"><span class="mc-ico">🧊</span><span>${en ? 'Then face the Cryo Titan in Antarctica' : '마지막엔 남극에서 크라이오 타이탄과 결투'}</span></div>
            <div class="mc-go">${en ? 'TAP TO START ▶' : '터치해서 출격 ▶'}</div>
          </div>`;
        el.classList.remove('hidden'); el.classList.add('on');
        HQVoice.say('mission', { prio: 2, cd: 0, maxDelay: 4000, noSub: true });
        let fired = false;
        const go = () => {
          if (fired) return; fired = true;
          el.classList.remove('on');
          setTimeout(() => el.classList.add('hidden'), 400);
          window.removeEventListener('keydown', go);
          if (done) done();
        };
        setTimeout(() => { el.addEventListener('pointerdown', go, { once: true }); window.addEventListener('keydown', go); }, 700);
        setTimeout(go, 12000);
      },

      // A regular city was conquered for the first time.
      onShard(count) { this.pending = count; },

      // Back on the globe: play the line for the newest shard, if there is one.
      onGlobe() {
        const n = this.pending; this.pending = 0;
        if (!n || app.mode !== 'globe') return;
        const L = this.LINES[n];
        if (!L) return;
        setTimeout(() => {
          if (app.mode !== 'globe') return;
          this.radio(L[0], app.lang === 'en' ? L[1] : L[2]);
          HQVoice.say('tour_' + n, { prio: 2, cd: 0, maxDelay: 4000, noSub: true });
        }, 900);
      },

      radio(who, text) {
        let el = document.getElementById('radioLine');
        if (!el) { el = document.createElement('div'); el.id = 'radioLine'; document.body.appendChild(el); el.addEventListener('pointerdown', () => el.classList.remove('on')); }
        const en = app.lang === 'en';
        const titan = who === 'titan';
        el.className = titan ? 'rl-titan' : 'rl-echo';
        el.innerHTML = `<div class="rl-ava">${titan ? '🧊' : '📡'}</div><div class="rl-body"><div class="rl-who">${titan ? (en ? '??? (intercepted)' : '??? (혼선)') : (en ? 'ECHO' : '에코')}</div><div class="rl-text"></div></div>`;
        void el.offsetWidth; el.classList.add('on');
        const t = el.querySelector('.rl-text');
        let i = 0;
        clearInterval(this._typer);
        this._typer = setInterval(() => { i++; t.textContent = text.slice(0, i); if (i >= text.length) clearInterval(this._typer); }, titan ? 55 : 32);
        if (typeof SfxBank !== 'undefined') SfxBank.play(titan ? 'lowboom_1' : 'forcefield_0', { gain: titan ? 0.35 : 0.15, rate: titan ? 0.55 : 2.4 });
        clearTimeout(this._hide);
        this._hide = setTimeout(() => el.classList.remove('on'), 4200 + text.length * (titan ? 60 : 40));
      }
    };
