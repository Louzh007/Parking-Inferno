"""外滩茉莉 · Shanghai dance hall swing, with the traditional Mo Li Hua incipit."""
import numpy as np


def compose(s):
    def dizi(beat, note, length, level, grace=False):
        t = s.time(length * s.beat)
        # A quick upper grace note, breath noise and the buzzing dimo membrane.
        hz = 440 * 2**((note-69)/12)
        bend = .12*np.exp(-(t/.038)**4) if grace else -.031*np.exp(-t*49)
        shake = np.minimum(t*3, 1)*np.sin(34*t)
        p = 2*np.pi*hz/s.rate * np.cumsum(1+bend+.0046*shake)
        wave = np.sin(p) + .33*np.sin(2*p) + .19*np.sin(3*p+.09*np.sin(p*6))
        wave += .07*np.sin(4*p) + .079*s.noise(t.size/s.rate, 1700, 5800)
        env = (1-np.exp(-t*110))*np.minimum(1, (t[-1]-t)/.046)
        s.play(s.keys, beat, level*wave*env*(.91+.06*shake+.08*np.cos(6*t)), -.09)

    def lute(track, beat, note, length, level, pan):
        t = s.time(length*s.beat)
        p = 2*np.pi*440*2**((note-69)/12)*t + .35*(1-np.exp(-t*64))
        wave = sum(np.sin(k*p*(1+.000032*k*k))*np.sin(.65*k)
                   * np.exp(-t*(2+.14*k*k))/k**.68 for k in range(1, 12))
        wave += .039*s.noise(length*s.beat, 950, 5300)
        env = np.minimum(1, t*550)*np.minimum(1, (t[-1]-t)*29)
        s.play(track, beat, level*wave*env, pan)

    def trumpet(beat, pitch, length, level):
        # Plunger mute: the colour opens with the player's hand as the note swells.
        t = s.time(length*s.beat)
        vibrato = .006*np.sin(33*t)*np.minimum(1, t*3)
        hz = 440*2**((pitch-69)/12)
        p = 2*np.pi*hz/s.rate*np.cumsum(1-.095*np.exp(-t*25)+vibrato)
        centre = 2.3+2.5*np.sin(np.pi*t/t[-1])
        tone = sum(np.sin(k*p)*(.38+np.exp(-.45*(k-centre)**2))/k**.82
                   for k in range(1, 11))
        env = np.minimum(1,t*32)*np.minimum(1,(t[-1]-t)*13)
        s.play(s.keys, beat, level*np.tanh(1.5*tone)*env, .15)

    # A bamboo flute states the folk melody. Muted brass answers in swing time.
    phrases = [
        [(0,64,.46),(.5,64,.42),(1,67,.46),(1.5,69,.48),(2,72,.5),(2.5,72,.46),(3,69,.48),(3.5,67,.46)],
        [(0,67,1.26),(1.5,69,.46),(2,67,1.58)],
        [(0,64,.49),(.5,64,.45),(1,67,.46),(1.5,69,.46),(2,72,.88),(3,74,.45),(3.5,72,.48)],
        [(0,69,.9),(1,67,.45),(1.5,64,.45),(2,62,1.6)],
        [(0,60,.4),(.5,62,.44),(1,64,1.38),(2.5,67,.46),(3,69,.84)],
        [(0,72,.94),(1,74,.41),(1.5,76,1.21),(3,74,.45),(3.5,72,.41)],
        [(0,69,.81),(1,67,.5),(1.5,64,.86),(2.5,62,.46),(3,64,.86)],
        [(0,67,.6),(.75,64,.44),(1.25,62,.59),(2,60,1.6)],
    ]
    # Root, fifth, piano shell and colour tones, walking into the next change.
    harmony = [(36,43,52,57,62), (31,38,53,57,59), (33,40,55,60,64), (31,38,53,59,62),
               (29,36,52,57,60), (33,40,55,60,64), (31,38,53,57,59), (36,43,52,57,62)]
    answers = [
        [(0, 67, .61), (.67, 69, .3), (1, 72, 1.48), (2.67, 71, .32), (3, 69, .83)],
        [(0, 67, .45), (.67, 62, .26), (1, 59, 1.78), (3.67, 63, .31)],
        [(0, 64, 1.52), (1.67, 67, .29), (2, 69, 1.56)],
        [(.67, 65, .32), (1, 62, .53), (1.67, 59, .26), (2, 55, 1.35)],
    ]
    for bar in range(s.bars):
        b, i = bar*4, bar % 8
        root, fifth, *chord = harmony[i]
        if i == 0:
            for j, pitch in enumerate([48, 50, 52, 55, 57, 60, 62, 64]):
                lute(s.keys, b+.042*j, pitch, 1.35, .08, -.57+j*.14)
        if 8 <= bar < 16:
            for pos, midi, dur in answers[i%4]:
                trumpet(b+pos, midi, dur, .088)
        else:
            for j, (pos, midi, dur) in enumerate(phrases[i]):
                dizi(b+pos+.065, midi, dur, .094, dur > .65 or (i == 0 and j == 2))
                if bar >= 16:
                    lute(s.keys, b+pos+.053, midi-12, .85, .094, .25)
            if i in (1, 3, 7):
                for j, midi in enumerate([55, 59, 62]):
                    trumpet(b+2.67+.5*j, midi, .29, .056)
        if bar == 0:
            continue
        # Upright bass and syncopated piano stay audible when parked.
        next_root = harmony[(i+1)%8][0]
        for j, pitch in enumerate([root, root+4-(root == 33), fifth, next_root+1]):
            lute(s.keys, b+j, pitch, .94, .139, -.12)
            s.note(s.pulse, b+j, pitch, .103, .88, "bass")
        for pos, vel in [(0, .044), (1.67, .066), (3, .054)]:
            for j, pitch in enumerate(chord):
                s.note(s.keys, b+pos+j*.012, pitch, vel, 1.18, "keys", -.38+j*.22)
        for pos in [1, 3]:
            for j, pitch in enumerate(chord):
                lute(s.pulse, b+pos+j*.009, pitch, .43, .102, .41)
            s.play(s.drums, b+pos, .051*s.noise(.42, 1250, 6600), -.36)
        for pos in [0, 2]:
            t = s.time(.37)
            s.play(s.drums, b+pos, .18*np.sin(2*np.pi*(79*t+.95*(1-np.exp(-50*t))))*np.exp(-14*t))
        for pos in [0, 1, 1.67, 2, 3, 3.67]:
            s.play(s.drums, b+pos, .029*s.noise(.21, 5600, 11800), .35)
