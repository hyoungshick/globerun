"""Generate the GlobeRun HQ voice lines with Gemini TTS on your own PC.

Setup (once):
    pip install google-genai
    set GEMINI_API_KEY=...            (Windows)   /   export GEMINI_API_KEY=... (macOS/Linux)

Run from the repository root:
    python tools/voice/gemini_voice.py                 # all lines, voice Kore
    python tools/voice/gemini_voice.py --voice Charon  # pick another prebuilt voice
    python tools/voice/gemini_voice.py --only t10,close --voice Kore   # just a few keys to audition

Output: gemini_voice_out/<key>_<n>.wav (24 kHz mono). Zip that folder and send it back;
the radio filter, loudness and manifest are applied afterwards by tools/voice/gen_voice.py --from-dir.
"""
import argparse, os, sys, time, wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lines import LINES  # noqa: E402

DIRECTION = (
    "You are the voice of MISSION CONTROL in an arcade racing game, talking over a tactical radio "
    "to a driver who is chasing a giant monster through a real city. "
    "Delivery: urgent, clipped and confident, like an action-movie dispatcher. "
    "Fast pace. Punch the key words (numbers, 'Hurry', 'Now', 'Go'). "
    "No laughter, no whisper, no breathiness. Say exactly the line below and nothing else."
)

# Extra mood per line group, added to the direction above.
MOOD = {
    'count': 'Shout it, each number sharper than the last.',
    't': 'Tense and urgent, the clock is running out.',
    'hurry': 'Pressing hard, almost shouting.',
    'close': 'Excited, the driver is about to catch it.',
    'losing': 'Alarmed, the target is slipping away.',
    'warning': 'Alarm in the voice, sudden emergency.',
    'rampage': 'Shocked, describing chaos live.',
    'hurt': 'Sharp and concerned.',
    'last_heart': 'Very alarmed, last warning.',
    'win_clutch': 'Ecstatic and relieved, it was a last-second win.',
    'win_hurt': 'Proud and relieved, it was a battered win.',
    'win_solid': 'Satisfied and upbeat.',
    'win_perfect': 'Impressed and triumphant.',
    'lose_near': 'Genuinely disappointed but encouraging, it was so close.',
    'lose_mid': 'Calm, honest debrief.',
    'lose_far': 'Flat and matter-of-fact, with advice.',
    'lose_wreck': 'Sympathetic, with advice.',
    'arrive': 'Calm and welcoming, the chase has not started yet.',
    'cruise': 'Relaxed but alert.',
    'flight': 'Calm and professional.',
    'tut': 'Friendly instructor, clear and encouraging.',
    'title': 'Bold trailer-announcer energy.',
}


def mood_for(key):
    if key.startswith('count'):
        return MOOD['count']
    if key in ('t30', 't15', 't10', 't5'):
        return MOOD['t']
    if key.startswith('arrive_'):
        return MOOD['arrive']
    if key.startswith('tut_'):
        return MOOD['tut']
    return MOOD.get(key, '')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', default='Kore', help='Gemini prebuilt voice name (try a few in AI Studio first)')
    ap.add_argument('--model', default=os.environ.get('GEMINI_TTS_MODEL', 'gemini-3.1-flash-tts-preview'))
    ap.add_argument('--only', default='', help='comma-separated keys or key prefixes')
    ap.add_argument('--out', default='gemini_voice_out')
    a = ap.parse_args()

    from google import genai
    from google.genai import types
    client = genai.Client(api_key=os.environ.get('GEMINI_API_KEY'))
    os.makedirs(a.out, exist_ok=True)
    only = [k.strip() for k in a.only.split(',') if k.strip()]

    for key, variants in LINES.items():
        if only and not any(key == o or key.startswith(o) for o in only):
            continue
        for i, (en, _ko) in enumerate(variants):
            path = os.path.join(a.out, f'{key}_{i}.wav')
            if os.path.exists(path):
                continue
            prompt = f"{DIRECTION} {mood_for(key)}\n\nLine: {en}"
            for attempt in range(4):
                try:
                    resp = client.models.generate_content(
                        model=a.model, contents=prompt,
                        config=types.GenerateContentConfig(
                            response_modalities=['AUDIO'],
                            speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(
                                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=a.voice)))))
                    pcm = resp.candidates[0].content.parts[0].inline_data.data
                    with wave.open(path, 'wb') as w:
                        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
                    print('ok  ', path, '|', en)
                    break
                except Exception as e:  # rate limits and transient errors
                    print('retry', key, i, str(e)[:120])
                    time.sleep(6 * (attempt + 1))
            time.sleep(1.2)


if __name__ == '__main__':
    main()
