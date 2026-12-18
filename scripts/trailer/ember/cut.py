"""The Last Space. Source TC is 24 fps. Run from project root."""
import math,sys,os,subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image,ImageDraw
from imageio_ffmpeg import get_ffmpeg_exe
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from finish import mark,textmask,ease

base=Path(os.environ.get('EMBER','/tmp/ember'))
first=Path(os.environ.get('FIRST','/tmp/pi40/game'))
out=Path('artifacts/trailer/ember')
out.mkdir(parents=True,exist_ok=True)
W,H=1920,840
# In/out edits from the original engine plates. No studio frames reused.
def source(i):
    if 96<=i<216:return base/'cg',i-96
    if 354<=i<384:return first,48+i-354
    if 426<=i<456:return first,378+i-426
    if 456<=i<528:return first,408+i-456
    if 564<=i<600:return first,535+i-564
    if 600<=i<636:return first,576+i-600
    if 636<=i<672:return first,i
    if i>=876:return first,868+i-876
    return base/'game',i
def curve(col,lift,gamma):
    x=np.arange(256).reshape(256,1,1)/255
    return np.uint8(np.clip((x**gamma*col)*255+np.array(lift)*(1-x)**2,0,255))
neutral=curve([1.045,1.04,1.047],[5,2,1],1.065)
car=curve([1.04,1.035,1.02],[4,1,0],.974)
night=curve([1.095,1.065,1.105],[6,1,0],1.017)
navy=curve([1.045,1.057,1.074],[9,4,0],1.13)
ending=curve([.29,.19,.17],[7,2,0],1.32)
y,x=np.ogrid[-1:1:840j,-1:1:1920j]
vig=np.uint8(255*np.clip(1.022-.105*(x**2+y**2)**1.65,0,1))
shade=cv.merge([vig]*3)
logo=mark()
def stamp(txt,size=156,space=0):
    return textmask(txt,size,'115-Black',space)
def overlay(im,m,x,y,color):
    im.paste(color,(int(x-m.width/2),int(y-m.height/2)),m)
bay=stamp('只剩一个车位',188,5)
won=stamp('完美入库',106,6)
slogan=stamp('这个车位，你停得进吗？',57,6)
def sign(i,a):
    im=Image.fromarray(cv.cvtColor(a,cv.COLOR_BGR2RGB))
    if i<96:
        f=i-48
        t=f/48
        rw=int(913/(10.8-4.7*(1-(1-t)**3)-.7*t)*4.24)
        tmp=Image.new('RGBA',(1220,320))
        overlay(tmp,bay,610,160,'#fff9e8')
        mask=tmp.getchannel('A')
        tmp.paste('#ff6228',(420,0),mask.crop((420,0,800,320)))
        tmp=tmp.resize((rw,int(rw*.262)),Image.Resampling.LANCZOS)
        tmp=tmp.rotate(-7.16*(1-t)**2,resample=Image.Resampling.BICUBIC,expand=True)
        im.paste(tmp,((W-tmp.width)//2,(H-tmp.height)//2),tmp)
    elif i<876:
        f=i-852
        w=int(330+128*math.exp(-f*.55))
        banner=Image.new('RGBA',(w+64,113))
        d=ImageDraw.Draw(banner)
        d.polygon([(0,112),(21,0),(w+64,0),(w+43,112)],'#e0ff38')
        overlay(banner,won.resize((w,78),Image.Resampling.LANCZOS),w/2+32,56,'#090a0b')
        im.paste(banner,((W-banner.width)//2,95),banner)
    else:
        f=i-876
        s=.518+.165*math.exp(-.365*f)-.00042*f
        lg=logo.resize((int(logo.width*s),int(logo.height*s)),Image.Resampling.LANCZOS)
        im.paste(lg,((W-lg.width)//2,int(378-lg.height/2)),lg)
        p=ease((f-6)/9)
        if p>0: overlay(im,slogan.point(lambda q:q*p),960,583+26*(1-p),'#fff4e4')
    return cv.cvtColor(np.array(im),cv.COLOR_RGB2BGR)

def render(i):
    folder,j=source(i)
    path=folder/f'{j:04d}.jpg'
    a=cv.imread(str(path),cv.IMREAD_COLOR if folder==base/'cg' else cv.IMREAD_REDUCED_COLOR_2)
    assert a is not None and a.shape[:2]==(H,W),path
    cg=96<=i<216
    lut=car if cg else ending if i>=876 else navy if i<96 or 600<=i<672 or i>=744 else night if 216<=i<288 or 456<=i<600 else neutral
    a=cv.LUT(a,lut)
    bright=cv.resize(a,(480,210),interpolation=cv.INTER_AREA)
    bright=cv.subtract(bright,(150,150,150,0))
    glow=cv.GaussianBlur(bright,(0,0),3.9)
    if cg:
        bands=cv.GaussianBlur(bright,(0,0),sigmaX=21,sigmaY=.8)
        glow=cv.addWeighted(glow,.9,bands,.52,0)
    a=cv.addWeighted(a,1.,cv.resize(glow,(W,H)),.44 if cg else .34,0)
    a=cv.multiply(a,shade,scale=1/255)
    if 48<=i<96:
        a=cv.convertScaleAbs(a,alpha=.52,beta=0)
    if 48<=i<96 or i>=852:a=sign(i,a)
    if 876<=i<890:
        inc=math.exp(-(i-876)*.32)
        a=cv.addWeighted(a,1,np.full_like(a,(6,54,237)),inc,0)
    if i>=947:a=cv.convertScaleAbs(a,alpha=ease((959-i)/12))
    if 91<=i<96:a=cv.convertScaleAbs(a,alpha=ease((96-i)/5))
    return a

def cover():
    im=Image.new('RGB',(1920,1080),'#070204')
    a=render(209)
    im.paste(Image.fromarray(a[:,:,::-1]),(0,240))
    lg=logo.resize((1170,214),Image.Resampling.LANCZOS)
    im.paste(lg,(375,56),lg)
    im.save(out/'Last-Space-Cover.jpg',quality=97)
def encode():
    dest=out/'Parking-Inferno-Last-Space.mp4'
    p=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1920x840','-framerate','24','-i','-','-i',str(base/'mix.wav'),'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,pad=1920:1080:0:120:black','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset','fast','-crf','15','-g','48','-c:a','aac','-b:a','288k','-movflags','+faststart','-metadata','title=炼狱停车场 2.0 · 最后一个车位',str(dest)],stdin=subprocess.PIPE)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for start in range(0,960,16):
            for a in pool.map(render,range(start,start+16)):
                p.stdin.write(memoryview(a))
    p.stdin.close()
    assert p.wait()==0
if __name__=='__main__':
    cover()
    if len(sys.argv)>1:
        for n in sys.argv[1:]:
            cv.imwrite(str(base/'prev'/f'{int(n)+1000}.jpg'),render(int(n)))
    else:encode()
