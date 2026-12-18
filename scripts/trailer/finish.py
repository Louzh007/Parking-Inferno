"""Composite the 24fps 4K scope frames, titles, and stereo master."""
import math, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from imageio_ffmpeg import get_ffmpeg_exe

work = Path(os.getenv('WORK','/tmp/pi40'))
out = Path('artifacts/trailer')
out.mkdir(exist_ok=True,parents=True)
fonts = Path.home()/'Library/Fonts'
w,h=3840,1680
cv.setNumThreads(2)
def font(size,weight='115-Black'):
    return ImageFont.truetype(str(fonts/f'AlibabaPuHuiTi-3-{weight}.ttf'),size)

def textmask(text,size,weight='115-Black',spacing=0):
    f=font(size,weight)
    img=Image.new('L',(int(len(text)*(size+spacing)*1.4+50),size*2))
    d=ImageDraw.Draw(img)
    x=12
    for c in text:
        d.text((x,5),c,255,font=f)
        x+=f.getlength(c)+spacing
    return img.crop(img.getbbox())

def mark():
    cn=textmask('炼狱停车场',380,spacing=-2).resize((1830,306),Image.Resampling.LANCZOS)
    img=Image.new('RGBA',(2700,494))
    img.paste((252,253,255,255),(65,16),cn)
    # Custom clipped numerals echo the dashed parking stripes.
    ink=(255,85,33,255)
    d=ImageDraw.Draw(img)
    d.polygon([(1950+x,19+y) for x,y in [(0,44),(45,0),(208,0),(250,42),(250,147),(207,190),(80,190),(80,223),(250,223),(250,296),(0,296),(0,164),(42,122),(169,122),(169,74),(0,74)]],ink)
    d.rectangle((2220,245,2290,315),ink)
    d.polygon([(2310+x,19+y) for x,y in [(0,46),(46,0),(198,0),(244,46),(244,250),(198,296),(46,296),(0,250)]],ink)
    d.rectangle((2394,93,2470,241),(0,0,0,0))
    for k in range(3):
        d.polygon([(68+38*k,378),(90+38*k,378),(90+38*k,419),(68+38*k,419)],ink)
    d.rectangle((206,395,650,401),ink)
    d.rectangle((1942,395,2553,401),ink)
    eng=textmask('PARKING INFERNO',64,'105-Heavy',39)
    img.paste((239,244,254,255),(714,375),eng.resize((1164,50)))
    return img.transform(img.size,Image.Transform.AFFINE,(1,.215,-94,0,1,0),Image.Resampling.BICUBIC)
logo=mark()
tag=textmask('每一次停下，都是极限',67,'85-Bold',17)
win=textmask('完美入库',114,spacing=4)
win2=textmask('PERFECT   PARKING',37,'85-Bold',10)
def ease(x):
    x=max(0,min(1,x))
    return x*x*(3-2*x)
def graphics(frame,i):
    im=Image.fromarray(cv.cvtColor(frame,cv.COLOR_BGR2RGB))
    if i>=864:
        f=i-864
        s=.886+.21*math.exp(-.375*f)-f*.0006
        logo_frame=logo.resize((int(s*logo.width),int(s*logo.height)),Image.Resampling.LANCZOS)
        x=int(w/2-logo_frame.width/2-650*math.exp(-f*.70))
        y=int(h*.455-logo_frame.height*.50)
        im.paste(logo_frame,(x,y),logo_frame)
        p=ease((f-9)/12)
        if p>0:
            im.paste('#f3f7fd',((w-tag.width)//2,int(1120-36*p)),tag.point(lambda q:q*p))
    else:
        s=ease((i-824)/6)
        x=int(215-135*(1-s))
        y=200
        d=ImageDraw.Draw(im)
        d.polygon([(x,y+98),(x+24,y),(x+48,y),(x+24,y+98)],'#cafa4a')
        im.paste('white',(x+80,y),win)
        im.paste('#cafa4a',(x+84,y+130),win2)
    return cv.cvtColor(np.asarray(im),cv.COLOR_RGB2BGR)

def tint(gain,black,gamma):
    a=(np.arange(256,dtype=np.float32)/255)[:,None,None]
    return np.clip(255*a**gamma*gain+np.array(black)*(1-a)**2,0,255).astype('uint8')
main=tint([1.032,1.048,1.053],[5,1,0],1.045)
evening=tint([1.12,1.105,1.09],[6,2,0],.99)
studio=tint([1.04,1.02,1.015],[1,0,0],1.015)
deck=tint([1.042,1.04,1.06],[8,3,0],1.11)
end=tint([.36,.246,.136],[12,5,2],1.25)
ys,xs=np.ogrid[-1:1:1680j,-1:1:3840j]
vignette=np.uint8(255*np.clip(1.01-.105*(xs**2+ys**2)**1.4,0,1))
vignette=cv.merge((vignette,)*3)

def frame(i):
    hero=96<=i<240
    src=work/('hero4' if hero else 'game')/('%04d.jpg'%(i-96 if hero else i))
    img=cv.imread(str(src))
    assert img is not None and img.shape==(h,w,3),src
    lut=end if i>=864 else studio if hero else evening if 240<=i<288 or 408<=i<576 else deck if 576<=i<672 or 708<=i else main
    img=cv.LUT(img,lut)
    if i<864:
        # Halation in camera highlights and headlamps.
        fog=cv.resize(img,(480,210),interpolation=cv.INTER_AREA)
        fog=cv.GaussianBlur(cv.subtract(fog,(166,166,166,0)),(0,0),4.4)
        img=cv.addWeighted(img,1,cv.resize(fog,(w,h)),.44 if hero else .28,0)
    img=cv.multiply(img,vignette,scale=1/255)
    if 825<=i<864:
        for k in range(3):
            img[:540,:1070,k]=np.uint8(img[:540,:1070,k]*corner)
    if i>=825:img=graphics(img,i)
    lum=ease((i+1)/12)*ease((959-i)/15)
    if 90<=i<96:lum*=ease((96-i)/6)
    if 858<=i<864:lum*=ease((864-i)/6)
    if lum<1: img=cv.convertScaleAbs(img,alpha=lum)
    return img
corner=np.clip(.32+.68*((xs[:,:1070]+1)**2*3.3+(ys[:540,:]+1)**2*2.4),.3,1.)
def export():
    ff=get_ffmpeg_exe()
    path=out/'Parking-Inferno-2.0-4K.mp4'
    p=subprocess.Popen([ff,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','3840x1680','-r','24','-i','-','-i',str(work/'mix.wav'),
        '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,pad=3840:2160:0:240:black',
        '-c:v','libx264','-preset','veryfast','-threads','7','-crf','16','-g','48','-pix_fmt','yuv420p',
        '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-b:a','256k','-movflags','+faststart',
        '-metadata','title=炼狱停车场 2.0 ｜ 官方预告片',str(path)],stdin=subprocess.PIPE)
    at=time.time()
    with ThreadPoolExecutor(max_workers=3) as pool:
        for batch in range(0,960,12):
            for data in pool.map(frame,range(batch,batch+12)):
                p.stdin.write(memoryview(data))
            if batch%48==0:print(batch,round(time.time()-at,1),flush=True)
    p.stdin.close()
    assert p.wait()==0
if __name__=='__main__':
    if len(sys.argv)>1:
        for f in sys.argv[1:]:
            cv.imwrite(str(work/(f+'.jpg')),cv.resize(frame(int(f)),(1280,560),interpolation=cv.INTER_AREA))
    else:export()
