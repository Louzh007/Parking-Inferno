"""Night Signal • 128 BPM."""


def compose(s):
    # F# minor. Each chord has a sub root and four notes for the upper voices.
    chords = [
        (30, 52, 57, 61, 68), (38, 54, 57, 61, 64), (33, 52, 57, 61, 71),
        (28, 52, 56, 59, 66), (35, 54, 57, 62, 69), (37, 52, 56, 59, 64),
    ]
    verse = [0, 1, 2, 3, 0, 1, 4, 3]
    bridge = [1, 3, 0, 5, 1, 3, 4, 5]
    hook = [
        [(.5, 69, .65), (1.25, 73, 1.1), (2.5, 76, .86), (3.5, 73, .4)],
        [(0, 74, 1.55), (2, 73, .58), (2.75, 69, 1.15)],
        [(.5, 68, .65), (1.25, 69, 1.1), (2.5, 73, .86)],
        [(0, 71, 1.8), (3.5, 68, .42)],
        [(.5, 69, .65), (1.25, 73, 1.1), (2.5, 76, .86), (3.5, 80, .4)],
        [(0, 78, 1.6), (2, 76, .58), (2.75, 73, 1.15)],
        [(0, 74, 1.1), (1.5, 73, .82), (2.5, 71, .7), (3.25, 69, .65)],
        [(0, 68, 1.7)],
    ]
    for bar, idx in enumerate(verse + verse + bridge + verse):
        b = bar * 4
        root, *upper = chords[idx]
        breakdown = 16 <= bar < 20
        build = 20 <= bar < 24
        peak = 8 <= bar < 16 or bar >= 24
        turn = bar % 8 == 7

        # The main stem carries the harmony and its own pulse at rest.
        for j, pitch in enumerate(upper):
            pan = [-.44, .32, .56, -.38][j]
            s.note(s.keys, b - .32, pitch, .04, 5.12, "pad", pan)
            s.note(s.keys, b + j*.019, pitch, .066, 2.78, "keys", pan)
        s.note(s.keys, b, root+12, .126, 3.8, "keys")
        for j, pos in enumerate([.5, 1.5, 2.25, 3, 3.5]):
            pitch = upper[[1, 2, 3, 2, 0][j]]
            s.note(s.keys, b+pos, pitch+12 if breakdown else pitch, .056, 1.1, "keys", (-1)**j*.52)
        if not (breakdown or build):
            for pos, pitch, length in hook[bar % 8]:
                s.note(s.keys, b + pos, pitch, .105 if peak else .089, length, "lead")
        if bar % 4 == 3:
            s.play(s.keys, b + 2, .031 * s.noise(2*s.beat, 1600, 7300)[::-1], -.38)
        for j in range(4):
            s.play(s.keys, b+j+.514, .014*s.noise(.18, 5200, 10100), .27*(-1)**j)

        # Add the sub, a syncopated octave response and a wide, bright offbeat on the road.
        if breakdown:
            s.note(s.pulse, b, root, .103, 3.9, "bass")
        else:
            for j in range(4):
                if turn and j == 3:
                    break
                s.note(s.pulse, b+j+.22, root, .172, .78 if j % 2 else .5, "bass")
                if j % 2 == 0:
                    s.note(s.pulse, b+j+.76, root+12, .114, .24, "bass")
                if peak:
                    for k in [1, 2, 3]:
                        s.note(s.pulse, b+j+.5, upper[k], .054, .47, "lead", (k-2)*.7)

        for j in range(4):
            if (not breakdown or j in [0, 2]) and not (turn and j == 3):
                s.kick(b+j, .205 if breakdown else .39)
            if j in [1, 3]:
                s.clap(b+j+.009, .074 if breakdown else .147)
            if not breakdown:
                s.play(s.drums, b+j+.5, .049*s.noise(.31, 6400, 11900), .68)
                s.play(s.drums, b+j, .023*s.noise(.095, 6900, 13100), -.62)
                if peak or build:
                    s.play(s.drums, b+j+.773, .025*s.noise(.12, 4700, 11600), -.82)
        if turn:
            for j in range(1, 4):
                s.clap(b+3+j*.25, .038+j*.02)
            s.play(s.drums, b-4, .073*s.noise(8*s.beat, 1100, 7900)[::-1])
        elif bar % 4 == 3:
            s.kick(b+3.5, .26)
        elif bar % 8 == 0:
            s.play(s.drums, b, .072*s.noise(2.8, 5100, 11900), -.4)
