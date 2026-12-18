"""Grand prix podium music: an original short orchestral fanfare for the ceremony.

Two cues, both written here note by note and rendered with the FluidR3 General MIDI soundfont
(MIT licence):
  podium_win  the player won: timpani roll, brass fanfare, cymbals, a held final chord (about 8 s)
  podium      the player was 2nd or lower: a lighter woodwind and strings tune (about 6 s)

They play once over the ceremony and ring out into the result card; the city track then comes back.
To replace them with Lyria recordings later, keep the file names.

Usage (needs fluidsynth, fluid-soundfont-gm, ffmpeg and `pip install mido`):
  python3 tools/music/podium_theme.py            writes assets/music/podium_win.{mp3,ogg}, podium.{mp3,ogg}
"""
import os, subprocess, tempfile
import mido

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SF2 = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
TPB = 480

N = {}
for o in range(1, 8):
    for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']):
        N[f'{n}{o}'] = 12 * (o + 1) + i


def song(bpm, parts, length_beats):
    """parts: list of (channel, program, volume, pan, [(beat, dur_beats, note_or_notes, vel), ...])."""
    mid = mido.MidiFile(ticks_per_beat=TPB)
    meta = mido.MidiTrack(); mid.tracks.append(meta)
    meta.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(bpm), time=0))
    for ch, prog, vol, pan, notes in parts:
        tr = mido.MidiTrack(); mid.tracks.append(tr)
        ev = []
        if prog is not None:
            ev.append((0, 0, mido.Message('program_change', channel=ch, program=prog)))
        ev.append((0, 0, mido.Message('control_change', channel=ch, control=7, value=vol)))
        ev.append((0, 0, mido.Message('control_change', channel=ch, control=10, value=pan)))
        ev.append((0, 0, mido.Message('control_change', channel=ch, control=91, value=70)))  # reverb
        for beat, dur, nn, vel in notes:
            for n in (nn if isinstance(nn, (list, tuple)) else [nn]):
                n = N[n] if isinstance(n, str) else n
                on, off = int(beat * TPB), int((beat + dur) * TPB) - 8
                ev.append((on, 1, mido.Message('note_on', channel=ch, note=n, velocity=vel)))
                ev.append((max(on + 1, off), 0, mido.Message('note_off', channel=ch, note=n, velocity=0)))
        ev.sort(key=lambda e: (e[0], e[1]))
        t = 0
        for at, _, msg in ev:
            tr.append(msg.copy(time=at - t)); t = at
    end = mido.MidiTrack(); mid.tracks.append(end)
    end.append(mido.MetaMessage('end_of_track', time=int(length_beats * TPB)))
    return mid


def roll(start, beats, note, v0, v1, step=0.125):
    n = int(beats / step)
    return [(start + i * step, step, note, int(v0 + (v1 - v0) * i / max(1, n - 1))) for i in range(n)]


def win_cue():
    # C major, 126 BPM. Pickup roll (beats 0-2), fanfare (2-9.5), held tonic from 9.5.
    C, F, G7, Cm = ['C4', 'E4', 'G4', 'C5'], ['F3', 'A3', 'C4', 'F4'], ['G3', 'B3', 'D4', 'F4'], ['E4', 'G4', 'C5']
    lead = [(1.0, 0.34, 'G4', 92), (1.34, 0.33, 'C5', 96), (1.67, 0.33, 'E5', 100),
            (2.0, 1.5, 'G5', 118), (3.5, 0.5, 'A5', 104), (4.0, 0.5, 'C6', 110), (4.5, 0.5, 'A5', 104),
            (5.0, 0.5, 'F5', 100), (5.5, 1.0, 'G5', 110), (6.5, 0.5, 'E5', 100), (7.0, 0.5, 'D5', 100),
            (7.5, 0.5, 'F5', 104), (8.0, 0.5, 'B5', 110), (8.5, 0.5, 'D6', 114), (9.0, 0.5, 'B5', 108),
            (9.5, 3.5, 'C6', 124)]
    second = [(2.0, 1.5, 'E5', 100), (3.5, 1.0, 'F5', 96), (4.5, 1.0, 'C5', 92), (5.5, 1.0, 'E5', 98),
              (6.5, 0.5, 'C5', 90), (7.0, 1.0, 'B4', 92), (8.0, 1.0, 'G5', 100), (9.0, 0.5, 'G5', 98),
              (9.5, 3.5, 'G5', 112)]
    chords = [(2.0, 1.5, C, 96), (3.5, 2.0, F, 96), (5.5, 1.5, ['E3', 'G3', 'C4', 'E4'], 96),
              (7.0, 2.5, G7, 100), (9.5, 3.5, ['C3', 'G3', 'C4', 'E4', 'G4'], 112)]
    bass = [(2.0, 1.5, 'C2', 104), (3.5, 2.0, 'F2', 100), (5.5, 1.5, 'E2', 98), (7.0, 1.5, 'G2', 102),
            (8.5, 1.0, 'G1', 104), (9.5, 3.5, 'C2', 116)]
    timp = roll(0.0, 2.0, 'G2', 40, 110) + [(2.0, 1.0, 'C3', 120), (3.5, 1.0, 'F2', 104), (5.5, 1.0, 'C3', 100),
                                             (7.0, 1.0, 'G2', 108)] + roll(8.5, 1.0, 'G2', 70, 118) + [(9.5, 2.0, 'C3', 124)]
    drums = roll(0.0, 2.0, 38, 30, 100) + [(2.0, 2.0, 49, 120), (2.0, 0.5, 36, 118), (3.5, 0.5, 36, 100),
                                           (5.5, 0.5, 36, 100), (7.0, 0.5, 36, 104), (9.5, 3.0, 49, 124),
                                           (9.5, 0.5, 36, 124), (9.5, 3.0, 57, 110)]
    strings = [(2.0, 1.5, C + ['G5'], 92), (3.5, 2.0, F + ['A5'], 92), (5.5, 1.5, ['C4', 'E4', 'G4', 'C5'], 90),
               (7.0, 2.5, G7 + ['B5'], 96), (9.5, 3.5, ['C4', 'E4', 'G4', 'C5', 'E5'], 108)]
    glock = [(b, d, n, 70) for b, d, n, _ in lead if b >= 2.0]
    parts = [
        (0, 56, 118, 58, lead),          # trumpet
        (1, 56, 100, 70, second),        # trumpet 2
        (2, 60, 100, 44, chords),        # french horns
        (3, 57, 96, 80, [(b, d, [n for n in ns][:3], v) for b, d, ns, v in chords]),  # trombones
        (4, 58, 104, 64, bass),          # tuba
        (5, 47, 112, 64, timp),          # timpani
        (6, 48, 92, 52, strings),        # strings
        (7, 9, 70, 76, glock),           # glockenspiel
        (9, None, 110, 64, drums),       # percussion
    ]
    return song(126, parts, 15)


def podium_cue():
    # F major, 112 BPM: a bright, lighter tune for a finish below first.
    lead = [(0.0, 0.5, 'C5', 92), (0.5, 0.5, 'F5', 96), (1.0, 1.0, 'A5', 100), (2.0, 0.5, 'G5', 94),
            (2.5, 0.5, 'F5', 92), (3.0, 1.0, 'D5', 94), (4.0, 0.5, 'E5', 92), (4.5, 0.5, 'G5', 96),
            (5.0, 0.5, 'C6', 100), (5.5, 0.5, 'A5', 96), (6.0, 0.5, 'G5', 94), (6.5, 0.5, 'E5', 92),
            (7.0, 3.0, 'F5', 104)]
    harm = [(1.0, 1.0, 'F5', 80), (3.0, 1.0, 'B4', 80), (5.0, 1.0, 'E5', 82), (7.0, 3.0, 'C5', 88)]
    pad = [(0.0, 2.0, ['F3', 'A3', 'C4', 'F4'], 80), (2.0, 2.0, ['B2', 'D3', 'F3', 'B3'], 80),
           (4.0, 2.0, ['C3', 'E3', 'G3', 'C4'], 82), (6.0, 1.0, ['C3', 'E3', 'G3', 'B3'], 84),
           (7.0, 3.0, ['F3', 'A3', 'C4', 'F4'], 92)]
    bass = [(0.0, 2.0, 'F2', 92), (2.0, 2.0, 'B1', 90), (4.0, 2.0, 'C2', 92), (6.0, 1.0, 'C2', 92), (7.0, 3.0, 'F2', 100)]
    pizz = [(b + 0.5 * k, 0.4, n, 72) for b, n in [(0, 'F3'), (2, 'D3'), (4, 'E3'), (6, 'G3')] for k in range(4)]
    drums = [(0.0, 0.5, 36, 80), (1.0, 0.5, 38, 60), (2.0, 0.5, 36, 80), (3.0, 0.5, 38, 60), (4.0, 0.5, 36, 80),
             (5.0, 0.5, 38, 64), (6.0, 0.5, 36, 84), (6.5, 0.5, 38, 70), (7.0, 2.5, 49, 96), (7.0, 0.5, 36, 96)]
    glock = [(b, d, n, 62) for b, d, n, _ in lead]
    parts = [
        (0, 73, 110, 58, lead),      # flute
        (1, 71, 92, 72, harm),       # clarinet
        (2, 48, 86, 52, pad),        # strings
        (3, 45, 90, 76, pizz),       # pizzicato
        (4, 32, 100, 64, bass),      # acoustic bass
        (5, 9, 64, 80, glock),       # glockenspiel
        (6, 60, 80, 44, [(7.0, 3.0, ['F4', 'A4', 'C5'], 86)]),   # horns on the last chord
        (9, None, 90, 64, drums),
    ]
    return song(112, parts, 12)


def render(mid, name):
    out = os.path.join(ROOT, 'assets', 'music')
    with tempfile.TemporaryDirectory() as tmp:
        mp, wav = os.path.join(tmp, name + '.mid'), os.path.join(tmp, name + '.wav')
        mid.save(mp)
        subprocess.run(['fluidsynth', '-ni', '-g', '0.9', '-r', '44100', '-F', wav, SF2, mp], check=True, capture_output=True)
        # Trim the leading silence and fade the tail; loudness as the other tracks (-16 LUFS, -1 dBTP).
        af = 'silenceremove=start_periods=1:start_threshold=-60dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,afade=t=in:d=1.2,areverse,loudnorm=I=-16:TP=-1:LRA=9'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ar', '44100', '-ac', '2', '-b:a', '192k', os.path.join(out, name + '.mp3')], check=True)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '128k', os.path.join(out, name + '.ogg')], check=True)


if __name__ == '__main__':
    render(win_cue(), 'podium_win')
    render(podium_cue(), 'podium')
    print('wrote assets/music/podium_win and podium (.mp3, .ogg)')
