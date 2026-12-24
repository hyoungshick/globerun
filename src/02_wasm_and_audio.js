    // =========================================================================
    // 1. NATIVE WEBASSEMBLY KERNEL + BLISTERING ARCADE TORQUE ACCELERATION
    // =========================================================================
    const WASM_KERNEL_B64 = "AGFzbQEAAAABEgJgBHx8fHwBfGAFfHx8fHwBfAMEAwABAAclAwhkaXN0U3EyRAAACmNhdG11bGxSb20AAQlzdGVwU3BlZWQAAgq2AQMZAQJ8IAAgAqEiBCAEoiABIAOhIgUgBaKgC38BAnwgBCAEoiIFIASiIQZEAAAAAAAAAEAgAaIgAiAAoSAEoqBEAAAAAAAAAEAgAKJEAAAAAAAAFEAgAaKhRAAAAAAAABBAIAKioCADoSAFoqBEAAAAAAAACEAgAaIgAKFEAAAAAAAACEAgAqKhIAOgIAaioEQAAAAAAADgP6ILGgAgACABIAChRAAAAAAAAPA/IAIgA6KkoqAL";

    let wasmMath = {
      distSq2D: (x1, z1, x2, z2) => (x1 - x2) * (x1 - x2) + (z1 - z2) * (z1 - z2),
      catmullRom: (p0, p1, p2, p3, t) => {
        const t2 = t * t, t3 = t2 * t;
        return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      },
      stepSpeed: (cur, target, accel, dt) => cur + (target - cur) * Math.min(1.0, accel * dt)
    };

    // Smoothing that does not depend on the frame rate. Written as
    //   x += (target - x) * followK(rate, dt)
    // it moves the same share of the way per second at 20, 30, 60 or 120 frames a second. At
    // 60 fps it equals the old "dt times rate" step, so every rate tuned at 60 fps keeps its
    // feel there; slower phones no longer get stiffer cameras and steering. A rate of 60 or
    // more snaps straight to the target.
    function followK(rate, dt) {
      if (!(dt > 0) || !(rate > 0)) return 0;
      const k = rate / 60;
      return k >= 1 ? 1 : 1 - Math.pow(1 - k, dt * 60);
    }
    // One speed step towards a target (car acceleration and braking), frame-rate independent.
    const stepToward = (cur, target, rate, dt) => cur + (target - cur) * followK(rate, dt);

    async function initWasmKernel() {
      try {
        const bin = atob(WASM_KERNEL_B64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const { instance } = await WebAssembly.instantiate(bytes);
        if (instance && instance.exports && instance.exports.stepSpeed) {
          wasmMath = instance.exports;
        }
      } catch (e) {}
    }

    // Progressive Multi-Gear Torque Curve:
    // Starts gently & controllably from 0 km/h, then builds exhilarating top-end rush as throttle is held,
    // and explodes to lightspeed during Cosmic Hyper-Warp (`isHyperWarp`)!
    // Normal top speed as a share of a mount's maxKmh (dash and super dash keep their own top speeds).
    const CRUISE_SPEED_MULT = 0.9;
    // City Drive is a sightseeing ride: every top speed (dashes too) is this share of the race's.
    const DRIVE_SPEED_MULT = 0.6;

    function stepVehicleSpeedSmooth(curSpeed, targetSpeed, baseAccel, isBraking, isDashing, isSuperDash, dt, rollingRes, throttleHoldSec, surfAccelMult, isHyperWarp) {
      const sMult = surfAccelMult || 1.0;
      if (isHyperWarp) return stepToward(curSpeed, targetSpeed, baseAccel * 4.40, dt);
      if (isBraking) return stepToward(curSpeed, targetSpeed, baseAccel * 1.55 * sMult, dt);
      if (isSuperDash) return stepToward(curSpeed, targetSpeed, baseAccel * 3.10 * Math.max(0.82, sMult), dt);
      if (isDashing) return stepToward(curSpeed, targetSpeed, baseAccel * 2.25 * Math.max(0.80, sMult), dt);
      if (Math.abs(targetSpeed) < 0.05 && Math.abs(curSpeed) > 0.05) {
        const crr = rollingRes || 0.015;
        const dragDecel = (crr * 9.81 * 3.4 + 0.0048 * curSpeed * curSpeed) * dt;
        if (Math.abs(curSpeed) <= dragDecel) return 0;
        return curSpeed - Math.sign(curSpeed) * dragDecel;
      }
      const holdT = Math.max(0, throttleHoldSec || 0);
      const spool = 0.26 + 0.74 * Math.min(1.0, Math.pow(holdT / 2.65, 1.28));
      const speedRatio = Math.min(1.0, Math.abs(curSpeed) / Math.max(8.0, Math.abs(targetSpeed)));
      const gearCurve = 0.32 + 0.68 * Math.sin(speedRatio * Math.PI * 0.5);
      const effAccel = baseAccel * spool * gearCurve * sMult * 0.92;
      const maxLinearDelta = (4.8 + spool * 23.0 * (0.34 + 0.66 * speedRatio)) * (baseAccel / 4.0) * sMult * dt;
      const desired = stepToward(curSpeed, targetSpeed, effAccel, dt);
      const diff = desired - curSpeed;
      if (diff > maxLinearDelta) return curSpeed + maxLinearDelta;
      return desired;
    }

    // =========================================================================
    // 1B. KOREAN / ENGLISH DICTIONARY & SINGLE UPPER-INTERMEDIATE CHALLENGE!
    //     ("게임 레벨 선택은 없어. 중수가 약간 어려워할 레벨로 작성")
    // =========================================================================
    const I18N = {
      ko: {
        brandSub: 'MONSTER CHASE',
        bossRibbon: '몬스터',
        best: '최고 기록',
        play: 'START',
        searchPh: '도시 검색 (서울, 파리...)',
        mounts: { car: '오픈카', bike: '자전거', hippo: '하마', dino: '공룡' },
        options: '옵션',
        resume: '계속하기',
        restart: '재시작',
        exit: '지구본으로',
        armor: '💀 장갑',
        bossDash: '⚡ 몬스터 대시!',
        bossUturn: '↩ 몬스터 유턴!',
        slow: '감속!',
        aqua: '🦛 수중질주!',
        winStamp: '미션 성공!',
        loseTimeStamp: '시간 초과!',
        loseHeartStamp: 'K.O.',
        newBest: '★ 신기록 달성 ★',
        clearTag: '미션 성공!',
        retryTag: '다시 추격하세요!',
        cam3d: '3인칭 시점',
        cam1st: '1인칭 시점',
        soundOn: '사운드 켜짐',
        soundOff: '음소거됨',
        introAct1: '🚨 몬스터 도심 파괴 중!',
        introAct2: '🔥 출격 준비 완료!',
        introMission: '몬스터를 쫓아가 박살내라!',
        cueJump: '점프대! 톡 눌러 점프',
        cueBoost: '⚡ 부스트 패드: 밟으면 가속',
        surfAsphalt: '🛣️ 일반도로',
        surfGravel: '🪨 자갈길 미끄럼',
        surfWater: '🌊 물길 저항',
        surfWarp: '🌌 광속 우주워프!',
        bossWeave: '〰️ 칼치기 회피',
        bossTaunt: '🔥 과열 감속(찬스!)',
        randomLockedPrefix: '다음 도시:',
        nextRandomLabel: '다음 도시:',
        bossTransform: '🤖 몬스터 메카 변신!',
        bossEvade: '💨 긴급 회피기동!'
      },
      en: {
        brandSub: 'MONSTER CHASE',
        bossRibbon: 'MONSTER',
        best: 'BEST',
        play: 'START',
        searchPh: 'Search city...',
        mounts: { car: 'ROADSTER', bike: 'CYCLE', hippo: 'HIPPO', dino: 'RAPTOR' },
        options: 'OPTIONS',
        resume: 'RESUME',
        restart: 'RESTART',
        exit: 'WORLD MAP',
        armor: '💀 ARMOR',
        bossDash: '⚡ MONSTER DASH!',
        bossUturn: '↩ MONSTER U-TURN!',
        slow: 'SLOW!',
        aqua: '🦛 AQUA RUSH!',
        winStamp: 'MISSION COMPLETE',
        loseTimeStamp: 'TIME UP',
        loseHeartStamp: 'K.O.',
        newBest: '★ NEW BEST ★',
        clearTag: 'MISSION COMPLETE!',
        retryTag: 'CHASE AGAIN!',
        cam3d: 'CHASE CAM',
        cam1st: 'DRIVER POV',
        soundOn: 'SOUND ON',
        soundOff: 'MUTED',
        introAct1: '🚨 MONSTER RAMPAGE!',
        introAct2: '🔥 RIDER READY!',
        introMission: 'Chase the monster down and smash it!',
        cueJump: 'Ramp! Tap to jump',
        cueBoost: '⚡ Drive over the boost pad for a speed burst!',
        surfAsphalt: '🛣️ ASPHALT',
        surfGravel: '🪨 LOOSE GRAVEL',
        surfWater: '🌊 WATER FORD',
        surfWarp: '🌌 HYPER-WARP!',
        bossWeave: '〰️ WEAVING',
        bossTaunt: '🔥 OVERHEAT CHANCE!',
        randomLockedPrefix: 'Next:',
        nextRandomLabel: 'Next:',
        bossTransform: '🤖 MECH TRANSFORM!',
        bossEvade: '💨 EVASIVE JUKE!'
      }
    };

    // 8-Round Monte-Carlo Street-Blueprint Verified Upper-Intermediate Challenge!
    // (Novice ~11% | Casual ~35% | Upper-Mid ~60–72% | Expert ~82%, equalized across all 4 mounts!)
    // Simulation-Tuned Accessible & Thrilling v7 Balance (Slightly easier than v6 + Varied Boss Patterns + Tactical KOs!)
    const CHALLENGE_PROFILE = {
      id: 'upper_mid',
      stageSec: 50.0,        // tight: a winning run usually has 5-10 s left
      bossHp: 470,
      speedRatio: 0.93,
      cruiseRatio: 0.93,
      weaveRatio: 0.96,
      nitroRatio: 1.10,
      tauntRatio: 0.72,      // Brief Boss turbo-overheat window — strike before it surges again!
      dashInterval: 4.8,
      dashBoost: 1.10,
      postHitSurge: 1.21,
      escapeSurgeSec: 2.80,
      cleanHitCooldown: 1.60,
      uturnCooldown: 9.2,
      uturnChance: 0.34,
      dodgeStrength: 0.94,
      maxHitDmg: 36,
      baseHitDmg: 14,
      velDmgWeight: 19.0,
      minFullHitKmh: 36.0,
      wallSlamBonus: 32,
      minAttackMass: 1.00,
      counterRatio: 0.62,
      enemyDamageMult: 0.85
    };

    // City BGM profiles (chase cities + training ground) Gemini Lyria BGM Profiles!
    const CITY_BGM_PROFILES = {
      'seoul-gwanghwamun':   { asset: 'lyria_bgm_asia_neon',           rate: 0.99, ko: '광화문 화차 배틀 비트',         en: 'Gwanghwamun Battle Drive',    notes: [440.00, 523.25, 587.33, 659.25, 880.00] },
      'busan-haeundae':      { asset: 'lyria_bgm_coastal_festival', rate: 1.03, ko: '해운대 오션 브리즈 그루브',     en: 'Haeundae Ocean Groove',       notes: [587.33, 739.99, 880.00, 1174.66] },
      'antarctica-final':    { asset: 'lyria_combat_bgm',           rate: 1.06, ko: '남극 최종 결전 테마',          en: 'Antarctic Final Battle',      notes: [329.63, 392.0, 493.88, 659.25] },
      'bonus-escape':        { asset: 'lyria_bgm_americas_rush',    rate: 1.08, ko: '사막 탈출 러시',               en: 'Desert Escape Rush',          notes: [440.0, 523.25, 659.25, 880.0] },
      'training-ground':     { asset: 'lyria_bgm_coastal_festival',           rate: 0.96, ko: '한려수도 거북선 진격 테마',     en: 'Tongyeong Ironclad Pulse',    notes: [392.00, 440.00, 523.25, 587.33, 783.99] },
      'tokyo-minato':        { asset: 'lyria_bgm_asia_neon',        rate: 1.04, ko: '도쿄 네온 메카 하이퍼비트',     en: 'Tokyo Neon Mecha Beat',       notes: [659.25, 698.46, 880.00, 987.77, 1318.5] },
      'paris-eiffel':        { asset: 'lyria_bgm_euro_grand',       rate: 1.00, ko: '파리 에펠 일렉트로 그랑프리',   en: 'Paris Boulevard Electro',     notes: [523.25, 659.25, 783.99, 987.77] },
      'london-westminster':  { asset: 'lyria_bgm_euro_grand',         rate: 1.02, ko: '런던 템스강 클락워크 체이스',   en: 'London Clockwork Chase',      notes: [659.25, 523.25, 587.33, 392.00] },
      'nyc-manhattan':       { asset: 'lyria_bgm_americas_rush',    rate: 1.02, ko: '뉴욕 맨해튼 스카이라인 러시',   en: 'Manhattan Skyline Rush',      notes: [587.33, 698.46, 880.00, 1046.5, 1174.66] },
      'rome-colosseum':      { asset: 'lyria_bgm_euro_grand',         rate: 1.04, ko: '로마 콜로세움 글래디에이터',    en: 'Rome Gladiator Arena',        notes: [440.00, 466.16, 554.37, 659.25, 880.00] },
      'san-francisco-gg':    { asset: 'lyria_bgm_americas_rush',    rate: 0.98, ko: '금문교 베이 브릿지 오버드라이브', en: 'Golden Gate Overdrive',      notes: [493.88, 659.25, 739.99, 987.77] },
      'singapore-marina':    { asset: 'lyria_bgm_asia_neon',        rate: 1.02, ko: '싱가포르 마리나 퓨처 펄스',     en: 'Marina Bay Cyber Pulse',      notes: [554.37, 698.46, 830.61, 1108.73] },
      'dubai-downtown':      { asset: 'lyria_bgm_mideast_oasis',    rate: 1.03, ko: '두바이 미라지 슈퍼카 신스',     en: 'Dubai Mirage Electro',        notes: [440.00, 466.16, 554.37, 659.25, 830.61] },
      'cairo-giza':          { asset: 'lyria_bgm_mideast_oasis',    rate: 0.99, ko: '카이로 사막 피라미드 비트',     en: 'Cairo Desert Pyramid Beat',   notes: [392.00, 415.30, 493.88, 587.33, 783.99] },
      'rio-copacabana':      { asset: 'lyria_bgm_coastal_festival', rate: 1.01, ko: '리우 코파카바나 카니발 리듬',   en: 'Rio Copacabana Rhythm',       notes: [523.25, 659.25, 783.99, 932.33, 1046.5] },
      'shanghai-bund':       { asset: 'lyria_bgm_asia_neon',        rate: 1.03, ko: '상하이 와이탄 네온 드래곤',     en: 'Shanghai Bund Neon Dragon',   notes: [440.0, 523.25, 659.25, 880.0] },
      'cape-town':           { asset: 'lyria_bgm_coastal_festival', rate: 1.00, ko: '케이프타운 테이블마운틴 그루브', en: 'Cape Town Table Mountain Groove', notes: [392.0, 493.88, 587.33, 783.99] },
      'sydney-harbour':      { asset: 'lyria_bgm_coastal_festival', rate: 0.98, ko: '시드니 하버 선샤인 러시',       en: 'Sydney Harbour Rush',         notes: [493.88, 622.25, 739.99, 987.77] }
    };
    const DIFFICULTY_TIERS = { normal: CHALLENGE_PROFILE };

    // =========================================================================
    // 2. 9 WORLD CITIES — BILINGUAL NAMES, 3D LANDMARKS & UNIQUE 3D MONSTERS!
    // =========================================================================
    const GLOBE_CITIES = [
      {
        id: 'seoul-gwanghwamun', flag: '🇰🇷', name: '서울 광화문·종로', nameEn: 'Seoul Gwanghwamun', lat: 37.5728, lon: 126.9767, utcOffsetH: 9,
        heroKind: 'seoul_jongno', waterSide: 'south', waterKind: 'river', floraKind: 'pine_tree',
        groundHex: 0x3b5249, taxiHex: 0xfb923c, busHex: 0x1d4ed8,
        boss: { kind: 'tiger_chariot', cityTheme: 'joseon_hwacha', locomotion: 'wheels', canTransform: false, weaponKind: 'fire_arrow', emoji: '🐯', name: '신기전 백호 화차전차', nameEn: 'Joseon Hwacha Tiger Tank', primaryHex: 0xdc2626, accentHex: 0xfbbf24, baseMps: 29.8, spdPct: 86, armPct: 90 },
        attractions: [
          { kind: 'gwanghwamun_gate', icon: '🏯', name: '광화문', nameEn: 'Gwanghwamun', x: 88, z: -110 },
          { kind: 'yi_sun_sin_plaza', icon: '🗡️', name: '이순신동상', nameEn: 'Admiral Yi', x: -25, z: -28 },
          { kind: 'cheonggye_spring', icon: '🐚', name: '청계천소라탑', nameEn: 'Spring Tower', x: 95, z: 138 },
          { kind: 'bukchon_hanok', icon: '🏮', name: '북촌한옥길', nameEn: 'Bukchon Hanok', x: -175, z: -95 },
          { kind: 'bosingak_pavilion', icon: '🔔', name: '보신각', nameEn: 'Bosingak Bell', x: -155, z: 118 }
        ]
      },
      {
        id: 'busan-haeundae', flag: '🇰🇷', name: '부산 해운대·마린시티', nameEn: 'Busan Haeundae', lat: 35.1586, lon: 129.1605, utcOffsetH: 9,
        heroKind: 'coastal_skyline', waterSide: 'south', waterKind: 'ocean', floraKind: 'palm_tree',
        // Haeundae bay: the sea reaches inland between the southwest road and the road to the bridge,
        // so the hippo can swim straight across what the other rides must drive round.
        bay: { cx: -330, rx: 252, rz: 238 },
        groundHex: 0x2a6f68, taxiHex: 0xfacc15, busHex: 0x0ea5e9,
        boss: { kind: 'shark_buggy', cityTheme: 'busan_shark', locomotion: 'wheels', canTransform: true, weaponKind: 'mine', emoji: '🦈', name: '메가샤크 크라켄 제트카', nameEn: 'Mega-Shark Kraken Jet', primaryHex: 0x0284c7, accentHex: 0xf43f5e, baseMps: 30.8, spdPct: 92, armPct: 86 },
        attractions: [
          { kind: 'lct_triple_towers', icon: '🏙️', name: '엘시티(LCT)', nameEn: 'LCT Towers', x: 125, z: 68 },
          { kind: 'sky_capsule_rail', icon: '🚟', name: '스카이캡슐', nameEn: 'Sky Capsule', x: -130, z: 138 },
          { kind: 'haeundae_sand_fest', icon: '🏖️', name: '해운대비치', nameEn: 'Haeundae Beach', x: 45, z: 146 },
          { kind: 'marine_city_arch', icon: '🌉', name: '광안전망대', nameEn: 'Gwangan Arch', x: -185, z: -45 },
          { kind: 'dongbaek_nurimaru', icon: '🌺', name: '누리마루', nameEn: 'Nurimaru', x: 175, z: -85 }
        ]
      },
      {
        id: 'tokyo-minato', flag: '🇯🇵', name: '도쿄 도쿄타워·오다이바', nameEn: 'Tokyo Minato', lat: 35.6586, lon: 139.7454, utcOffsetH: 9,
        heroKind: 'tokyo_tower', waterSide: 'south', waterKind: 'ocean', floraKind: 'cherry_blossom',
        groundHex: 0x334155, taxiHex: 0x10b981, busHex: 0xf97316,
        boss: { kind: 'bosozoku_gt', cityTheme: 'tokyo_mecha', locomotion: 'wheels', canTransform: true, weaponKind: 'plasma', emoji: '🤖', name: '아키하바라 변신 네온메카', nameEn: 'Tokyo Transform Neon Mech', primaryHex: 0xec4899, accentHex: 0x38bdf8, baseMps: 31.4, spdPct: 95, armPct: 85 },
        attractions: [
          { kind: 'tokyo_tower_3d', icon: '🗼', name: '도쿄타워', nameEn: 'Tokyo Tower', x: 88, z: -75 },
          { kind: 'torii_shrine_avenue', icon: '⛩️', name: '붉은도리이길', nameEn: 'Torii Gates', x: -135, z: -85 },
          { kind: 'shibuya_neon_plaza', icon: '👾', name: '네온아케이드', nameEn: 'Neon Arcade', x: -165, z: 65 },
          { kind: 'ferris_wheel_ride', icon: '🎡', name: '오다이바관람차', nameEn: 'Odaiba Wheel', x: 118, z: 138 },
          { kind: 'rainbow_promenade', icon: '🌉', name: '도쿄만수변덱', nameEn: 'Bay Deck', x: -75, z: 145 }
        ]
      },
      {
        id: 'shanghai-bund', flag: '🇨🇳', name: '상하이 와이탄·황푸강', nameEn: 'Shanghai Bund', lat: 31.2400, lon: 121.4850, utcOffsetH: 8,
        mapRotDeg: 90, horizon: 'skyline',
        heroKind: 'modern', waterSide: 'north', waterKind: 'river', floraKind: 'manicured_avenue',
        groundHex: 0x334155, taxiHex: 0x14b8a6, busHex: 0x2563eb,
        boss: { kind: 'bosozoku_gt', cityTheme: 'shanghai_dragon', locomotion: 'wheels', canTransform: true, weaponKind: 'fire_arrow', emoji: '🐉', name: '와이탄 용춤 드래곤레이서', nameEn: 'Bund Dragon-Dance Racer', primaryHex: 0xdc2626, accentHex: 0xfacc15, baseMps: 31.5, spdPct: 92, armPct: 84 },
        attractions: [
          { kind: 'bund_heritage_row', icon: '🏛️', name: '와이탄 역사건축군', nameEn: 'The Bund Facades', x: 30, z: -230 },
          { kind: 'oriental_pearl_tower', icon: '🗼', name: '동방명주', nameEn: 'Oriental Pearl Tower', x: -60, z: -610 },
          { kind: 'shanghai_tower_twist', icon: '🏙️', name: '상하이타워', nameEn: 'Shanghai Tower', x: 150, z: -660 },
          { kind: 'shibuya_neon_plaza', icon: '🏮', name: '난징로 보행가', nameEn: 'Nanjing Road', x: -40, z: 70 },
          { kind: 'bosingak_pavilion', icon: '🏯', name: '예원', nameEn: 'Yu Garden', x: 170, z: 40 }
        ]
      },
      {
        id: 'paris-eiffel', flag: '🇫🇷', name: '파리 에펠탑·센강', nameEn: 'Paris Eiffel', lat: 48.8584, lon: 2.2945, utcOffsetH: 1,
        heroKind: 'eiffel_tower', waterSide: 'north', waterKind: 'river', floraKind: 'manicured_avenue', hasTram: true,
        groundHex: 0x3f624d, taxiHex: 0xf8fafc, busHex: 0x14b8a6,
        boss: { kind: 'phantom_royale', cityTheme: 'paris_clockwork', locomotion: 'walker_legs', canTransform: true, weaponKind: 'plasma', emoji: '⚙️', name: '에펠 스팀펑크 다족전차', nameEn: 'Eiffel Clockwork Spider-Mech', primaryHex: 0x1e3a8a, accentHex: 0xfde047, baseMps: 30.6, spdPct: 92, armPct: 88 },
        attractions: [
          { kind: 'eiffel_grand', icon: '🗼', name: '에펠탑', nameEn: 'Eiffel Tower', x: 85, z: -68 },
          { kind: 'arc_de_triomphe', icon: '🏛️', name: '개선문', nameEn: 'Arc de Triomphe', x: -140, z: 25 },
          { kind: 'louvre_pyramid', icon: '💎', name: '루브르피라미드', nameEn: 'Louvre Pyramid', x: 145, z: 105 },
          { kind: 'moulin_windmill', icon: '🎪', name: '몽마르트르풍차', nameEn: 'Red Windmill', x: -165, z: -85 },
          { kind: 'seine_bateau_pier', icon: '⛴️', name: '센강선착장', nameEn: 'Seine Pier', x: -85, z: -146 }
        ]
      },
      {
        id: 'london-westminster', flag: '🇬🇧', name: '런던 빅벤·템스강', nameEn: 'London Big Ben', lat: 51.5007, lon: -0.1246, utcOffsetH: 0,
        heroKind: 'big_ben', waterSide: 'south', waterKind: 'river', floraKind: 'manicured_avenue', hasTram: true,
        groundHex: 0x2f5d50, taxiHex: 0x1e293b, busHex: 0xdc2626,
        boss: { kind: 'royal_double_decker', cityTheme: 'london_siege', locomotion: 'wheels', canTransform: false, weaponKind: 'mine', emoji: '🚌', name: '대포 장갑2층버스', nameEn: 'Cannon Siege Double-Decker', primaryHex: 0xdc2626, accentHex: 0xfacc15, baseMps: 29.5, spdPct: 85, armPct: 96 },
        attractions: [
          { kind: 'big_ben_clock', icon: '🕰️', name: '빅벤', nameEn: 'Big Ben', x: 85, z: -68 },
          { kind: 'ferris_wheel_ride', icon: '🎡', name: '런던아이', nameEn: 'London Eye', x: -95, z: 138 },
          { kind: 'tower_bridge_twins', icon: '🌉', name: '타워브리지', nameEn: 'Tower Bridge', x: 135, z: 132 },
          { kind: 'piccadilly_redbooth', icon: '☎️', name: '피카딜리광장', nameEn: 'Piccadilly', x: -165, z: -55 },
          { kind: 'buckingham_fountain', icon: '👑', name: '버킹엄분수', nameEn: 'Royal Fountain', x: 160, z: -95 }
        ]
      },
      {
        id: 'nyc-manhattan', flag: '🇺🇸', name: '뉴욕 로어맨해튼', nameEn: 'NYC Manhattan', lat: 40.7128, lon: -74.0060, utcOffsetH: -5,
        heroKind: 'manhattan', waterSide: 'north', waterKind: 'river', floraKind: 'manicured_avenue',
        groundHex: 0x334155, taxiHex: 0xfacc15, busHex: 0x2563eb,
        boss: { kind: 'monster_cab', cityTheme: 'nyc_bull', locomotion: 'wheels', canTransform: true, weaponKind: 'mine', emoji: '🐂', name: '월스트리트 황소 몬스터캡', nameEn: 'Wall-St Bull Monster Cab', primaryHex: 0xfacc15, accentHex: 0x18181b, baseMps: 30.6, spdPct: 91, armPct: 90 },
        attractions: [
          { kind: 'one_world_spire', icon: '🏙️', name: '원월드타워', nameEn: 'One World', x: 88, z: -68 },
          { kind: 'statue_of_liberty', icon: '🗽', name: '자유의여신상', nameEn: 'Liberty Statue', x: -105, z: -156 },
          { kind: 'times_square_neon', icon: '🎬', name: '타임스스퀘어', nameEn: 'Times Square', x: -155, z: 75 },
          { kind: 'wall_street_bull', icon: '🐂', name: '월스트리트황소', nameEn: 'Charging Bull', x: 145, z: 85 },
          { kind: 'brooklyn_brick_arch', icon: '🌉', name: '브루클린피어', nameEn: 'Brooklyn Pier', x: 125, z: -146 }
        ]
      },
      {
        id: 'rome-colosseum', flag: '🇮🇹', name: '로마 콜로세움', nameEn: 'Rome Colosseum', lat: 41.8902, lon: 12.4922, utcOffsetH: 1,
        heroKind: 'colosseum', waterSide: 'south', waterKind: 'river', floraKind: 'stone_pine', hasTram: true,
        groundHex: 0x5c5346, taxiHex: 0xffffff, busHex: 0x991b1b,
        boss: { kind: 'gladiator_chariot', cityTheme: 'rome_scythe', locomotion: 'wheels', canTransform: false, weaponKind: 'fire_arrow', emoji: '⚔️', name: '콜로세움 회전칼날 전차', nameEn: 'Colosseum Scythe Chariot', primaryHex: 0xb91c1c, accentHex: 0xfbbf24, baseMps: 30.2, spdPct: 88, armPct: 90 },
        attractions: [
          { kind: 'colosseum_arena', icon: '🏛️', name: '콜로세움', nameEn: 'Colosseum', x: 88, z: -68 },
          { kind: 'trevi_fountain', icon: '⛲', name: '트레비분수', nameEn: 'Trevi Fountain', x: -135, z: -55 },
          { kind: 'pantheon_temple', icon: '🏺', name: '판테온', nameEn: 'Pantheon', x: -155, z: 95 },
          { kind: 'roman_triumph_arch', icon: '🏺', name: '고대개선문', nameEn: 'Roman Arch', x: 145, z: 75 },
          { kind: 'castel_sant_angelo', icon: '🏰', name: '산탄젤로성', nameEn: 'Sant’Angelo', x: 95, z: 140 }
        ]
      },
      {
        id: 'san-francisco-gg', flag: '🇺🇸', name: '샌프란시스코·금문교', nameEn: 'San Francisco Golden Gate', lat: 37.8197, lon: -122.4786, utcOffsetH: -8,
        heroKind: 'golden_gate', regionType: 'city_bridge', waterSide: 'north', waterKind: 'ocean', floraKind: 'palm_tree', hasTram: true,
        groundHex: 0x2d5a4c, taxiHex: 0xfacc15, busHex: 0xdc2626,
        boss: { kind: 'monster_cab', cityTheme: 'sf_crawler', locomotion: 'hybrid_legs', canTransform: true, weaponKind: 'mine', emoji: '🦀', name: '금문교 크롤러 머슬메카', nameEn: 'Golden Gate Crawler Mech', primaryHex: 0xea580c, accentHex: 0xfef08a, baseMps: 30.2, spdPct: 89, armPct: 89 },
        attractions: [
          { kind: 'golden_gate_tower_monument', icon: '🌉', name: '금문교주탑', nameEn: 'Golden Gate', x: 18, z: -165 },
          { kind: 'national_assembly', icon: '🏛️', name: '팰리스오브파인아트', nameEn: 'Palace Dome', x: -135, z: -68 },
          { kind: 'tower_63', icon: '🗼', name: '트랜스아메리카', nameEn: 'Pyramid Spire', x: 118, z: 78 },
          { kind: 'hansando_lighthouse', icon: '🏝️', name: '알카트라즈섬', nameEn: 'Alcatraz', x: -125, z: -178 },
          { kind: 'cable_car_ride', icon: '🚋', name: '롬바드언덕길', nameEn: 'Lombard Hill', x: -148, z: 92 }
        ]
      },
      {
        id: 'singapore-marina', flag: '🇸🇬', name: '싱가포르·마리나베이', nameEn: 'Singapore Marina Bay', lat: 1.2841, lon: 103.8598, utcOffsetH: 8,
        heroKind: 'modern', waterSide: 'south', waterKind: 'ocean', floraKind: 'tropical_palm',
        groundHex: 0x1e4638, taxiHex: 0x38bdf8, busHex: 0x10b981,
        boss: { kind: 'cyber_limo', cityTheme: 'sg_merlion', locomotion: 'wheels', canTransform: true, weaponKind: 'plasma', emoji: '🦁', name: '머라이언 하이드로 변신메카', nameEn: 'Merlion Hydro Transform Mech', primaryHex: 0x06b6d4, accentHex: 0xfde047, baseMps: 30.6, spdPct: 91, armPct: 88 },
        attractions: [
          { kind: 'marina_bay_sands', icon: '🚢', name: '마리나베이샌즈', nameEn: 'Marina Bay Sands', x: 95, z: -75 },
          { kind: 'ferris_wheel', icon: '🎡', name: '싱가포르플라이어', nameEn: 'Singapore Flyer', x: -115, z: -65 },
          { kind: 'dancing_fountain', icon: '⛲', name: '가든스바이더베이', nameEn: 'Supertree Grove', x: 118, z: 82 },
          { kind: 'hansando_lighthouse', icon: '🦁', name: '머라이언파크', nameEn: 'Merlion Park', x: -85, z: -135 },
          { kind: 'tower_bridge_twins', icon: '🌉', name: '헬릭스브리지', nameEn: 'Helix Bridge', x: 18, z: -148 }
        ]
      },
      {
        id: 'dubai-downtown', flag: '🇦🇪', name: '두바이·부르즈할리파', nameEn: 'Dubai Burj Khalifa', lat: 25.1972, lon: 55.2744, utcOffsetH: 4,
        heroKind: 'modern', waterSide: 'south', waterKind: 'river', floraKind: 'tropical_palm',
        groundHex: 0x6b533b, taxiHex: 0xfef08a, busHex: 0xef4444,
        boss: { kind: 'cyber_limo', cityTheme: 'dubai_falcon', locomotion: 'wheels', canTransform: true, weaponKind: 'plasma', emoji: '🦅', name: '두바이 팔콘 제트터빈카', nameEn: 'Dubai Falcon Jet-Turbine Rig', primaryHex: 0xfbbf24, accentHex: 0xffffff, baseMps: 31.0, spdPct: 94, armPct: 89 },
        attractions: [
          { kind: 'burj_khalifa', icon: '🏙️', name: '부르즈할리파', nameEn: 'Burj Khalifa', x: 88, z: 68 },
          { kind: 'dancing_fountain', icon: '⛲', name: '두바이분수호수', nameEn: 'Dubai Fountain', x: -64, z: -98 },
          { kind: 'louvre_pyramid', icon: '💎', name: '미래박물관아치', nameEn: 'Museum of Future', x: -128, z: 75 },
          { kind: 'arc_triomphe', icon: '🕌', name: '아틀란티스게이트', nameEn: 'Royal Palm Gate', x: 132, z: -55 },
          { kind: 'ferris_wheel', icon: '🎡', name: '아인두바이대관람차', nameEn: 'Ain Dubai Wheel', x: -138, z: -62 }
        ]
      },
      {
        id: 'cairo-giza', flag: '🇪🇬', name: '카이로·기자 피라미드', nameEn: 'Cairo Giza Pyramids', lat: 29.9792, lon: 31.1342, utcOffsetH: 2,
        heroKind: 'countryside', regionType: 'countryside', waterSide: 'east', waterKind: 'river', floraKind: 'tropical_palm',
        groundHex: 0x8a6d3b, taxiHex: 0xf97316, busHex: 0x0284c7,
        boss: { kind: 'turtle_mech', cityTheme: 'cairo_scarab', locomotion: 'walker_legs', canTransform: true, weaponKind: 'plasma', emoji: '🦂', name: '파라오 스카라브 6족전차', nameEn: 'Pharaoh Scarab 6-Leg Mech', primaryHex: 0xd97706, accentHex: 0x38bdf8, baseMps: 30.0, spdPct: 89, armPct: 93 },
        attractions: [
          { kind: 'giza_pyramid_monument', icon: '🔺', name: '쿠푸대피라미드', nameEn: 'Great Pyramid', x: -95, z: 85 },
          { kind: 'giza_pyramid_monument', icon: '🔺', name: '카프레피라미드', nameEn: 'Khafre Pyramid', x: 88, z: 95 },
          { kind: 'liberty_statue', icon: '🦁', name: '대스핑크스신전', nameEn: 'Great Sphinx', x: -45, z: -85 },
          { kind: 'bateau_pier', icon: '⛵', name: '나일강펠루카선착장', nameEn: 'Nile Felucca Pier', x: 142, z: -30 },
          { kind: 'arc_triomphe', icon: '🏛️', name: '카이로고대성문', nameEn: 'Bab Zuweila Gate', x: 42, z: -118 }
        ]
      },
      {
        id: 'cape-town', flag: '🇿🇦', name: '케이프타운·테이블마운틴', nameEn: 'Cape Town', lat: -33.9215, lon: 18.4230, utcOffsetH: 2,
        heroKind: 'modern', waterSide: 'north', waterKind: 'ocean', floraKind: 'stone_pine',
        groundHex: 0x4d5f3a, taxiHex: 0xf8fafc, busHex: 0x0ea5e9,
        boss: { kind: 'monster_cab', cityTheme: 'cape_rhino', locomotion: 'wheels', canTransform: false, weaponKind: 'mine', emoji: '🦏', name: '테이블마운틴 장갑 코뿔소트럭', nameEn: 'Table Mountain Rhino Rig', primaryHex: 0x78716c, accentHex: 0xf59e0b, baseMps: 29.5, spdPct: 86, armPct: 96 },
        attractions: [
          { kind: 'table_mountain', icon: '⛰️', name: '테이블마운틴', nameEn: 'Table Mountain', x: -40, z: 300 },
          { kind: 'ferris_wheel_ride', icon: '🎡', name: '케이프휠', nameEn: 'Cape Wheel', x: 60, z: -220 },
          { kind: 'bo_kaap_houses', icon: '🏘️', name: '보캅 마을', nameEn: 'Bo-Kaap', x: -170, z: -20 },
          { kind: 'hansando_lighthouse', icon: '🗼', name: '그린포인트 등대', nameEn: 'Green Point Lighthouse', x: -165, z: -230 },
          { kind: 'castel_sant_angelo', icon: '🏰', name: '희망봉 요새', nameEn: 'Castle of Good Hope', x: 175, z: 40 }
        ]
      },
      {
        id: 'rio-copacabana', flag: '🇧🇷', name: '리우·코파카바나', nameEn: 'Rio Copacabana', lat: -22.9669, lon: -43.1806, utcOffsetH: -3,
        heroKind: 'modern', waterSide: 'south', waterKind: 'ocean', floraKind: 'tropical_palm',
        groundHex: 0x255939, taxiHex: 0xfacc15, busHex: 0x22c55e,
        boss: { kind: 'bosozoku_gt', cityTheme: 'rio_dragon', locomotion: 'wheels', canTransform: true, weaponKind: 'fire_arrow', emoji: '🦜', name: '카니발 윙드래곤 쌈바트럭', nameEn: 'Carnival Wing-Dragon Truck', primaryHex: 0x16a34a, accentHex: 0xfde047, baseMps: 30.4, spdPct: 90, armPct: 88 },
        attractions: [
          { kind: 'rio_redeemer_monument', icon: '⛰️', name: '코르코바도예수상', nameEn: 'Christ Redeemer', x: -98, z: 92 },
          { kind: 'cable_car_ride', icon: '🚡', name: '팡지아수카르케이블카', nameEn: 'Sugarloaf Cable', x: 118, z: 72 },
          { kind: 'haeundae_parasols', icon: '🏖️', name: '코파카바나해변', nameEn: 'Copacabana Beach', x: -55, z: -148 },
          { kind: 'arc_triomphe', icon: '🎭', name: '삼바드롬아치광장', nameEn: 'Sambadrome Arch', x: 84, z: -62 },
          { kind: 'hansando_lighthouse', icon: '🗼', name: '이파네마전망등대', nameEn: 'Ipanema Point', x: 112, z: -148 }
        ]
      },
      {
        id: 'sydney-harbour', flag: '🇦🇺', name: '시드니·오페라하우스', nameEn: 'Sydney Opera Harbour', lat: -33.8568, lon: 151.2153, utcOffsetH: 10,
        heroKind: 'golden_gate', waterSide: 'north', waterKind: 'ocean', floraKind: 'manicured_avenue',
        groundHex: 0x2a523e, taxiHex: 0xfef08a, busHex: 0x0284c7,
        boss: { kind: 'monster_cab', cityTheme: 'sydney_roo', locomotion: 'hybrid_legs', canTransform: true, weaponKind: 'plasma', emoji: '🦘', name: '아웃백 부메랑 메카트럭', nameEn: 'Outback Boomerang Mech-Rig', primaryHex: 0xea580c, accentHex: 0x38bdf8, baseMps: 30.4, spdPct: 90, armPct: 90 },
        attractions: [
          { kind: 'sydney_opera_monument', icon: '🎭', name: '시드니오페라하우스', nameEn: 'Sydney Opera House', x: 96, z: 118 },
          { kind: 'tower_bridge_twins', icon: '🌉', name: '시드니하버브리지', nameEn: 'Harbour Bridge', x: -82, z: 145 },
          { kind: 'ferris_wheel', icon: '🎡', name: '루나파크관람차', nameEn: 'Luna Park Wheel', x: -118, z: 75 },
          { kind: 'bateau_pier', icon: '⛴️', name: '서큘러키페리항', nameEn: 'Circular Quay', x: 24, z: 132 },
          { kind: 'haeundae_parasols', icon: '🏄', name: '본다이서핑비치', nameEn: 'Bondi Surf Zone', x: 132, z: -64 }
        ]
      }
    ];

    // Training ground for the controls run. Not a real city and not in the chase rotation;
    // only the Tongyeong turtle monster appears here, as the ram target.
    const TUTORIAL_CITY = {
        id: 'training-ground', isTutorial: true, noOsm: true, noWater: true, noTraffic: true, flag: '🎓', name: '튜토리얼', nameEn: 'Tutorial', lat: 37.5262, lon: 126.9295, utcOffsetH: 9,
        heroKind: 'countryside', regionType: 'countryside', waterSide: 'north', waterKind: 'river', floraKind: 'pine_tree',
        groundHex: 0x4d7c0f, taxiHex: 0xfacc15, busHex: 0x0ea5e9,
        boss: { kind: 'turtle_mech', cityTheme: 'tongyeong_turtle', locomotion: 'walker_legs', canTransform: true, weaponKind: 'fire_arrow', emoji: '🐢', name: '철갑 거북선 6족보행메카', nameEn: 'Geobukseon 6-Leg Walker', primaryHex: 0x334155, accentHex: 0xfacc15, baseMps: 29.2, spdPct: 84, armPct: 96 },
        attractions: [
          { kind: 'hansando_lighthouse', icon: '🗼', name: '관제탑', nameEn: 'Control Tower', x: 0, z: -245 }
        ]
      };


    // Final battle: unlocked after every city is cleared. A frozen circuit at McMurdo Sound with
    // a giant three-phase monster (see FinalBossDirector).
    const FINAL_CITY = {
        id: 'antarctica-final', isFinal: true, noTraffic: true, noOsm: true, plainGround: true, circuit: 'final', noFlora: true, forceWeather: 'snow', forceTime: 'sunset', stageSec: 105,
        flag: '🧊', name: '남극 최종 결전', nameEn: 'Antarctica: Final Battle', lat: -77.846, lon: 166.676, utcOffsetH: 13,
        heroKind: 'countryside', regionType: 'mountain_pass', waterSide: 'north', waterKind: 'ocean', floraKind: 'pine_tree',
        groundHex: 0xeef2f7, taxiHex: 0x38bdf8, busHex: 0x6366f1,
        boss: { kind: 'phantom_royale', cityTheme: 'antarctic_titan', locomotion: 'walker_legs', canTransform: true, weaponKind: 'plasma', emoji: '🧊', name: '빙하 제왕 크라이오 타이탄', nameEn: 'Cryo Titan, Glacier King', primaryHex: 0xbae6fd, accentHex: 0x6366f1, baseMps: 31.2, spdPct: 97, armPct: 99, scaleMult: 2.0, hpMult: 2.0, isFinal: true },
        attractions: [
          { kind: 'hansando_lighthouse', icon: '📡', name: '남극 기지', nameEn: 'Polar Base', x: 120, z: -80 }
        ]
      };

    // Titan escape (after the 11th city, must be cleared to go on): the Cryo Titan itself chases YOU.
    // Story: the hero meets the final boss early and can only run (see tools/story/story_lines.py).
    const BONUS_CITY = {
        id: 'bonus-escape', isBonus: true, noOsm: true, noTraffic: true, plainGround: true, circuit: 'bonus', noFlora: true, forceWeather: 'snow', forceTime: 'sunset', stageSec: 34,
        flag: '❄️', name: '타이탄 탈출', nameEn: 'Escape the Titan', lat: 36.46, lon: -116.87, utcOffsetH: -8,
        heroKind: 'countryside', regionType: 'countryside', waterSide: 'north', waterKind: 'river', floraKind: 'palm_tree',
        groundHex: 0xd9c7a8, taxiHex: 0x38bdf8, busHex: 0x6366f1,
        // Smaller than in the final (about 6 m tall, not 25 m): the camera looks over it at the car.
        boss: Object.assign({}, FINAL_CITY.boss, { isFinal: false, emoji: '🧊', name: '크라이오 타이탄', nameEn: 'Cryo Titan', scaleMult: 0.5 }),
        attractions: [
          { kind: 'hansando_lighthouse', icon: '🏜️', name: '사막 관측소', nameEn: 'Desert Station', x: 150, z: -90 }
        ]
      };

    // =========================================================================
    // 3. 5 HIGH-SPEED MOUNTS (Hippo swims across ALL water depths freely!)
    // =========================================================================
    // ramMult evens out the rides: in bot chases at step 6 the hippo (most hearts, no hit slowdown,
    // no off-road slowdown) won 80% and the car 40%, so the car's rams count 10% more and the
    // hippo's 15% less. See DEVELOPMENT.md, "Ride balance".
    // Each ride pays for what it does best with one weakness of its own (MOUNT_SKILLS.weakKo says it to
    // the player): the car crawls on grass; the light bike goes down after a few hits (maxHearts); the hippo
    // is slow off the mark and turns wide (accel, turnRate); the dino is soon out of breath (gaugeMult).
    const MOUNTS = {
      car: {
        id: 'car', name: '스포츠 오픈카', emoji: '🏎️',
        maxHearts: 4, massFactor: 1.28, ramMult: 1.10, gripFactor: 1.18, maxAirJumps: 0, radius: 1.38,
        maxKmh: 194, boostKmh: 242, superBoostKmh: 342, warpKmh: 368, isSmallMount: false,
        accel: 4.35, brake: 16.5, turnRate: 3.22,
        jumpVel: 9.8, jumpForwardBoost: 4.2,
        offroadMult: 0.72, shallowWaterMult: 0.66, waterSinkY: -0.46, dashTurnMult: 1.36,
        camHeight: 2.08, camDist: 5.2, lookY: 1.18, pov: { y: 1.54, z: 0.14 }
      },
      bike: {
        id: 'bike', name: '로드 자전거', emoji: '🚲',
        maxHearts: 2, massFactor: 1.00, gripFactor: 1.20, maxAirJumps: 1, radius: 0.92,
        maxKmh: 152, boostKmh: 196, superBoostKmh: 312, warpKmh: 336, isSmallMount: true,
        accel: 4.10, brake: 14.0, turnRate: 3.55,
        jumpVel: 12.6, jumpForwardBoost: 3.6,
        offroadMult: 0.78, shallowWaterMult: 0.70, waterSinkY: -0.52, dashTurnMult: 1.48,
        camHeight: 2.20, camDist: 4.5, lookY: 1.45, pov: { y: 2.20, z: 0.25 }
      },
      hippo: {
        id: 'hippo', name: '수륙양용 하마', emoji: '🦛',
        maxHearts: 5, massFactor: 1.45, ramMult: 0.85, gripFactor: 1.04, maxAirJumps: 0, radius: 1.46,
        maxKmh: 156, boostKmh: 200, superBoostKmh: 316, warpKmh: 340, shallowSwimKmh: 220, isSmallMount: false,
        accel: 3.10, brake: 12.0, turnRate: 2.55,
        jumpVel: 11.8, jumpForwardBoost: 2.8,
        offroadMult: 1.02, shallowWaterMult: 1.55, waterSinkY: -1.12, dashTurnMult: 1.22,
        camHeight: 2.7, camDist: 5.4, lookY: 1.70, pov: { y: 2.42, z: 0.40 }
      },
      dino: {
        id: 'dino', name: '벨로시 공룡', emoji: '🦖',
        maxHearts: 4, massFactor: 1.32, gaugeMult: 0.55, gripFactor: 1.08, maxAirJumps: 0, radius: 1.34,
        maxKmh: 164, boostKmh: 210, superBoostKmh: 328, warpKmh: 348, isSmallMount: false,
        accel: 3.98, brake: 12.5, turnRate: 2.90,
        jumpVel: 14.8, jumpForwardBoost: 7.2,
        offroadMult: 1.03, shallowWaterMult: 0.84, waterSinkY: -0.88, dashTurnMult: 1.24,
        camHeight: 4.15, camDist: 6.2, lookY: 2.7, pov: { y: 4.15, z: 0.50 }
      }
    };

    const KMH_TO_MPS = 1 / 2.65;

    // =========================================================================
    // 4. PROFESSIONAL STUDIO AUDIO ENGINE:
    //    - Gemini Lyria 3.5 AI-Composed Combat-Racing BGM!
    //    - Gemini TTS English Monster Briefing + Clear Female Praise Voices!
    //    - Crisp Mechanical `딸칵` Click + `삐유융` Synth Confirm Sweep!
    //    - Zero `뽁뽁` Toy Blips: Convolution Reverb + Multi-Layer Foley!
    // =========================================================================
    const SoundStudio = {
      ctx: null,
      masterGain: null,
      sfxGain: null,
      ambMasterGain: null,
      reverbNode: null,
      reverbSend: null,
      breezePan: null,
      muted: false,
      sfxOn: true,
      bgmOn: true,
      ready: false,
      noiseBuf: null,
      whiteBuf: null,
      ambClock: 0,
      rustleClock: 0,
      aeroShimmerClock: 0,
      lastGear: 0,
      audioEl: null,
      endingAudioEl: null,
      bgmMode: 'combat',
      voicePlayers: {},
      voiceBusyUntilMs: 0,
      commentaryCooldowns: {},
      pebbleClock: 0,
      lastPraiseMs: 0,
      praiseHitIdx: 0,
      currentPlaybackRate: 1.0,
      cityBaseRate: 1.0,
      activeBgmAssetKey: 'lyria_bgm_asia_neon',
      wasGasPrev: false,
      lastBackfireMs: 0,
      gustClock: 0,

      unlock() {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();

          // ---- Mix architecture -------------------------------------------------
          // sfx/amb buses -> glue comp -> soft clip -> brickwall limiter -> master
          // music + voice (HTMLAudio) are routed through WebAudio gains so volume,
          // ducking and mute behave identically on iOS (where element.volume is
          // read-only) and on desktop.
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3.2;
          comp.attack.value = 0.008; comp.release.value = 0.16;
          const clip = this.ctx.createWaveShaper();
          clip.curve = this._makeSoftClipCurve(); clip.oversample = '2x';
          const limiter = this.ctx.createDynamicsCompressor();
          limiter.threshold.value = -2.5; limiter.knee.value = 0; limiter.ratio.value = 20;
          limiter.attack.value = 0.001; limiter.release.value = 0.09;
          this.glueComp = comp;
          this.limiter = limiter;

          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.muted ? 0 : 0.98;

          this.sfxGain = this.ctx.createGain();
          this.sfxGain.gain.value = this.sfxOn ? 0.98 : 0;

          this.ambMasterGain = this.ctx.createGain();
          this.ambMasterGain.gain.value = this.sfxOn ? 1.38 : 0;

          this.musicBus = this.ctx.createGain();
          // The tracks are mastered at -16 LUFS and their players sit at 0.20: this brings the music up
          // beside the engine and under the voices.
          this.musicBus.gain.value = 1.9;
          this.musicDuck = this.ctx.createGain();
          this.musicDuck.gain.value = 1.0;
          this.musicTone = this.ctx.createBiquadFilter();   // see _toneFrame
          this.musicTone.type = 'lowpass'; this.musicTone.frequency.value = this.TONE.open; this.musicTone.Q.value = 0.5;
          // What runs on and on while driving (engine, tyres, road, the monster's engine). It has no reverb,
          // and it dips with the music under a hit or a voice, so the hit is what is heard.
          this.driveBus = this.ctx.createGain();
          this.driveBus.gain.value = 1.0;
          this.driveMute = this.ctx.createGain();
          this.driveMute.gain.value = this.sfxOn ? 1 : 0;
          this.voiceBus = this.ctx.createGain();
          this.voiceBus.gain.value = this.sfxOn ? 1.0 : 0;

          this._makeNoiseBuffers();
          this.reverbNode = this._makeStudioImpulseReverb();
          this.reverbSend = this.ctx.createGain();
          this.reverbSend.gain.value = 0.20;
          const reverbReturn = this.ctx.createBiquadFilter();
          reverbReturn.type = 'highpass'; reverbReturn.frequency.value = 180;

          // Hits have a way of their own to the output, past the compressor all other sound shares: there a
          // crash was pressed down by the very engines it should stand out from. While one lands, everything
          // else steps back (bedDuck, see _punch).
          this.hitBus = this.ctx.createGain(); this.hitBus.gain.value = 1;
          this.hitMute = this.ctx.createGain(); this.hitMute.gain.value = this.sfxOn ? 1 : 0;
          this.bedDuck = this.ctx.createGain(); this.bedDuck.gain.value = 1;
          this.hitBus.connect(this.hitMute).connect(clip);
          this.sfxGain.connect(comp);
          this.sfxGain.connect(this.reverbSend);
          this.reverbSend.connect(this.reverbNode).connect(reverbReturn).connect(comp);
          this.ambMasterGain.connect(comp);
          // The last stretch of a chase plays with more weight and air (see _toneFrame). The speed of the
          // music is never touched: changing it makes the player crackle.
          this.musicLow = this.ctx.createBiquadFilter(); this.musicLow.type = 'lowshelf'; this.musicLow.frequency.value = 130; this.musicLow.gain.value = 0;
          this.musicAir = this.ctx.createBiquadFilter(); this.musicAir.type = 'highshelf'; this.musicAir.frequency.value = 4200; this.musicAir.gain.value = 0;
          this.musicBus.connect(this.musicDuck).connect(this.musicTone).connect(this.musicLow).connect(this.musicAir).connect(clip);
          this.driveBus.connect(this.driveMute).connect(comp);
          this.voiceBus.connect(clip);
          comp.connect(this.bedDuck).connect(clip);
          clip.connect(limiter).connect(this.masterGain).connect(this.ctx.destination);

          SfxBank.init(this.ctx, this.sfxGain, this.driveBus);

          this._initContinuousChannels();
          this._initGeminiLyriaBgmAndVoices();
          this._routeMediaElementsThroughMixer();
          this.ready = true;
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this._ensureBgmPlaying();
      },

      _makeStudioImpulseReverb() {
        // Stereo hall IR: 14 ms pre-delay, sparse early reflections, then a
        // decorrelated tail whose brightness falls off over time (one-pole LP).
        const sr = this.ctx.sampleRate;
        const len = Math.floor(sr * 1.45);
        const pre = Math.floor(sr * 0.014);
        const buf = this.ctx.createBuffer(2, len, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          let lp = 0;
          for (let i = pre; i < len; i++) {
            const tt = (i - pre) / (len - pre);
            const env = Math.pow(1 - tt, 3.4) * Math.exp(-tt * 2.2);
            const coef = 0.18 + 0.72 * tt;
            lp += ((Math.random() * 2 - 1) - lp) * (1 - coef);
            d[i] = lp * env * 0.62;
          }
          const er = [0.011, 0.019, 0.027, 0.041, 0.053, 0.067];
          er.forEach((sec, k) => {
            const idx = pre + Math.floor((sec + (ch ? 0.0031 * (k + 1) : 0)) * sr);
            if (idx < len) d[idx] += (k % 2 ? -1 : 1) * (0.55 - k * 0.07);
          });
        }
        const conv = this.ctx.createConvolver();
        conv.buffer = buf;
        return conv;
      },

      _makeSoftClipCurve() {
        // Transparent below -3 dBFS, smooth saturation above: avoids hard digital clipping
        // when many crashes stack, before the limiter catches the rest.
        const n = 1024, curve = new Float32Array(n), knee = 0.7;
        for (let i = 0; i < n; i++) {
          const x = (i * 2) / (n - 1) - 1, ax = Math.abs(x);
          curve[i] = ax < knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((ax - knee) / (1 - knee)));
        }
        return curve;
      },

      // Route <audio> elements into the WebAudio mixer and make `.volume` writes
      // drive a smoothed GainNode instead (works on iOS, enables ducking).
      _routeMediaElementsThroughMixer() {
        const self = this;
        const wire = (el, bus, initialVol) => {
          if (!el || el.__mixRouted) return;
          let src;
          try { src = self.ctx.createMediaElementSource(el); } catch (e) { return; }
          const g = self.ctx.createGain();
          g.gain.value = initialVol;
          src.connect(g).connect(bus);
          el.__mixRouted = true;
          el.__mixGain = g;
          let logical = initialVol;
          try {
            Object.defineProperty(el, 'volume', {
              configurable: true,
              get() { return logical; },
              set(v) {
                logical = Math.max(0, Math.min(1, Number(v) || 0));
                g.gain.setTargetAtTime(logical, self.ctx.currentTime, 0.06);
              }
            });
          } catch (e) {}
          const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
          if (native && native.set) native.set.call(el, 1.0);
        };
        const readVol = (el) => {
          const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
          return native && native.get ? native.get.call(el) : 1;
        };
        // a music deck plays into the bus itself; its <audio> element (the fallback) is routed like any other
        [this.audioEl, this.endingAudioEl].forEach((el) => { if (el) wire(el.isDeck ? el._el : el, this.musicBus, el.isDeck ? 1 : readVol(el)); });
        if (this._podiumEl) wire(this._podiumEl, this.musicBus, readVol(this._podiumEl));
        Object.keys(this.voicePlayers).forEach((k) => {
          const a = this.voicePlayers[k];
          if (!a || a.__mixRouted) return;   // buffer voices are wired to the voice bus already
          wire(a, this.voiceBus, readVol(a));
        });
      },

      // Dips the music: under a voice line for the line's length, under a big hit for a moment.
      // Every dip is held until its own end, and the music sits at the deepest dip still held, so
      // a short hit dip during a long voice dip never lets the music back up under the voice.
      duckMusic(depth, holdSec) {
        if (!this.ctx || !this.musicDuck) return;
        const t = this.ctx.currentTime;
        const level = Math.max(0.2, 1 - (depth || 0.4));
        this._ducks = (this._ducks || []).filter((d) => d.until > t);
        this._ducks.push({ until: t + (holdSec || 0.18), level });
        this._scheduleDucks(t);
      },
      // Lays the dips out on the gain: the deepest one now, then at each dip's end the deepest
      // of those left, and full volume after the last.
      _scheduleDucks(t) {
        const ducks = (this._ducks || []).filter((d) => d.until > t).sort((a, b) => a.until - b.until);
        const deepest = (from) => ducks.slice(from).reduce((m, d) => Math.min(m, d.level), 1);
        [this.musicDuck, this.driveBus].forEach((bus) => {
          if (!bus) return;
          const g = bus.gain;
          if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
          g.setTargetAtTime(deepest(0), t, 0.012);
          ducks.forEach((d, i) => g.setTargetAtTime(deepest(i + 1), d.until, 0.22));
        });
      },
      // The music's tone follows the game: muffled as if behind a door while paused, held back through the
      // warning and the countdown, dull in slow motion, and wide open the moment the chase starts.
      TONE: { open: 20000, pause: 520, hold: 1500, slow: 800 },
      _toneNow() {
        const T = this.TONE;
        if (typeof app === 'undefined' || app.mode !== 'driving') return T.open;
        if (app.paused) return T.pause;
        if (app.phase === 'warning' || app.phase === 'countdown') return T.hold;
        return app.reflexSlowTimer > 0 ? T.slow : T.open;
      },
      // The climax: the last 15 seconds, or the monster nearly down.
      CLIMAX: { sec: 15, hp: 0.3, low: 4.5, air: 3 },
      _climaxNow() {
        if (typeof app === 'undefined' || app.mode !== 'driving' || app.phase !== 'chase' || app.paused || app.cityDrive) return false;
        const b = world.boss;
        return app.timeLeft <= this.CLIMAX.sec || !!(b && !b.defeated && !b.practice && b.maxHp > 0 && b.hp / b.maxHp <= this.CLIMAX.hp);
      },
      _climaxFrame() {
        const on = this._climaxNow();
        if (!this.musicLow || on === !!this._climax) return;
        this._climax = on;
        const t = this.ctx.currentTime;
        this.musicLow.gain.setTargetAtTime(on ? this.CLIMAX.low : 0, t, on ? 0.7 : 0.25);
        this.musicAir.gain.setTargetAtTime(on ? this.CLIMAX.air : 0, t, on ? 0.7 : 0.25);
        if (on) SfxBank.play('life_riser', { gain: 0.34, rateVar: 0 });
      },
      _toneFrame() {
        this._climaxFrame();
        const want = this._toneNow();
        if (!this.musicTone || want === this._tone) return;
        const opening = want > (this._tone || 0);
        this._tone = want;
        this.musicTone.frequency.setTargetAtTime(want, this.ctx.currentTime, opening ? 0.09 : 0.16);
      },
      // At a run boundary the voices stop, so their dips end too.
      _releaseDucks() {
        this._ducks = [];
        if (this.ctx && this.musicDuck) this._scheduleDucks(this.ctx.currentTime);
      },

      _makeNoiseBuffers() {
        const sr = this.ctx.sampleRate;
        const len = sr * 2;
        const pBuf = this.ctx.createBuffer(1, len, sr);
        const pd = pBuf.getChannelData(0);
        const wBuf = this.ctx.createBuffer(1, sr, sr);
        const wd = wBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          if (i < sr) wd[i] = w;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          pd[i] = (b0 + b1 + b2 + w * 0.18) * 0.74;
        }
        this.noiseBuf = pBuf;
        this.whiteBuf = wBuf;
      },

      _makeWarmDriveCurve(amount) {
        const k = amount || 2.8;
        const n = 256, curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const x = (i * 2) / n - 1;
          curve[i] = Math.tanh(x * k);
        }
        return curve;
      },

      // =======================================================================
      // GEMINI LYRIA 3.5 COMBAT BGM + GEMINI TTS VOICE CLIPS LOADER!
      // =======================================================================
      _initGeminiLyriaBgmAndVoices() {
        const bgmEl = document.getElementById('bgmAudioPlayer');
        this.audioEl = (bgmEl && this._makeMusicDeck(bgmEl)) || bgmEl;
        const initKey = (typeof GEMINI_AUDIO_ASSETS !== 'undefined' && GEMINI_AUDIO_ASSETS[this.activeBgmAssetKey])
          ? this.activeBgmAssetKey
          : 'lyria_combat_bgm';
        if (this.audioEl && typeof GEMINI_AUDIO_ASSETS !== 'undefined' && GEMINI_AUDIO_ASSETS[initKey]) {
          this.activeBgmAssetKey = initKey;
          this.audioEl.src = GEMINI_AUDIO_ASSETS[initKey];
          this.audioEl.loop = true;
          this.audioEl.volume = (this.muted || !this.bgmOn) ? 0 : 0.22;
          if ('preservesPitch' in this.audioEl) this.audioEl.preservesPitch = false;
          if ('webkitPreservesPitch' in this.audioEl) this.audioEl.webkitPreservesPitch = false;
        }

        const endEl = document.getElementById('endingAudioPlayer');
        this.endingAudioEl = (endEl && this._makeMusicDeck(endEl)) || endEl;
        if (this.endingAudioEl && typeof GEMINI_AUDIO_ASSETS !== 'undefined' && GEMINI_AUDIO_ASSETS.lyria_ending_bgm) {
          this.endingAudioEl.src = GEMINI_AUDIO_ASSETS.lyria_ending_bgm;
          this.endingAudioEl.loop = true;
          this.endingAudioEl.volume = 0;
        }
        this._applyEndingTrack();

        if (typeof GEMINI_AUDIO_ASSETS !== 'undefined') {
          Object.keys(GEMINI_AUDIO_ASSETS).forEach((k) => {
            if (k.startsWith('vo_') || k.startsWith('mc_') || k.startsWith('fe_')) {
              this.voicePlayers[k] = this._makeBufferVoice(GEMINI_AUDIO_ASSETS[k]);
            }
          });
        }
      },

      // A short commentary clip played from a decoded buffer into the voice bus. It keeps the small
      // part of the <audio> interface the voice code uses (play, pause, paused, currentTime,
      // duration, volume). The clips used to be 26 <audio> elements: on Android each one is a media
      // player of its own, and waking an idle one on play() stalled the frame in the middle of a
      // chase, which is when praise and commentary lines fire.
      _makeBufferVoice(dataUri) {
        const ctx = this.ctx;
        const gain = ctx.createGain();
        gain.connect(this.voiceBus);
        let logical = 1;
        const v = {
          paused: true, currentTime: 0, buffer: null, src: null, __mixRouted: true, __mixGain: gain,
          get duration() { return this.buffer ? this.buffer.duration : NaN; },
          get volume() { return logical; },
          set volume(x) { logical = Math.max(0, Math.min(1, Number(x) || 0)); gain.gain.setTargetAtTime(logical, ctx.currentTime, 0.02); },
          play() {
            this.pause();
            if (!this.buffer) return Promise.resolve();   // still decoding (only right after the first tap)
            const s = ctx.createBufferSource();
            s.buffer = this.buffer;
            s.connect(gain);
            s.onended = () => { if (this.src === s) { this.src = null; this.paused = true; } };
            s.start();
            this.src = s; this.paused = false;
            return Promise.resolve();
          },
          pause() {
            const s = this.src;
            this.src = null; this.paused = true;
            if (s) { try { s.stop(); } catch (e) {} }
          }
        };
        try {
          const b64 = dataUri.slice(dataUri.indexOf(',') + 1), bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          // Safari < 14.1 only supports the callback form of decodeAudioData.
          const p = ctx.decodeAudioData(bytes.buffer, TourScope.bind((buf) => { v.buffer = buf; }, 'page'), () => {});
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}
        return v;
      },

      // The music player. It keeps the part of the <audio> interface the music code uses (src, loop,
      // volume, paused, play, pause, currentTime, canPlayType) but plays a decoded buffer:
      //  - a loop wraps sample for sample: an <audio loop> stops for a moment at the end of every loop
      //    (and an MP3 adds its encoder padding as silence), which was heard as a hiccup in every track;
      //  - a new track fades in over the old one (equal power) instead of cutting it off, and the old one
      //    keeps playing while the new one downloads;
      //  - pausing and resuming fade out and in, so a podium, a pause or a mode change never clicks.
      // A track is fetched and decoded when it is first played, and only the playing track is held (and
      // the incoming one during a crossfade): a new src while paused lets the old one go. If a file cannot
      // be fetched or decoded, that track plays through the <audio> element instead (`el`).
      MUSIC_XF: 1.6, MUSIC_OUT: 0.25, MUSIC_IN: 0.4,
      _makeMusicDeck(el) {
        const ctx = this.ctx, self = this;
        if (!ctx || !ctx.createBufferSource) return null;
        const out = ctx.createGain();
        out.connect(this.musicBus);
        let logical = 1, wantPlay = false, url = '', token = 0, pending = false, pendingTrim = 1;
        let buf = null, bufTrim = 1, voice = null, offset = 0, elMode = false;
        const span = (b) => b.loopEnd - b.loopStart;
        const pos = () => {
          if (!buf) return 0;
          const p = voice ? voice.from + (ctx.currentTime - voice.at) : offset;
          return buf.loopStart + ((((p - buf.loopStart) % span(buf)) + span(buf)) % span(buf));
        };
        const fadeOut = (v, sec) => {
          if (!v) return;
          const t = ctx.currentTime, g = v.g.gain;
          if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
          g.setTargetAtTime(0, t, sec / 4);
          try { v.s.stop(t + sec + 0.05); } catch (e) {}
          v.s.onended = () => { try { v.s.disconnect(); v.g.disconnect(); } catch (e) {} };
        };
        // starts the held buffer at `from` seconds, fading in over `sec`; an equal-power curve over a
        // crossfade, a smooth rise otherwise
        const start = (from, sec, xf) => {
          const s = ctx.createBufferSource(), g = ctx.createGain();
          s.buffer = buf.audio; s.loop = true; s.loopStart = buf.loopStart; s.loopEnd = buf.loopEnd;
          s.connect(g).connect(out);
          const t = ctx.currentTime;
          if (xf && g.gain.setValueCurveAtTime) {
            const c = new Float32Array(32);
            for (let i = 0; i < 32; i++) c[i] = Math.sin((i / 31) * Math.PI / 2) * bufTrim;
            g.gain.setValueAtTime(0, t);
            g.gain.setValueCurveAtTime(c, t, sec);
          } else {
            g.gain.setValueAtTime(0, t);
            g.gain.setTargetAtTime(bufTrim, t, sec / 4);
          }
          s.start(t, Math.max(buf.loopStart, Math.min(from, buf.loopEnd - 0.01)));
          voice = { s, g, at: t, from };
        };
        const useElement = (u) => {
          elMode = true;
          if (!el) return;
          el.src = u; el.loop = true; el.volume = logical;
          if (wantPlay) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
        };
        const leaveElement = () => { if (elMode && el) { try { el.pause(); } catch (e) {} } elMode = false; };
        // a decoded track; the padding a codec may add at either end (digital silence: the tracks
        // themselves run to the edge) is left out of the loop
        const prepare = (audio) => {
          const d = audio.getChannelData(0), n = d.length, lim = Math.min(n >> 2, Math.round(audio.sampleRate * 0.08));
          let a = 0, b = n;
          while (a < lim && Math.abs(d[a]) < 1e-5) a++;
          while (b > n - lim && Math.abs(d[b - 1]) < 1e-5) b--;
          return { audio, loopStart: a / audio.sampleRate, loopEnd: b / audio.sampleRate };
        };
        const load = (u, trim) => {
          pending = false;
          const my = ++token;
          const fail = TourScope.bind(() => { if (my === token) { buf = null; fadeOut(voice, self.MUSIC_OUT); voice = null; useElement(u); } }, 'page');
          const decoded = TourScope.bind((audio) => {
            if (my !== token || !audio) return;
            const next = prepare(audio), wasVoice = voice;
            leaveElement();
            buf = next; bufTrim = trim; offset = buf.loopStart;
            if (wantPlay) {
              fadeOut(wasVoice, wasVoice ? self.MUSIC_XF : 0);
              start(buf.loopStart, wasVoice ? self.MUSIC_XF : self.MUSIC_IN, !!wasVoice);
            } else { fadeOut(wasVoice, 0.05); voice = null; }
          }, 'page');
          const decode = (bytes) => {
            if (!bytes) return;
            try {
              const p = ctx.decodeAudioData(bytes, decoded, fail);
              if (p && p.catch) p.catch(() => {});
            } catch (e) { fail(); }
          };
          if (/^data:/.test(u)) {
            try {
              const bin = atob(u.slice(u.indexOf(',') + 1)), bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              decode(bytes.buffer);
            } catch (e) { fail(); }
          } else if (typeof fetch === 'function') {
            // a newer src (or a lost tab) ends the load: a track asked for and replaced is never decoded
            const task = TourScope.task('page', () => my === token);
            (async () => {
              try {
                const r = await task.until(fetch(u));
                if (!r || !r.ok) throw new Error('music ' + u);
                decode(await task.until(r.arrayBuffer()));
              } catch (e) { if (!TourScope.ended(e)) fail(); }
            })();
          } else useElement(u);
        };
        const deck = {
          isDeck: true, __mixRouted: true, __mixGain: out, _el: el, loop: true, trim: 1,
          preservesPitch: false, webkitPreservesPitch: false, playbackRate: 1, ended: false,
          get src() { return url; },
          set src(u) {
            u = String(u || '');
            if (u === url) return;
            url = u;
            pendingTrim = Number(this.trim) > 0 ? Number(this.trim) : 1;
            if (wantPlay) { load(u, pendingTrim); return; }
            token++; buf = null; offset = 0; pending = true;   // fetched when it is played
          },
          get volume() { return logical; },
          set volume(v) {
            logical = Math.max(0, Math.min(1, Number(v) || 0));
            out.gain.setTargetAtTime(logical, ctx.currentTime, 0.06);
            if (elMode && el) el.volume = logical;
          },
          get paused() { return !wantPlay; },
          get duration() { return buf ? span(buf) : NaN; },
          get currentTime() { return elMode && el ? el.currentTime : pos(); },
          set currentTime(v) {
            if (elMode && el) { try { el.currentTime = v; } catch (e) {} return; }
            offset = Number(v) || 0;
            if (voice && buf) { fadeOut(voice, 0.05); start(offset, 0.05, false); }
          },
          canPlayType(type) { return el && el.canPlayType ? el.canPlayType(type) : ''; },
          play() {
            if (wantPlay) return Promise.resolve();
            wantPlay = true;
            if (pending) load(url, pendingTrim);
            else if (elMode && el) return el.play();
            else if (buf && !voice) start(offset, self.MUSIC_IN, false);
            return Promise.resolve();
          },
          pause() {
            if (!wantPlay) return;
            wantPlay = false;
            if (elMode && el) { el.pause(); return; }
            if (voice) { offset = pos(); fadeOut(voice, self.MUSIC_OUT); voice = null; }
          }
        };
        return deck;
      },

      // The ending theme: the remastered file from the manifest once it is known (the embedded clip is
      // the offline fallback). Its manifest `gain` keeps the level the ending was mixed at.
      _applyEndingTrack() {
        const e = this._cityMusic && this._cityMusic.ending, el = this.endingAudioEl;
        if (!e || !e.file || !el || !el.isDeck) return;
        el.trim = Number(e.gain) > 0 ? Number(e.gain) : 1;
        el.src = './assets/music/' + this._musicFile(e.file);
      },

      switchBgmMode(mode) {
        this.bgmMode = mode || 'combat';
        this._ensureBgmPlaying();
      },

      // Grand prix podium: a short fanfare (podium_win when the player won, podium otherwise)
      // takes over from the race track for the ceremony and rings out into the result card; the
      // city track then resumes where it paused. A run boundary ends it (stopRunVoice).
      playPodiumTheme(win) {
        if (!this._podiumEl) {
          const el = this._podiumEl = new Audio();
          el.preload = 'auto';
          const onEnd = () => { if (this.bgmMode === 'podium') this.switchBgmMode('combat'); };
          el.addEventListener('ended', (typeof TourScope !== 'undefined' && TourScope.bind) ? TourScope.bind(onEnd, 'page') : onEnd);
        }
        if (this.ctx && this.musicBus && !this._podiumEl.__mixRouted) this._routeMediaElementsThroughMixer();
        this._podiumEl.src = './assets/music/' + this._musicFile(win ? 'podium_win.mp3' : 'podium.mp3');
        this.switchBgmMode('podium');
      },

      stopPodiumTheme() {
        if (this.bgmMode === 'podium') this.switchBgmMode('combat');
      },

      _ensureBgmPlaying() {
        const activeOn = (!this.muted && this.bgmOn && !this.silenceBgm);
        const pod = this._podiumEl;
        if (this.bgmMode === 'podium') {
          if (this.audioEl) this.audioEl.pause();
          if (this.endingAudioEl) this.endingAudioEl.pause();
          if (pod) {
            pod.volume = activeOn ? 0.30 : 0;
            if (activeOn && pod.paused && !pod.ended) pod.play().catch(() => {});
            else if (!activeOn && !pod.paused) pod.pause();
          }
          return;
        }
        if (pod && !pod.paused) pod.pause();
        if (this.bgmMode === 'ending') {
          if (this.audioEl) this.audioEl.pause();
          if (this.endingAudioEl) {
            this.endingAudioEl.volume = activeOn ? 0.34 : 0;
            if (activeOn && this.endingAudioEl.paused) this.endingAudioEl.play().catch(() => {});
          }
        } else {
          if (this.endingAudioEl) { this.endingAudioEl.pause(); this.endingAudioEl.currentTime = 0; }
          if (this.audioEl) {
            this.audioEl.volume = activeOn ? 0.20 : 0;
            if (activeOn && this.audioEl.paused) this.audioEl.play().catch(() => {});
          }
        }
      },

      _showCommentarySubtitle(role, text, scope = 'run') {
        const bar = document.getElementById('liveCommentaryBar');
        const badge = document.getElementById('commentarySpeakerBadge');
        const sub = document.getElementById('commentarySubtitleText');
        if (!bar || !badge || !sub || !text) return;
        if (role !== 'hq' && app.lang !== 'en' && typeof VOICE_SUB_KO !== 'undefined' && VOICE_SUB_KO[text]) text = VOICE_SUB_KO[text];
        badge.textContent = role === 'male' ? '🎙️ LIVE CAST' : (role === 'hq' ? '📡 HQ' : '💖 CO-DRIVER');
        badge.className = role === 'male'
          ? 'px-2 py-0.5 rounded-full text-[10px] font-arcade bg-amber-400 text-amber-950 shrink-0'
          : (role === 'hq'
            ? 'px-2 py-0.5 rounded-full text-[10px] font-arcade bg-sky-400 text-sky-950 shrink-0'
            : 'px-2 py-0.5 rounded-full text-[10px] font-arcade bg-pink-400 text-pink-950 shrink-0');
        sub.textContent = text;
        bar.classList.remove('hidden');
        TourScope.cancel(this._subHideTmr);
        this._subtitleScope = scope;
        this._subHideTmr = TourScope.later(() => { bar.classList.add('hidden'); this._subHideTmr = null; }, 3300, scope);
      },

      // The media-element commentary belongs to a run, just like decoded HQ audio.
      // Release only its own reservation; a newer tour-narrative HQ line may own the bus.
      stopRunVoice(all = false) {
        this.stopPodiumTheme();
        Object.values(this.voicePlayers).forEach(p => { if (!p.paused) p.pause(); });
        if (this.voiceBusyUntilMs === this._legacyVoiceBusyUntil) this.voiceBusyUntilMs = 0;
        this._legacyVoiceBusyUntil = 0;
        this._releaseLegacyDuck();
        this._releaseDucks();
        if (all || this._subtitleScope !== 'tour') {
          TourScope.cancel(this._subHideTmr);
          this._subHideTmr = null;
          const bar = document.getElementById('liveCommentaryBar');
          if (bar) bar.classList.add('hidden');
        }
      },

      _releaseLegacyDuck() {
        if (!this._legacyDuckTmr) return;
        TourScope.cancel(this._legacyDuckTmr);
        this._legacyDuckTmr = null;
        if (this.audioEl && this.bgmOn && !this.muted && !this.silenceBgm && this.bgmMode === 'combat') this.audioEl.volume = 0.20;
      },

      playVoiceClip(clipKey, volumeScale, forceInterrupt, subtitleInfo) {
        this.unlock();
        if (this.muted || !this.sfxOn) return false;
        const nowMs = performance.now();
        if (!forceInterrupt && nowMs < this.voiceBusyUntilMs) return false;
        const player = this.voicePlayers[clipKey];
        if (player) {
          try {
            Object.values(this.voicePlayers).forEach((p) => { if (!p.paused) p.pause(); });
            player.currentTime = 0;
            player.volume = Math.min(1.0, (volumeScale || 0.94));
            const estDurMs = (isFinite(player.duration) && player.duration > 0.3) ? (player.duration * 1000) : 2400;
            this._legacyVoiceBusyUntil = this.voiceBusyUntilMs = nowMs + estDurMs * 0.90;
            if (subtitleInfo) this._showCommentarySubtitle(subtitleInfo.role, subtitleInfo.text);
            this._releaseLegacyDuck();
            if (this.audioEl && this.bgmOn && !this.muted && !this.silenceBgm && this.bgmMode === 'combat') {
              this.audioEl.volume = 0.085;
              this._legacyDuckTmr = TourScope.later(() => this._releaseLegacyDuck(), Math.min(3200, estDurMs), 'run');
            }
            player.play().catch(() => {});
            return true;
          } catch (e) {}
        }
        return false;
      },

      // Live Male Motorsport Play-by-Play English Commentator (`남자 영어 실시간 중계 해설`)!
      playMaleCommentary(eventKey, force) {
        const nowMs = performance.now();
        const cdMap = {
          launch: 20000, traffic: 9500, shortcut: 8000, gravel: 10500,
          wall_slam: 4000, bridge_ko: 2000, hyper_warp: 5000, boss_evade: 9500, critical: 14000
        };
        const minGap = cdMap[eventKey] || 8500;
        if (!force && this.commentaryCooldowns[eventKey] && (nowMs - this.commentaryCooldowns[eventKey] < minGap)) return;
        const lines = {
          launch:     ['mc_launch',     'Throttle down! Build up your momentum and hunt that monster!'],
          traffic:    ['mc_traffic',    'Threading right through heavy traffic! What fearless driving!'],
          shortcut:   ['mc_shortcut',   'Clever move! Cutting straight through the narrow shortcut alley!'],
          gravel:     ['mc_gravel',     'Drifting sideways across the loose gravel! Pure rally control!'],
          wall_slam:  ['mc_wall_slam',  'Crushed into the building wall! Huge bonus damage!'],
          bridge_ko:  ['mc_bridge_ko',  'Over the bridge! He knocked the monster straight off the bridge!'],
          hyper_warp: ['mc_hyper_warp', 'Lightspeed hyper-warp activated! Unstoppable cosmic power!'],
          boss_evade: ['mc_boss_evade', 'Careful! The villain changes pace and weaves away! Stay locked on!'],
          critical:   ['mc_critical',   'Final stretch! Monster armor is critical — one big smash takes it!']
        };
        const spec = lines[eventKey];
        if (!spec) return;
        if (this.playVoiceClip(spec[0], 0.98, Boolean(force), { role: 'male', text: spec[1] })) {
          this.commentaryCooldowns[eventKey] = nowMs;
        }
      },

      // Encouraging Female English Co-Driver Voice (`멋진 플레이마다 격려하는 여자 목소리`)!
      playFemalePraise(kind) {
        const nowMs = performance.now();
        const urgent = (kind === 'takedown' || kind === 'bridge_ko' || kind === 'wall_slam' || kind === 'world_hero' || kind === 'warp');
        if (!urgent && nowMs - this.lastPraiseMs < 1600) return;
        this.lastPraiseMs = nowMs;
        const map = {
          takedown:    ['vo_takedown_fem',  'Amazing takedown! Mission complete!'],
          world_hero:  ['fe_world_hero',    "All cities saved! You are the world's hero!"],
          bridge_ko:   ['fe_bridge_ko',     'Bridge knockout! You are unstoppable!'],
          wall_slam:   ['fe_wall_slam',     'Wall slam! That was incredible!'],
          warp:        ['fe_warp_go',       'Whoa, lightspeed warp! Go, go, go!'],
          shortcut:    ['fe_shortcut',      'Smart shortcut! Way to go!'],
          keep_pushing:['fe_keep_pushing',  "You're doing great! Keep pushing!"],
          recovery:    ['fe_recovery',      "Smooth recovery! You've got this!"],
          boost:       ['vo_super_boost',   'Super boost!'],
          jump:        ['vo_great_jump',    'Great jump!'],
          drift:       ['vo_fantastic_drift','Fantastic drift!']
        };
        if (kind === 'hit') {
          const pool = [
            ['vo_nice_hit', 'Nice hit!'],
            ['vo_awesome_smash', 'Awesome smash!'],
            ['vo_direct_hit', 'Direct hit!'],
            ['fe_keep_pushing', "You're doing great! Keep pushing!"]
          ];
          const pick = pool[this.praiseHitIdx++ % pool.length];
          this.playVoiceClip(pick[0], 0.96, false, { role: 'female', text: pick[1] });
          return;
        }
        const entry = map[kind];
        if (entry) {
          this.playVoiceClip(entry[0], 0.96, urgent, { role: 'female', text: entry[1] });
        }
      },

      // =======================================================================
      // TACTILE UI SOUNDS: Crisp Mechanical `딸칵` Click & `삐유융` Confirm Sweep!
      // =======================================================================
      playUiTick() {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        if (SfxBank.play('ui_click', { gain: 0.32, rateVar: 0.04 })) return;
        // Tactile mechanical micro-switch detent (`딸칵`!)
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.whiteBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.setValueAtTime(3600, t); bp.Q.value = 5.5;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.18, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.016);
        noise.connect(bp).connect(ng).connect(this.sfxGain);
        noise.start(t); noise.stop(t + 0.020);

        const body = this.ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(1250, t + 0.004);
        body.frequency.exponentialRampToValueAtTime(480, t + 0.022);
        const bg = this.ctx.createGain();
        bg.gain.setValueAtTime(0.12, t + 0.004);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.024);
        body.connect(bg).connect(this.sfxGain);
        body.start(t + 0.004); body.stop(t + 0.026);
      },

      // A party popper: a sharp paper crack, a burst of rustle and a bright little whistle up.
      playConfettiPop() {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const crack = this.ctx.createBufferSource(); crack.buffer = this.whiteBuf;
        const cf = this.ctx.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = 1400;
        const cg = this.ctx.createGain(); cg.gain.setValueAtTime(0.42, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        crack.connect(cf).connect(cg).connect(this.sfxGain); crack.start(t); crack.stop(t + 0.08);
        const rustle = this.ctx.createBufferSource(); rustle.buffer = this.whiteBuf;
        const rf = this.ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.setValueAtTime(5200, t + 0.03); rf.frequency.exponentialRampToValueAtTime(2600, t + 0.6); rf.Q.value = 0.8;
        const rg = this.ctx.createGain(); rg.gain.setValueAtTime(0.001, t + 0.02); rg.gain.linearRampToValueAtTime(0.09, t + 0.06); rg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
        rustle.connect(rf).connect(rg).connect(this.sfxGain); rustle.start(t + 0.02); rustle.stop(t + 0.72);
        const wh = this.ctx.createOscillator(); wh.type = 'sine';
        wh.frequency.setValueAtTime(900, t + 0.02); wh.frequency.exponentialRampToValueAtTime(2400, t + 0.22);
        const wg = this.ctx.createGain(); wg.gain.setValueAtTime(0.001, t + 0.02); wg.gain.linearRampToValueAtTime(0.06, t + 0.06); wg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        wh.connect(wg).connect(this.sfxGain); wh.start(t + 0.02); wh.stop(t + 0.28);
      },

      playUiConfirmSweep() {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        SfxBank.play('ui_confirm', { gain: 0.5, rateVar: 0 });
        // Futuristic silky `삐유융~!` dual-harmonic FM sweep!
        this.playUiTick();
        [1.0, 1.498].forEach((harm, idx) => {
          const o = this.ctx.createOscillator();
          o.type = idx === 0 ? 'sine' : 'triangle';
          o.frequency.setValueAtTime(520 * harm, t + 0.01);
          o.frequency.exponentialRampToValueAtTime(1560 * harm, t + 0.14);
          o.frequency.exponentialRampToValueAtTime(2080 * harm, t + 0.23);
          const flt = this.ctx.createBiquadFilter();
          flt.type = 'lowpass'; flt.frequency.value = 5200;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.08, t + 0.035);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.25);
          o.connect(flt).connect(g).connect(this.sfxGain);
          o.start(t + 0.01); o.stop(t + 0.26);
        });
      },

      // =======================================================================
      // EXHILARATING `뜨르륵!` MISSION COMPLETE TRILL + VICTORY CHORD!
      // =======================================================================
      playMissionCompleteTrill() {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        // Rapid sparkling 10-note `뜨르륵—띠리리링!!` glockenspiel/synth trill + brassy chord!
        const runNotes = [587.33, 659.25, 783.99, 880.00, 987.77, 1174.66, 1318.51, 1567.98, 1760.00, 2349.32];
        runNotes.forEach((f, idx) => {
          const st = t + idx * 0.034;
          const o = this.ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.setValueAtTime(f, st);
          const g = this.ctx.createGain();
          const dur = idx === runNotes.length - 1 ? 0.65 : 0.14;
          g.gain.setValueAtTime(0.18, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + dur);
          o.connect(g).connect(this.sfxGain);
          o.start(st); o.stop(st + dur + 0.02);
        });

        // Warm triumphant polyphonic pad chord underneath
        [587.33, 739.99, 880.00, 1174.66].forEach((cf) => {
          const pad = this.ctx.createOscillator();
          pad.type = 'sawtooth';
          pad.frequency.setValueAtTime(cf, t + 0.30);
          const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
          const pg = this.ctx.createGain();
          pg.gain.setValueAtTime(0.08, t + 0.30);
          pg.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
          pad.connect(lp).connect(pg).connect(this.sfxGain);
          pad.start(t + 0.30); pad.stop(t + 1.40);
        });
      },

      // =======================================================================
      // HERO MOUNT SIGNATURE STAGE-INTRO SFX (`부르릉!` V8 Roar & Mount Foley!)
      // =======================================================================
      playMountHeroIntroSFX(mountId) {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;

        if (mountId === 'car') {
          // Throaty V8 Twin-Turbo Double Throttle Rev (`부르릉—부르르릉!!`) + Exhaust Crackle + Turbo Flutter!
          [0.0, 0.42].forEach((revStart, idx) => {
            const dur = idx === 0 ? 0.38 : 0.72;
            const peakF = idx === 0 ? 215 : 310;
            [1.0, 0.5, 1.503, 2.01].forEach((harm, hIdx) => {
              const osc = this.ctx.createOscillator();
              osc.type = hIdx === 1 ? 'triangle' : 'sawtooth';
              osc.frequency.setValueAtTime(68 * harm, t + revStart);
              osc.frequency.exponentialRampToValueAtTime(peakF * harm, t + revStart + dur * 0.42);
              osc.frequency.exponentialRampToValueAtTime(76 * harm, t + revStart + dur);
              const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(4.2);
              const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass';
              lp.frequency.setValueAtTime(420, t + revStart);
              lp.frequency.exponentialRampToValueAtTime(2400, t + revStart + dur * 0.42);
              lp.frequency.exponentialRampToValueAtTime(520, t + revStart + dur);
              const g = this.ctx.createGain();
              g.gain.setValueAtTime(0.14 / (hIdx * 0.6 + 1), t + revStart);
              g.gain.exponentialRampToValueAtTime(0.001, t + revStart + dur + 0.04);
              osc.connect(sh).connect(lp).connect(g).connect(this.sfxGain);
              osc.start(t + revStart); osc.stop(t + revStart + dur + 0.05);
            });
          });
          // Turbo blow-off flutter (`츠츠츠츳!`)
          [0.82, 0.89, 0.96].forEach((ft, fIdx) => {
            const ns = this.ctx.createBufferSource(); ns.buffer = this.whiteBuf;
            const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400 - fIdx * 450; bp.Q.value = 5.0;
            const g = this.ctx.createGain(); g.gain.setValueAtTime(0.14, t + ft); g.gain.exponentialRampToValueAtTime(0.001, t + ft + 0.06);
            ns.connect(bp).connect(g).connect(this.sfxGain);
            ns.start(t + ft); ns.stop(t + ft + 0.07);
          });
        } else if (mountId === 'bike') {
          // Precision Carbon Freehub Rapid Ratchet Spin (`드르르르륵!`) + Aero Carbon Whoosh!
          for (let k = 0; k < 14; k++) {
            const st = t + k * (0.042 - k * 0.0015);
            const ns = this.ctx.createBufferSource(); ns.buffer = this.whiteBuf;
            const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4800 + (k % 3) * 300; bp.Q.value = 9.0;
            const g = this.ctx.createGain(); g.gain.setValueAtTime(0.11, st); g.gain.exponentialRampToValueAtTime(0.001, st + 0.020);
            ns.connect(bp).connect(g).connect(this.sfxGain);
            ns.start(st); ns.stop(st + 0.024);
          }
          this.playTrafficWhoosh();
        } else if (mountId === 'dino') {
          // Ferocious Multi-Formant Jurassic Predator Roar + Heavy Earth Stomp!
          this.playVoiceOrBoost('dino');
          TourScope.later(() => this.playFootstep('dino', false, false, true), 420, 'run');
        }
      },

      // The music's playback rate is never touched while it plays: on Android WebView every
      // playbackRate change re-seeds the resampler and crackles. (The old last-20-seconds speed-up is gone.)
      updateTensionTempo(timeLeftSec, activeDriving) {},

      playBossTransformSFX() {
        if (!this.ready || !this.ctx || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        SfxBank.play('forcefield_0', { gain: 0.7, rate: 0.7, rateVar: 0 });
        SfxBank.play(SfxBank.pick('metal_heavy', 5), { gain: 0.6, rate: 0.6, delay: 0.08 });
        SfxBank.play(SfxBank.pick('metal_heavy', 5), { gain: 0.5, rate: 0.7, delay: 0.26 });
        [220, 330, 460, 680].forEach((freq, idx) => {
          const o = this.ctx.createOscillator(); o.type = 'sawtooth';
          const st = t + idx * 0.075;
          o.frequency.setValueAtTime(freq, st);
          o.frequency.exponentialRampToValueAtTime(freq * 1.32, st + 0.09);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.16, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.11);
          o.connect(g).connect(this.sfxGain);
          o.start(st); o.stop(st + 0.12);
        });
      },

      playMatrixBulletTimeDrop() {
        if (!this.ready || !this.ctx || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        // Iconic Matrix time-freeze sub-bass dive + shimmering harmonic ring!
        const sub = this.ctx.createOscillator(); sub.type = 'sine';
        sub.frequency.setValueAtTime(160, t);
        sub.frequency.exponentialRampToValueAtTime(24, t + 1.25);
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.55, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 1.30);
        sub.connect(sg).connect(this.sfxGain);
        sub.start(t); sub.stop(t + 1.32);

        [528, 792].forEach((hz) => {
          const ring = this.ctx.createOscillator(); ring.type = 'triangle';
          ring.frequency.setValueAtTime(hz, t);
          ring.frequency.exponentialRampToValueAtTime(hz * 0.48, t + 1.15);
          const rg = this.ctx.createGain();
          rg.gain.setValueAtTime(0.14, t);
          rg.gain.exponentialRampToValueAtTime(0.001, t + 1.20);
          ring.connect(rg).connect(this.sfxGain);
          ring.start(t); ring.stop(t + 1.22);
        });
      },

      playBossWeaponFireSFX() {
        if (!this.ready || !this.ctx || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        SfxBank.play(SfxBank.pick('laser', 3), { gain: 0.5, rate: 0.78, lowpass: 6500 });
        const o = this.ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(520, t);
        o.frequency.exponentialRampToValueAtTime(115, t + 0.22);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.22, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        o.connect(g).connect(this.sfxGain);
        o.start(t); o.stop(t + 0.25);
      },

      // Everything but the hit steps back for a moment (depth 0..1), and comes back smoothly.
      _punch(depth, hold) {
        const g = this.bedDuck && this.bedDuck.gain;
        if (!g) return;
        const t = this.ctx.currentTime;
        if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
        g.setTargetAtTime(1 - depth, t, 0.006);
        g.setTargetAtTime(1, t + hold, 0.13);
      },
      // One finished crash recording (tools/music/make_impacts.py): big, mid or light. True when it played.
      playImpact(kind, gain, mass) {
        const name = SfxBank.pick('impact_' + kind, kind === 'big' ? 6 : 4);
        if (!this.hitBus || !SfxBank.has(name)) return false;
        // the heavier the thing that was hit, the lower it sounds
        const rate = Math.max(0.84, Math.min(1.12, Math.pow(1.3 / Math.max(0.5, mass || 1.3), 0.2)));
        return !!SfxBank.play(name, { bus: this.hitBus, gain, rate, rateVar: 0.045 });
      },

      playHeavyMetalCrash(severity, isOffensiveCrush, mass) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        // Boss hits fire this twice in one frame (direct call + addImpactFeedback);
        // stacking identical synth layers only smears the transient, so merge them.
        if (this._lastCrashT !== undefined && t - this._lastCrashT < 0.045) {
          if (isOffensiveCrush) this.playFemalePraise('hit');
          return;
        }
        this._lastCrashT = t;
        const sev = Math.min(1.8, Math.max(0.55, severity || 1.0));

        const kind = sev >= 1.1 ? 'big' : (sev >= 0.72 ? 'mid' : 'light'), k = kind === 'big' ? (sev - 1.1) / 0.7 : (kind === 'mid' ? (sev - 0.72) / 0.38 : (sev - 0.55) / 0.17);
        if (this.playImpact(kind, { big: 0.86, mid: 0.72, light: 0.5 }[kind] + 0.16 * k, mass)) {
          this._punch({ big: 0.85, mid: 0.6, light: 0.25 }[kind], { big: 0.34, mid: 0.16, light: 0.05 }[kind]);
          this.duckMusic({ big: 0.8, mid: 0.5, light: 0.2 }[kind], { big: 0.4, mid: 0.18, light: 0.08 }[kind]);
          if (isOffensiveCrush) this.playFemalePraise('hit');
          return;
        }
        // The recordings are not there yet (or could not be loaded): put a crash together here.
        // 0. Recorded layers (Kenney CC0): metal body + plate rattle, crunch tail on big hits.
        const sGain = Math.min(1.0, 0.42 + sev * 0.30);
        SfxBank.play(SfxBank.pick('metal_heavy', 5), { gain: sGain * 0.95, rate: 0.86 - (sev - 1) * 0.10, rateVar: 0.05 });
        SfxBank.play(SfxBank.pick('plate_heavy', 3), { gain: sGain * 0.55, rate: 0.92, delay: 0.012, lowpass: 7000 });
        if (sev >= 1.3) SfxBank.play(SfxBank.pick('crunch', 5), { gain: Math.min(0.85, (sev - 1.0) * 0.75), rate: 0.95, delay: 0.02 });
        if (sev >= 1.0) SfxBank.play(SfxBank.pick('glass_heavy', 3), { gain: 0.22 + (sev - 1) * 0.25, delay: 0.035, highpass: 1800 });
        this.duckMusic(Math.min(0.6, 0.25 + sev * 0.18), 0.10 + sev * 0.08);

        // 1. Chest-Punching Kinetic Sub-Boom (72Hz -> 16Hz waveshaped shock!)
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(72, t);
        sub.frequency.exponentialRampToValueAtTime(16, t + 0.34);
        const subShaper = this.ctx.createWaveShaper();
        subShaper.curve = this._makeWarmDriveCurve(5.2);
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.82 * Math.min(1.35, sev), t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        sub.connect(subShaper).connect(sg).connect(this.sfxGain);
        sub.start(t); sub.stop(t + 0.38);

        // 2. Wrenching Twisted-Steel Chassis Groan + Sheet-Metal Tear (`우지직—쾅!!`)!
        const groan = this.ctx.createOscillator();
        groan.type = 'sawtooth';
        groan.frequency.setValueAtTime(188, t + 0.01);
        groan.frequency.exponentialRampToValueAtTime(54, t + 0.29);
        const grF = this.ctx.createBiquadFilter();
        grF.type = 'bandpass'; grF.frequency.setValueAtTime(640, t); grF.frequency.exponentialRampToValueAtTime(210, t + 0.28); grF.Q.value = 3.2;
        const grSh = this.ctx.createWaveShaper(); grSh.curve = this._makeWarmDriveCurve(6.8);
        const grG = this.ctx.createGain();
        grG.gain.setValueAtTime(0.32 * sev, t + 0.01);
        grG.gain.exponentialRampToValueAtTime(0.001, t + 0.31);
        groan.connect(grF).connect(grSh).connect(grG).connect(this.sfxGain);
        groan.start(t + 0.01); groan.stop(t + 0.33);

        [0.0, 0.022, 0.052, 0.095].forEach((delay, idx) => {
          const crunch = this.ctx.createBufferSource();
          crunch.buffer = idx % 2 === 1 ? this.noiseBuf : this.whiteBuf;
          crunch.playbackRate.value = 0.68 + idx * 0.20;
          const bp = this.ctx.createBiquadFilter();
          bp.type = idx === 0 ? 'lowpass' : 'bandpass';
          bp.frequency.setValueAtTime(idx === 0 ? 620 : (1420 - idx * 240), t + delay);
          bp.frequency.exponentialRampToValueAtTime(175, t + delay + 0.32);
          bp.Q.value = 1.8;
          const shaper = this.ctx.createWaveShaper();
          shaper.curve = this._makeWarmDriveCurve(8.2);
          const cg = this.ctx.createGain();
          cg.gain.setValueAtTime((0.52 - idx * 0.09) * Math.min(1.35, sev), t + delay);
          cg.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.34);
          crunch.connect(bp).connect(shaper).connect(cg).connect(this.sfxGain);
          crunch.start(t + delay); crunch.stop(t + delay + 0.36);
        });

        // 3. Crystalline Tempered Glass Shatter + Inharmonic Shard Tinkle (`쨍그랑—파사삭!`)!
        for (let gIdx = 0; gIdx < 9; gIdx++) {
          const off = 0.012 + gIdx * 0.024;
          const shardHz = 3600 + ((gIdx * 977) % 4100);
          const gl = this.ctx.createBufferSource();
          gl.buffer = this.whiteBuf;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'bandpass'; hp.frequency.value = shardHz; hp.Q.value = 8.5;
          const gg = this.ctx.createGain();
          gg.gain.setValueAtTime(0.22 * sev, t + off);
          gg.gain.exponentialRampToValueAtTime(0.001, t + off + 0.085);
          gl.connect(hp).connect(gg).connect(this.sfxGain);
          gl.start(t + off); gl.stop(t + off + 0.095);

          if (gIdx % 2 === 0) {
            const ping = this.ctx.createOscillator();
            ping.type = 'triangle';
            ping.frequency.setValueAtTime(shardHz * 0.82, t + off);
            const pg = this.ctx.createGain();
            pg.gain.setValueAtTime(0.065 * sev, t + off);
            pg.gain.exponentialRampToValueAtTime(0.0008, t + off + 0.09);
            ping.connect(pg).connect(this.sfxGain);
            ping.start(t + off); ping.stop(t + off + 0.10);
          }
        }

        // 4. Bouncing Scrap-Metal Shrapnel Clatter (`딸그락—챙!`) + Tire Skid Bark
        [0.14, 0.22, 0.31].forEach((bOff, bIdx) => {
          const cl = this.ctx.createOscillator();
          cl.type = 'square';
          cl.frequency.setValueAtTime(920 + bIdx * 370, t + bOff);
          cl.frequency.exponentialRampToValueAtTime(510 + bIdx * 190, t + bOff + 0.055);
          const cf = this.ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 1850; cf.Q.value = 5.5;
          const cg = this.ctx.createGain();
          cg.gain.setValueAtTime(0.08 * sev, t + bOff);
          cg.gain.exponentialRampToValueAtTime(0.001, t + bOff + 0.065);
          cl.connect(cf).connect(cg).connect(this.sfxGain);
          cl.start(t + bOff); cl.stop(t + bOff + 0.07);
        });

        const sk = this.ctx.createBufferSource(); sk.buffer = this.whiteBuf;
        const skF = this.ctx.createBiquadFilter(); skF.type = 'bandpass';
        skF.frequency.setValueAtTime(1560, t); skF.frequency.exponentialRampToValueAtTime(940, t + 0.21); skF.Q.value = 7.5;
        const skG = this.ctx.createGain(); skG.gain.setValueAtTime(0.22 * sev, t); skG.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
        sk.connect(skF).connect(skG).connect(this.sfxGain);
        sk.start(t); sk.stop(t + 0.24);

        if (isOffensiveCrush) {
          this.playFemalePraise('hit');
        }
      },

      playCatastrophicBossShatter() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        this._lastCrashT = undefined;
        this.playHeavyMetalCrash(1.85, false);
        const t = this.ctx.currentTime;
        SfxBank.play(SfxBank.pick('lowboom', 2), { gain: 0.8, rate: 0.9, rateVar: 0.02, bus: this.hitBus });
        SfxBank.play(SfxBank.pick('crunch', 5), { gain: 0.9, rate: 0.82, delay: 0.05 });
        this.playImpact('big', 0.7, 3);
        [0.12, 0.26, 0.41, 0.6].forEach((d, k) => SfxBank.play(SfxBank.pick('glass_heavy', 3), { gain: 0.42 - k * 0.07, delay: d, rate: 1.05 + k * 0.06, pan: (k % 2 ? 0.45 : -0.45) }));
        [0.3, 0.52, 0.8].forEach((d, k) => SfxBank.play(SfxBank.pick('metal_med', 3), { gain: 0.34 - k * 0.07, delay: d, rate: 1.1 + k * 0.1, pan: (k % 2 ? -0.6 : 0.6) }));
        this.duckMusic(0.7, 0.9);
        // Massive secondary reactor core detonation + cascading 14-piece steel/glass debris rain!
        const sub2 = this.ctx.createOscillator(); sub2.type = 'sawtooth';
        sub2.frequency.setValueAtTime(96, t + 0.06);
        sub2.frequency.exponentialRampToValueAtTime(19, t + 0.72);
        const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
        const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(6.5);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.68, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
        sub2.connect(lp).connect(sh).connect(g).connect(this.sfxGain);
        sub2.start(t + 0.06); sub2.stop(t + 0.80);

        for (let k = 0; k < 12; k++) {
          const st = t + 0.08 + k * 0.055;
          const ns = this.ctx.createBufferSource(); ns.buffer = this.whiteBuf;
          const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
          bp.frequency.value = 2200 + ((k * 1190) % 4800); bp.Q.value = 6.2;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.20 * (1 - k / 16), st);
          ng.gain.exponentialRampToValueAtTime(0.001, st + 0.11);
          ns.connect(bp).connect(ng).connect(this.sfxGain);
          ns.start(st); ns.stop(st + 0.12);
        }
      },

      playExhaustBackfirePop() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const nowMs = performance.now();
        if (nowMs - this.lastBackfireMs < 420) return;
        this.lastBackfireMs = nowMs;
        const t = this.ctx.currentTime;
        [0.0, 0.058, 0.125].forEach((off, idx) => {
          if (idx === 2 && Math.random() < 0.4) return;
          const pop = this.ctx.createBufferSource(); pop.buffer = this.whiteBuf;
          const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
          bp.frequency.setValueAtTime(340 - idx * 45, t + off); bp.Q.value = 2.0;
          const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(6.0);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.24 - idx * 0.05, t + off);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.055);
          pop.connect(bp).connect(sh).connect(g).connect(this.sfxGain);
          pop.start(t + off); pop.stop(t + off + 0.062);
        });
      },

      playCrosswindGustWhoosh(kmh, steerSigned) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
        src.playbackRate.value = 0.92 + Math.min(0.65, kmh / 240);
        const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.setValueAtTime(320, t);
        bp.frequency.exponentialRampToValueAtTime(1480 + Math.min(1200, kmh * 5), t + 0.16);
        bp.frequency.exponentialRampToValueAtTime(380, t + 0.42);
        bp.Q.value = 1.65;
        const g = this.ctx.createGain();
        const peak = Math.min(0.22, 0.06 + (kmh / 220) * 0.16);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
        if (this.ctx.createStereoPanner) {
          const pan = this.ctx.createStereoPanner();
          pan.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, (steerSigned || (Math.random() * 2 - 1)) * 0.75)), t);
          src.connect(bp).connect(pan).connect(g).connect(this.ambMasterGain);
        } else {
          src.connect(bp).connect(g).connect(this.ambMasterGain);
        }
        src.start(t); src.stop(t + 0.46);
      },

      playTramBell() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        [0, 0.16].forEach((off) => {
          [1174.66, 2349.32, 3480.0].forEach((freq, hIdx) => {
            const o = this.ctx.createOscillator();
            o.type = 'sine';
            o.frequency.setValueAtTime(freq, t + off);
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.11 / (hIdx + 1), t + off);
            g.gain.exponentialRampToValueAtTime(0.0008, t + off + 0.26);
            o.connect(g).connect(this.sfxGain);
            o.start(t + off); o.stop(t + off + 0.28);
          });
        });
      },

      playItemPickup(kind) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        SfxBank.play('break_0', { gain: 0.42, rate: 1.05 });
        SfxBank.play('coin_0', { gain: 0.65, rate: kind === 'heart' ? 0.9 : (kind === 'warp' ? 1.25 : 1.0), rateVar: 0.02, delay: 0.03 });
        if (kind === 'warp') {
          [440, 554.37, 659.25, 880, 1318.5].forEach((f, idx) => {
            const o = this.ctx.createOscillator();
            o.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
            o.frequency.setValueAtTime(f * 0.5, t);
            o.frequency.exponentialRampToValueAtTime(f * 2.0, t + 0.45);
            const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.10, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
            o.connect(lp).connect(g).connect(this.sfxGain);
            o.start(t); o.stop(t + 0.55);
          });
          return;
        }
        const notes = kind === 'heart' ? [523.25, 659.25, 783.99, 1046.5]
          : (kind === 'time' ? [587.33, 880.0, 1174.66] : [659.25, 987.77, 1318.5]);
        notes.forEach((f, i) => {
          const o = this.ctx.createOscillator(); o.type = 'triangle';
          o.frequency.setValueAtTime(f, t + i * 0.05);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.15, t + i * 0.05);
          g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.22);
          o.connect(g).connect(this.sfxGain);
          o.start(t + i * 0.05); o.stop(t + i * 0.05 + 0.24);
        });
      },

      playGravelPebblePing() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
        const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = 2800 + Math.random() * 2400; bp.Q.value = 9.5;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.065, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        src.connect(bp).connect(g).connect(this.sfxGain);
        src.start(t); src.stop(t + 0.026);
      },

      playTireScreechUTurn() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(1780, t); flt.frequency.linearRampToValueAtTime(1260, t + 0.40); flt.Q.value = 9.0;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
        src.connect(flt).connect(g).connect(this.sfxGain);
        src.start(t); src.stop(t + 0.46);
      },

      playBossNitroSurge() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const jet = this.ctx.createBufferSource(); jet.buffer = this.whiteBuf;
        const f = this.ctx.createBiquadFilter(); f.type = 'bandpass';
        f.frequency.setValueAtTime(480, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.28); f.Q.value = 2.2;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        jet.connect(f).connect(g).connect(this.sfxGain);
        jet.start(t); jet.stop(t + 0.34);
      },

      playRefreshingAeroShimmer(kmh) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const rush = this.ctx.createBufferSource(); rush.buffer = this.whiteBuf;
        const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2800 + Math.min(2000, kmh * 6), t); bp.Q.value = 3.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(Math.min(0.06, (kmh - 90) / 3000), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        rush.connect(bp).connect(g).connect(this.ambMasterGain);
        rush.start(t); rush.stop(t + 0.26);
      },

      playStopwatchTickTock(wholeSec, exactTimeLeft) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const isTick = (wholeSec % 2 === 0);
        const critical = exactTimeLeft <= 10.0;
        // Crisp mechanical chronograph escapement click + cinematic sub-bass heartbeat (Zero 8-bit beep!)
        const clk = this.ctx.createBufferSource(); clk.buffer = this.whiteBuf;
        const cf = this.ctx.createBiquadFilter(); cf.type = 'bandpass';
        cf.frequency.value = isTick ? 4400 : 3400; cf.Q.value = 7.0;
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(critical ? 0.24 : 0.14, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        clk.connect(cf).connect(cg).connect(this.sfxGain);
        clk.start(t); clk.stop(t + 0.026);

        if (critical) {
          const hb = this.ctx.createOscillator(); hb.type = 'sine';
          hb.frequency.setValueAtTime(88, t); hb.frequency.exponentialRampToValueAtTime(36, t + 0.14);
          const hg = this.ctx.createGain(); hg.gain.setValueAtTime(0.24, t); hg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          hb.connect(hg).connect(this.sfxGain);
          hb.start(t); hb.stop(t + 0.17);
        }
      },

      playSuperBoostSonicBoom(mountId) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const boom = this.ctx.createOscillator(); boom.type = 'sine';
        boom.frequency.setValueAtTime(165, t);
        boom.frequency.exponentialRampToValueAtTime(28, t + 0.42);
        const bg = this.ctx.createGain(); bg.gain.setValueAtTime(0.48, t); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
        boom.connect(bg).connect(this.sfxGain);
        boom.start(t); boom.stop(t + 0.48);
        SfxBank.play(SfxBank.pick('lowboom', 2), { gain: 0.55, rate: 1.15, rateVar: 0.03 });
        SfxBank.play('forcefield_0', { gain: 0.45, rate: 1.35, rateVar: 0.03, delay: 0.02 });
        this.duckMusic(0.35, 0.3);

        const jet = this.ctx.createBufferSource(); jet.buffer = this.whiteBuf;
        const jf = this.ctx.createBiquadFilter(); jf.type = 'bandpass';
        jf.frequency.setValueAtTime(480, t);
        jf.frequency.exponentialRampToValueAtTime(4400, t + 0.22);
        jf.frequency.exponentialRampToValueAtTime(1100, t + 0.75);
        jf.Q.value = 1.4;
        const jg = this.ctx.createGain(); jg.gain.setValueAtTime(0.38, t); jg.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
        jet.connect(jf).connect(jg).connect(this.sfxGain);
        jet.start(t); jet.stop(t + 0.80);
        this.playVoiceOrBoost(mountId);
      },

      // Pneumatic Hydraulic Suspension Launch + Air Whoosh (Replaces old `뽁뽁` sine jump!)
      playJumpSpring() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        // 1. Sub-bass suspension kick
        const sub = this.ctx.createOscillator(); sub.type = 'sine';
        sub.frequency.setValueAtTime(125, t); sub.frequency.exponentialRampToValueAtTime(46, t + 0.14);
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.28, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        sub.connect(sg).connect(this.sfxGain);
        sub.start(t); sub.stop(t + 0.17);

        // 2. Crisp pneumatic air-jet release (`푸슉!`)
        const air = this.ctx.createBufferSource(); air.buffer = this.whiteBuf;
        const af = this.ctx.createBiquadFilter(); af.type = 'bandpass';
        af.frequency.setValueAtTime(950, t); af.frequency.exponentialRampToValueAtTime(3600, t + 0.16); af.Q.value = 1.8;
        const ag = this.ctx.createGain(); ag.gain.setValueAtTime(0.22, t); ag.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
        air.connect(af).connect(ag).connect(this.sfxGain);
        air.start(t); air.stop(t + 0.21);
      },

      playDoubleJumpFlip() {
        this.playJumpSpring();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const wh = this.ctx.createBufferSource(); wh.buffer = this.noiseBuf;
        const wf = this.ctx.createBiquadFilter(); wf.type = 'bandpass';
        wf.frequency.setValueAtTime(600, t); wf.frequency.exponentialRampToValueAtTime(2800, t + 0.20); wf.Q.value = 2.0;
        const wg = this.ctx.createGain(); wg.gain.setValueAtTime(0.24, t); wg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        wh.connect(wf).connect(wg).connect(this.sfxGain);
        wh.start(t); wh.stop(t + 0.24);
      },

      playHippoBellySlam() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const sub = this.ctx.createOscillator(); sub.type = 'sine';
        sub.frequency.setValueAtTime(130, t); sub.frequency.exponentialRampToValueAtTime(24, t + 0.38);
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.48, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        sub.connect(sg).connect(this.sfxGain);
        sub.start(t); sub.stop(t + 0.44);
        this.playSplash();
      },

      playDinoRoarWave() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const r = this.ctx.createOscillator(); r.type = 'sawtooth';
        r.frequency.setValueAtTime(195, t); r.frequency.exponentialRampToValueAtTime(62, t + 0.50);
        const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(4.5);
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(980, t); flt.frequency.exponentialRampToValueAtTime(260, t + 0.50); flt.Q.value = 2.4;
        const rg = this.ctx.createGain(); rg.gain.setValueAtTime(0.34, t); rg.gain.exponentialRampToValueAtTime(0.001, t + 0.54);
        r.connect(sh).connect(flt).connect(rg).connect(this.sfxGain);
        r.start(t); r.stop(t + 0.56);
      },

      // Realistic Chassis Scrape + Heavy Thud on Damage (Zero 8-bit square beeps!)
      playDamageHit() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        SfxBank.play(SfxBank.pick('punch_heavy', 3), { gain: 0.85, rate: 0.82, bus: this.hitBus });
        // a hit with no crash of its own (a weapon) lands as hard as one
        if (this._lastCrashT === undefined || t - this._lastCrashT > 0.06) { this.playImpact('mid', 0.7); this._punch(0.5, 0.12); }
        this.duckMusic(0.45, 0.22);
        const scrape = this.ctx.createBufferSource(); scrape.buffer = this.whiteBuf;
        const sf = this.ctx.createBiquadFilter(); sf.type = 'bandpass';
        sf.frequency.setValueAtTime(1400, t); sf.frequency.exponentialRampToValueAtTime(420, t + 0.22); sf.Q.value = 2.2;
        const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(4.0);
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.30, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        scrape.connect(sf).connect(sh).connect(sg).connect(this.sfxGain);
        scrape.start(t); scrape.stop(t + 0.26);
      },

      playStageVictoryFanfare() {
        this.playMissionCompleteTrill();
      },

      playSlipstreamWhoosh() {
        this.playTrafficWhoosh();
        this.playFemalePraise('drift');
      },

      _cityMusic: null,
      // Optional per-city tracks: { "seoul-gwanghwamun": { "file": "seoul-gwanghwamun.mp3", "ko": "...", "en": "..." } }
      loadCityMusicManifest() {
        fetch('./assets/music/manifest.json', { cache: 'no-cache' })
          .then((r) => (r.ok ? r.json() : null))
          .then((m) => {
            if (!m || typeof m !== 'object') return;
            this._cityMusic = m;
            // A city picked before the list arrived is still on the embedded track: switch it now.
            if (this._bgmCity) this.setCityBgmProfile(this._bgmCity);
            this._applyEndingTrack();
          })
          .catch(() => {});
      },

      // Every track ships as Opus (.ogg, 128 kbps, a third smaller) next to the original MP3.
      // Browsers that play Opus (Android, Chrome, Firefox, recent Safari) get the .ogg; the app
      // bundle carries only the .ogg files.
      _musicFile(name) {
        if (this._opusOk == null) {
          try { this._opusOk = !!(this.audioEl && this.audioEl.canPlayType('audio/ogg; codecs="opus"')); } catch (e) { this._opusOk = false; }
        }
        return this._opusOk ? name.replace(/\.mp3$/i, '.ogg') : name;
      },

      setCityBgmProfile(city) {
        this._bgmCity = city || null;
        const cid = (city && city.id) || 'seoul-gwanghwamun';
        const prof = CITY_BGM_PROFILES[cid] || CITY_BGM_PROFILES['seoul-gwanghwamun'];
        this.cityBaseRate = 1.0;  // tracks play at their own pitch

        const badgeEl = document.getElementById('lobbyCityBgmBadge');
        if (badgeEl) {
          const label = (typeof app !== 'undefined' && app.lang === 'en') ? prof.en : prof.ko;
          badgeEl.textContent = `🎵 ${label}`;
        }

        // Per-city soundtrack (assets/music/manifest.json) wins over the shared regional loops.
        // Lookup order: this city's own track, then its region ("asia", "europe", ...), then "default".
        // City Drive has its own travel tune in every city.
        const m = this._cityMusic || null;
        const region = (prof.asset || '').replace('lyria_bgm_', '').replace('lyria_', '');
        const drive = typeof app !== 'undefined' && !!app.cityDrive && m && m.city_drive;
        const cityTrack = drive ? m.city_drive : (m && (m[cid] || (prof.asset !== 'lyria_combat_bgm' && (m[region] || m['default']))));
        if (cityTrack && this.audioEl) {
          const key = drive ? 'drive' : 'city:' + cid;
          if (this.activeBgmAssetKey !== key) {
            this.activeBgmAssetKey = key;
            const wasPlaying = !this.audioEl.paused;
            this.audioEl.trim = Number(cityTrack.gain) > 0 ? Number(cityTrack.gain) : 1;
            this.audioEl.src = './assets/music/' + this._musicFile(cityTrack.file || (cid + '.mp3'));
            this.audioEl.loop = true;
            try { this.audioEl.playbackRate = 1.0; } catch (e) {}
            if (wasPlaying || (this.ready && this.bgmOn && !this.muted && this.bgmMode === 'combat')) this.audioEl.play().catch(() => {});
          }
          const badge2 = document.getElementById('lobbyCityBgmBadge');
          if (badge2) badge2.textContent = `🎵 ${(typeof app !== 'undefined' && app.lang === 'en') ? (cityTrack.en || prof.en) : (cityTrack.ko || prof.ko)}`;
          this._ensureBgmPlaying();
          return;
        }
        if (typeof GEMINI_AUDIO_ASSETS !== 'undefined') {
          const nextKey = GEMINI_AUDIO_ASSETS[prof.asset] ? prof.asset : 'lyria_combat_bgm';
          if (this.audioEl && this.activeBgmAssetKey !== nextKey) {
            this.activeBgmAssetKey = nextKey;
            const wasPlaying = !this.audioEl.paused;
            this.audioEl.trim = 1;
            this.audioEl.src = GEMINI_AUDIO_ASSETS[nextKey];
            this.audioEl.loop = true;
            try {
              this.audioEl.preservesPitch = false;
              this.audioEl.webkitPreservesPitch = false;
              this.audioEl.playbackRate = this.cityBaseRate;
            } catch (e) {}
            if (wasPlaying || (this.ready && this.bgmOn && !this.muted && this.bgmMode === 'combat')) {
              this.audioEl.play().catch(() => {});
            }
          } else if (this.audioEl) {
            try { this.audioEl.playbackRate = this.cityBaseRate; } catch (e) {}
          }
        }
        this._ensureBgmPlaying();

        // Subtle regional melodic arrival motif when previewing cities on the Globe!
        if (this.ready && this.ctx && !this.muted && this.bgmOn && Array.isArray(prof.notes)) {
          const t = this.ctx.currentTime;
          prof.notes.slice(0, 4).forEach((hz, idx) => {
            const st = t + idx * 0.055;
            const o = this.ctx.createOscillator();
            o.type = idx % 2 === 0 ? 'triangle' : 'sine';
            o.frequency.setValueAtTime(hz, st);
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.045, st);
            g.gain.exponentialRampToValueAtTime(0.0008, st + 0.22);
            o.connect(g).connect(this.ambMasterGain);
            o.start(st); o.stop(st + 0.24);
          });
        }
      },

      nextRadioTrack() {
        this._ensureBgmPlaying();
      },

      _initContinuousChannels() {
        const ctx = this.ctx;
        const wAirSrc = ctx.createBufferSource();
        wAirSrc.buffer = this.noiseBuf; wAirSrc.loop = true; wAirSrc.playbackRate.value = 1.38;
        this.breezeFilter = ctx.createBiquadFilter();
        this.breezeFilter.type = 'bandpass'; this.breezeFilter.frequency.value = 2450; this.breezeFilter.Q.value = 0.60;
        this.breezeGain = ctx.createGain(); this.breezeGain.gain.value = 0;
        if (ctx.createStereoPanner) {
          this.breezePan = ctx.createStereoPanner();
          wAirSrc.connect(this.breezeFilter).connect(this.breezePan).connect(this.breezeGain).connect(this.ambMasterGain);
        } else {
          wAirSrc.connect(this.breezeFilter).connect(this.breezeGain).connect(this.ambMasterGain);
        }
        wAirSrc.start();

        const wSrc = ctx.createBufferSource();
        wSrc.buffer = this.noiseBuf; wSrc.loop = true;
        this.windFilter = ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 520; this.windFilter.Q.value = 0.78;
        this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
        wSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambMasterGain);
        wSrc.start();

        const ambSrc = ctx.createBufferSource();
        ambSrc.buffer = this.noiseBuf; ambSrc.loop = true; ambSrc.playbackRate.value = 0.78;
        this.cityAmbFilter = ctx.createBiquadFilter();
        this.cityAmbFilter.type = 'bandpass'; this.cityAmbFilter.frequency.value = 460; this.cityAmbFilter.Q.value = 0.7;
        this.cityAmbGain = ctx.createGain(); this.cityAmbGain.gain.value = 0;
        ambSrc.connect(this.cityAmbFilter).connect(this.cityAmbGain).connect(this.ambMasterGain);
        ambSrc.start();

        const waveSrc = ctx.createBufferSource();
        waveSrc.buffer = this.noiseBuf; waveSrc.loop = true; waveSrc.playbackRate.value = 0.96;
        this.waveFilter = ctx.createBiquadFilter();
        this.waveFilter.type = 'bandpass'; this.waveFilter.frequency.value = 880; this.waveFilter.Q.value = 0.68;
        this.waveGain = ctx.createGain(); this.waveGain.gain.value = 0;
        waveSrc.connect(this.waveFilter).connect(this.waveGain).connect(this.ambMasterGain);
        waveSrc.start();

        const rainSrc = ctx.createBufferSource();
        rainSrc.buffer = this.noiseBuf; rainSrc.loop = true; rainSrc.playbackRate.value = 1.48;
        const rainFilt = ctx.createBiquadFilter();
        rainFilt.type = 'bandpass'; rainFilt.frequency.value = 3100; rainFilt.Q.value = 0.65;
        this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
        rainSrc.connect(rainFilt).connect(this.rainGain).connect(this.ambMasterGain);
        rainSrc.start();

        this.engOsc1 = ctx.createOscillator(); this.engOsc1.type = 'sawtooth';
        this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'triangle';
        this.engOsc3 = ctx.createOscillator(); this.engOsc3.type = 'sawtooth';
        this.engOsc4 = ctx.createOscillator(); this.engOsc4.type = 'square';
        const g1 = ctx.createGain(); g1.gain.value = 0.62;
        const g2 = ctx.createGain(); g2.gain.value = 0.80;
        const g3 = ctx.createGain(); g3.gain.value = 0.38;
        const g4 = ctx.createGain(); g4.gain.value = 0.18;
        const shaper = ctx.createWaveShaper(); shaper.curve = this._makeWarmDriveCurve(4.4);
        this.engFormant = ctx.createBiquadFilter(); this.engFormant.type = 'peaking'; this.engFormant.frequency.value = 240; this.engFormant.gain.value = 5.5; this.engFormant.Q.value = 1.8;
        this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 380; this.engFilter.Q.value = 3.1;
        this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
        this.engOsc1.connect(g1).connect(shaper);
        this.engOsc2.connect(g2).connect(shaper);
        this.engOsc3.connect(g3).connect(shaper);
        this.engOsc4.connect(g4).connect(shaper);
        shaper.connect(this.engFormant).connect(this.engFilter).connect(this.engGain).connect(this.driveBus);
        this.engOsc1.start(); this.engOsc2.start(); this.engOsc3.start(); this.engOsc4.start();

        const sSrc = ctx.createBufferSource(); sSrc.buffer = this.noiseBuf; sSrc.loop = true;
        this.screechFilter = ctx.createBiquadFilter(); this.screechFilter.type = 'bandpass'; this.screechFilter.frequency.value = 1680; this.screechFilter.Q.value = 9.0;
        this.screechGain = ctx.createGain(); this.screechGain.gain.value = 0;
        sSrc.connect(this.screechFilter).connect(this.screechGain).connect(this.driveBus);
        sSrc.start();

        const tSrc = ctx.createBufferSource(); tSrc.buffer = this.noiseBuf; tSrc.loop = true;
        this.tireFilter = ctx.createBiquadFilter(); this.tireFilter.type = 'bandpass'; this.tireFilter.frequency.value = 980; this.tireFilter.Q.value = 2.2;
        this.tireGain = ctx.createGain(); this.tireGain.gain.value = 0;
        tSrc.connect(this.tireFilter).connect(this.tireGain).connect(this.driveBus);
        tSrc.start();

        // Continuous Ground-Contact Asphalt Rolling & Off-Road Gravel Friction Channels!
        const rSrc = ctx.createBufferSource(); rSrc.buffer = this.noiseBuf; rSrc.loop = true; rSrc.playbackRate.value = 0.62;
        this.roadRollFilter = ctx.createBiquadFilter(); this.roadRollFilter.type = 'bandpass'; this.roadRollFilter.frequency.value = 240; this.roadRollFilter.Q.value = 1.45;
        this.roadRollGain = ctx.createGain(); this.roadRollGain.gain.value = 0;
        rSrc.connect(this.roadRollFilter).connect(this.roadRollGain).connect(this.driveBus);
        rSrc.start();

        const gSrc = ctx.createBufferSource(); gSrc.buffer = this.whiteBuf; gSrc.loop = true; gSrc.playbackRate.value = 0.85;
        this.gravelFilter = ctx.createBiquadFilter(); this.gravelFilter.type = 'bandpass'; this.gravelFilter.frequency.value = 1480; this.gravelFilter.Q.value = 1.8;
        this.gravelGain = ctx.createGain(); this.gravelGain.gain.value = 0;
        gSrc.connect(this.gravelFilter).connect(this.gravelGain).connect(this.driveBus);
        gSrc.start();
      },

      playCurbSuspensionThump(intensity) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const mag = Math.min(1.2, Math.max(0.2, intensity || 0.5));
        // Sub-chassis suspension thump + rubber sidewall slap!
        const osc = this.ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.setValueAtTime(118, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.095);
        const og = this.ctx.createGain();
        og.gain.setValueAtTime(0.24 * mag, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.105);
        osc.connect(og).connect(this.sfxGain);
        osc.start(t); osc.stop(t + 0.11);

        const slap = this.ctx.createBufferSource(); slap.buffer = this.noiseBuf;
        const sf = this.ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 620; sf.Q.value = 2.0;
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.11 * mag, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        slap.connect(sf).connect(sg).connect(this.sfxGain);
        slap.start(t); slap.stop(t + 0.06);
      },

      // The driving sound (engine bed, wind, tyres, road) plays only in frames that drive it. Called
      // first in every game-loop frame: a frame after one that did not drive it silences it, so a
      // scene that never calls updateFrame (a podium, a menu, a cinematic) is quiet without having
      // to switch the engine off itself. Loops kept going by other code (the flight's thrust) stay.
      beginFrame() {
        if (typeof SfxBank !== 'undefined') SfxBank.beginFrame();
        if (this.ready && this.ctx) this._toneFrame();
        if (!this._driven && this.ready && this.ctx) this._silenceDriveSynth(this.ctx.currentTime);
        this._driven = false;
      },
      _silenceDriveSynth(now) {
        this.breezeGain.gain.setTargetAtTime(0, now, 0.08);
        this.windGain.gain.setTargetAtTime(0, now, 0.08);
        this.cityAmbGain.gain.setTargetAtTime(0, now, 0.1);
        this.waveGain.gain.setTargetAtTime(0, now, 0.1);
        this.rainGain.gain.setTargetAtTime(0, now, 0.1);
        this.engGain.gain.setTargetAtTime(0, now, 0.08);
        this.screechGain.gain.setTargetAtTime(0, now, 0.06);
        this.tireGain.gain.setTargetAtTime(0, now, 0.08);
        if (this.roadRollGain) this.roadRollGain.gain.setTargetAtTime(0, now, 0.06);
        if (this.gravelGain) this.gravelGain.gain.setTargetAtTime(0, now, 0.06);
      },

      updateFrame(mountId, kmh, isGas, steerSigned, isDrifting, activeDriving, nearWaterFactor, slipRatio, surfKind, grounded) {
        if (!this.ready || !this.ctx) return;
        const now = this.ctx.currentTime;
        const steerAbs = Math.abs(steerSigned || 0);
        const slip = Math.min(1.35, Math.max(0, slipRatio || 0));
        const isGrounded = (grounded !== false);

        if (!activeDriving || this.muted || !this.sfxOn) {
          SfxBank.silenceLoops();
          this._silenceDriveSynth(now);
          this.updateTensionTempo(50, false);
          return;
        }
        this._driven = true;

        this._updateRecordedLoops(mountId, kmh, isGas, isDrifting, slip, surfKind, isGrounded);

        const airBoost = (!isGrounded ? 0.32 : 0) + ((typeof app !== 'undefined' && (app.superDashTimer > 0 || app.boostTimer > 0)) ? 0.42 : 0);
        const breezeNorm = Math.min(2.15, 0.18 + kmh / 42 + airBoost);
        // Airy, rolling wind instead of a flat hiss: lower band, slow swells layered with a faster flutter.
        const swell = 1 + 0.32 * Math.sin(now * 0.9) * Math.sin(now * 0.37 + 1.3);
        const gustWave = 1 + Math.sin(now * 3.8) * 0.12;
        // City Drive: an open-air breeze you feel even at an easy pace, bright rather than rumbling,
        // in long slow gusts that drift from side to side.
        const drive = typeof app !== 'undefined' && !!app.cityDrive;
        const gust = drive ? (0.8 + 0.4 * (0.5 + 0.5 * Math.sin(now * 0.52)) * (0.7 + 0.3 * Math.sin(now * 0.21 + 0.8))) : 1;
        if (drive) {
          this.breezeFilter.Q.setTargetAtTime(0.42, now, 0.3);
          this.breezeFilter.frequency.setTargetAtTime((2400 + Math.min(kmh, 140) * 10) * (0.9 + 0.15 * gust), now, 0.25);
          this.breezeGain.gain.setTargetAtTime((0.07 + Math.min(0.04, kmh / 2500)) * gust, now, 0.25);
        } else {
          this.breezeFilter.Q.setTargetAtTime(0.60, now, 0.3);
          this.breezeFilter.frequency.setTargetAtTime((900 + breezeNorm * 1500) * gustWave, now, 0.08);
          this.breezeGain.gain.setTargetAtTime(Math.min(0.12, breezeNorm * 0.06) * swell, now, 0.12);
        }
        if (this.breezePan) {
          const sway = drive ? 0.45 * Math.sin(now * 0.29) : 0;
          this.breezePan.pan.setTargetAtTime(Math.max(-0.90, Math.min(0.90, sway - steerSigned * 0.68)), now, drive ? 0.3 : 0.06);
        }

        const wRatio = Math.min(2.1, Math.max(0.08, Math.pow(kmh / 68, 1.15) + airBoost));
        this.windFilter.frequency.setTargetAtTime((240 + wRatio * 820) * (0.9 + 0.1 * swell), now, 0.08);
        this.windGain.gain.setTargetAtTime(Math.min(0.13, wRatio * 0.08) * swell * (drive ? 0.55 : 1), now, 0.12);

        // (Periodic gust whooshes, aero shimmers and leaf rustles were constant bursts of filtered
        // white noise that read as static; they are gone.)

        const wProx = Math.max(0, nearWaterFactor || 0);   // no surf in a city without a shore
        const isRaining = WEATHER_MODES[app.weatherIdx].id === 'rain';
        this.cityAmbGain.gain.setTargetAtTime(0.05, now, 0.15);
        this.waveFilter.frequency.setTargetAtTime(680 + Math.sin(now * 0.85) * 310, now, 0.2);
        this.waveGain.gain.setTargetAtTime(wProx * (0.19 + Math.sin(now * 0.85) * 0.05), now, 0.2);
        this.rainGain.gain.setTargetAtTime(isRaining ? 0.09 : 0.0, now, 0.2);

        if (mountId === 'car') {
          const gears = [0, 42, 84, 128, 178, 320];
          let g = 0;
          while (g < 4 && kmh > gears[g + 1]) g++;
          if (g > this.lastGear && kmh > 28) this.playTurboShift();
          this.lastGear = g;
          if (this.wasGasPrev && !isGas && kmh > 85) {
            this.playExhaustBackfirePop();
          }
          this.wasGasPrev = Boolean(isGas);
          const gFloor = gears[g] * 0.66;
          const rpmNorm = Math.min(1.32, Math.max(0.20, (kmh - gFloor) / (gears[g + 1] - gFloor)));
          const dashPitch = (typeof app !== 'undefined' && app.superDashTimer > 0) ? 44 : ((typeof app !== 'undefined' && app.boostTimer > 0) ? 24 : 0);
          const f0 = 58 + rpmNorm * 205 + (isGas ? 24 : 0) + dashPitch;
          const redlineJit = rpmNorm > 1.05 ? Math.sin(now * 58) * 4.5 : 0;
          this.engOsc1.frequency.setTargetAtTime(f0 + redlineJit, now, 0.035);
          this.engOsc2.frequency.setTargetAtTime(f0 * 0.5, now, 0.035);
          this.engOsc3.frequency.setTargetAtTime(f0 * 1.498, now, 0.035);
          if (this.engOsc4) this.engOsc4.frequency.setTargetAtTime(f0 * 2.01, now, 0.035);
          if (this.engFormant) this.engFormant.frequency.setTargetAtTime(195 + rpmNorm * 310, now, 0.04);
          this.engFilter.frequency.setTargetAtTime(isGas ? 760 + rpmNorm * 1950 : 310 + rpmNorm * 420, now, 0.045);
          this.engGain.gain.setTargetAtTime(isGas ? 0.05 : (kmh > 5 ? 0.024 : 0.014), now, 0.045);   // a bed under the recorded engine, never over the music

          const squeal = (isGrounded && kmh > 24 && (slip > 0.24 || isDrifting))
            ? Math.min(0.19, 0.03 + slip * 0.13 + (kmh / 190) * 0.05)
            : 0;
          this.screechFilter.frequency.setTargetAtTime(1320 + slip * 540 + Math.sin(now * 26) * 65, now, 0.04);
          this.screechGain.gain.setTargetAtTime(squeal, now, 0.035);
        } else {
          this.engGain.gain.setTargetAtTime(0, now, 0.05);
          const scrub = (isGrounded && kmh > 22 && (slip > 0.28 || isDrifting))
            ? Math.min(0.095, 0.02 + slip * 0.065)
            : 0;
          this.screechFilter.frequency.setTargetAtTime(mountId === 'bike' ? 1580 : 920 + slip * 320, now, 0.05);
          this.screechGain.gain.setTargetAtTime(scrub, now, 0.045);
        }

        // Tactile Distinct 4-Surface Contact Audio: Asphalt Hum vs Gravel Crunch/Pebbles vs Water Hydro-Rush vs Off-Road Turf!
        if (this.roadRollGain && this.gravelGain) {
          if (!isGrounded || kmh < 3) {
            this.roadRollGain.gain.setTargetAtTime(0, now, 0.05);
            this.gravelGain.gain.setTargetAtTime(0, now, 0.05);
          } else if (surfKind === 'water') {
            const wNorm = Math.min(1.4, kmh / 95);
            this.roadRollFilter.frequency.setTargetAtTime(420 + wNorm * 380, now, 0.05);
            this.roadRollGain.gain.setTargetAtTime(wNorm * 0.14, now, 0.05);
            this.gravelFilter.frequency.setTargetAtTime(2150 + Math.sin(now * 14) * 380, now, 0.05);
            this.gravelGain.gain.setTargetAtTime(wNorm * 0.16, now, 0.05);
          } else if (surfKind === 'gravel') {
            const gNorm = Math.min(1.45, kmh / 95);
            this.roadRollFilter.frequency.setTargetAtTime(290 + gNorm * 260, now, 0.05);
            this.roadRollGain.gain.setTargetAtTime(gNorm * 0.12, now, 0.05);
            this.gravelFilter.frequency.setTargetAtTime(1750 + gNorm * 950 + Math.sin(now * 42) * 240, now, 0.04);
            this.gravelGain.gain.setTargetAtTime(gNorm * 0.17, now, 0.04);
            if (kmh > 28 && now > this.pebbleClock) {
              this.pebbleClock = now + Math.max(0.045, 0.18 - kmh / 900);
              this.playGravelPebblePing();
            }
          } else if (surfKind === 'offroad') {
            const oNorm = Math.min(1.4, kmh / 100);
            this.roadRollFilter.frequency.setTargetAtTime(145 + oNorm * 190, now, 0.05);
            // Grass and dirt: a deeper rumble with a louder, rustling grit layer on top.
            this.roadRollGain.gain.setTargetAtTime(oNorm * 0.21, now, 0.05);
            this.gravelFilter.frequency.setTargetAtTime(1150 + oNorm * 620 + Math.sin(now * 23) * 180, now, 0.05);
            this.gravelGain.gain.setTargetAtTime(oNorm * 0.2, now, 0.05);
          } else {
            const rollNorm = Math.min(1.4, kmh / 115);
            const wheelWeight = mountId === 'car' ? 1.0 : (mountId === 'bike' ? 0.62 : 0.45);
            this.roadRollFilter.frequency.setTargetAtTime(215 + rollNorm * 340, now, 0.06);
            this.roadRollGain.gain.setTargetAtTime(rollNorm * 0.2 * wheelWeight, now, 0.05);
            const gritVol = surfKind === 'wet' ? (rollNorm * 0.05) : (slip > 0.45 ? slip * 0.03 : 0);
            this.gravelFilter.frequency.setTargetAtTime(surfKind === 'wet' ? 2450 : 1380, now, 0.05);
            this.gravelGain.gain.setTargetAtTime(gritVol, now, 0.05);
          }
        }

        if (mountId === 'bike' && isGrounded && kmh > 3) {
          const bNorm = Math.min(1.3, kmh / 58);
          this.tireFilter.frequency.setTargetAtTime(680 + bNorm * 840, now, 0.07);
          this.tireGain.gain.setTargetAtTime(bNorm * 0.22, now, 0.07);
        } else {
          this.tireGain.gain.setTargetAtTime(0, now, 0.06);
        }
      },

      // Recorded engine bed (car), rocket thrust while boosting, tyre skid on tarmac.
      _updateRecordedLoops(mountId, kmh, isGas, isDrifting, slip, surfKind, grounded) {
        const boosting = (typeof app !== 'undefined') && (app.boostTimer > 0 || app.superDashTimer > 0 || app.hyperWarpTimer > 0);
        const superOn = (typeof app !== 'undefined') && (app.superDashTimer > 0 || app.hyperWarpTimer > 0);
        const eng = SfxBank.loop('engine_loop');
        if (mountId === 'car') {
          const rpm = Math.min(1.25, 0.25 + kmh / 190);
          eng.set(isGas ? 0.20 : 0.10, 0.62 + rpm * 0.78 + (boosting ? 0.12 : 0), isGas ? 5200 : 1600, 0.05);
        } else {
          eng.set(0, 1, 0, 0.1);
        }
        const thr = SfxBank.loop('thrust_loop');
        thr.set(boosting ? (superOn ? 0.62 : 0.42) : 0, superOn ? 1.22 : 1.0, superOn ? 12000 : 7500, boosting ? 0.03 : 0.18);
        const wheeled = (mountId === 'car' || mountId === 'bike');
        const tarmac = (surfKind === 'asphalt' || !surfKind);
        const skidAmt = (wheeled && grounded && tarmac && kmh > 30) ? Math.max(isDrifting ? 0.55 : 0, Math.min(1, (slip - 0.35) * 1.6)) : 0;
        SfxBank.loop('skid_loop').set(skidAmt * 0.34, 0.9 + Math.min(0.3, kmh / 600), 9000, 0.05);
      },

      _playLeafRustle(strength) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(3800, t); flt.frequency.exponentialRampToValueAtTime(1750, t + 0.24); flt.Q.value = 1.5;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.042 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        src.connect(flt).connect(g).connect(this.ambMasterGain);
        src.start(t); src.stop(t + 0.28);
      },

      playFootstep(mountId, onTurf, inWater, alt, surfKind) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const isGravel = (surfKind === 'gravel');
        if (inWater) {
          const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
          const f = this.ctx.createBiquadFilter(); f.type = 'bandpass';
          f.frequency.setValueAtTime(mountId === 'hippo' ? 380 : 540, t);
          f.frequency.exponentialRampToValueAtTime(1920, t + 0.19);
          const g = this.ctx.createGain(); g.gain.setValueAtTime(mountId === 'hippo' ? 0.36 : 0.26, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          src.connect(f).connect(g).connect(this.sfxGain);
          src.start(t); src.stop(t + 0.23);

          const th = this.ctx.createOscillator(); th.type = 'sine';
          th.frequency.setValueAtTime(95, t); th.frequency.exponentialRampToValueAtTime(34, t + 0.12);
          const tg = this.ctx.createGain(); tg.gain.setValueAtTime(0.24, t); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
          th.connect(tg).connect(this.sfxGain);
          th.start(t); th.stop(t + 0.14);
          return;
        }
        if (mountId === 'hippo') {
          // Heavy amphibious pachyderm thud + leathery pad slap (`쿵! 퍽!`)!
          const sub = this.ctx.createOscillator(); sub.type = 'sine';
          sub.frequency.setValueAtTime(alt ? 112 : 96, t); sub.frequency.exponentialRampToValueAtTime(28, t + 0.16);
          const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(3.4);
          const g = this.ctx.createGain(); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
          sub.connect(sh).connect(g).connect(this.sfxGain);
          sub.start(t); sub.stop(t + 0.19);

          const pad = this.ctx.createBufferSource(); pad.buffer = this.noiseBuf;
          const pf = this.ctx.createBiquadFilter(); pf.type = 'bandpass'; pf.frequency.value = onTurf ? 420 : 680; pf.Q.value = 1.9;
          const pg = this.ctx.createGain(); pg.gain.setValueAtTime(0.18, t); pg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
          pad.connect(pf).connect(pg).connect(this.sfxGain);
          pad.start(t); pad.stop(t + 0.095);
        } else if (mountId === 'dino') {
          // Earth-shaking Jurassic predator stomp + sharp raptor talon click (`쿠쿵—착!`)!
          const sub = this.ctx.createOscillator(); sub.type = 'sine';
          sub.frequency.setValueAtTime(alt ? 92 : 82, t); sub.frequency.exponentialRampToValueAtTime(20, t + 0.26);
          const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(4.2);
          const g = this.ctx.createGain(); g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
          sub.connect(sh).connect(g).connect(this.sfxGain);
          sub.start(t); sub.stop(t + 0.29);

          const claw = this.ctx.createBufferSource(); claw.buffer = this.whiteBuf;
          const cf = this.ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = isGravel ? 2900 : 2250; cf.Q.value = 5.2;
          const cg = this.ctx.createGain(); cg.gain.setValueAtTime(0.16, t + 0.012); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
          claw.connect(cf).connect(cg).connect(this.sfxGain);
          claw.start(t + 0.012); claw.stop(t + 0.062);
        }
      },

      playVoiceOrBoost(mountId) {
        this.unlock();
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        if (mountId === 'car') {
          this.playTurboShift();
          const rev = this.ctx.createOscillator(); rev.type = 'sawtooth';
          rev.frequency.setValueAtTime(110, t); rev.frequency.exponentialRampToValueAtTime(295, t + 0.18); rev.frequency.exponentialRampToValueAtTime(135, t + 0.38);
          const sh = this.ctx.createWaveShaper(); sh.curve = this._makeWarmDriveCurve(3.8);
          const rf = this.ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 1750;
          const rg = this.ctx.createGain(); rg.gain.setValueAtTime(0.22, t); rg.gain.exponentialRampToValueAtTime(0.001, t + 0.40);
          rev.connect(sh).connect(rf).connect(rg).connect(this.sfxGain);
          rev.start(t); rev.stop(t + 0.42);
        } else if (mountId === 'bike') {
          // Crisp carbon sprint aero rush + brass bell ping
          this.playTrafficWhoosh();
          [1760, 2637].forEach((f, hIdx) => {
            const o = this.ctx.createOscillator(); o.type = 'sine';
            o.frequency.setValueAtTime(f, t);
            const g = this.ctx.createGain(); g.gain.setValueAtTime(0.10 / (hIdx + 1), t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
            o.connect(g).connect(this.sfxGain);
            o.start(t); o.stop(t + 0.30);
          });
        } else if (mountId === 'dino') {
          this.playDinoRoarWave();
        }
      },

      playBikeAction(isPedalStroke) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.value = isPedalStroke ? 2350 : 4950;
        flt.Q.value = isPedalStroke ? 3.2 : 9.0;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(isPedalStroke ? 0.055 : 0.040, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + (isPedalStroke ? 0.048 : 0.016));
        src.connect(flt).connect(g).connect(this.sfxGain);
        src.start(t); src.stop(t + 0.055);
      },

      playTurboShift() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf;
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(3400, t); flt.frequency.exponentialRampToValueAtTime(1250, t + 0.14); flt.Q.value = 4.0;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        src.connect(flt).connect(g).connect(this.sfxGain);
        src.start(t); src.stop(t + 0.17);
      },

      playCollisionImpact(intensity, kind) {
        if (kind === 'vehicle' || intensity >= 0.55) {
          this.playHeavyMetalCrash(intensity, false);
          return;
        }
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const mag = Math.min(1.4, Math.max(0.25, intensity));
        SfxBank.play(SfxBank.pick('metal_med', 3), { gain: 0.14 + mag * 0.3, rate: 1.0 + (0.5 - mag) * 0.3 });
        const cr = this.ctx.createBufferSource(); cr.buffer = this.whiteBuf;
        const cf = this.ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 950; cf.Q.value = 1.6;
        const cg = this.ctx.createGain(); cg.gain.setValueAtTime(0.32 * mag, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        cr.connect(cf).connect(cg).connect(this.sfxGain);
        cr.start(t); cr.stop(t + 0.20);
      },

      playTrafficWhoosh() {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(260, t); flt.frequency.exponentialRampToValueAtTime(980, t + 0.11); flt.frequency.exponentialRampToValueAtTime(220, t + 0.28);
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.10); g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
        src.connect(flt).connect(g).connect(this.ambMasterGain);
        src.start(t); src.stop(t + 0.32);
      },

      // Water impact: a low thump of the hull hitting, a broad crash of water that falls in pitch,
      // then a hiss of spray raining back down. power 0..1.6 (omitted: a medium splash).
      playSplash(power) {
        if (!this.ready || this.muted || !this.sfxOn) return;
        const p = Math.max(0.25, Math.min(1.6, power === undefined ? 0.7 : power)), t = this.ctx.currentTime;
        const noise = (type, f0, f1, q, g0, dur, delay) => {
          const src = this.ctx.createBufferSource(); src.buffer = this.whiteBuf; src.loop = true;
          const flt = this.ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
          const st = t + (delay || 0);
          flt.frequency.setValueAtTime(f0, st); flt.frequency.exponentialRampToValueAtTime(f1, st + dur);
          const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(g0, st + 0.012); g.gain.exponentialRampToValueAtTime(0.001, st + dur);
          src.connect(flt).connect(g).connect(this.sfxGain);
          src.start(st); src.stop(st + dur + 0.02);
        };
        noise('lowpass', 2600 + p * 1400, 320, 0.7, 0.34 * Math.min(1.2, p + 0.2), 0.45 + p * 0.3);            // crash
        noise('bandpass', 1300, 420, 1.1, 0.2 * p, 0.5);                                                         // body
        noise('highpass', 5200, 3200, 0.5, 0.11 * p, 0.7 + p * 0.5, 0.12);                                       // spray coming down
        const sub = this.ctx.createOscillator(); sub.type = 'sine';
        sub.frequency.setValueAtTime(110, t); sub.frequency.exponentialRampToValueAtTime(42, t + 0.22);
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.3 * Math.min(1, p), t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        sub.connect(sg).connect(this.sfxGain); sub.start(t); sub.stop(t + 0.28);
      },

      playBoostEmptyClick() {
        if (!this.ready || !this.ctx || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator(); osc.type = 'triangle';
        osc.frequency.setValueAtTime(195, t); osc.frequency.exponentialRampToValueAtTime(92, t + 0.11);
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(g).connect(this.sfxGain);
        osc.start(t); osc.stop(t + 0.13);
      },

      playReflexBulletTimeCue() {
        if (!this.ready || !this.ctx || this.muted || !this.sfxOn) return;
        const t = this.ctx.currentTime;
        const sub = this.ctx.createOscillator(); sub.type = 'sine';
        sub.frequency.setValueAtTime(145, t); sub.frequency.exponentialRampToValueAtTime(42, t + 0.36);
        const sg = this.ctx.createGain(); sg.gain.setValueAtTime(0.38, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        sub.connect(sg).connect(this.sfxGain);
        sub.start(t); sub.stop(t + 0.40);

        const shim = this.ctx.createOscillator(); shim.type = 'sine';
        shim.frequency.setValueAtTime(880, t); shim.frequency.exponentialRampToValueAtTime(520, t + 0.28);
        const hg = this.ctx.createGain(); hg.gain.setValueAtTime(0.14, t); hg.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
        shim.connect(hg).connect(this.sfxGain);
        shim.start(t); shim.stop(t + 0.32);
      },

      setMuted(m) {
        this.muted = m;
        if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(m ? 0 : 0.98, this.ctx.currentTime, 0.04);
        this._ensureBgmPlaying();
      },

      setSfxOn(on) {
        this.sfxOn = on;
        if (this.ctx) {
          this.sfxGain.gain.setTargetAtTime(on ? 0.98 : 0, this.ctx.currentTime, 0.04);
          this.ambMasterGain.gain.setTargetAtTime(on ? 1.38 : 0, this.ctx.currentTime, 0.04);
          this.driveMute.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.04);
          if (this.hitMute) this.hitMute.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.04);
        }
      },

      setBgmOn(on) {
        this.bgmOn = on;
        if (!on) {
          if (this.audioEl) this.audioEl.pause();
          if (this.endingAudioEl) this.endingAudioEl.pause();
          if (this._podiumEl) this._podiumEl.pause();
        } else {
          this._ensureBgmPlaying();
        }
      }
    };
