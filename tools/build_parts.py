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
headm=cv2.dilate(inside,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(21,21)))
ears=np.zeros_like(headm); ears[820:1100,500:740]=1; ears[820:1100,1270:1540]=1
skull=headm.copy()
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
n,lab,st,_=cv2.connectedComponentsWithStats((bod[...,3]>40).astype(np.uint8))
for i in range(1,n):
    if st[i,4]<3000: bod[cv2.dilate((lab==i).astype(np.uint8),np.ones((9,9),np.uint8))>0]=0   # 떠 있는 점 제거
bod[1480:1620,1950:]=0   # 원본에 있던 떠 있는 점
save('body',bod)
ear=head.copy(); ear[skull==1]=0; head[skull==0]=0
for nm,sl in (('earL',slice(0,1000)),('earR',slice(1000,2000))):
    e=np.zeros_like(ear); e[:,sl]=ear[:,sl]; save(nm,e)
save('head',head)

# ---------- face parts ----------
fa=face[...,3]
def region(x0,y0,x1,y1):
    m=np.zeros(fa.shape,bool); m[y0:y1,x0:x1]=True; return m
brows={'browL':region(560,770,1000,880),'browR':region(1120,770,1560,880)}
for k,m in brows.items():
    im=face.copy(); im[~m]=0; save(k,im,extra={'kind':'brow'})
facebase=face.copy(); fb=region(1380,995,1470,1075)|region(1045,1035,1135,1200)
nosef=face.copy(); nosef[~region(1045,1035,1135,1200)]=0; save('nosefront',nosef)
facebase[~region(1380,995,1470,1075)]=0; save('facebase',facebase)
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
    # 깜빡임용 윤곽은 매끈한 곡선으로 (감은 눈 선이 떨리지 않게)
    xn=np.linspace(-1,1,len(Ts)); Ts=np.polyval(np.polyfit(xn,Ts,3),xn); Bs=np.polyval(np.polyfit(xn,Bs,3),xn)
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
# 가닥별로 나누기 (정의: hair_strands.py)
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from hair_strands import S as STR, WITH, split
hair=hair.copy(); hair[1680:1740,1950:]=0   # 떠 있는 점
lab,names=split(hair)
inner=cv2.distanceTransform((hair[...,3]>200).astype(np.uint8),cv2.DIST_L2,5)>16
yy,xx=np.mgrid[0:2000,0:2000]
base=(lab==0); base_=cv2.dilate(base.astype(np.uint8),np.ones((3,3),np.uint8))>0; crops=[]; low=np.zeros((2000,2000),bool)
for i,n in enumerate(names):
    pth,rad,back_,keep=STR[n]; m=lab==i+1
    if back_: low|=m
    near=cv2.dilate(m.astype(np.uint8),np.ones((3,3),np.uint8))>0
    far=cv2.dilate(m.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(25,25)))>0
    r0,r1=np.array(pth[0],float),np.array(pth[-1],float); d=r1-r0; L2=(d**2).sum()
    t=((xx-r0[0])*d[0]+(yy-r0[1])*d[1])/L2
    base|=m&(t<keep)
    im=hair.copy(); im[~(m|(near&(inner|base_))|(far&inner))]=0; dm=cv2.distanceTransform((~m).astype(np.uint8),cv2.DIST_L2,5); im[...,3]=(im[...,3]*np.where(inner,np.clip(1-(dm-1)/11,0,1),1)).astype(np.uint8)
    ys_,xs_=np.where(im[...,3]>3); a0,b0,a1,b1=xs_.min()-2,ys_.min()-2,xs_.max()+3,ys_.max()+3
    crops.append((n,im[max(b0,0):b1,max(a0,0):a1],max(a0,0),max(b0,0),STR[WITH.get(n,n)][0][0],STR[WITH.get(n,n)][0][-1],back_))
hl=hair.copy(); hl[~low]=0; HL=hl
hb_=hair.copy(); hb_[~(base|((cv2.dilate(base.astype(np.uint8),np.ones((3,3),np.uint8))>0)&inner))|low]=0
save('hair',hb_)
# 아틀라스 한 장에 담기
crops.sort(key=lambda c:-c[1].shape[0]); X=Y=H_=0; AW=2048; pos=[]
for c in crops:
    h_,w_=c[1].shape[:2]
    if X+w_+4>AW: X=0; Y+=H_+4; H_=0
    pos.append((X,Y)); X+=w_+4; H_=max(H_,h_)
AH=Y+H_; atlas=np.zeros((AH,AW,4),np.uint8); strands=[]
for c,(X,Y) in zip(crops,pos):
    n,im,x0,y0,p0,p1,bk=c; h_,w_=im.shape[:2]; im=im.copy(); im[im[...,3]<3]=0; atlas[Y:Y+h_,X:X+w_]=im
    rig['parts']['s_'+n]={'file':'strands.png','x':x0,'y':y0,'w':w_,'h':h_,'uv':[X/AW,Y/AH,(X+w_)/AW,(Y+h_)/AH],'strand':{'p0':list(p0),'p1':list(p1),'back':bk}}
Image.fromarray(atlas).save(OUT+'strands.png'); print('atlas',AW,AH,len(crops),'가닥')
STRANDS=[n for n in names]

# ---------- 배치 (시안에 서브픽셀 정합한 값) ----------
# 머리 좌표계 기준: 새 위치 = 배율*원본 + (x, y)
LAYOUT={
 'face':(0.84967,135.74,111.63),
 'hair':(0.92752,139.18,-32.44),
 'earL':(0.98930,14.84,19.32),
 'earR':(0.97479,28.73,33.55),
 'body':(1.0,1.0,6.0),
}
FACE_PARTS=['browL','browR','facebase','nosefront','whiteL','whiteR','irisL','irisR','lidUL','lidUR','lidLL','lidLR','mouth','mouthin']
def place(n,T):
    k,tx,ty=T; q=rig['parts'][n]
    q['x']=round(q['x']*k+tx,3); q['y']=round(q['y']*k+ty,3); q['w']=round(q['w']*k,3); q['h']=round(q['h']*k,3)
for n in FACE_PARTS: place(n,LAYOUT['face'])
for n in ('hair','earL','earR','body'): place(n,LAYOUT[n])
for n in STRANDS:
    place('s_'+n,LAYOUT['hair']); q=rig['parts']['s_'+n]['strand']; k,tx,ty=LAYOUT['hair']
    for e in('p0','p1'): q[e]=[round(q[e][0]*k+tx,1),round(q[e][1]*k+ty,1)]
k,tx,ty=LAYOUT['face']
for q in rig['eyes'].values():
    q['xa']=q['xa']*k+tx; q['xb']=q['xb']*k+tx; q['step']*=k
    q['T']=[round(v*k+ty,2) for v in q['T']]; q['B']=[round(v*k+ty,2) for v in q['B']]
    q['iris']=[q['iris'][0]*k+tx,q['iris'][1]*k+ty]
m=rig['mouth']; a,b,c=m['top']
m['x0']=m['x0']*k+tx; m['x1']=m['x1']*k+tx
m['top']=[a/k, b-2*a*tx/k, k*(a*tx*tx/k/k-b*tx/k+c)+ty]
# 귀 뒤 머리카락 받침 (고개를 돌려도 귀 옆이 비지 않게)
back=np.zeros((2000,2000),np.uint8)
for n in ('earL','earR'):
    q=rig['parts'][n]; e=np.array(Image.open(OUT+q['file']))[...,3]; h_,w_=e.shape; kk=q['w']/w_
    back=np.maximum(back,cv2.warpAffine(e,np.float32([[kk,0,q['x']],[0,kk,q['y']]]),(2000,2000)))
back0=back.copy(); eb=cv2.erode(back,np.ones((3,3),np.uint8))
hp=rig['parts']['hair']; ha_=cv2.warpAffine(hb_[...,3],np.float32([[LAYOUT['hair'][0],0,LAYOUT['hair'][1]],[0,LAYOUT['hair'][0],LAYOUT['hair'][2]]]),(2000,2000))
cover=(cv2.erode((ha_>250).astype(np.uint8),np.ones((3,3),np.uint8))|cv2.erode((skull*(A>200)).astype(np.uint8),np.ones((5,5),np.uint8)))>0
grow=cv2.dilate(back,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(321,281)))>0
grow[1010:]=False   # 관자놀이 쪽만 위로 넓힘
back=np.where(grow&cover,255,eb).astype(np.uint8)
hb=np.zeros((2000,2000,4),np.uint8); from hairtex import tex; TXK=tex(2000,2000,1038,(14,13,14),(96,92,98)); hb[...,:3]=TXK[...,::-1].clip(0,255); hb[...,3]=back
save('hairback',hb)
# 목덜미 머리: 얼굴에 가려지는 안쪽까지 색을 이어 붙임
k_,tx_,ty_=LAYOUT['hair']; M_=np.float32([[k_,0,tx_],[0,k_,ty_]])
pm=HL.astype(np.float32); pm[...,:3]*=pm[...,3:]/255; pm=cv2.warpAffine(pm,M_,(2000,2000))
la=pm[...,3]; rgb=np.where(la[...,None]>0,pm[...,:3]*255/np.maximum(la[...,None],1),0)
hq=np.zeros((2000,2000),np.uint8); hq[:,:]=cv2.erode((skull*(A>200)).astype(np.uint8),np.ones((5,5),np.uint8))
hq|=cv2.erode((back0>200).astype(np.uint8),np.ones((5,5),np.uint8))
dist,lb=cv2.distanceTransformWithLabels((la<200).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
sy,sx=np.where(la>=200); tab=np.zeros((lb.max()+1,3),np.float32); tab[lb[sy,sx]]=rgb[sy,sx]
solid=cv2.morphologyEx(((hq>0)|(la>=200)).astype(np.uint8),cv2.MORPH_CLOSE,np.ones((17,17),np.uint8))
fillm=(solid>0)&(dist<170)&(np.mgrid[0:2000,0:2000][0]>1040)
col=cv2.GaussianBlur(tab[lb],(0,0),6)*np.array([.62,.55,.55],np.float32)
save('hairfill',np.dstack([np.clip(col,0,255),np.where(fillm,255,0)]).astype(np.uint8))   # 몸 뒤에 그림
# 대각선 얼굴 레이어
import diagonal as DG
ha0=np.zeros((2000,2000),np.uint8); q=rig['parts']['head']; hp0=np.array(Image.open(OUT+'head.png'))[...,3]; ha0[q['y']:q['y']+q['h'],q['x']:q['x']+q['w']]=hp0
for nm,d_ in (('Right',1),('Left',-1)):
    save('diagFace'+nm,DG.straight(DG.face(d_,ha0))); save('diagNose'+nm,DG.straight(DG.nose(d_)))
rig['contour']={'y0':200,'step':20,'half':[]}
for y_ in range(200,1441,20):
    xs_=np.where(ha0[y_]>100)[0]; rig['contour']['half'].append([int(1038-xs_.min()),int(xs_.max()-1038)] if len(xs_) else [1,1])
rig['faceScale']=k
rig['layout']=LAYOUT
rig['earAfter']='s_ahoge'
rig['order']=['hairfill','body']+['s_'+n for n in STRANDS if STR[n][2]]+['hairback','earL','earR','head','diagFaceRight','diagFaceLeft','facebase','nosefront','diagNoseRight','diagNoseLeft','whiteL','whiteR','irisL','irisR','lidLL','lidLR','lidUL','lidUR','browL','browR','mouthin','mouth','hair']+['s_'+n for n in STRANDS if not STR[n][2]]
json.dump(rig,open(OUT+'rig.json','w'),indent=1)
print(json.dumps({k:(v['x'],v['y'],v['w'],v['h']) for k,v in rig['parts'].items()}))
