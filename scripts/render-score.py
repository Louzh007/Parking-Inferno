"""Render selected level scores, or all seven by default. Each loop is exactly one minute."""
import argparse
from importlib import import_module
from pathlib import Path
from subprocess import run

import imageio_ffmpeg
import numpy as np
from scipy import signal

OUT = Path(__file__).resolve().parents[1] / "public" / "audio"
# Tempo, melody reverb, rhythm reverb, beat-synced gain dip.
SCORES = {
    "city": (128, .22, .082, 1),
    "coast": (112, .18, .07, .48),
    "desert": (104, .15, .07, .25),
    "garage": (128, .14, .08, .10),
    "roof": (108, .19, .08, .10),
    "iceland": (128, .28, .13, .18),
    "carrier": (144, .24, .12, .38),
}
tau = 2 * np.pi


class Studio:
    rate = 44100
    size = rate * 60

    def __init__(self, bpm):
        self.beat = 60 / bpm
        self.bars = bpm // 4
        self.rng = np.random.default_rng(584 + bpm)
        self.keys, self.pulse, self.drums = [np.zeros((2, self.size)) for _ in range(3)]

    def time(self, seconds):
        return np.arange(round(seconds * self.rate)) / self.rate

    def play(self, track, beat, wave, pan=0):
        # Fold release tails back into the head of each loop.
        i = round(beat * self.beat * self.rate) % self.size
        count = min(len(wave), self.size - i)
        for lane, amount in zip(track, (1 - pan, 1 + pan)):
            lane[i:i+count] += wave[:count] * np.sqrt(amount)
            lane[:len(wave)-count] += wave[count:] * np.sqrt(amount)

    def note(self, track, beat, midi, level, beats, voice, pan=0):
        length = beats * self.beat
        t = self.time(length)
        phase = tau * 440 * 2 ** ((midi - 69) / 12) * t
        if voice == "pad":
            # Slow-moving stereo bed under the picked chords.
            attack, decay = .18, .52
            wave = sum(np.sin(phase * k * (1 + pan * .004)) / k**1.55 for k in range(1, 7))
            wave += .65 * np.sin(phase * (1 - pan * .008))
        elif voice == "bass":
            attack, decay = .006, .84
            wave = np.tanh(1.6 * np.sin(phase) + .42 * np.sin(phase * 2)
                           + .27 * np.sin(phase * 3) + .18 * np.sin(phase * 5) * np.exp(-t * 14))
        elif voice == "lead":
            attack, decay = .011, 1.7
            # Slight upward scoop, then vibrato toward the end of longer notes.
            phase += .6 * np.exp(-t * 37) + .26 * np.sin(t * 32) * np.minimum(t * 2, 1)
            wave = sum((np.sin(phase*k) + .45*np.sin(phase*k*1.004)
                        + .45*np.sin(phase*k*.996)) * np.exp(-t*(k-1)*2) / k
                       for k in range(1, 10))
            wave = np.tanh(wave)
        else:
            attack, decay = .005, 4
            wave = np.sin(phase + 1.18 * np.sin(phase * 2.001) * np.exp(-t * 9))
            wave += .33 * np.sin(phase * 2.003) + .18 * np.sin(phase * 5.014) * np.exp(-t * 17)
        env = (1 - np.exp(-t / attack)) * np.exp(-t * decay / length)
        self.play(track, beat, level * wave * env * np.minimum(1, (length-t)/min(.22, length/4)), pan)

    def noise(self, duration, lo, hi):
        t = self.time(duration)
        filt = signal.butter(2, (lo, hi), fs=self.rate, btype="bandpass", output="sos")
        w = signal.sosfilt(filt, self.rng.normal(size=len(t)))
        return w / np.std(w) * np.exp(-t * 6 / duration)

    def kick(self, beat, level):
        t = self.time(.43)
        phase = tau * (47*t + 3.35*(1-np.exp(-t*37)) + .48*(1-np.exp(-t*490)))
        body = np.tanh(1.62*np.sin(phase)) * np.exp(-t*9) * np.minimum(1, (.43-t)*30)
        self.play(self.drums, beat, level*body)
        self.play(self.drums, beat, level*.18*self.noise(.053, 780, 4600))

    def clap(self, beat, level):
        t = self.time(.23)
        self.play(self.drums, beat, level*np.sin(tau*(184*t + .85*(1-np.exp(-t*90))))*np.exp(-t*23))
        for delay, duration, pan in [(0, .044, -.46), (.018, .065, .42), (.044, .33, 0)]:
            self.play(self.drums, beat + delay, level*.76*self.noise(duration, 910, 6400), pan)
        self.play(self.drums, beat + .054, level*.23*self.noise(.46, 1100, 8900), -.57)

    def space(self, track, wet):
        dry = track.copy()
        for i in [0, 1]:
            ir = self.noise(2.8, 260, 6600)
            ir[:970] = 0
            ir /= np.linalg.norm(ir)
            tail = signal.fftconvolve(dry[i], ir)
            track[i] += wet * tail[:self.size]
            track[i, :len(ir)-1] += wet * tail[self.size:]
            track[i] += wet * np.roll(dry[1-i], round(self.rate*self.beat*(.75 + i*.5)))

    def export(self, folder, room, rhythm_room, pump):
        folder.mkdir(parents=True, exist_ok=True)
        # Ease the low mids around the motor and bring the pick attack forward.
        # Leading with a copy of the tail keeps filter state continuous at the loop seam.
        shelf = signal.butter(1, 1250, fs=self.rate, btype="highpass", output="sos")
        self.keys += .95 * signal.sosfilt(shelf, np.hstack((self.keys[:, -self.rate:], self.keys)))[:, self.rate:]

        # Make room for each kick with a short gain dip and slower recovery.
        self.space(self.keys, room)
        self.space(self.pulse, rhythm_room)
        beat_phase = (np.arange(self.size) / (self.rate * self.beat)) % 1
        dip = np.exp(-beat_phase*5.4) + np.maximum(0, 1-(1-beat_phase)*42)
        self.keys *= 1 - .34*pump*dip
        self.pulse *= 1 - .8*pump*dip
        self.pulse += self.drums

        for name, part, rms in [("horizon", self.keys, .108), ("motion", self.pulse, .092)]:
            part *= rms / np.sqrt(np.mean(part**2))
            part = .88 * np.tanh(part / .88)
            part *= 1.065  # compensate for soft clipping and MP3 encoder headroom
            run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-f", "f32le",
                 "-ar", str(self.rate), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "128k",
                 str(folder / (name + ".mp3"))], input=part.T.astype("<f4").tobytes(), check=True)


def render(theme):
    bpm, *mix = SCORES[theme]
    studio = Studio(bpm)
    import_module(f"scores.{theme}").compose(studio)
    studio.export(OUT if theme == "city" else OUT / theme, *mix)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("themes", nargs="*", help=", ".join(SCORES))
    for theme in parser.parse_args().themes or SCORES:
        if theme not in SCORES:
            parser.error(f"Unknown theme {theme}")
        render(theme)
