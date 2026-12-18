"""恭喜发财 · 128 BPM, 1=A (F#m / A major). Adapted from Andy Lau's Gong Xi Fa Cai / Wu Fu Lai."""
import numpy as np


def compose(s):
    tau = 2 * np.pi

    def melody(beat, note, length, level=.135, grace=False, pan=-.08):
        # Acoustic Chinese bamboo dizi with subtle dimo membrane shimmer and expressive vibrato.
        t = s.time(length * s.beat)
        tail = t[-1] - t
        hz = 440 * 2**((note - 69) / 12)
        bend = .095 * np.exp(-(t / .03)**3) if grace else -.024 * np.exp(-t * 52)
        vib = np.minimum(1, np.maximum(0, (t - .13) * 4.0)) * np.sin(tau * 5.4 * t)
        p = tau * hz / s.rate * np.cumsum(1 + bend + .0046 * vib)
        wave = (np.sin(p)
                + .36 * np.sin(2 * p)
                + .21 * np.sin(3 * p + .11 * np.sin(p * 6))
                + .08 * np.sin(4 * p)
                + .03 * np.sin(5 * p))
        wave += .018 * s.noise(t.size / s.rate, 1800, 5400) * (.35 + .65 * np.exp(-t * 16))
        env = (1 - np.exp(-t * 125)) * np.minimum(1, tail / .04) * (.93 + .07 * vib)
        s.play(s.keys, beat, level * wave * env, pan)

    def pipa(track, beat, note, length, level, pan):
        # Crisp plucked pipa / guzheng for iconic riffs and off-beat festive strums.
        t = s.time(length * s.beat)
        p = tau * 440 * 2**((note - 69) / 12) * t + .28 * (1 - np.exp(-t * 72))
        wave = sum(np.sin(k * p * (1 + .00003 * k * k)) * np.sin(.68 * k)
                   * np.exp(-t * (2.3 + .16 * k * k)) / k**.74 for k in range(1, 11))
        wave += .022 * s.noise(length * s.beat, 1100, 4800) * np.exp(-t * 48)
        env = np.minimum(1, t * 620) * np.minimum(1, (t[-1] - t) * 34)
        s.play(track, beat, level * wave * env, pan)

    def brass(beat, note, length, level, pan=.24):
        # Festive Cantopop brass punch for call-and-response hits ("五福来!").
        t = s.time(length * s.beat)
        hz = 440 * 2**((note - 69) / 12)
        p = tau * hz / s.rate * np.cumsum(1 - .035 * np.exp(-t * 40))
        centre = 2.4 + 1.8 * np.sin(np.pi * t / t[-1])
        tone = sum(np.sin(k * p) * (.35 + .85 * np.exp(-.42 * (k - centre)**2)) / k**.85
                   for k in range(1, 9))
        env = np.minimum(1, t * 55) * np.minimum(1, (t[-1] - t) * 18)
        s.play(s.keys, beat, level * np.tanh(1.35 * tone) * env, pan)

    def tanggu(beat, level, low=True, track=None):
        dur = .56 if low else .26
        t = s.time(dur)
        hz = 76 if low else 158
        p = tau * (hz * t + (1.1 if low else .68) * (1 - np.exp(-48 * t)))
        skin = (np.sin(p) + .4 * np.sin(1.58 * p) + .2 * np.sin(2.14 * p)) * np.exp(-t * (8.5 if low else 19))
        hit = skin + .3 * s.noise(dur, 450, 3100) * np.exp(-t * 38)
        s.play(s.drums if track is None else track, beat,
               level * hit * np.minimum(1, t * 500) * np.minimum(1, (dur - t) * 24),
               -.12 if low else .22)

    def cymbal(beat, level, bright=True, track=None):
        dur = .52 if bright else .22
        t = s.time(dur)
        base = 540 if bright else 880
        metal = sum(np.sin(tau * base * r * t + .4 * i) * np.exp(-t * (4.8 + i * 1.5))
                    for i, r in enumerate((1.0, 1.47, 2.09, 2.86, 3.63)))
        shimmer = s.noise(dur, 2800, 9400) * np.exp(-t * (7.0 if bright else 17))
        wave = (.25 * metal + .75 * shimmer) * np.minimum(1, t * 540) * np.minimum(1, (dur - t) * 20)
        s.play(s.drums if track is None else track, beat, level * wave, .3 if bright else -.28)

    # 1 = A (F#m / A major): 5.=64(E4), 6.=66(F#4), 1=69(A4), 2=71(B4),
    # 3=73(C#5), 4=74(D5), 5=76(E5), 6=78(F#5), 1'=81(A5).

    # Bars 0-7 & 24-31: Authentic 8-bar Chorus ("(我)恭喜你发财，我恭喜你精彩，
    # 最好的请过来，不好的请走开，oh 礼多人不怪！")
    chorus = [
        # Bar 0: 6  5  6  5_3_~ (恭 喜 你 发 财——)
        [(0.0, 78, .92), (1.0, 76, .92), (2.0, 78, .92), (3.0, 76, .46), (3.5, 73, 2.85)],
        # Bar 1: ~3---  0  6._ (——财 ... 我)
        [(3.5, 66, .48)],
        # Bar 2: 6  5  6  5_6_~ (恭 喜 你 精 彩——)
        [(0.0, 78, .92), (1.0, 76, .92), (2.0, 78, .92), (3.0, 76, .46), (3.5, 78, 2.85)],
        # Bar 3: ~6---  0  3_ (——彩 ... 最)
        [(3.5, 73, .48)],
        # Bar 4: 2. 3  2  1  6.  0  3_ (好 的 请 过 来， 不)
        [(0.0, 71, .72), (.75, 73, .24), (1.0, 71, .46), (1.5, 69, .46), (2.0, 66, 1.08), (3.5, 73, .48)],
        # Bar 5: 2. 3  2  1  2   0  1_ (好 的 请 走 开， oh)
        [(0.0, 71, .72), (.75, 73, .24), (1.0, 71, .46), (1.5, 69, .46), (2.0, 71, 1.08), (3.5, 69, .48)],
        # Bar 6: 1  2  3  5 (礼 多 人 不)
        [(0.0, 69, .92), (1.0, 71, .92), (2.0, 73, .92), (3.0, 76, .92)],
        # Bar 7: 6 - - - (怪————！)
        [(0.0, 78, 2.85)],
    ]

    # Bars 8-15: Signature Chant & Pentatonic Hook ("欸咦耶咦 耶咦耶哈嚯" + 6.1 35 6 riff)
    interlude = [
        # Bar 8: 2  3  5  3
        [(0.0, 71, .92), (1.0, 73, .92), (2.0, 76, .92), (3.0, 73, .92)],
        # Bar 9: 2_3_ 2_1_ 6. -
        [(0.0, 71, .46), (.5, 73, .46), (1.0, 71, .46), (1.5, 69, .46), (2.0, 66, 1.85)],
        # Bar 10: 2  3  5  3
        [(0.0, 71, .92), (1.0, 73, .92), (2.0, 76, .92), (3.0, 73, .92)],
        # Bar 11: 2_3_ 2_6._ 1 -
        [(0.0, 71, .46), (.5, 73, .46), (1.0, 71, .46), (1.5, 66, .46), (2.0, 69, 1.85)],
        # Bar 12: 6._1__ 3_5_ 6  3_5_
        [(0.0, 66, .72), (.75, 69, .24), (1.0, 73, .46), (1.5, 76, .46), (2.0, 78, .92), (3.0, 73, .46), (3.5, 76, .46)],
        # Bar 13: 6._1__ 3_5_ 6  5_6_
        [(0.0, 66, .72), (.75, 69, .24), (1.0, 73, .46), (1.5, 76, .46), (2.0, 78, .92), (3.0, 76, .46), (3.5, 78, .46)],
        # Bar 14: 6._1__ 3_5_ 6  3_5_
        [(0.0, 66, .72), (.75, 69, .24), (1.0, 73, .46), (1.5, 76, .46), (2.0, 78, .92), (3.0, 73, .46), (3.5, 76, .46)],
        # Bar 15: 6._1__ 3_5_ 6 -  0_5._
        [(0.0, 66, .72), (.75, 69, .24), (1.0, 73, .46), (1.5, 76, .46), (2.0, 78, 1.38), (3.5, 64, .48)],
    ]

    # Bars 16-23: Pre-Chorus ("处处花儿开 每个呼吸都有爱 五福齐来 创造了新的年代 /
    # 恭喜发财 要喊得够豪迈！")
    prechorus = [
        # Bar 16: 1 - - 1_2_
        [(0.0, 69, 2.85), (3.0, 69, .46), (3.5, 71, .46)],
        # Bar 17: 3 - - 3_5_
        [(0.0, 73, 2.85), (3.0, 73, .46), (3.5, 76, .46)],
        # Bar 18: 5. 3_ 2  1
        [(0.0, 76, 1.42), (1.5, 73, .46), (2.0, 71, .92), (3.0, 69, .92)],
        # Bar 19: 2 - - -
        [(0.0, 71, 3.55)],
        # Bar 20: 2. 6._ 2  3  (恭— 喜 发 / 五— 福 齐)
        [(0.0, 71, 1.42), (1.5, 66, .46), (2.0, 71, .92), (3.0, 73, .92)],
        # Bar 21: 4. 5_ 4_3_ 2 (财—— / 来——)
        [(0.0, 74, 1.42), (1.5, 76, .46), (2.0, 74, .46), (2.5, 73, .46), (3.0, 71, .95)],
        # Bar 22: 0_ 5_ 5_ 3_ 2_ 1_ 0_ 5_ (要 喊 得 够 豪 ... 迈-)
        [(.5, 76, .46), (1.0, 76, .46), (1.5, 73, .46), (2.0, 71, .46), (2.5, 69, .46), (3.5, 76, .48)],
        # Bar 23: 6 - - 0_ 6._ (迈————！ 我)
        [(0.0, 78, 2.85), (3.5, 66, .48)],
    ]

    # Final chorus ends with "我" pickup at Bar 31 beat 3.5 to loop seamlessly into Bar 0!
    final_chorus = chorus[:7] + [[(0.0, 78, 2.85), (3.5, 66, .48)]]

    # Chords in 1 = A: (bass_root, bass_fifth, chord_voicing_below_lead...)
    FSHM = (42, 49, 54, 57, 61)  # F#m
    BM = (47, 54, 54, 59, 62)    # Bm
    A_ = (45, 52, 52, 57, 61)    # A
    E_ = (40, 47, 52, 56, 59)    # E
    D_ = (38, 45, 54, 57, 62)    # D
    CSHM = (49, 56, 56, 61, 64)  # C#m

    chorus_chords = [FSHM, FSHM, FSHM, FSHM, BM, BM, A_, FSHM]
    interlude_chords = [BM, FSHM, BM, A_, FSHM, FSHM, FSHM, FSHM]
    prechorus_chords = [A_, CSHM, D_, E_, BM, D_, E_, FSHM]

    sections = (
        [("chorus1", chorus[i], chorus_chords[i], i) for i in range(8)]
        + [("interlude", interlude[i], interlude_chords[i], i) for i in range(8)]
        + [("prechorus", prechorus[i], prechorus_chords[i], i) for i in range(8)]
        + [("chorus2", final_chorus[i], chorus_chords[i], i) for i in range(8)]
    )

    for bar, (kind, phrase, harmony, idx) in enumerate(sections):
        b = bar * 4
        root, fifth, *chord = harmony

        # Crisp festive pipa glissando at major chorus entrances (kept gentle so lead shines).
        if bar in (0, 24):
            for j, pitch in enumerate((54, 57, 61, 64, 66)):
                pipa(s.keys, b + .022 * j, pitch, .75, .038, -.48 + j * .12)

        # Main melody: front-and-center acoustic bamboo dizi + crisp pipa pluck!
        for j, (pos, midi, dur) in enumerate(phrase):
            is_riff = kind == "interlude" and idx >= 4
            if is_riff:
                # The signature "6.1 35 6" riff: crisp pipa + warm bamboo dizi!
                pipa(s.keys, b + pos, midi, dur + .25, .108, -.16 if idx % 2 == 0 else .16)
                melody(b + pos, midi, dur, level=.125, grace=(j == 0), pan=.06)
                if idx >= 6:
                    pipa(s.keys, b + pos, midi - 12, dur + .2, .062, -.24)
            else:
                melody(b + pos, midi, dur, level=.138 if "chorus" in kind else .128,
                       grace=(pos == 0 and dur >= .9), pan=-.07)
                pipa(s.keys, b + pos, midi, min(dur + .15, .9),
                     .058 if kind == "chorus2" else .044, .18)

        # Call-and-response festive answers in the held bars ("财——", "彩——", "怪—— / 五福来！").
        if kind in ("chorus1", "chorus2"):
            if idx == 1:
                for off, p in [(2.0, 66), (2.5, 69), (3.0, 73)]:
                    pipa(s.keys, b + off, p, .55, .062, .36)
            elif idx == 3:
                for off, p in [(2.0, 69), (2.5, 73), (3.0, 76)]:
                    pipa(s.keys, b + off, p, .55, .062, -.36)
            elif idx == 7:
                # "五— 福— 来！" festive brass answer on beats 2.0, 2.5, 3.0!
                for off, p in [(2.0, 73), (2.5, 76), (3.0, 78)]:
                    brass(b + off, p, .38, .058 if kind == "chorus1" else .072, .3)

        # Clean, low-register horizon accompaniment (never masks the 66..81 lead octave).
        for pos, pitch, gain in [(0, root, .105), (1.5, fifth, .068), (2, root, .095), (3, fifth, .072)]:
            pipa(s.keys, b + pos, pitch, .82, gain, -.2)
        for pos in (0, 2):
            for j, pitch in enumerate(chord):
                s.note(s.keys, b + pos + j * .01, pitch, .024, .9, "keys", -.42 + j * .42)
        for pos in (1, 3):
            for j, pitch in enumerate(chord):
                pipa(s.keys, b + pos + j * .008, pitch, .42, .034, .42)

        # Subtle festive drum pulse on chorus downbeats even when parked.
        if "chorus" in kind and idx in (0, 2, 4, 7):
            tanggu(b, .048, low=True, track=s.keys)
            if idx == 7:
                cymbal(b + 3, .028, bright=True, track=s.keys)

        # Motion stem: bouncy Cantopop New Year groove + full Chinese tanggu & cymbals!
        for j, (pos, pitch) in enumerate([(0, root), (.5, root), (1, fifth), (1.5, root),
                                          (2, root), (2.5, fifth), (3, root), (3.5, fifth)]):
            s.note(s.pulse, b + pos, pitch, .105 if j % 2 == 0 else .07, .44, "bass")
        for pos in (.5, 1.5, 2.5, 3.5):
            for j, pitch in enumerate(chord):
                pipa(s.pulse, b + pos + j * .006, pitch + 12, .32, .052, .4)
            cymbal(b + pos, .024, bright=False)

        for pos in (0, 1, 2, 3):
            s.kick(b + pos, .185 if pos in (0, 2) else .135)
        tanggu(b, .21, low=True)
        tanggu(b + 1.5, .13, low=False)
        tanggu(b + 2, .18, low=True)
        for pos in (1, 3):
            s.clap(b + pos, .09)
        if bar % 4 == 3:
            # Classic "咚咚隆咚锵!" turnaround fill every 4 bars.
            for j, off in enumerate((2.0, 2.5, 2.75, 3.0)):
                tanggu(b + off, .14 + .03 * j, low=(j % 2 == 0))
            cymbal(b + 3.0, .098, bright=True)
