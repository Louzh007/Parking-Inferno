"""樱花变奏 · 112 BPM. Variations on the traditional Japanese melody Sakura Sakura."""
import numpy as np
from scipy import signal


def compose(s):
    # The bridge end of each koto string is plucked with a hard pick. On long
    # notes, a left-hand press on the other side of the bridge raises the pitch.
    def koto(beat, pitch, length, level, pan, bend=0, muted=False):
        t = s.time(length*s.beat)
        pressure = np.exp(-((t-.57)/.14)**2)
        hz = 440 * 2**((pitch-69 + bend*pressure)/12)
        phase = (2*np.pi/s.rate)*np.cumsum(hz*(1+.009*np.exp(-41*t)))
        pick = s.rng.uniform(.43, .57)
        wave = sum(np.sin(phase*k*(1+.000055*k*k))*np.sin(pick*k)
                   * np.exp(-t*(1.15+.29*k*k))/k**.87 for k in range(1, 13))
        wave += .19*np.sin(phase*.9991)*np.exp(-t*1.4)
        wave += .045*s.noise(length*s.beat, 1350, 5500)*np.exp(-t*82)
        env = np.minimum(1, t*580)*np.minimum(1, (t[-1]-t)*29)
        s.play(s.pulse if muted else s.keys, beat, level*wave*env, pan)

    def flute(beat, pitch, length, level):
        t = s.time(length*s.beat)
        # A low entrance, delayed vibrato and a small fall as the breath ends.
        vib = np.minimum(1, t*2.1)*np.sin(29*t + .32*np.sin(9*t))
        cents = -113*np.exp(-26*t) + 16*vib - 56*np.exp(-17*(t[-1]-t))
        phase = (2*np.pi*440/s.rate)*np.cumsum(2**((pitch-69+cents/100)/12))
        air = signal.sosfilt(signal.butter(2, (830, 3100), fs=s.rate,
                                          btype="bandpass", output="sos"), s.rng.normal(size=t.size))
        tone = np.sin(phase) + .28*np.sin(2*phase+.2) + .103*np.sin(3*phase)
        env = (1-np.exp(-t*26))*np.minimum(1, (t[-1]-t)*11)
        wave = tone*(1+.08*vib) + (.14+.5*np.exp(-t*24))*air
        s.play(s.keys, beat, level*wave*env, .16)

    def taiko(beat, low, level):
        t = s.time(.88 if low else .38)
        phase = 2*np.pi*((72 if low else 162)*t + .94*(1-np.exp(-44*t)))
        skin = np.sin(phase) + .44*np.sin(1.55*phase) + .27*np.sin(2.18*phase)
        hit = skin*np.exp(-t*(7 if low else 18)) + .42*s.noise(t.size/s.rate, 480, 3400)*np.exp(-t*37)
        s.play(s.drums, beat, level*hit*np.minimum(1, t*460), -.11 if low else .32)

    # The traditional opening is audible on the melody stem alone. The middle
    # section answers it in the same E F A B C tuning, an octave apart.
    sakura = [(69, 69, 71), (69, 69, 71), (69, 71, 72, 71), (69, 71, 69, 65),
              (64, 60, 64, 65), (64, 64, 60, 59)]
    reply = [(64, 69, 71, 72), (76, 72, 71), (69, 65, 64, 60), (64, 65, 69),
             (72, 76, 77, 76), (72, 71, 69), (65, 64, 60, 59), (57, 60, 64)]
    tune = sakura + reply + sakura + reply[4:] + sakura[:2] + [(64, 65, 71, 69), (65, 64)]
    for bar, notes in enumerate(tune):
        b = bar*4
        wind = 6 <= bar < 14 or 16 <= bar < 24
        root = {69: 45, 64: 40, 76: 40, 72: 48, 65: 41, 57: 45}[notes[0]]
        if bar in (0, 14, 24):
            for j, p in enumerate((45, 47, 48, 52, 53, 57, 59, 60, 64, 65)):
                koto(b+.025+j*.042, p, 1.19, .037+.007*j, -.64+j*.09)
        for j, p in enumerate(notes):
            onset = b+j+(.46 if bar in (0, 14, 24) and j == 0 else .018*(j % 2))
            length = 4-j if j == len(notes)-1 else 1
            accent = [1, .81, .98, .72][j]
            if 6 <= bar < 24:
                flute(onset+.04, p, length-.085, .103*accent)
            if not wind or bar >= 16 or j == 0:
                koto(onset, p, length+.18, (.132 if wind else .224)*accent,
                     -.21, .64 if length > 1 and bar % 2 else 0)
        koto(b+.05, root, 3.24, .123, -.36)
        if bar > 0 and bar != 27:
            for pos, p in [(1.54, root+12), (2.53, notes[2]-12), (3.52, root+12)]:
                koto(b+pos, p, 1.04, .078, .49)
        # Acceleration brings out antiphonal drums and short damped strings.
        taiko(b, True, .226)
        if bar not in (0, 1, 13, 27):
            taiko(b+1.5, False, .093)
            taiko(b+2.52, True, .184)
            for j in (0, 1, 3):
                koto(b+j+.51, notes[j % len(notes)]-12, .37, .139, -.44, muted=True)
        if bar in (5, 13, 19, 23):
            for j in range(4):
                taiko(b+3+j*.25, j == 2, .079+.019*j)
        s.note(s.pulse, b+.025, root-12, .127, 2.7, "bass")
