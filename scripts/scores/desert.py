"""红岩口哨 • 104 BPM, D minor. Whistle and harmonica under the mesas."""
import numpy as np


def compose(s):
    tau = 2*np.pi

    def call(beat, pitch, length, reed=False, bend=0):
        # A short scoop into the note. Vibrato only develops on the longer calls.
        t = s.time(length*s.beat)
        tail = t[-1]-t
        vib = np.sin(tau*(5.1*t + .1*t*t))*np.minimum(1, t*2.6)
        cents = bend*np.exp(-t*22) + 15*vib - 49*np.exp(-tail*23)
        hz = 440*2**((pitch-69+cents/100)/12)
        phase = tau*np.cumsum(hz)/s.rate
        breath = s.noise(t[-1]+1/s.rate, 1250, 3800)
        if reed:
            # Two slightly detuned free reeds, hand-cupped to modulate their brightness.
            opening = .66 + .24*np.sin(24*t) + .1*vib
            wave = sum((np.sin(k*phase)+.54*np.sin(k*phase*1.004))
                       * opening**(.25*k)/k**1.09 for k in range(1, 12))
            wave = .11*np.tanh(wave) + .007*breath
        else:
            wave = .105*(np.sin(phase) + .072*np.sin(phase*2)) + .011*breath
        wave *= np.minimum(1, t/.036)*np.minimum(1, tail/.081)*(.91+.09*vib)
        s.play(s.keys, beat, wave, .16 if reed else -.08)
        s.play(s.keys, beat+.46, .21*wave, -.76 if reed else .82)
        s.play(s.keys, beat+.91, .093*wave, .8 if reed else -.68)

    def guitar(beat, midi, length, level, electric=False):
        t = s.time(length*s.beat)
        hz = 440*2**((midi-69)/12)
        # Pluck near the bridge for the baritone. Let the partials decay independently.
        phase = tau*hz*(t + (.003 if electric else -.0002)*np.exp(-t*33))
        wave = sum(np.sin(k*phase*(1+.000036*k*k))*np.sin(k*(.34 if electric else .71))
                   * np.exp(-(1.3+.117*k*k)*t)/k**.84 for k in range(1, 16))
        if electric:
            wave = np.tanh(wave*2.6)*(.8+.2*np.cos(tau*4.3*t))
        env = np.minimum(1, t*510)*np.minimum(1, (t[-1]-t)*18)
        out = level*env*wave
        s.play(s.keys, beat, out, -.47 if electric else .42)
        s.play(s.keys, beat, .105*level*s.noise(.085, 1450, 5300), -.38 if electric else .35)
        if electric:
            s.play(s.keys, beat+.24, out*.27, .5)

    def hoof(track, beat, pitch, level, pan):
        t = s.time(.19)
        p = tau*pitch*(t+.0018*(1-np.exp(-t*150)))
        shell = np.sin(p) + .56*np.sin(1.71*p) + .32*np.sin(3.13*p)
        hit = shell*np.exp(-t*53) + .61*s.noise(.19, 500, 3200)
        s.play(track, beat, level*hit*np.minimum(1, t*1100), pan)

    # The first call stands alone. Its second half is answered by a bent draw note.
    opening = [
        [(0, 74, .57, -250), (.61, 81, 1.51, -148), (2.32, 82, .31, 0),
         (2.66, 81, .61, 55), (3.33, 77, .55, 60)],
        [(0, 74, 1.64, -100)],
        [(0, 67, .56, -90), (.61, 72, 1.46, -162), (2.34, 70, .54, 0), (3, 67, .91, 40)],
        [(0, 64, .76, 0), (.96, 65, .47, -61), (1.56, 64, .36, 0), (2, 61, 1.29, -98)],
    ]
    verse = [
        opening[0], [(0, 72, .93, 0), (1, 77, 1.49, -155), (2.69, 76, .41, 0), (3.24, 72, .49, 34)],
        [(0, 79, .78, -155), (1, 76, .48, 0), (1.63, 72, 1.41, -55)],
        [(0, 74, 1.86, -159), (2.66, 69, .38, 0), (3, 72, .83, -60)],
        [(0, 70, 1.48, -137), (1.68, 74, .64, 0), (2.63, 77, 1.24, -50)],
        [(0, 81, .71, -110), (.97, 77, .5, 0), (1.58, 72, 1.59, -93)],
        [(0, 76, .82, -187), (1, 77, .49, 0), (1.6, 76, .36, 0), (2, 73, 1.37, -79)],
        [(0, 69, 1.64, 74)],
    ]
    # Open-string guitar shapes, including an A7 turnaround.
    chords = {'d': (38, 50, 57, 62, 65), 'F': (29, 53, 57, 60, 65),
              'C': (36, 52, 55, 60, 64), 'A': (33, 52, 55, 61, 64),
              'B': (34, 53, 58, 62, 65), 'g': (31, 50, 55, 58, 62)}
    for bar, chord in enumerate('ddCA' + 'dFCdBFAA' + 'gdgBCA' + 'dFCdBFAA'):
        b = bar*4
        root, *frets = chords[chord]
        bridge, last = 12 <= bar < 18, bar >= 18
        if bar < 4:
            for pos, pitch, length, bend in opening[bar]:
                call(b+pos, pitch, length, bar >= 2, bend)
            if bar == 1:
                call(b+1.88, 65, .53, True, -167)
                call(b+2.47, 69, 1.31, True, -146)
        elif bridge:
            for j, pos in enumerate([0, .66, 1.63, 2, 3.34]):
                guitar(b+pos, frets[[1, 2, 1, 0, 2][j]], 1.25 if j == 3 else .62, .133, True)
            call(b+2.07, frets[3]+(12 if bar%2 else 0), 1.22, True, -150)
        else:
            for pos, pitch, length, bend in verse[bar-(18 if last else 4)]:
                reed = bar in (8, 9, 10, 11, 20, 21)
                call(b+pos, pitch-12*reed, length, reed, bend)
                if last and length > 1:
                    guitar(b+pos+.04, pitch-24, length, .077, True)

        # Boom-chick and brushed backbeat. Leave space at the seam for the first whistle.
        turnaround = bar in (3, 11, 17, 25)
        for pos in ([0] if bar in (0, 25) else [0, 2]):
            low = root+12 if root < 36 else root
            guitar(b+pos, low+(7 if pos else 0), 1.75, .112, bar < 4 or turnaround)
            for j, pitch in enumerate(frets):
                guitar(b+pos+(1.06 if bar else 2.33)+.027*j, pitch, 1.05, .053)
            s.note(s.pulse, b+pos, root+(7 if pos else 0), 1.46, .151, 'bass')
            hoof(s.drums, b+pos, 92, .216, 0)
            for off, hz, volume in [(.64, 354, .077), (1, 262, .152), (1.22, 318, .069)]:
                hoof(s.drums, b+pos+off, hz+s.rng.uniform(-9, 9), volume, .25 if off == 1 else -.3)
            s.play(s.drums, b+pos+1.02, .065*s.noise(.43, 620, 6200), -.17)
        if turnaround or bar == 0:
            for j in range(3):
                hoof(s.keys, b+2.52+j*.27, 245+32*j, .052-.009*j, -.53+j*.19)
