"""弹射倒计时 • D minor. Flight-deck fanfare with a half-time drum line."""
import numpy as np


def compose(s):
    def brass(beat, midi, length, level, pan):
        # Two players enter slightly flat. The overtone stack opens as they swell.
        t = s.time(length * s.beat)
        hz = 440 * 2 ** ((midi - 69) / 12)
        phase = 2*np.pi*hz * (t + .0019*np.exp(-t*26)) + .09*np.sin(29*t)
        swell = (1 - np.exp(-t*22)) * (.77 + .23*np.sin(np.pi*t/t[-1]))
        wave = sum((np.sin(phase*k) + .62*np.sin(phase*k*1.004)) * swell**(.29*k) / k**1.14
                   for k in range(1, 10))
        env = swell * np.minimum(1, (t[-1] - t) / .091)
        s.play(s.keys, beat, level * np.tanh(wave) * env, pan)

    def drum(beat, hz, level, pan):
        t = s.time(.84)
        phase = 2*np.pi*(t*hz + 1.05*(1-np.exp(-t*52)))
        body = sum(np.sin(k*phase)*np.exp(-t*d) for k, d in [(1, 6), (1.61, 12), (2.14, 17)])
        s.play(s.drums, beat, level * (.55*body + .23*s.noise(.84, 200, 3200)), pan)
        s.play(s.drums, beat+.078, level * .122 * body, -pan)

    chords = [(38, 53, 57, 62, 65), (34, 53, 58, 62, 65), (29, 53, 57, 60, 65),
              (36, 52, 55, 60, 64), (31, 50, 55, 58, 62), (33, 52, 57, 61, 64)]
    flight = [0, 1, 2, 3, 4, 0, 1, 5]
    bridge = [1, 3, 0, 0, 4, 1, 3, 5]
    call = [
        [(0, 62, .94), (1, 65, .45), (1.5, 69, 2.46)],
        [(0, 70, 2.86), (3, 69, .97)],
        [(0, 65, 2.32), (2.5, 60, .44), (3, 65, .97)],
        [(0, 67, 3.37)],
        [(0, 67, .93), (1, 70, .44), (1.5, 74, 2.45)],
        [(0, 69, 2.45), (2.5, 65, .44), (3, 62, .94)],
        [(0, 65, 1.45), (1.5, 62, .94), (2.5, 58, 1.42)],
        [(0, 61, 2.48), (3, 57, .76)],
    ]
    for bar, idx in enumerate([0, 0, 1, 5] + flight*2 + bridge + flight):
        b = 4*bar
        root, *upper = chords[idx]
        peak = 12 <= bar < 20 or bar >= 28
        hush = 20 <= bar < 24
        turn = bar % 8 == 3
        for j, pitch in enumerate(upper):
            s.note(s.keys, b-.19, pitch, .048, 4.5, "pad", (-.42, .48, -.7, .68)[j])
        # The descending string response is grouped 3 + 3 + 2.
        pattern = [0, 1, 2, 3, 2, 1, 2, 1] if bar % 2 == 0 else [2, 1, 0, 2, 1, 0, 3, 2]
        for j, degree in enumerate(pattern):
            onset = b + .5*j
            accent = j in (0, 3, 6)
            if not hush or accent:
                s.note(s.keys, onset, upper[degree], .105 if accent else .068, .47, "lead", -.37)
            if peak:
                s.note(s.keys, onset+.25, upper[degree]+12, .049, .25, "keys", .62)
        if 4 <= bar < 20 or bar >= 28:
            for pos, pitch, length in call[(bar-4)%8]:
                brass(b+pos, pitch, length, .133, .13)
                if peak:
                    brass(b+pos+.021, pitch-12, length, .088, -.27)
        elif not hush:
            brass(b, upper[1]-12, 2.7, .112, -.13)
            brass(b+3, upper[2], .82, .085, .38)
        else:
            s.note(s.keys, b+.5, upper[2]+12, .12, 3.75, "keys", .2)

        # Keep the big hits on the motion stem so the fanfare stands alone at rest.
        for pos in ([0] if hush else [0, 1.5, 3] if not peak else [0, .75, 1.5, 2.5, 3]):
            s.kick(b+pos, .34 if pos == 0 else .21)
            s.note(s.pulse, b+pos, root, .2, 3.6 if hush else .74 if peak else .94, "bass")
        drum(b, 71, .215, -.19)
        if not hush:
            drum(b+2, 115, .22, .27)
            s.clap(b+2.018, .122)
            for j in range(8):
                s.play(s.drums, b+j*.5, (.017+.015*(j%2))*s.noise(.132, 6100, 11900), .32*(-1)**j)
        if turn:
            for j in range(4):
                drum(b+3+.25*j, 166-27*j, .077+.028*j, -.48+.33*j)
            s.play(s.drums, b+2, .05*s.noise(2*s.beat, 1400, 8400)[::-1], .25)
            s.play(s.drums, b+4, .074*s.noise(2.5, 4100, 12200), -.4)
