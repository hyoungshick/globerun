# GlobeRun story: "The Cryo Core" (남극 코어 이야기).
# Each scene is a list of panels. Each panel has one image and one spoken line.
#   id      : file stem. Image -> tools/story/art/<id>.png, voice -> assets/voice/story_<id>_0.mp3
#   speaker : narrator | echo | titan   (the hero never speaks)
#   en      : spoken line (audio is English only)
#   ko      : Korean subtitle
#   mood    : delivery note for the voice
#   picture : what the image must show (see GEMINI_STORY_TASK.md for style and characters)

SPEAKERS = {
    # Gemini prebuilt voices. Audition alternatives if these do not fit.
    'narrator': {'voice': 'Charon', 'direction': (
        "You are the narrator of an animated family adventure film about a racing hero. "
        "Warm, clear storyteller voice with a sense of wonder. Medium pace, natural pauses at commas. "
        "No whisper, no laughter. Say exactly the line below and nothing else.")},
    'echo': {'voice': 'Kore', 'direction': (
        "You are ECHO, the young mission-control operator of the HERSOFT racing team, talking over the radio "
        "to the racer. Bright, quick and confident, caring about the racer. "
        "No laughter, no whisper. Say exactly the line below and nothing else.")},
    'titan': {'voice': 'Fenrir', 'direction': (
        "You are the CRYO TITAN, an ancient ice giant villain in a family adventure game. "
        "Slow, deep, cold and commanding, like a glacier speaking. Menacing but not gory or scary for kids. "
        "No growling noises, no laughter. Say exactly the line below and nothing else.")},
}

SCENES = {
    # Plays once, right after the title screen on a new save (before the tutorial).
    'opening': [
        {'id': 'op1', 'speaker': 'narrator', 'mood': 'Mysterious, slow start.',
         'en': 'Deep under the Antarctic ice, something woke up.',
         'ko': '남극의 얼음 깊은 곳에서 무언가가 깨어났다.',
         'picture': 'Night over the Antarctic ice shelf with green aurora. Under the cracked ice glows a huge '
                    'ice-blue crystal core (the Cryo Core), light pulsing through the cracks. No characters.'},
        {'id': 'op2', 'speaker': 'narrator', 'mood': 'Growing tension.',
         'en': 'The Cryo Core sent its cold light across the world.',
         'ko': '크라이오 코어는 차가운 빛을 온 세계로 쏘아 보냈다.',
         'picture': 'A stylized globe seen from space. Fifteen thin ice-blue beams leave Antarctica and land on '
                    'cities around the world (Seoul, Tokyo, Paris, London, New York, Cairo, Sydney and others).'},
        {'id': 'op3', 'speaker': 'narrator', 'mood': 'Dramatic.',
         'en': "Wherever it landed, the city's own landmarks turned into monsters.",
         'ko': '빛이 닿은 도시마다 상징물이 괴물로 변해 거리를 부수기 시작했다.',
         'picture': 'Split panel of three cities at once: in Seoul the tiger war-wagon tank (ref boss_00) bursts '
                    'out near Gwanghwamun, in Paris the clockwork spider-mech (ref boss_04) climbs off the Eiffel '
                    'Tower, in London the armored double-decker bus (ref boss_05) rolls past Big Ben. Each monster '
                    'has a small glowing ice-blue shard in it. Tiny cartoon citizens run, nobody is hurt.'},
        {'id': 'op4', 'speaker': 'echo', 'mood': 'Urgent briefing, then determined.',
         'en': "Racer, this is Echo. Every monster carries a shard of the Core. Chase them down and bring the shards home!",
         'ko': '레이서, 여기는 에코예요. 괴물마다 코어 조각이 들어 있어요. 쫓아가서 조각을 되찾아 와요!',
         'picture': 'Two halves. Left: ECHO in the HERSOFT control room with a headset, pointing at a holographic '
                    'world map with red monster markers. Right: the HERO in the pink sports car (ref hero_*), '
                    'pulling the yellow goggles down over its eyes, ready to go.'},
        # Why all fifteen. Spoken over op4's picture; the clip is not recorded yet (story_voice.py --only op5).
        {'id': 'op5', 'speaker': 'echo', 'mood': 'Warm, sure of the racer.', 'art': 'op4',
         'en': "You're the only one fast enough. Bring back all fifteen, and we can put the Core back to sleep!",
         'ko': '몬스터만큼 빠른 건 당신뿐이에요. 열다섯 조각을 모두 모으면 코어를 다시 잠재울 수 있어요!',
         'picture': 'No picture of its own: it is spoken over op4.'},
    ],

    # Before the first bonus stage (Ring Rush), after 3 cities.
    'rings': [
        {'id': 'rg1', 'speaker': 'echo', 'mood': 'Curious, a discovery.',
         'en': "Three shards, and they're humming. Something in the Pacific is calling them.",
         'ko': '조각 세 개가 울리고 있어요. 태평양 어딘가에서 부르고 있어요.',
         'picture': 'Close-up of the sports car dashboard. Three small ice-blue shards float above it, glowing and '
                    'pointing toward a map of the Pacific Ocean on the screen.'},
        {'id': 'rg2', 'speaker': 'echo', 'mood': 'Excited.',
         'en': 'Rings of pure Core energy over Hawaii. Fly through as many as you can!',
         'ko': '하와이 해안에 코어 에너지 고리가 떠올랐어요. 최대한 많이 통과해요!',
         'picture': 'Sunny Hawaiian coastal road with palm trees and a turquoise sea. A long line of giant '
                    'floating golden rings of light curves along and above the road, some over jump ramps.'},
        {'id': 'rg3', 'speaker': 'narrator', 'mood': 'Uplifting.',
         'en': 'Every ring makes the racer a little stronger.',
         'ko': '고리를 지날 때마다 레이서는 조금씩 강해진다.',
         'picture': 'The HERO in the sports car flying through a golden ring in mid-air, sparkles bursting, '
                    'big smile.'},
    ],

    # Before the second bonus stage (Monster Grand Prix), after 7 cities.
    'grandprix': [
        {'id': 'gp1', 'speaker': 'narrator', 'mood': 'Light, a twist.',
         'en': 'Freed from the Core, the defeated monsters were not done yet.',
         'ko': '코어에서 풀려난 괴물들은 아직 승부가 끝나지 않았다고 했다.',
         'picture': 'The defeated monsters (refs boss_00 to boss_06), now without shards and with friendly, '
                    'cheeky faces painted on, gathered at the entrance of a big racing stadium with checkered flags.'},
        {'id': 'gp2', 'speaker': 'echo', 'mood': 'Fired up, competitive.',
         'en': "They want a real race. Three laps, no shortcuts. Show them who's fastest!",
         'ko': '진짜 레이스를 원해요. 지름길 없이 세 바퀴. 누가 제일 빠른지 보여 줘요!',
         'picture': 'Starting grid of a proper race circuit with red and white curbs and barriers. The HERO\'s '
                    'sports car on pole position, the tiger tank (boss_00) and the shark jet-car (boss_01) beside '
                    'it, more monsters behind. Red start lights are on.'},
        {'id': 'gp3', 'speaker': 'narrator', 'mood': 'Big announcer energy.',
         'en': 'The Monster Grand Prix begins!',
         'ko': '몬스터 그랑프리, 시작!',
         'picture': 'The start lights turn green; everyone launches off the line in a burst of tire smoke and '
                    'confetti, crowd cheering in the stands.'},
    ],

    # Before the third bonus stage (escape from the Cryo Titan), after 11 cities.
    'escape': [
        {'id': 'es1', 'speaker': 'titan', 'mood': 'Cold, looming.',
         'en': 'Little racer. Those shards belong to me.',
         'ko': '작은 레이서여. 그 조각들은 내 것이다.',
         'picture': 'Storm clouds and falling snow over a desert highway. The CRYO TITAN (ref final_boss_cryo_titan, '
                    'with an ice crown and a glowing blue core in its chest) crashes down onto the road ahead of the '
                    'HERO, ice spikes erupting around its six legs.'},
        {'id': 'es2', 'speaker': 'echo', 'mood': 'Alarmed, shouting.',
         'en': "That's the Cryo Titan itself! You can't beat it yet. Run!",
         'ko': '크라이오 타이탄 본체예요! 아직은 못 이겨요. 도망쳐요!',
         'picture': 'ECHO in the control room, red alert lights flashing, both hands on the desk, shouting into the '
                    'headset. The big screen shows the Titan.'},
        {'id': 'es3', 'speaker': 'narrator', 'mood': 'Tense, driving.',
         'en': 'Survive. Keep the shards. Live to fight another day.',
         'ko': '버텨라. 조각을 지켜라. 다음 싸움을 위해.',
         'picture': 'The HERO\'s car swerving away at full speed, the Titan\'s huge shadow and a wave of ice spikes '
                    'chasing right behind it.'},
    ],
    # After the escape stage ends (win or lose).
    'escape_after': [
        {'id': 'es4', 'speaker': 'titan', 'mood': 'Slow, a promise.',
         'en': 'Run, then. I will wait for you at the bottom of the world.',
         'ko': '도망쳐라. 세상의 끝에서 기다리겠다.',
         'picture': 'The Titan stands still on the highway in the snowstorm, watching the HERO\'s tail lights '
                    'disappear into the distance, then turns back toward the south.'},
    ],

    # When all 15 cities are conquered, before the Antarctic final.
    'final': [
        {'id': 'fn1', 'speaker': 'echo', 'mood': 'Proud and serious.',
         'en': "All fifteen shards. This is it. We're going to Antarctica.",
         'ko': '조각 열다섯 개가 다 모였어요. 이제 남극으로 가요.',
         'picture': 'Fifteen ice-blue shards spinning together into one glowing key above the HERSOFT cargo jet, '
                    'which flies over an icy ocean toward Antarctica.'},
        {'id': 'fn2', 'speaker': 'titan', 'mood': 'Cold, final.',
         'en': 'You came. Then let the cold take you.',
         'ko': '왔구나. 그렇다면 얼어붙어라.',
         'picture': 'An icy plain at sunset under aurora. The HERO in the sports car faces the giant CRYO TITAN; '
                    'the Cryo Core glows behind the Titan.'},
    ],

    # After beating the Antarctic final, before the credits.
    'ending': [
        {'id': 'ed1', 'speaker': 'narrator', 'mood': 'Release, wonder.',
         'en': "The Titan fell, and the Core's light turned warm again.",
         'ko': '타이탄이 쓰러지고, 코어의 빛이 다시 따뜻해졌다.',
         'picture': 'The Titan breaking apart into sparkling harmless ice crystals; the Core\'s light changes from '
                    'cold blue to warm gold, melting the snow around it.'},
        {'id': 'ed2', 'speaker': 'narrator', 'mood': 'Gentle, happy.',
         'en': 'One by one, the landmarks came home.',
         'ko': '상징물들이 하나둘 제자리로 돌아왔다.',
         'picture': 'Dawn montage: Gwanghwamun, the Eiffel Tower and Big Ben restored and shining. Small, friendly '
                    'versions of the former monsters wave from the streets with the citizens.'},
        {'id': 'ed3', 'speaker': 'echo', 'mood': 'Overjoyed, a little emotional.',
         'en': 'You did it, racer. The whole world is cheering for you!',
         'ko': '해냈어요, 레이서. 온 세상이 당신을 응원하고 있어요!',
         'picture': 'ECHO in the control room throwing the headset in the air, teammates cheering, confetti, the '
                    'world map all green.'},
        {'id': 'ed4', 'speaker': 'narrator', 'mood': 'Warm farewell.',
         'en': 'Until the next race.',
         'ko': '다음 레이스에서 다시 만나요.',
         'picture': 'The HERO standing on the sports car under fireworks above a small stylized globe, waving. '
                    'Leave the top third calm for the HERSOFT logo.'},
    ],
}


def all_panels():
    for scene, panels in SCENES.items():
        for p in panels:
            yield scene, p
