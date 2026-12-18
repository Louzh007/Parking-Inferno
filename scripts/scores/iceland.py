"""冰原铃儿响 · 128 BPM. Nordic winter Christmas arrangement of Jingle Bells."""
import numpy as np
from scipy import signal


def compose(s):
    def resonance(wave, hz, width):
        return signal.lfilter(*signal.iirpeak(hz, hz / width, fs=s.rate), wave)

    def bell(track, beat, midi, beats, level, pan=0):
        # Sparkling celesta / snow glockenspiel with crystalline metallic partials.
        dur = max(beats * s.beat, .32)
        t = s.time(dur)
        hz = 440 * 2**((midi - 69) / 12)
        wave = (np.sin(2 * np.pi * hz * t) * np.exp(-t * 3.2)
                + .38 * np.sin(2 * np.pi * hz * 2.001 * t) * np.exp(-t * 6.4)
                + .16 * np.sin(2 * np.pi * hz * 3.004 * t) * np.exp(-t * 10.5)
                + .09 * np.sin(2 * np.pi * hz * 5.41 * t) * np.exp(-t * 22))
        wave += .03 * s.noise(dur, 3200, 9200) * np.exp(-t * 58)
        env = np.minimum(1, t * 720) * np.minimum(1, (dur - t) * 24)
        s.play(track, beat, level * wave * env, pan)

    def horn(track, beat, midi, beats, level, pan=-.18):
        # Warm Nordic French horn with gentle breath swell.
        t = s.time(beats * s.beat)
        hz = 440 * 2**((midi - 69) / 12)
        vib = .0035 * np.sin(28 * t) * np.minimum(1, t * 2.5)
        p = 2 * np.pi * hz / s.rate * np.cumsum(1 - .045 * np.exp(-t * 24) + vib)
        body = np.sin(p) + .46 * np.sin(2 * p) + .26 * np.sin(3 * p) + .11 * np.sin(4 * p)
        wave = np.tanh(body * (.92 + .42 * np.sin(np.pi * t / t[-1])))
        env = (1 - np.exp(-t * 24)) * np.minimum(1, (t[-1] - t) * 9)
        s.play(track, beat, level * wave * env, pan)

    def strings(track, beat, midi, beats, level, pan=.18):
        # Lush winter bowed strings with warm wooden resonance.
        t = s.time(beats * s.beat)
        hz = 440 * 2**((midi - 69) / 12)
        vib = .003 * np.sin(30 * t) * np.minimum(1, t * 2)
        p = 2 * np.pi * hz / s.rate * np.cumsum(1 + vib)
        body = signal.sawtooth(p, .76) + .58 * signal.sawtooth(p * 1.0032, .82)
        wave = body + .85 * resonance(body, 520, 180)
        env = (1 - np.exp(-t * 16)) * np.minimum(1, (t[-1] - t) * 8)
        s.play(track, beat, level * wave * env, pan)

    def harp(track, beat, midi, beats, level, pan=0):
        # Crisp winter harp / pizzicato pluck.
        t = s.time(beats * s.beat)
        p = 2 * np.pi * 440 * 2**((midi - 69) / 12) * t
        wave = sum(np.sin(k * p) * np.exp(-t * (1.8 + .42 * k * k)) / k**1.25 for k in range(1, 8))
        env = np.minimum(1, t * 480) * np.minimum(1, (t[-1] - t) * 22)
        s.play(track, beat, level * wave * env, pan)

    def sleigh(track, beat, level, accent=False, pan=.28):
        # Shimmering metallic sleigh bells ("jingle!").
        dur = .22 if accent else .14
        t = s.time(dur)
        chime = sum(np.sin(2 * np.pi * f * t + i) * np.exp(-t * (14 + i * 2.5))
                    for i, f in enumerate((3120, 4180, 5490, 6820, 8140)))
        shake = s.noise(dur, 4200, 11200) * np.exp(-t * (12 if accent else 22))
        wave = (.42 * chime + .58 * shake) * np.minimum(1, t * 420) * np.minimum(1, (dur - t) * 28)
        s.play(track, beat, level * wave, pan)

    def timpani(beat, midi, level, pan=-.14):
        dur = .72
        t = s.time(dur)
        hz = 440 * 2**((midi - 69) / 12)
        p = 2 * np.pi * (hz * t + .42 * (1 - np.exp(-38 * t)))
        wave = (np.sin(p) + .36 * np.sin(1.5 * p) * np.exp(-t * 8)) * np.exp(-t * 5.8)
        wave += .24 * s.noise(dur, 240, 1800) * np.exp(-t * 34)
        s.play(s.drums, beat, level * wave * np.minimum(1, t * 440) * np.minimum(1, (dur - t) * 20), pan)

    # Full 16-bar Jingle Bells Chorus in C major.
    chorus_a = [
        [(0, 76, .92), (1, 76, .92), (2, 76, 1.88)],
        [(0, 76, .92), (1, 76, .92), (2, 76, 1.88)],
        [(0, 76, .92), (1, 79, .92), (2, 72, 1.42), (3.5, 74, .46)],
        [(0, 76, 3.6)],
        [(0, 77, .92), (1, 77, .92), (2, 77, 1.42), (3.5, 77, .46)],
        [(0, 77, .92), (1, 76, .92), (2, 76, .92), (3, 76, .46), (3.5, 76, .46)],
        [(0, 76, .92), (1, 74, .92), (2, 74, .92), (3, 76, .92)],
        [(0, 74, 1.88), (2, 79, 1.88)],
    ]
    chorus_b = chorus_a[:6] + [
        [(0, 79, .92), (1, 79, .92), (2, 77, .92), (3, 74, .92)],
        [(0, 72, 3.6)],
    ]

    # Full 16-bar Jingle Bells Verse ("Dashing through the snow...") in C major.
    verse = [
        [(0, 67, .92), (1, 76, .92), (2, 74, .92), (3, 72, .92)],
        [(0, 67, 2.85), (3, 67, .46), (3.5, 67, .46)],
        [(0, 67, .92), (1, 76, .92), (2, 74, .92), (3, 72, .92)],
        [(0, 69, 3.6)],
        [(0, 69, .92), (1, 77, .92), (2, 76, .92), (3, 74, .92)],
        [(0, 71, 3.6)],
        [(0, 79, .92), (1, 79, .92), (2, 77, .92), (3, 74, .92)],
        [(0, 76, 3.6)],
        [(0, 67, .92), (1, 76, .92), (2, 74, .92), (3, 72, .92)],
        [(0, 67, 2.85), (3, 67, .92)],
        [(0, 67, .92), (1, 76, .92), (2, 74, .92), (3, 72, .92)],
        [(0, 69, 2.85), (3, 69, .92)],
        [(0, 69, .92), (1, 77, .92), (2, 76, .92), (3, 74, .92)],
        [(0, 79, .92), (1, 79, .92), (2, 79, .92), (3, 79, .92)],
        [(0, 81, .92), (1, 79, .92), (2, 77, .92), (3, 74, .92)],
        [(0, 72, 3.6)],
    ]

    # Harmonies: (bass_root, bass_fifth, chord_notes...)
    C_ = (36, 43, 60, 64, 67)
    F_ = (41, 48, 60, 65, 69)
    G7 = (43, 50, 59, 62, 67)
    D7 = (38, 45, 62, 66, 69)
    DM = (38, 45, 62, 65, 69)

    chorus_a_chords = [C_, C_, C_, C_, F_, C_, D7, G7]
    chorus_b_chords = [C_, C_, C_, C_, F_, C_, G7, C_]
    verse_chords = [C_, C_, C_, F_, DM, G7, G7, C_, C_, C_, C_, F_, DM, C_, G7, C_]

    bars = (
        [("chorus1", chorus_a[i], chorus_a_chords[i], i) for i in range(8)]
        + [("chorus2", chorus_b[i], chorus_b_chords[i], i) for i in range(8)]
        + [("verse", verse[i], verse_chords[i], i) for i in range(16)]
    )

    for bar, (kind, phrase, harmony, idx) in enumerate(bars):
        b = bar * 4
        root, fifth, *chord = harmony

        # Sparkling snow-harp entrance glissando at major section boundaries.
        if bar in (0, 8, 16, 24):
            for j, pitch in enumerate((60, 64, 67, 72, 76, 79, 84)):
                bell(s.keys, b + .04 * j, pitch, .9, .028, -.45 + j * .15)

        # Lead melody on horizon stem.
        for j, (pos, midi, dur) in enumerate(phrase):
            if kind == "chorus1":
                bell(s.keys, b + pos, midi, dur + .35, .135, -.14 if j % 2 == 0 else .14)
                harp(s.keys, b + pos, midi - 12, dur + .2, .062, .22)
            elif kind == "chorus2":
                bell(s.keys, b + pos, midi, dur + .4, .125, .12)
                bell(s.keys, b + pos + .01, midi + 12, dur + .25, .048, -.28)
                horn(s.keys, b + pos, midi - 12, dur, .066, -.16)
            else:  # verse: warm Nordic horn + winter strings, with celesta sparkles above
                horn(s.keys, b + pos, midi, dur, .078 if bar >= 24 else .068, -.16)
                strings(s.keys, b + pos, midi, dur, .032, .24)
                if bar >= 24 or j in (0, 2):
                    bell(s.keys, b + pos, midi + 12, dur + .2, .052, .32)

        # Warm winter string pad & bouncy harp arpeggio on horizon.
        for j, pitch in enumerate(chord):
            strings(s.keys, b, pitch, 3.85, .016, -.35 + j * .35)
        arp = [root + 12, chord[0], chord[1], chord[2]]
        for j, pitch in enumerate(arp):
            harp(s.keys, b + j, pitch, .95, .078 if j == 0 else .052, -.28 + j * .18)

        # Light sleigh bell sparkle on horizon so parked snowfield still feels festive.
        if kind != "verse" or bar >= 24:
            sleigh(s.keys, b + 1, .026, accent=False, pan=.34)
            sleigh(s.keys, b + 3, .03, accent=True, pan=-.34)

        # Motion stem: exhilarating sleigh-ride bounce, full sleigh bells, timpani & brass pulse!
        for j, (pos, pitch) in enumerate([(0, root), (1, fifth), (2, root), (3, fifth)]):
            s.note(s.pulse, b + pos, pitch, .118 if j % 2 == 0 else .084, .82, "bass")
        for pos in (.5, 1.5, 2.5, 3.5):
            for j, pitch in enumerate(chord):
                harp(s.pulse, b + pos + j * .007, pitch, .42, .054, -.3 + j * .3)
            sleigh(s.drums, b + pos, .058, accent=False, pan=.36)
        for pos in (0, 1, 2, 3):
            sleigh(s.drums, b + pos, .088 if pos in (0, 2) else .068, accent=(pos in (0, 2)),
                   pan=-.26 if pos % 2 == 0 else .26)
        timpani(b, root, .21)
        timpani(b + 2, fifth, .16, pan=.18)
        if bar % 8 == 7:
            # Festive timpani + sleigh bell turnaround into the next 8-bar phrase.
            for j in range(4):
                timpani(b + 2 + j * .5, root + (7 if j == 2 else 0), .12 + .025 * j)
                sleigh(s.drums, b + 2 + j * .5, .09, accent=True, pan=-.3 + j * .2)
