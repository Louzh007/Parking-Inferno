"""塞纳河上 · A Parisian valse musette in D minor, 36 bars of 3/4 at 108 BPM."""
import numpy as np


def compose(s):
    def accordion(beat, note, beats, level):
        t = s.time(s.beat*beats)
        hz = 440 * 2**((note-69)/12)
        # Three free reeds beat against one another. Higher notes use a
        # smaller tuning spread so the musette shimmer stays at 3–5 Hz.
        pressure = (1-np.exp(-t*65))*np.minimum(1, (t[-1]-t)*21)
        pressure *= .86 + .14*np.sin(np.pi*t/t[-1]) + .035*np.sin(t*28)
        for detune, gain, pan in [(-.0068, .58, -.4), (0, 1, 0), (.0084, .6, .4)]:
            phase = 2*np.pi*(hz + min(hz, 620)*detune)*t + .29*np.exp(-t*53)
            phase += .063*np.sin(t*29)*np.minimum(1, t*2)
            wave = sum(a*np.sin(k*phase+.19*k*k) for k, a in enumerate(
                (0, 1, .58, .48, .26, .18, .11, .068, .038, .02)))
            s.play(s.keys, beat, level*gain*wave*pressure, pan)

    def string(track, beat, note, beats, gain, pan):
        t = s.time(s.beat*beats)
        phase = 2*np.pi*440*2**((note-69)/12)*t + .3*(1-np.exp(-t*42))
        wave = sum(np.sin(k*phase)*np.sin(.69*k)*np.exp(-t*(1.4+.58*k*k))/k
                   for k in range(1, 9))
        env = np.minimum(1, t*360)*np.minimum(1, (t[-1]-t)*37)
        s.play(track, beat, gain*wave*env, pan)

    # Root, then a tight guitar voicing. The descending bass gives way to
    # the relative major in the second strain before the waltz returns.
    chords = [
        (38, 53, 57, 62), (36, 53, 57, 62), (34, 53, 58, 62), (33, 55, 61, 64),
        (31, 55, 58, 62), (36, 52, 58, 64), (41, 53, 57, 60), (40, 55, 58, 62),
        (38, 54, 60, 62), (33, 53, 57, 60), (37, 55, 57, 64),
    ]
    # Alternating long bellows strokes, turns and quick chromatic runs.
    theme = [
        (0, [74, 77, 76, 74, 73, 74]), (1, [81, 79, 77]),
        (2, [74, 70, 69, 70, 72, 74]), (3, [73, 69, 70, 71, 73]),
        (4, [74, 79, 78, 79, 77]), (5, [76, 72, 70, 69, 70, 72]),
        (6, [77, 76, 74, 72]), (2, [70, 74, 77, 76]),
        (7, [76, 74, 70, 67, 69, 70]), (3, [69, 73, 76, 79, 77, 76]),
        (0, [74, 69, 65]), (3, [64, 67, 69, 72, 73]),
    ]
    bridge = [
        (6, [72, 69, 65]), (9, [64, 69, 72, 71, 72]),
        (2, [74, 77, 74, 70]), (5, [67, 70, 72, 76]),
        (6, [77, 76, 77, 72, 69, 65]), (8, [66, 69, 72, 74]),
        (4, [70, 69, 67]), (5, [70, 72, 76, 79, 77]),
        (6, [76, 77, 81, 79, 77, 76]), (7, [74, 70, 67, 64]),
        (3, [69, 76, 73]), (10, [69, 70, 72, 73, 76, 79]),
    ]
    reprise = theme[:10] + [(0, [77, 76, 74, 69, 65]), (3, [64, 67, 69, 73])]
    lengths = {3: (1.5, .5, 1), 4: (1, .5, .5, 1),
               5: (1, .5, .5, .5, .5), 6: (.5,)*6}
    for bar, (index, notes) in enumerate(theme + bridge + reprise):
        b = bar*3
        root, *upper = chords[index]
        pos = 0
        for n, (pitch, duration) in enumerate(zip(notes, lengths[len(notes)])):
            delay = .017 if n % 2 else 0
            if bar in (0, 12, 24) and n == 0:
                accordion(b, pitch-1, .105, .054)
                delay = .089
            accordion(b+pos+delay, pitch, duration-delay+.017, .071 if n == 0 else .057)
            if bar >= 24 and n == 0:
                accordion(b+.025, upper[-1], duration, .023)
            pos += duration

        # The bass and two short guitar strokes stay audible at rest.
        string(s.keys, b, root+12, .98, .224, -.13)
        for at in (.983, 2.018):
            for j, p in enumerate(upper):
                string(s.keys, b+at+.012*j, p, .48 if at < 1 else .34, .121, -.43)
            brush = s.noise(.32, 1800, 9300)
            s.play(s.drums, b+at, .039*brush+.019*brush[::-1], .31)
        s.note(s.pulse, b, root, .183, 1.21, 'bass')
        s.note(s.pulse, b+2, root+7, .088, .78, 'bass')
        for j, off in enumerate((.51, 1.52, 2.54)):
            string(s.pulse, b+off, upper[(bar+j)%3]+12, .46, .085, .52)
        if bar % 4 == 3:
            for j in range(3):
                string(s.pulse, b+2+j/6, upper[j]+12, .38, .08, .46)
