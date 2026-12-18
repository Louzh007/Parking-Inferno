"""Wake • original 120 BPM G minor trailer score & foley. Python 3, numpy, scipy.
Usage: python score.py [mix.wav]. All sounds synthesized, no samples required.
"""
import sys
from pathlib import Path
import numpy as np
from scipy import signal, ndimage
from scipy.io import wavfile

SR = 48000
N = 40 * SR
TAU = np.pi * 2
random = np.random.default_rng(2204)
mix = np.zeros((2, N))
hall = np.zeros_like(mix)


def clock(duration):
    return np.arange(round(SR * duration)) / SR


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def band(w, lo, hi):
    return signal.sosfilt(signal.butter(3, [lo, hi], btype='bandpass',
                                        output='sos', fs=SR), w)


def wind(t, lo, hi):
    s = band(random.normal(size=len(t)), lo, hi)
    return s / np.std(s)


def edge(t, attack=.005, release=.01):
    return np.minimum(1, t/attack) * np.minimum(1, (t[-1]-t)/release)


def add(at, w, gain, pan=0, wet=0):
    start = round(at * SR)
    stop = min(N, start + len(w))
    for i, side in enumerate((1-pan, 1+pan)):
        part = (w * gain * np.sqrt(side))[:stop-start]
        mix[i, start:stop] += part
        if wet:
            hall[i, start:stop] += part * wet


def stereo_pad(at, notes, length, gain, attack=.18, duck=False, bright=0):
    t = clock(length)
    amp = edge(t, attack, min(length*.35, .48)) ** .72
    if duck:
        amp *= 1 - .78 * np.exp(-(t % .5)*10)
    for side in [-.85, .85]:
        s = np.zeros_like(t)
        for n in notes:
            p = TAU * hz(n) * (1 + random.uniform(.001, .0045) * side) * t
            p += random.uniform(0, TAU) + .1*np.sin(11*t + n)
            for k in range(1, 8 + bright):
                s += np.sin(k*p)/k**(1.66 - .045 * bright)
        add(at, np.tanh(s*.45)*amp, gain, side, .4)


def glass(at, n, gain, life=.9, pan=0, repeats=0):
    t = clock(life)
    p = TAU * hz(n) * t
    w = np.sin(p + np.sin(2.002*p)*1.8*np.exp(-25*t))
    w += .34*np.sin(2.001*p)*np.exp(-4*t) + .17*np.sin(3.015*p)*np.exp(-8*t)
    w *= edge(t, .003, .04)*np.exp(-5*t/life)
    add(at, w, gain, pan, .36)
    for k in range(1, repeats+1):
        add(at+.375*k, w, gain*.38**k, (-1)**k*.75, .5)


def kick(at, gain):
    t = clock(.46)
    p = TAU*(45*t + 75/29*(1-np.exp(-29*t)) + .72*(1-np.exp(-450*t)))
    w = np.sin(p) + .19*wind(t, 1800, 7800)*np.exp(-305*t)
    add(at, np.tanh(1.7*w)*edge(t, .00045, .05)*np.exp(-8*t), gain, wet=.04)


def snare(at, gain):
    t = clock(.42)
    p = TAU*(190*t + .85*(1-np.exp(-90*t)))
    body = np.sin(p) * np.exp(-19*t)
    crack = wind(t, 850, 6900)*np.exp(-14*t)
    add(at, np.tanh(body*1.7 + crack*.68)*edge(t,.001), gain, wet=.42)
    for side in [-.6, .6]:
        w = wind(t, 1100, 2500)*np.exp(-9*t)
        add(at+random.uniform(.01,.021), w*edge(t,.005), gain*.23, side, .64)


def hit(at, gain=1):
    t = clock(2.3)
    p = TAU*(34*t + 1.2*(1-np.exp(-31*t)) + 6*(1-np.exp(-2.7*t)))
    pulse = np.tanh(np.sin(p) + .28*np.sin(p*2))*np.exp(-2.15*t)
    wood = np.sin(p*3.21)*np.exp(-17*t) + .8*wind(t, 280, 2600)*np.exp(-41*t)
    add(at, (pulse+.47*wood)*edge(t,.001), .58*gain, wet=.45)
    for pan in [-.85,.85]:
        w = wind(t,50,176)*np.exp(-3.7*t) + .34*wind(t,2200,10700)*np.exp(-4*t)
        add(at, w*edge(t,.002), .15*gain, pan, .7)


def rush(at, rise, decay, gain, direction=1):
    t = clock(rise+decay)
    x = t - rise
    env = np.exp(-np.abs(x)*np.where(x<0, 3.8/rise, 5/decay)) * edge(t,.08,.1)
    w = wind(t,55,360) + .38*wind(t,490,2070) + .16*wind(t,3200,13500)
    add(at-rise, w*env, gain, direction*.85*np.tanh(x*9), .35)


def bass(at, n, duration, level, pump=False):
    t = clock(duration)
    phase = TAU * hz(n)*t
    amp = edge(t,.016,.045)
    if pump:
        amp *= 1 - .97*np.exp(-(t%.5)*14)
    # Mono low end, octave saw pair playing in opposite stereo channels.
    add(at, amp*np.sin(phase), level, 0)
    for pan in [-.72, .72]:
        p = phase * (1 + .009*pan)
        w = sum(np.sin(k*2*p)/k**1.12 for k in range(1,18))
        w = np.tanh(1.38*w + .36*np.sin(3*phase))
        add(at, amp*w, level*.50, pan, .09)


# Opening: surf, a distant bell and a swell that anticipates the first cut.
t = clock(4.6)
for side in [-.9, .9]:
    env = edge(t,.75,1.4)*(.68+.27*np.sin(t*3.1+side*.28))
    add(0, env*(wind(t,58,450)+.31*wind(t,1200,4900)), .046, side, .18)
stereo_pad(.08, [43,50,58,62,69], 4.35, .095, 1.4)
for i, n in enumerate([74,77,79]):
    glass(.45+i*.75, n, .084+i*.012, 2.55, .18*(-1)**i, 2)
rush(4,1.7,.8,.149)

# Three hero reveals. The same ascending motif returns in the main section.
for at, root, notes, top in [
    (4,31,[43,50,55,58,65],62), (6,27,[39,46,55,58,62],65),
    (8,26,[38,45,53,57,62],67)]:
    hit(at)
    bass(at,root,1.86,.24)
    stereo_pad(at,notes,2.05,.124,.034,False,4)
    glass(at,top,.158,1.9,.15,3)
    for k in range(1,8):
        glass(at+.25*k,notes[k%4+1]+12, .018*k*(at-2)/6,.41, .32*(-1)**k)
    if at < 8:
        rush(at+2,.57,.64,.088, (-1)**(at//2))
for k in range(12):
    snare(8 + .125*k, .051 + k*.012)
rush(9.91,1.48,.28,.143)

# Five four-second phrases, starting in half time, then a full backbeat.
bars = [
    (31,[50,55,58,65], [(0,74),(.75,77),(1,79)]),
    (27,[51,55,58,62], [(.25,77),(.75,74),(1.5,70)]),
    (34,[53,58,62,65], [(0,74),(.75,77),(1,79)]),
    (29,[48,53,57,60], [(.25,81),(.75,79),(1.5,72)]),
    (31,[50,55,58,65], [(0,74),(.75,77),(1,79)]),
    (27,[51,55,58,62], [(0,82),(.75,81),(1.5,79)]),
    (34,[53,58,62,65], [(0,77),(.5,74),(1,70),(1.5,74)]),
    (29,[48,53,57,60], [(0,72),(.75,77),(1,81)]),
    (27,[51,55,58,62], [(0,82),(.75,81),(1.5,79)]),
    (26,[50,57,60,65], [(0,74),(.5,77),(1,81),(1.5,86)])]
for i, (root, notes, melody) in enumerate(bars):
    at = 10 + 2*i
    stereo_pad(at,notes,2.22,.126 if i<5 else .162,.084,True,5)
    for offset, n in melody:
        glass(at+offset, n, .128 if i<5 else .151,1.18,.09,2)
        if i >= 4:
            stereo_pad(at+offset,[n-12,n], .63, .082,.027,False,3)
    for k in range(16):
        if k%2 or i >= 5:
            n = notes[[0,1,2,1,3,2,1,2][k%8]] + 12
            glass(at+.125*k, n, .076 if k%4==2 else .049,.307,(-1)**k*.44)
        if i>=2 or k%2==0:
            t = clock(.19)
            w = wind(t,6700,13400)*edge(t,.001)*np.exp(-(28 if k%4==2 else 73)*t)
            add(at+.125*k, w, .06 if k%4==2 else .031, .45*(-1)**k,.11)
    for k in range(4):
        bass(at+k*.5,root,.484,.34,True)
        kick(at+k*.5,.86 if k%2==0 else .69)
    if i<5:
        snare(at+1,.45)
        kick(at+1.75,.53)
    else:
        snare(at+.5,.42)
        snare(at+1.5,.45)
    if i in (0,2,5,7,9):
        hit(at,.65)
    if i in (3,7,9):
        for k in range(1,4):
            snare(at+1.5+.125*k, .1 + k*.052)

# Drive, storm, crane, ice and airfield. Sound follows the lens.
for at in (12,14,17,20,24,28):
    rush(at,.89,.65,.10,1 if at%4 else -1)
for i in range(4):
    rush(28.46+.45*i,.32,.24,.084,(-1)**i)
t = clock(3.9)
p = np.cumsum(155 + 204*np.sin(.71*t)**2)*TAU/SR
add(10, (.5*np.sin(p)+.24*np.sin(2*p)+.41*wind(t,75,450))*edge(t,.38,.52),
    .083,.64*np.cos(.96*t),.31)
t = clock(3.3)
for side in (-.7,.7):
    w = wind(t,75,680) + wind(t,1800,7800)*.19
    add(13.88, w*edge(t,.83,.34)*(.7+.26*np.sin(4.9*t+side)),.079,side,.15)
for at in [17.27,18.83]:
    t = clock(.82)
    p = t*TAU
    w = sum(np.sin(f*p)*np.exp(-t*(4+i)) for i,f in enumerate([206,443,743,1117,1815]))
    add(at, w*edge(t,.001), .055,.28,.6)
    hit(at,.24)
t = clock(3.7)
p = np.cumsum(840 + 155*np.sin(t*3) + 118*wind(t,6,52))*TAU/SR
w = np.sin(p) + .68*np.sin(p*1.8) + .86*wind(t,1600,4500)
add(20.1, w*edge(t,.4,.4)*(.42+.4*np.sin(4*t)),.063,np.cos(1.4*t)*.6,.48)
hit(23.45,.52)
t = clock(4.7)
passing = np.tanh((t-2.34)*3.2)
env = (1/np.sqrt(1+6.5*(t-2.34)**2))*edge(t,.72,.68)
phase = np.cumsum(430 - 170*passing + 2*wind(t,1,16))*TAU/SR
jet = .31*np.sin(phase) + .16*np.sin(phase*2.05)
jet += wind(t,43,300) + .5*wind(t,450,2300) + .17*wind(t,3600,9400)
add(23.6, jet*env, .224, .9*passing,.26)

# Break to close-mic parking cues, isolated from the music's reverb tail.
for bus in (mix, hall):
    bus[:,round(29.93*SR):30*SR] *= np.linspace(1,0,round(.07*SR))
    bus[:,30*SR:] = 0
t = clock(6.12)
for side in (-.84,.84):
    add(29.93, wind(t,65,840)*edge(t,.34,.45), .019,side)
t = clock(4.36)
speed = np.interp(t,[0,.81,1.4,2.88,3.8,4.36],[.2,.76,.91,.82,.47,0])
p = np.cumsum(130 + speed*130)*TAU/SR
motor = .66*np.sin(p) + .34*np.sin(p*2.013) + .23*np.sin(p*4.001)
motor += wind(t,72,312)*.41 + .17*wind(t,1100,2250)
add(30, motor*speed*edge(t,.16,.3),.095, .4*np.cos(t*.82),.26)
for at in (30.32,31.18,31.88,32.43,32.88,33.24,33.52,33.74,33.91,34.05):
    t = clock(.19 if at==34.05 else .085)
    p = hz(86)*t*TAU
    add(at, (np.sin(p)+.11*np.sin(2*p))*edge(t,.009,.022), .134, wet=.115)
for i,n in enumerate([74,79,82,86]):
    glass(34.4+i*.096,n,.169,1.24,-.31+i*.21,1)

# Final ident. Resolve the opening figure with a major ninth over minor third.
rush(35.98,.83,.52,.136)
hit(36,1.2)
kick(36,.72)
stereo_pad(36,[43,50,58,62,69],3.41,.20,.024,False,6)
for i,n in enumerate([55,62,70,74,79]):
    glass(36+i*.019,n,.124,3.36,i*.32-.65,1)
t = clock(3.83)
p = hz(31)*t*TAU
add(36, np.tanh(np.sin(p)+.41*np.sin(2*p))*np.exp(-t*.59)*edge(t,.076,.48),.41)

# Short, decorrelated stereo hall. Keep the low end in phase on small speakers.
t = clock(2.9)
send = hall.mean(0)
for i in [0,1]:
    impulse = wind(t,180,6000)*np.exp(-t*2.35)*edge(t,.084,.51)
    impulse *= .73/np.linalg.norm(impulse)
    reverb = signal.oaconvolve(send, impulse)[:N]
    reverb[30*SR:31*SR] *= np.linspace(1,0,SR)**5
    mix[i] += reverb
mix *= edge(clock(40),.15,.96)
mix = signal.sosfilt(signal.butter(2,26,'highpass',output='sos',fs=SR),mix)
# Linked stereo compression followed by a look-ahead limiter.
rms = np.sqrt(np.maximum(0,ndimage.uniform_filter1d((mix**2).mean(0),size=7680)))
mix *= 1.08 / np.maximum(1, rms/.23)**.65
peak = ndimage.maximum_filter1d(abs(mix).max(0),size=2170)
mix /= ndimage.uniform_filter1d(np.maximum(1,peak/.935),size=1890)
mix = 1.3*np.tanh(mix/1.3)
output = Path(sys.argv[1] if len(sys.argv)>1 else "mix.wav")
wavfile.write(output, SR, np.round(mix.T*32767).astype('<i2'))
print(output, "dBFS peak", 20*np.log10(np.max(abs(mix))))
print("1s RMS", np.round(10*np.log10((mix.reshape(2,40,SR)**2).mean(axis=(0,2))),1))
