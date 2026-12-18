"""A 24 fps picture cut against four extracts of the supplied, mixed master."""
import numpy as np, os, subprocess
from pathlib import Path
from scipy.io import wavfile
from scipy import signal
from imageio_ffmpeg import get_ffmpeg_exe
root=Path(os.getenv('TACH','/tmp/tach'))
root.mkdir(parents=True,exist_ok=True)
ref=Path(os.getenv('FILM',Path.home()/'Downloads/best car film 2026.mp4'))
fps=24
rate=48000
total=948
def sound():
    pcm=subprocess.check_output([get_ffmpeg_exe(),'-loglevel','error','-i',str(ref),'-vn','-ar','48000','-ac','2','-f','f32le','-'])
    source=np.frombuffer(pcm,np.float32).reshape((-1,2))
    result=np.zeros((total*2000,2))
    # The beats on either side of each splice have the same phase. Crossfade before the attack.
    for frame,at,end in [(0,32.42,121),(121,53.91,424),(424,71.606,667),(667,118.528,914)]:
        overlap=1680 if frame else 0
        s=frame*2000-overlap
        f=int(at*rate)-overlap
        x=source[f:f+end*2000-s].copy()
        if overlap:
            t=np.linspace(0,np.pi/2,overlap)[:,None]
            x[:overlap]*=np.sin(t)
            result[s:s+overlap]*=np.cos(t)
        result[s:end*2000]+=x
    # Keep the final downbeat, carry its ambience into the title instead of the next conversation.
    end=914*2000
    result[end-9000:end]*=np.linspace(1,0,9000)[:,None]
    result[:4400]*=np.linspace(0,1,4400)[:,None]
    rng=np.random.default_rng(708)
    for side in range(2):
        t=np.arange(2*rate)/rate
        impulse=signal.sosfilt(signal.butter(2,[55,5500],fs=rate,btype='bandpass',output='sos'),rng.normal(size=len(t)))*np.exp(-t*2.25)
        impulse*=.49/np.linalg.norm(impulse)
        k=889*2000
        y=signal.oaconvolve(result[k:end,side]*np.minimum(1,np.arange(end-k)/4000),impulse)
        result[k:,side]+=y[:len(result)-k]
    # Three short race-light clicks, then the game parking lock.
    for i,freq,amp in [(621,820,.083),(636,820,.083),(651,820,.083),(667,1550,.068),(892,1175,.074),(895,1568,.052)]:
        t=np.arange(12000)/rate
        tone=np.sin(2*np.pi*freq*t)*np.minimum(1,t*280)*np.exp(-t*(18 if i<880 else 12))
        result[i*2000:i*2000+len(t)]+=amp*tone[:,None]
    result[-24500:]*=np.linspace(1,0,24500)[:,None]
    result*=.52
    from scipy.ndimage import maximum_filter1d,uniform_filter1d
    peak=maximum_filter1d(np.max(abs(result),axis=1),size=3001)
    result/=uniform_filter1d(np.maximum(1,peak/.82),size=1441)[:,None]
    wavfile.write(root/'mix.wav',rate,result.astype('float32'))
    print('Peak:',abs(result).max())
if __name__=='__main__':sound()
