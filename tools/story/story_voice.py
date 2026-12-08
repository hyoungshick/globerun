"""Record the story voice lines with Gemini TTS.

Usage:
  python tools/story/story_voice.py                 # every line, each with its speaker's voice
  python tools/story/story_voice.py --only op1,es1  # just these panel ids
  python tools/story/story_voice.py --voice-narrator Orus   # try another narrator voice

Writes gemini_story_out/story_<id>_0.wav (skips files that exist, so it can be re-run after rate limits).
Needs GEMINI_API_KEY and `pip install google-genai`.
"""
import argparse, os, sys, time, wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from story_lines import SPEAKERS, all_panels  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', default=os.environ.get('GEMINI_TTS_MODEL', 'gemini-3.1-flash-tts-preview'))
    ap.add_argument('--only', default='')
    ap.add_argument('--out', default='gemini_story_out')
    for sp in SPEAKERS:
        ap.add_argument(f'--voice-{sp}', default=SPEAKERS[sp]['voice'])
    a = ap.parse_args()

    from google import genai
    from google.genai import types
    client = genai.Client(api_key=os.environ.get('GEMINI_API_KEY'))
    os.makedirs(a.out, exist_ok=True)
    only = [k.strip() for k in a.only.split(',') if k.strip()]

    for _scene, p in all_panels():
        if only and p['id'] not in only:
            continue
        path = os.path.join(a.out, f"story_{p['id']}_0.wav")
        if os.path.exists(path):
            continue
        sp = SPEAKERS[p['speaker']]
        voice = getattr(a, f"voice_{p['speaker']}")
        prompt = f"{sp['direction']} {p['mood']}\n\nLine: {p['en']}"
        for attempt in range(4):
            try:
                resp = client.models.generate_content(
                    model=a.model, contents=prompt,
                    config=types.GenerateContentConfig(
                        response_modalities=['AUDIO'],
                        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(
                            prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)))))
                pcm = resp.candidates[0].content.parts[0].inline_data.data
                with wave.open(path, 'wb') as w:
                    w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
                print('ok  ', path, f'[{voice}]', '|', p['en'])
                break
            except Exception as e:  # rate limits and transient errors
                print('retry', p['id'], str(e)[:120])
                time.sleep(6 * (attempt + 1))
        time.sleep(1.2)


if __name__ == '__main__':
    main()
