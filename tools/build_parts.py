# 원본 3파츠(source/) → 리깅용 레이어(assets/) 생성
# 실행: python tools/build_parts.py  (필요: pillow numpy opencv-python)
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, cv2, json
import os
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
SRC=os.path.join(ROOT,'source','')
OUT=os.path.join(ROOT,'assets','')
body=np.array(Image.open(SRC+'body.png'))
face=np.array(Image.open(SRC+'face.png'))
hair=np.array(Image.open(SRC+'hair.png'))
rig={'size':[2000,2000],'parts':{}}

def save(name,img,pad=4,extra=None):
    al=img[...,3]
    ys,xs=np.where(al>3)
    x0=max(0,xs.min()-pad);y0=max(0,ys.min()-pad);x1=min(img.shape[1],xs.max()+1+pad);y1=min(img.shape[0],ys.max()+1+pad)
    crop=img[y0:y1,x0:x1].copy()
    crop[crop[...,3]<3]=0
    Image.fromarray(crop).save(OUT+name+'.png')
    d={'file':name+'.png','x':int(x0),'y':int(y0),'w':int(x1-x0),'h':int(y1-y0)}
    if extra: d.update(extra)
    rig['parts'][name]=d
    return d

def lum(img):
    i=img.astype(np.int32); return (i[...,0]*299+i[...,1]*587+i[...,2]*114)//1000

# ---------- head / body split ----------
L=lum(body); A=body[...,3]
dark=((A>100)&(L<120)).astype(np.uint8)
seal=cv2.dilate(dark,np.ones((3,3),np.uint8))
free=((A>100)&(seal==0)).astype(np.uint8)
n,lab=cv2.connectedComponents(free,connectivity=4)
inside=(lab==lab[700,1003]).astype(np.uint8)
print('head interior px',inside.sum())
headm=cv2.dilate(inside,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13)))
ears=np.zeros_like(headm); ears[820:1100,500:740]=1; ears[820:1100,1270:1500]=1
headm=((headm|ears)&(A>0)).astype(np.uint8)
headm[1440:,:]=0
head=body.copy(); head[headm==0]=0
# soft edge: keep original alpha
bod=body.copy(); bod[headm==1]=0
# neck fill: extend columns upward into hole
hole=(headm==1)
ext=bod.copy()
for x in range(800,1275):
    col=hole[:,x]
    ys=np.where(col)[0]
    if len(ys)==0: continue
    yb=ys.max()+1
    if yb>=2000: continue
    src=body[min(yb+3,1999),x]
    if src[3]<200: continue
    top=max(ys.min(),yb-260)
    for y in range(top,yb):
        ext[y,x]=body[min(yb+3,1999),x]
        fade=min(1.0,(y-top)/60.0)
        ext[y,x,3]=int(255*fade)
bod=ext
# smooth fill horizontally a bit inside hole
blur=cv2.GaussianBlur(bod,(0,0),3)
bod[hole]=blur[hole]
# 가장자리 페이드 (화면 끝에서 잘린 티 안 나게)
ys_,xs_=np.mgrid[0:2000,0:2000]
fx=np.clip(np.minimum(xs_,1999-xs_)/70.0,0,1); fy=np.clip((1999-ys_)/70.0,0,1); ff=fx*fy; ff=ff*ff*(3-2*ff)
bod[...,3]=(bod[...,3]*ff).astype(np.uint8)
save('body',bod)
save('head',head)

# ---------- face parts ----------
fa=face[...,3]
def region(x0,y0,x1,y1):
    m=np.zeros(fa.shape,bool); m[y0:y1,x0:x1]=True; return m
brows={'browL':region(560,770,1000,880),'browR':region(1120,770,1560,880)}
for k,m in brows.items():
    im=face.copy(); im[~m]=0; save(k,im,extra={'kind':'brow'})
facebase=face.copy(); fb=region(1380,995,1470,1075)|region(1045,1035,1135,1200)
facebase[~fb]=0; save('facebase',facebase)
# mouth
mm=region(930,1275,1200,1335); mouth=face.copy(); mouth[~mm]=0
md=save('mouth',mouth)
# mouth line center per column
FL=lum(face)
cols=[];ctr=[]
for x in range(946,1182):
    ys=np.where((fa[1280:1330,x]>120))[0]
    if len(ys): cols.append(x); ctr.append(1280+ys.min()+ (min(ys.max(),ys.min()+12)-ys.min())/2)
mouthTop=np.polyfit(cols,ctr,2)
mx0,mx1=min(cols),max(cols)
print('mouth x',mx0,mx1,'top poly',mouthTop)

# ---------- eyes ----------
F=face.astype(np.int32)
mx=F[...,:3].max(axis=2); sat=mx-F[...,:3].min(axis=2)
eyes={'L':(596,880,992,1032),'R':(1132,880,1532,1032)}
eyegeo={}
for side,(x0,y0,x1,y1) in eyes.items():
    reg=np.zeros(fa.shape,bool); reg[y0:y1,x0:x1]=True
    eye=reg&(fa>0)
    if side=='R': eye&=~region(1380,995,1470,1075)
    # iris: very dark blob
    irisraw=(reg&(fa>200)&(mx<32)).astype(np.uint8)
    irisraw[y0:y0+26,:]=0
    n,lab,st,cen=cv2.connectedComponentsWithStats(irisraw)
    k=1+np.argmax(st[1:,4]); iris=(lab==k).astype(np.uint8)
    core=cv2.morphologyEx(iris,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(31,31)))
    n2,lab2,st2,_=cv2.connectedComponentsWithStats(core)
    core=(lab2==1+np.argmax(st2[1:,4])).astype(np.uint8)
    iris=(cv2.dilate(core,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))&iris).astype(np.uint8)
    # fill holes (highlights)
    ff=iris.copy(); h,w=ff.shape; msk=np.zeros((h+2,w+2),np.uint8)
    cv2.floodFill(ff,msk,(0,0),1); holes=(ff==0)
    iris=(iris|holes).astype(np.uint8)
    iris=cv2.morphologyEx(iris,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
    irisD=cv2.dilate(iris,np.ones((5,5),np.uint8)).astype(bool)&eye
    ys,xs=np.where(iris); icx,icy=xs.mean(),ys.mean()
    print(side,'iris center',icx,icy,'bbox',xs.min(),xs.max(),ys.min(),ys.max())
    # sclera
    scl=(eye&(fa>200)&(L if False else True)).astype(np.uint8)
    lt=(eye&(fa>200)&(FL>150)&(sat<35)).astype(np.uint8)
    lt=cv2.morphologyEx(lt,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    ball=(lt.astype(bool)|irisD)
    # column fill
    T=np.full(2000,np.nan);B=np.full(2000,np.nan)
    for x in range(x0,x1):
        yy=np.where(ball[:,x])[0]
        if len(yy)>2: T[x]=yy.min();B[x]=yy.max()
    xsv=np.where(~np.isnan(T))[0]
    xa,xb=xsv.min(),xsv.max()
    Ts=np.interp(np.arange(xa,xb+1),xsv,T[xsv]);Bs=np.interp(np.arange(xa,xb+1),xsv,B[xsv])
    Ts=cv2.GaussianBlur(Ts.reshape(1,-1).astype(np.float32),(0,0),4).ravel()
    Bs=cv2.GaussianBlur(Bs.reshape(1,-1).astype(np.float32),(0,0),4).ravel()
    ballm=np.zeros(fa.shape,bool)
    for i,x in enumerate(range(xa,xb+1)):
        t=int(round(Ts[i]));b=int(round(Bs[i]))
        if b>t: ballm[t:b+1,x]=True
    ballm=(ballm|irisD)&eye
    upper=eye&~ballm
    # split upper/lower using mid line
    mid=np.full(2000,np.nan)
    for i,x in enumerate(range(xa,xb+1)): mid[x]=(Ts[i]+Bs[i])/2
    # extrapolate mid outside
    yyg,xxg=np.mgrid[0:2000,0:2000]
    midf=np.interp(np.arange(2000),np.arange(xa,xb+1),[(Ts[i]+Bs[i])/2 for i in range(xb-xa+1)])
    # outer wings: corners - mid line linear extend
    lower=upper&(yyg>midf[None,:])
    upper=upper&~lower
    # sclera image: iris replaced by row interpolation
    scimg=face.copy(); scimg[~ballm]=0
    for y in range(y0,y1):
        row=ballm[y]&~irisD[y]
        xsr=np.where(row)[0]
        hx=np.where(irisD[y])[0]
        if len(hx)==0: continue
        if len(xsr)<2:
            # under lid: use gray
            scimg[y,hx,:3]=[150,148,152]; continue
        for c in range(3):
            scimg[y,hx,c]=np.interp(hx,xsr,face[y,xsr,c]).astype(np.uint8)
        scimg[y,hx,3]=255
    scimg[...,:3]=np.where(irisD[...,None],cv2.GaussianBlur(scimg[...,:3],(0,0),1.5),scimg[...,:3])
    irimg=face.copy(); irimg[~irisD]=0
    lo=face.copy(); lo[~lower]=0
    up=face.copy(); up[~upper]=0
    # common bbox for sclera & iris
    ys,xs=np.where(ballm)
    bx0,by0,bx1,by1=xs.min()-6,ys.min()-6,xs.max()+7,ys.max()+7
    for nm,img in (('white'+side,scimg),('iris'+side,irimg)):
        crop=img[by0:by1,bx0:bx1].copy(); crop[crop[...,3]==0,:3]=0
        Image.fromarray(crop).save(OUT+nm+'.png')
        rig['parts'][nm]={'file':nm+'.png','x':int(bx0),'y':int(by0),'w':int(bx1-bx0),'h':int(by1-by0)}
    save('lidU'+side,up); save('lidL'+side,lo)
    xsamp=list(range(xa,xb+1,4))
    eyegeo[side]={'xa':int(xa),'xb':int(xb),'step':4,
        'T':[round(float(Ts[x-xa]),1) for x in xsamp],'B':[round(float(Bs[x-xa]),1) for x in xsamp],
        'iris':[round(float(icx),1),round(float(icy),1)]}
rig['eyes']=eyegeo
rig['mouth']={'x0':int(mx0),'x1':int(mx1),'top':[float(v) for v in mouthTop]}

# ---------- mouth interior ----------
S=4
W=mx1-mx0+40; H=150
im=Image.new('RGBA',(W*S,H*S),(0,0,0,0)); d=ImageDraw.Draw(im)
cx=(mx0+mx1)/2; hw=(mx1-mx0)/2*0.86
pts_top=[];pts_bot=[]
for i in range(0,101):
    x=cx-hw+2*hw*i/100
    yt=np.polyval(mouthTop,x)+2
    u=(x-cx)/hw
    yb=yt+120*max(0,1-u*u)**0.75
    pts_top.append(((x-mx0+20)*S,(yt-1280)*S)); pts_bot.append(((x-mx0+20)*S,(yb-1280)*S))
poly=pts_top+pts_bot[::-1]
d.polygon(poly,fill=(70,22,32,255))
# tongue
tcx=(cx-mx0+20)*S; d.ellipse([tcx-hw*0.55*S,(np.polyval(mouthTop,cx)-1280+70)*S,tcx+hw*0.55*S,(np.polyval(mouthTop,cx)-1280+150)*S],fill=(190,85,98,255))
mask=Image.new('L',im.size,0); ImageDraw.Draw(mask).polygon(poly,fill=255)
im.putalpha(Image.fromarray(np.minimum(np.array(im)[...,3],np.array(mask))))
# outline bottom
d=ImageDraw.Draw(im); d.line(pts_bot,fill=(52,30,36,255),width=4*S,joint='curve')
im=im.resize((W,H),Image.LANCZOS)
arr=np.array(im); arr[arr[...,3]==0,:3]=0
Image.fromarray(arr).save(OUT+'mouthin.png')
rig['parts']['mouthin']={'file':'mouthin.png','x':int(mx0-20),'y':1280,'w':W,'h':H}

# ---------- hair ----------
save('hair',hair)
# ---------- 배치 조정 (예시 캐릭터 비율) ----------
FACE_D=(-24,-105)   # 이목구비: 머리 중심선에 맞추고 위로
HAIR_D=(104,-85)    # 머리카락: 가운데 가닥이 두 눈 사이로 오게
FACE_PARTS=['browL','browR','facebase','whiteL','whiteR','irisL','irisR','lidUL','lidUR','lidLL','lidLR','mouth','mouthin']
for n in FACE_PARTS:
    rig['parts'][n]['x']+=FACE_D[0]; rig['parts'][n]['y']+=FACE_D[1]
rig['parts']['hair']['x']+=HAIR_D[0]; rig['parts']['hair']['y']+=HAIR_D[1]
dx,dy=FACE_D
for g in rig['eyes'].values():
    g['xa']+=dx; g['xb']+=dx
    g['T']=[round(v+dy,1) for v in g['T']]; g['B']=[round(v+dy,1) for v in g['B']]
    g['iris']=[g['iris'][0]+dx,g['iris'][1]+dy]
m=rig['mouth']; a,b,c=m['top']
m['x0']+=dx; m['x1']+=dx
m['top']=[a, b-2*a*dx, a*dx*dx-b*dx+c+dy]
rig['layout']={'face':FACE_D,'hair':HAIR_D}
rig['order']=['body','head','facebase','whiteL','whiteR','irisL','irisR','lidLL','lidLR','lidUL','lidUR','browL','browR','mouthin','mouth','hair']
json.dump(rig,open(OUT+'rig.json','w'),indent=1)
print(json.dumps({k:(v['x'],v['y'],v['w'],v['h']) for k,v in rig['parts'].items()}))
