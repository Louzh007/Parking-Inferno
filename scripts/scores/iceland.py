"""冰原长歌 · 96 BPM. An original call and answer inspired by Icelandic tvísöngur."""
import numpy as np
from scipy import signal


def compose(s):
    def resonance(wave, hz, width):
        return signal.lfilter(*signal.iirpeak(hz, hz/width, fs=s.rate), wave)

    def phase(t, pitch, scoop, vibrato):
        hz = 440 * 2**((pitch-69)/12)
        knots = np.arange(0, t[-1]+.11, .11)
        drift = np.interp(t, knots, s.rng.normal(0, .003, len(knots)))
        pitch = 1 + drift - scoop*np.exp(-t*19) + vibrato*np.sin(t*s.rng.uniform(27, 34))
        return (2*np.pi*hz/s.rate)*np.cumsum(pitch)

    def sing(beat, midi, length, vowel, gain, side):
        # A soft aspirate opens into a sustained vowel. Independently tuned
        # singers close their mouths at different rates before the next note.
        t = s.time(length*s.beat)
        for i in range(3):
            p = phase(t, midi + (i-1)*.085, .062, .005)
            glottis = signal.sawtooth(p, width=.90)
            glottis += s.rng.normal(size=len(t))*(.21*np.exp(-t*26) + .012)
            tract = 1 + (i-1)*.039
            def mouth(f1, f2):
                return resonance(glottis, f1*tract, 95) + .95*resonance(glottis, f2*tract, 112)
            rounded = mouth(405, 771)
            open_vowel = mouth(*vowel)
            opening = (1-np.exp(-t*16))*np.minimum(1, (t[-1]-t)*5)
            voice = rounded*(1-opening) + open_vowel*opening
            voice += .72*resonance(glottis, 2480*tract, 190) + .044*glottis
            voice /= np.sqrt(np.mean(voice**2))
            env = np.minimum(1, (t[-1]-t)*8) * (1-np.exp(-t*36)) * (.95-.22*t/t[-1])
            s.play(s.keys, beat+.04+i*.025, gain*env*voice, side+(i-1)*.36)

    def instrument(track, beat, midi, beats, gain, pan, horn=False):
        t = s.time(beats*s.beat)
        p = phase(t, midi, .087 if horn else .017, .003)
        if horn:
            body = np.sin(p)+.48*np.sin(2*p)+.29*np.sin(3*p)+.14*np.sin(4*p)
            wave = np.tanh(body*(1+.68*np.sin(np.pi*t/t[-1])))
            env = (1-np.exp(-t*17))*np.minimum(1, (t[-1]-t)*5)
        else:
            # Two bowed strings, with a narrow body resonance and bow attack.
            body = signal.sawtooth(p, .74) + .61*signal.sawtooth(p*1.003, .82)
            wave = body + 1.1*resonance(body, 514, 155) + .078*s.noise(beats*s.beat, 740, 3600)
            env = (1-np.exp(-t*51))*np.minimum(1, (t[-1]-t)*10)*(.86+.14*np.sin(11*t))
        s.play(track, beat, gain*env*wave, pan)

    def drum(beat, hz, level, pan):
        t = s.time(1.26)
        p = 2*np.pi*(hz*t+.86*(1-np.exp(-45*t)))
        skin = sum(a*np.sin(k*p)*np.exp(-d*t) for k, a, d in
                   [(1, 1, 5), (1.59, .56, 8), (2.14, .28, 12), (2.65, .16, 16)])
        wave = skin+.55*s.noise(1.26, 240, 2650)*np.exp(-t*28)
        s.play(s.drums, beat, level*wave*np.minimum(1, 380*t)*np.minimum(1, (1.26-t)*18), pan)

    # Two voices move in fifths and converge on the D at each cadence.
    chant = [
        [(0, 38, 2.27), (2.5, 41, 1.38)], [(0, 43, 1.47), (1.5, 41, .53), (2, 38, 1.81)],
        [(0, 45, 1.39), (1.5, 43, .52), (2, 41, 1.74)], [(0, 36, 1.34), (1.5, 38, 2.22)],
        [(0, 38, 1.42), (1.5, 41, .5), (2, 43, 1.78)], [(0, 45, 2.25), (2.5, 48, 1.3)],
        [(0, 45, .9), (1, 43, .92), (2, 41, 1.61)], [(0, 38, 3.16)],
    ]
    roots = [38, 43, 41, 38, 38, 45, 41, 38]
    for bar in range(24):
        b, idx = bar*4, bar % 8
        root = roots[idx]
        bridge, full = 8 <= bar < 16, bar >= 16
        if not bridge:
            for pos, pitch, length in chant[idx]:
                vowel = (685, 1120) if pos == 0 else (490, 895)
                sing(b+pos, pitch, length, vowel, .034, -.22)
                sing(b+pos, pitch+7 if idx != 7 else pitch+12, length, vowel, .029, .22)
        # The horn takes the tune at the middle eight, a bowed answer above it.
        if bridge or idx in (0, 3, 5, 7):
            if bridge:
                for pos, pitch, length in chant[idx]:
                    instrument(s.keys, b+pos, pitch+12, length, .125, -.21, True)
            else:
                instrument(s.keys, b+.51, root+12, 2.95, .096, -.21, True)
        instrument(s.keys, b+.1, root, 3.85, .082, .15)
        if bridge or full:
            for j, pos in enumerate([0, 1.5, 2, 3.5]):
                instrument(s.keys, b+pos, root+[19, 24, 19, 12][j],
                           1.48 if j%2 == 0 else .49, .049, .52)
        # Driving adds bowed downbeats and two frame drums answering one another.
        for j, pos in enumerate([0, 1.5, 3]):
            instrument(s.pulse, b+pos, root+(7 if j == 2 else 0), .91, .127, -.26)
            drum(b+pos, [62, 95, 72][j], [.34, .19, .22][j], [-.13, .38, -.27][j])
        if full or idx in (2, 3, 6, 7):
            for pos in (.52, 2.54, 3.54):
                drum(b+pos, 141, .123, .48)
        if idx in (3, 7):
            for j in range(3):
                drum(b+2+j/3, 131-j*18, .122+j*.024, -.48)
