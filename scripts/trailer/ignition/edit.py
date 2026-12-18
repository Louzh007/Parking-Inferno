"""Ignition. Native 24 fps edit decision list, in absolute source frames."""
from mix import root,ref,total,sound,get_ffmpeg_exe
import sys,os,math,subprocess
import cv2 as cv
from PIL import Image,ImageDraw,ImageFont
import numpy as np
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from finish import mark
out=Path('artifacts/trailer/ignition')
out.mkdir(parents=True,exist_ok=True)
A=Path(os.environ.get('FIRST','/tmp/pi40/game'))
B=Path(os.environ.get('SECOND','/tmp/ember/game'))
cache=root/'indexed'
cache.mkdir(exist_ok=True)
logo=mark()
W,H=1920,800
cv.setNumThreads(2)
# Output frame, reel (F: supplied film, A/B: game engine), source first frame, optional step.
cuts=[
 (0,'F',778),(22,'F',800),(43,'F',821),(67,'F',845),
 (94,'B',217),(121,'F',1295,.94),(137,'F',1311),
 (145,'F',1319),(181,'F',1355),(197,'B',673),
 (209,'F',1385),(223,'F',1399),(231,'F',1407),
 (254,'B',249),(281,'F',611),(290,'B',288),
 (311,'F',2409),(317,'F',2415),(325,'F',1500),(349,'B',686),
 (359,'A',408),(388,'A',445),(409,'F',1612),
 (424,'F',1719),(452,'F',1747),(466,'F',1761),(490,'F',1785),
 (504,'B',68),(518,'F',1813),(539,'F',1834),(564,'F',1859),
 (578,'F',1873),(587,'B',705),(599,'F',1894),(613,'F',1908),
 (621,'F',1916),(636,'F',1931),(651,'B',54,2.3),
 # Drop. Match the desert, ice, runway and parallel parking to the snare.
 (667,'B',386),(682,'F',1581),(697,'A',385),
 (712,'B',325),(727,'A',49),(743,'F',1555),
 (758,'B',542),(773,'A',539),(795,'B',20),
 (811,'A',644),(826,'B',733),
 (837,'B',759,1.84),(900,'T',870),(total,None,0)]
lookup={}
for (start,r,k,*step),(end,*_) in zip(cuts,cuts[1:]):
    for i in range(start,end):
        lookup[i]=r,round(k+(i-start)*(step[0] if step else 1)),i-start,end-start
assert len(lookup)==total

def extract():
    ids=sorted(k for r,k,_,_ in lookup.values() if r=='F')
    ids=sorted(set(ids))
    if all((cache/f'{i}.jpg').exists() for i in ids):return
    # Select by decoded frame index. Different shots have different embedded mattes.
    pick='select='+ '+'.join(f'eq(n\\,{i-1})' for i in ids)
    p=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-i',str(ref),'-an','-vf',pick,'-fps_mode','passthrough','-pix_fmt','bgr24','-f','rawvideo','-'],stdout=subprocess.PIPE)
    for i in ids:
        raw=p.stdout.read(2560*1440*3)
        a=np.frombuffer(raw,np.uint8).reshape((1440,2560,3))
        w=2360 if 777<=i<800 else 1890 if 1319<=i<1355 else 2048 if 1785<=i<1799 else 2520
        h=round(w*H/W/2)*2
        y=720
        if 1319<=i<1355:y=690
        a=a[y-h//2:y+h//2,1280-w//2:1280+w//2]
        img=cv.resize(a,(W,H),interpolation=cv.INTER_AREA)
        cv.imwrite(str(cache/f'{i}.jpg'),img,[cv.IMWRITE_JPEG_QUALITY,99])
    assert p.wait()==0
ys,xs=np.ogrid[-1:1:800j,-1:1:1920j]
vig=np.uint8(255*np.clip(1.015-.135*(xs**2+ys**2)**1.4,0,1))
vig=cv.merge([vig]*3)
def grade(gamma,scale,lift):
    x=(np.arange(256)[:,None,None]/255.)
    return np.uint8(np.clip(255*scale*np.power(x,gamma)+np.array(lift)*(1-x)**2,0,255))
glut=grade(1.18,np.array([1.019,1.018,1.002]),[5,3,0])
warm=grade(1.115,np.array([.98,1,1.047]),[6,2,0])
dark=grade(1.12,np.array([.99,1,.96]),[4,1,0])
film=grade(.938,np.array([1.02,1.018,1.014]),[0,0,0])
def countdown(img,i):
    stage=(i-621)//15
    u=(i-621-15*stage)/15
    img=cv.convertScaleAbs(img,alpha=.6)
    im=Image.fromarray(cv.cvtColor(img,cv.COLOR_BGR2RGB))
    layer=Image.new('RGBA',(640,600));draw=ImageDraw.Draw(layer)
    f=ImageFont.truetype(str(Path.home()/'Library/Fonts/DINPro-Black.ttf'),374)
    label=str(3-stage)
    l,t,r,b=draw.textbbox((0,0),label,font=f)
    draw.text((320-(l+r)/2,300-(t+b)/2),label,fill='#fffcf5',font=f)
    for j in range(60):
        angle=math.radians(j*6-90)
        rad=239 if j%5==0 else 252
        def tick(a):return (320+a*math.cos(angle),300+a*math.sin(angle))
        color='#ff4d18' if j/60<=u else '#e7e9e7'
        draw.line([tick(rad),tick(264)],fill=color,width=6 if j%5==0 else 3)
    s=.888+.27*math.exp(-u*10)
    layer=layer.resize((int(640*s),int(600*s)),Image.Resampling.LANCZOS)
    im.paste(layer,((W-layer.width)//2,(H-layer.height)//2),layer)
    return cv.cvtColor(np.asarray(im),cv.COLOR_RGB2BGR)
def title(a,f):
    a=cv.convertScaleAbs(a,alpha=.21,beta=0)
    a=cv.add(a,(9,3,0,0))
    s=.53+.245*math.exp(-.49*f)-f*.00066
    im=Image.fromarray(cv.cvtColor(a,cv.COLOR_BGR2RGB))
    badge=logo.resize((int(logo.width*s),int(logo.height*s)),Image.Resampling.LANCZOS)
    im.paste(badge,((W-badge.width)//2,(H-badge.height)//2),badge)
    return cv.cvtColor(np.asarray(im),cv.COLOR_RGB2BGR)
def frame(i):
    r,k,f,n=lookup[i]
    if r=='F':
        a=cv.imread(str(cache/f'{k}.jpg'))
        a=cv.LUT(a,film)
    else:
        a=cv.imread(str((B if r=='B' else A)/f'{k:04d}.jpg'),cv.IMREAD_REDUCED_COLOR_2)
        assert a is not None,(i,r,k)
        a=a[20:820]
        a=cv.LUT(a,warm if 667<=i<712 else dark if 288<=i<355 else glut)
        a=cv.multiply(a,vig,scale=1/255)
        fog=cv.GaussianBlur(cv.subtract(cv.resize(a,(480,200),interpolation=cv.INTER_AREA),(150,150,150,0)),(0,0),2.8)
        a=cv.addWeighted(a,1,cv.resize(fog,(W,H)),.38,0)
    if 621<=i<667:a=countdown(a,min(665,i))
    if r=='T':a=title(a,f)
    if i<4 or i>=934:a=cv.convertScaleAbs(a,alpha=min(1,(i+1)/4,(total-1-i)/13))
    return a
def export():
    p=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1920x800','-framerate','24','-i','-','-i',str(root/'mix.wav'),'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,pad=1920:1080:0:140:black','-c:v','libx264','-crf','15','-preset','fast','-g','48','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','288k','-movflags','+faststart','-metadata','title=炼狱停车场 2.0 · IGNITION',str(out/'Parking-Inferno-Ignition.mp4')],stdin=subprocess.PIPE)
    with ThreadPoolExecutor(4) as pool:
        for j in range(0,total,20):
            for a in pool.map(frame,range(j,min(total,j+20))):p.stdin.write(memoryview(a))
    p.stdin.close()
    assert p.wait()==0
if __name__=='__main__':
    sound()
    extract()
    if 'preview' in sys.argv:
        grid=np.zeros((10*116,6*278,3),np.uint8)
        for j,((a,*_),(b,*_)) in enumerate(zip(cuts,cuts[1:])):
            x=j%6*278;y=j//6*116
            shot=cv.resize(frame((a+b)//2),(278,116),interpolation=cv.INTER_AREA)
            cv.putText(shot,str(a),(3,16),0,.45,(40,240,245),1,cv.LINE_AA)
            grid[y:y+116,x:x+278]=shot
        cv.imwrite(str(root/'review.jpg'),grid)
    else:export()
