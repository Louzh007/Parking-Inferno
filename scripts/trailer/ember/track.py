"""Ember • original 120 BPM D minor trailer score & foley. Python 3, numpy, scipy.
Usage: python track.py [mix.wav]. All sounds synthesized, no samples required.
"""
import sys
from pathlib import Path
import numpy as np
from scipy import signal, ndimage
from scipy.io import wavfile

SR = 48000
N = 40 * SR
TAU = np.pi * 2
random = np.random.default_rng(20161)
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


def whoosh(at, up, down, gain, pan=1, low=False):
    t = clock(up+down)
    dt = t-up
    edge_t = np.exp(-np.abs(dt)*np.where(dt<0,4/up,4/down))*edge(t,.045,.08)
    pan = pan * np.tanh(dt*8) * .9
    w = wind(t, 48, 330) + .41*wind(t,320,1050)
    w += (.08 if low else .26)*wind(t,2100,8000)
    add(at-up, w*edge_t, gain, pan, .35)


def jet(at, up, down, gain, direction=1):
    t = clock(up+down)
    x = t-up
    pan = .89*direction*np.tanh(6*x)
    env = 1/np.sqrt(1+(x*4.2)**2)*edge(t,.16,.15)
    p = TAU*np.cumsum(438-192*np.tanh(x*8)+5*wind(t,1,21))/SR
    air = .37*np.sin(p)+.25*np.sin(p*2.37) + .1*np.sin(p*4.01)
    air += wind(t,42,285) + .58*wind(t,290,1660) + .3*wind(t,2460,8500)
    air += wind(t, 33, 156)*np.exp(-abs(x-.13)*9)
    add(at-up, air*env, gain, pan, .38)


def slam(at, gain=1):
    t = clock(2.5)
    p = TAU * (31*t + 6*(1-np.exp(-2.45*t)) + 1.3*(1-np.exp(-24*t)))
    body = np.sin(p) + .33*np.sin(p*2)*np.exp(-t*5)
    w = np.sin(p*5.21)*np.exp(-13*t) + .6*wind(t,295,4000)*np.exp(-32*t)
    add(at, edge(t,.0007)*(body*np.exp(-2*t)+.52*w), .58*gain, wet=.38)
    for pan in [-.82,.82]:
        air = wind(t,84,232)+.28*wind(t,2400,6500)
        add(at, edge(t,.003)*air*np.exp(-3*t), gain*.14, pan, .58)


def metal(at, pitch, gain, pan=0):
    t = clock(.84)
    w = sum(np.sin(t*TAU*pitch*r)*np.exp(-t*(5+2*k))
            for k,r in enumerate([1.,2.05,3.76,4.68,6.15,7.24]))
    w += wind(t, 2450, 8700)*np.exp(-40*t)
    add(at, w*edge(t,.0006), gain, pan, .48)


def kick(at, gain):
    t = clock(.38)
    p = TAU * (49*t + 3*(1-np.exp(-31*t)) + .63*(1-np.exp(-460*t)))
    w = np.sin(p) + .24*wind(t,820,5400)*np.exp(-230*t)
    add(at, np.tanh(1.89*w)*np.exp(-9*t)*edge(t,.0003,.042), gain, wet=.06)


def snare(at, gain):
    t = clock(.395)
    p = TAU * (187*t + .93*(1-np.exp(-60*t)))
    w = np.sin(p)*np.exp(-18*t) + .33*np.sin(p*1.72)*np.exp(-29*t)
    w += .65*wind(t, 520, 6400)*np.exp(-16*t)
    add(at, np.tanh(1.89*w)*edge(t,.0005), gain, wet=.20)
    for pan in (-.65,.65):
        s = wind(t,1200,3900)*np.exp(-12*t)
        add(at+.011+pan*.005, s*edge(t,.002), gain*.26, pan, .44)


def hat(at, gain, open_hat=False, side=0):
    t = clock(.39 if open_hat else .14)
    # Unequal partials and a pinched middle band give each tick a metallic edge.
    w = wind(t,5720,13440)+.31*wind(t, 2900,5900)
    w += .12*sum(np.sin(TAU*t*f) for f in [4897,5064,6044,7764,8149])
    add(at, w*edge(t,.00075)*np.exp((-13 if open_hat else -52)*t),gain,side,.15)


def sub(at, n, length, gain, pump=True):
    t = clock(length)
    f = hz(n)
    p = TAU*f*t
    env = edge(t,.008,min(.07,length*.24)) * (1 - (.96 if pump else 0)*np.exp(-t*18))
    clean = np.sin(p) + .21*np.sin(p*2)
    add(at, env*clean, gain)
    for side in (-.8,.8):
        ph = p*(1+.012*side)
        pluck = np.exp(-t*13)
        w = np.sin(ph*2) + .47*np.sin(ph*3)
        w += pluck * sum(np.sin(ph*2*k)/k for k in range(2,19))
        w = band(np.tanh(2.6*w), 94, 2030)
        add(at, env*w*(.71+pluck), gain*.43,side,.11)


def brass(at, notes, length, gain, slow=False):
    t = clock(length)
    for pan in (-.81,.81):
        w = np.zeros_like(t)
        for n in notes:
            p = hz(n)*TAU*t * (1+random.uniform(.0018,.0055)*pan)
            p += random.uniform(-np.pi,np.pi) + .17*np.sin(14*t+n)
            # Start with a frosty edge and let upper partials decay first.
            wave = np.sin(p)
            for k in range(2,10):
                wave += np.sin(p*k)*np.exp(-t*k*.48)/k**.9
            w += wave
        env = edge(t,.245 if slow else .017,min(.51,length*.33))
        w = band(np.tanh(.37*w),118,3600)
        add(at, env*w, gain, pan,.45)


def riff(at, n, length, gain):
    """Double the hook at the octave with a short, dark dotted delay."""
    t = clock(length)
    for pan in (-.58,.58):
        p = hz(n)*TAU*t * (1+.0059*pan)
        p += .065*np.sin(t*34)+.39*np.exp(-41*t)
        w = np.sin(p) + .46*np.sin(2*p) + .4*np.sin(p/2)
        w += np.exp(-t*12)*sum(np.sin(k*p)/k for k in range(3,10))
        w = band(np.tanh(1.26*w),128,2320)
        w *= edge(t,.012,.087) * np.exp(-.94*t/length)
        add(at,w,gain,pan,.21)
        add(at+.375,w,gain*.235,-pan,.33)
        add(at+.750,w,gain*.096,pan,.41)


def ping(at, freq, length, gain, pan=0):
    t = clock(length)
    p = t*freq*TAU
    w = np.sin(p)+.13*np.sin(p*2)+.045*np.sin(p*3)
    add(at, w*edge(t,.008,.016),gain,pan,.16)


# Start in the cabin. The flyby passes from left to right.
t = clock(2.04)
add(0, (wind(t,46,326)+.19*wind(t,1000,2270))*edge(t,.026,.13), .083)
for k in range(4):
    ping(.046+.245*k, 878 if not k%2 else 734,.131,.181,(-1)**k*.24)
jet(1.26,1.26,.84,.337)
slam(2)
brass(2,[38,45,50,53,64],1.97,.119)
sub(2,26,1.73,.265)
whoosh(4,.81,.58,.142,-1)

# Four beats of negative space punctuated by the lamp switch and neon reveals.
slam(4,.86)
sub(4,26,1.85,.295)
brass(4,[38,45,50,52],1.92,.154)
metal(4.475,454,.078,-.27)
metal(4.502,678,.064,.41)
t = clock(.76)
p = TAU*np.cumsum(242+750*(1-np.exp(-t*16)))/SR
add(4.5, np.sin(p)*edge(t,.023,.5)*np.exp(-t*4),.088,np.tanh((t-.07)*16)*.78,.48)
for i,n in enumerate([62,65,64,57]):
    riff(4.5+i*.375,n,.39,.105)
for i,root in enumerate([26,34,33]):
    at = 6+i
    whoosh(at,.39,.43,.105,(-1)**i)
    kick(at,.79)
    sub(at,root,.84,.328)
    metal(at, hz(root+24),.066)
    brass(at,[root+12,root+19,root+24,root+31],.92,.161)
    snare(at+.5,.22+.05*i)
    for k in range(2**i):
        hat(at+.5+k*.5/(2**i),.068)
whoosh(8.94,1.57,.29,.198,-1)

# Eleven bars of syncopated broken beats. A 3+3+2 figure locks bass to the kick.
sequence = [
    (26,[45,50,53,64],[(0,62),(.75,65),(1,64),(1.5,57)]),
    (34,[46,50,53,60],[(0,62),(.75,60),(1.25,57),(1.75,53)]),
    (29,[48,53,57,60],[(0,60),(.75,65),(1,64),(1.5,60)]),
    (33,[45,52,55,61],[(0,61),(.75,64),(1.25,57),(1.75,61)]),
    (26,[45,50,53,64],[(0,62),(.75,65),(1,64),(1.5,57)]),
    (34,[46,50,53,60],[(0,62),(.75,69),(1.25,67),(1.75,65)]),
    (31,[43,50,55,58],[(0,62),(.75,65),(1,67),(1.5,70)]),
    (36,[48,52,55,62],[(0,69),(.75,67),(1.25,64),(1.75,60)]),
    (26,[45,50,53,64],[(0,62),(.75,65),(1,64),(1.5,57)]),
    (34,[46,50,53,60],[(0,62),(.75,69),(1.25,67),(1.75,65)]),
    (33,[45,52,55,61],[(0,61),(.5,64),(1,69),(1.5,73)])]
for i, (root, chord, melody) in enumerate(sequence):
    at = 9+2*i
    brass(at, chord, 2.14, .122 if i<5 else .148,True)
    for k,(offset,n) in enumerate(melody):
        length = (melody[k+1][0] if k<3 else 2)-offset
        riff(at+offset,n,length+.047,.151 if i<5 else .169)
        if i>=5 and k in (0,1):
            brass(at+offset,[n-12,n,n+7],length,.109)
    pattern = [[0,6,8,11,14],[0,3,7,10,14],[0,5,8,10,15],[0,3,6,9,14]][i%4]
    if i==10:
        pattern=[0,3,6,8,10,12,14]
    for j,k in enumerate(pattern):
        step = at+k*.125
        kick(step,.88 if k%2==0 else .61)
        length = ((pattern+[16])[j+1] - k)*.125
        sub(step,root,length,.348)
    for k in range(16):
        step = at+.125*k + (.008 if k%2 else 0)
        if k in (4,12):
            snare(step,.461)
        elif k in ([3,7,10,15] if i%2 else [2,9,11]):
            snare(step,.076 if i<9 else .167)
        if k%2==0 or i%2==1 or i>5:
            hat(step,.069 if k%4==2 else (.033 if k%2 else .049),
                k in (6,14),(-1)**(k//2)*.47)
    if i in (0,4,8):
        slam(at,.53)
    if i>8:
        for k in range(4):
            snare(at+1.5+k*.125,.185+.047*k)

# Foreground: wet tire hiss, the breach, blowing sand, suspended metal, ice.
for k,at in enumerate([11.5,13.5,16,19,22,25,28]):
    whoosh(at,.82,.61,.126,(-1)**k)
for at in [28.5,29,29.5,30,30.5,30.75]:
    whoosh(at,.26,.22,.112,random.choice([-1,1]))
t = clock(4.58)
p = TAU*np.cumsum(181+334*np.sin(.69*t)**2)/SR
add(8.9,(.61*np.sin(p)+.23*np.sin(2*p))*edge(t,.38,.61),.116,.7*np.cos(t*1.08),.31)
for pan in (-.71,.71):
    w = wind(t,90,450)+.3*wind(t,1840,9100)
    add(8.9,w*edge(t,.53,.67),.068,pan,.22)
t = clock(1.48)
for pan in (-.82,.82):
    w = wind(t,61,400)+.55*wind(t,510,3100)+.26*wind(t,6100,12100)
    add(14.47,w*edge(t,.073,.58)*np.exp(-1.82*t),.145,pan,.51)
t = clock(3.22)
for pan in (-.86,.86):
    w = wind(t,79,860)+.23*wind(t,1400,5400)
    add(15.85,w*(.65+.3*np.sin(t*3.8+pan))*edge(t,.73,.19),.111,pan,.22)
for at in (19.26,20.75):
    metal(at,178,.114,.26)
    slam(at,.21)
t = clock(2.06)
p = TAU*np.cumsum(975+223*np.sin(4.8*t)+110*wind(t,5,85))/SR
w = np.sin(p)+.83*np.sin(p*1.818)+wind(t,1810,4750)
add(22, w*edge(t,.23,.44)*(.55+.39*np.sin(5*t)),.075,np.cos(1.6*t)*.6,.37)
slam(24.46,.54)
jet(26.63,1.63,1.42,.257,-1)

# Kill delay tails on the last cut. A final reverse chirp resolves to D minor.
for bus in [mix,hall]:
    bus[:,31*SR-3360:31*SR] *= np.linspace(1,0,3360)
    bus[:,31*SR:] = 0
t = clock(5.6)
for pan in (-.85,.85):
    add(30.92, wind(t,72,870)*edge(t,.25,.46),.021,pan)
t = clock(4.4)
speed = np.interp(t,[0,.75,1.37,2.95,3.88,4.4],[.21,.77,.93,.71,.54,0])
p = TAU*np.cumsum(126+137*speed)/SR
w = .61*np.sin(p)+.31*np.sin(2.004*p)+.18*np.sin(4.001*p)
w += .47*wind(t,60,430)+.21*wind(t,870,2210)
add(31,w*speed*edge(t,.14,.21),.113,.41*np.cos(t*.88),.24)
for at in [31.19,32.07,32.81,33.42,33.9,34.26,34.55,34.78,34.98,35.14]:
    ping(at,941,.089 if at<35 else .17,.156)
for i,n in enumerate([69,74,77,81]):
    t = clock(1.15)
    p = hz(n)*t*TAU
    add(35.5+.075*i,(np.sin(p)+.2*np.sin(p*2.017))*np.exp(-5*t)*edge(t),
        .185,-.27+.18*i,.39)
whoosh(36.49,.64,.67,.168,1,True)
slam(36.5,1.27)
kick(36.5,.67)
brass(36.5,[38,45,53,57,62,64],3.01,.233)
sub(36.5,26,2.17,.23)
for n in [50,57,65,69]:
    riff(36.5,n,1.6,.073)
metal(36.5,196,.064)

# Short stereo ambience. High-pass the send for mono-compatible subs.
t = clock(2.7)
send = hall.mean(0)
for i in range(2):
    impulse = wind(t,195,5550)*edge(t,.075,.42)*np.exp(-t*2.52)
    impulse *= .81/np.linalg.norm(impulse)
    tail = signal.oaconvolve(send,impulse)[:N]
    tail[31*SR:32*SR] *= np.linspace(1,0,SR)**7
    mix[i] += tail
mix *= edge(clock(40),.023,.83)
mix = signal.sosfilt(signal.butter(2,24,'highpass',output='sos',fs=SR),mix)
rms = np.sqrt(np.maximum(0,ndimage.uniform_filter1d((mix**2).mean(0),size=7200)))
mix *= 1.03 / np.maximum(1, rms/.22)**.65
peak = ndimage.maximum_filter1d(abs(mix).max(0),size=1790)
mix /= ndimage.uniform_filter1d(np.maximum(1,peak/.815),size=1610)
output = Path(sys.argv[1] if len(sys.argv)>1 else "mix.wav")
wavfile.write(output, SR, np.round(mix.T*32767).astype('<i2'))
print(output, "dBFS peak", 20*np.log10(np.max(abs(mix))))
print("1s RMS", np.round(10*np.log10((mix.reshape(2,40,SR)**2).mean(axis=(0,2))),1))
