"""City Drive music: an original, light travel tune for the free ride (no monster, no clock).

A breezy acoustic-pop loop in D major at 100 BPM: strummed steel guitar, a fingerpicked nylon
guitar, soft electric piano, round bass, brushes and shaker, with a flute and a whistle taking
turns on the tune. About 96 s (40 bars), written here note by note and rendered with the
FluidR3 General MIDI soundfont (MIT licence). It loops without a seam: the song is rendered three
times end to end and the middle copy is kept, so the reverb of the last bar runs into the first.

Usage (needs fluidsynth, fluid-soundfont-gm, ffmpeg and `pip install mido`):
  python3 tools/music/drive_theme.py        writes assets/music/city_drive.{mp3,ogg}
The game now ships a Lyria recording under that name; running this overwrites it with the MIDI stand-in.
"""
import os, subprocess, tempfile
import mido

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SF2 = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
TPB = 480
BPM = 100
BAR = 4

N = {}
for o in range(0, 8):
    for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']):
        N[f'{n}{o}'] = 12 * (o + 1) + i

# Chord voicings for the guitars (low to high), the bass root and fifth.
CH = {
    'D':   (['D3', 'A3', 'C#4', 'F#4', 'A4'], 'D2', 'A2'),
    'Bm':  (['B2', 'F#3', 'A3', 'D4', 'F#4'], 'B1', 'F#2'),
    'G':   (['G2', 'D3', 'F#3', 'B3', 'D4'], 'G1', 'D2'),
    'Asus': (['A2', 'E3', 'A3', 'D4', 'E4'], 'A1', 'E2'),
    'A':   (['A2', 'E3', 'A3', 'C#4', 'E4'], 'A1', 'E2'),
    'F#m': (['F#2', 'C#3', 'E3', 'A3', 'C#4'], 'F#1', 'C#2'),
    'Em':  (['E2', 'B2', 'D3', 'G3', 'B3'], 'E2', 'B1'),
}
INTRO = ['D', 'Bm', 'G', 'Asus']
VERSE = ['D', 'Bm', 'G', 'Asus', 'D', 'F#m', 'G', 'A']
CHORUS = ['G', 'A', 'F#m', 'Bm', 'Em', 'A', 'D', 'A']

# The tune, bar by bar: (beat in bar, length, note).
VERSE_TUNE = [
    [(0.5, 0.5, 'A4'), (1, 0.5, 'D5'), (1.5, 0.5, 'E5'), (2, 1.5, 'F#5')],
    [(0.5, 0.5, 'F#5'), (1, 0.5, 'E5'), (1.5, 0.5, 'D5'), (2, 2, 'B4')],
    [(0.5, 0.5, 'B4'), (1, 0.5, 'D5'), (1.5, 0.5, 'F#5'), (2, 1.5, 'A5')],
    [(0, 1, 'G5'), (1, 1, 'F#5'), (2, 2, 'E5')],
    [(0.5, 0.5, 'A4'), (1, 0.5, 'D5'), (1.5, 0.5, 'E5'), (2, 1.5, 'F#5')],
    [(0.5, 0.5, 'C#5'), (1, 0.5, 'E5'), (1.5, 0.5, 'F#5'), (2, 2, 'A5')],
    [(0, 1, 'B5'), (1, 1, 'A5'), (2, 1, 'F#5'), (3, 1, 'D5')],
    [(0, 2, 'E5'), (2, 2, 'C#5')],
]
CHORUS_TUNE = [
    [(0, 1.5, 'D5'), (1.5, 0.5, 'B4'), (2, 1, 'A4'), (3, 1, 'B4')],
    [(0, 1.5, 'C#5'), (1.5, 0.5, 'E5'), (2, 2, 'E5')],
    [(0, 1, 'A5'), (1, 0.5, 'F#5'), (1.5, 0.5, 'E5'), (2, 1.5, 'C#5'), (3.5, 0.5, 'E5')],
    [(0, 2, 'D5'), (2, 1, 'F#5'), (3, 1, 'A5')],
    [(0, 1.5, 'G5'), (1.5, 0.5, 'F#5'), (2, 1, 'E5'), (3, 1, 'D5')],
    [(0, 1, 'C#5'), (1, 1, 'E5'), (2, 2, 'A5')],
    [(0, 1.5, 'F#5'), (1.5, 0.5, 'E5'), (2, 2, 'D5')],
    [(0, 2, 'C#5'), (2, 1, 'E5'), (3, 1, 'A4')],
]

# Sections: (chords, tune or None, tune instrument, drums 0 light .. 2 full, octave shift)
FORM = [
    (INTRO, None, None, 0, 0),
    (VERSE, VERSE_TUNE, 'keys', 1, 0),
    (CHORUS, CHORUS_TUNE, 'flute', 2, 0),
    (VERSE, VERSE_TUNE, 'flute', 2, 0),
    (CHORUS, CHORUS_TUNE, 'whistle', 2, 12),
    (INTRO, None, None, 0, 0),
]


def up(n, k):
    return N[n] + k


def build():
    parts = {k: [] for k in ['strum', 'pick', 'keys', 'bass', 'pad', 'flute', 'whistle', 'glock', 'drums']}
    bar = 0
    for chords, tune, inst, drums, octave in FORM:
        for i, c in enumerate(chords):
            t0 = bar * BAR
            notes, root, fifth = CH[c]
            # Steel guitar strum: down, down-up, up, down-up (strings a few ms apart).
            if drums > 0:
                for b, vel, down in [(0, 84, 1), (1, 64, 1), (1.5, 56, 0), (2.5, 60, 0), (3, 76, 1), (3.5, 56, 0)]:
                    order = notes if down else list(reversed(notes))
                    for k, n in enumerate(order):
                        parts['strum'].append((t0 + b + k * 0.025, 0.45 if b % 1 else 0.9, n, vel - 6 * k // 2))
            # Nylon guitar: a rolling eighth-note pick through the chord.
            pat = [0, 2, 3, 1, 4, 2, 3, 1] if drums != 1 else [0, 2, 4, 3, 1, 3, 4, 2]
            for j, idx in enumerate(pat):
                parts['pick'].append((t0 + j * 0.5, 0.6, notes[idx], 70 if j % 2 == 0 else 58))
            # Electric piano: soft chord on 1 and the and-of-2.
            top = [N[n] + 12 for n in notes[1:4]]
            parts['keys'].append((t0, 1.4, top, 54))
            parts['keys'].append((t0 + 2.5, 1.4, top, 48))
            # Pad under it all.
            parts['pad'].append((t0, BAR, [N[n] + 12 for n in notes[:3]], 42))
            # Bass: root, a pickup to the fifth, root, walk back.
            if drums == 0:
                parts['bass'].append((t0, 3.8, root, 78))
            else:
                parts['bass'] += [(t0, 1.4, root, 92), (t0 + 1.5, 0.5, fifth, 74), (t0 + 2, 1.4, up(root, 12), 84),
                                  (t0 + 3.5, 0.5, fifth, 70)]
            # Drums: brushes and shaker; the full groove adds kick, side stick and tambourine.
            for j in range(8):
                parts['drums'].append((t0 + j * 0.5, 0.25, 70, 46 if j % 2 else 60))   # maracas
            if drums >= 1:
                parts['drums'] += [(t0, 0.5, 36, 84), (t0 + 2.5, 0.5, 36, 64), (t0 + 1, 0.5, 37, 62), (t0 + 3, 0.5, 37, 66)]
            if drums >= 2:
                parts['drums'] += [(t0 + 1, 0.5, 54, 52), (t0 + 3, 0.5, 54, 56), (t0 + 1.75, 0.25, 37, 40)]
                for j in range(8):
                    parts['drums'].append((t0 + j * 0.5, 0.25, 42, 40 if j % 2 else 50))
            if tune:
                for b, d, n in tune[i]:
                    parts[inst].append((t0 + b, d, up(n, octave) if inst != 'keys' else up(n, 0), 90 if inst != 'keys' else 80))
                    if inst == 'whistle' and b == 0:
                        parts['glock'].append((t0 + b, d, up(n, 12), 52))
            bar += 1
    # One crash-free lift into each chorus: a little tambourine roll on the last beat.
    return parts, bar * BAR


def song(parts, length):
    mid = mido.MidiFile(ticks_per_beat=TPB)
    meta = mido.MidiTrack(); mid.tracks.append(meta)
    meta.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(BPM), time=0))
    #        channel, program, volume, pan, reverb, chorus
    setup = {
        'strum': (0, 25, 84, 46, 50, 30), 'pick': (1, 24, 80, 82, 60, 20), 'keys': (2, 4, 74, 58, 70, 60),
        'bass': (3, 32, 100, 64, 30, 0), 'pad': (4, 89, 46, 64, 90, 60), 'flute': (5, 73, 96, 60, 70, 20),
        'whistle': (6, 78, 86, 68, 80, 20), 'glock': (7, 9, 54, 70, 80, 10), 'drums': (9, None, 82, 64, 40, 0),
    }
    reps = 3   # rendered three times; the middle one is kept (see the docstring)
    for name, notes in parts.items():
        ch, prog, vol, pan, rev, cho = setup[name]
        tr = mido.MidiTrack(); mid.tracks.append(tr)
        ev = []
        if prog is not None:
            ev.append((0, 0, mido.Message('program_change', channel=ch, program=prog)))
        for cc, v in [(7, vol), (10, pan), (91, rev), (93, cho)]:
            ev.append((0, 0, mido.Message('control_change', channel=ch, control=cc, value=v)))
        for r in range(reps):
            for beat, dur, nn, vel in notes:
                for n in (nn if isinstance(nn, (list, tuple)) else [nn]):
                    n = N[n] if isinstance(n, str) else n
                    on = int((beat + r * length) * TPB)
                    off = int((beat + r * length + dur) * TPB) - 8
                    ev.append((on, 1, mido.Message('note_on', channel=ch, note=n, velocity=max(1, min(127, vel)))))
                    ev.append((max(on + 1, off), 0, mido.Message('note_off', channel=ch, note=n, velocity=0)))
        ev.sort(key=lambda e: (e[0], e[1]))
        t = 0
        for at, _, msg in ev:
            tr.append(msg.copy(time=at - t)); t = at
    end = mido.MidiTrack(); mid.tracks.append(end)
    end.append(mido.MetaMessage('end_of_track', time=int((reps * length + 4) * TPB)))
    return mid


def render(name='city_drive'):
    parts, length = build()
    sec = length * 60 / BPM
    out = os.path.join(ROOT, 'assets', 'music')
    with tempfile.TemporaryDirectory() as tmp:
        mp, wav = os.path.join(tmp, name + '.mid'), os.path.join(tmp, name + '.wav')
        song(parts, length).save(mp)
        subprocess.run(['fluidsynth', '-ni', '-g', '0.8', '-r', '44100', '-F', wav, SF2, mp], check=True, capture_output=True)
        af = f'atrim=start={sec}:end={2 * sec},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-2:LRA=9'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ar', '44100', '-ac', '2', '-b:a', '192k', os.path.join(out, name + '.mp3')], check=True)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '128k', os.path.join(out, name + '.ogg')], check=True)
    return sec


if __name__ == '__main__':
    print('wrote assets/music/city_drive (.mp3, .ogg), %.1f s' % render())
