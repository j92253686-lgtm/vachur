# 고양이 캐릭터: source/neko/ 5장 -> assets/neko/  (얼굴·귀·목 피부는 assets/ 의 기본 캐릭터 것을 사용)
# 다섯 장이 같은 캔버스라 배율 하나로 머리 좌표에 맞음: 머리좌표 = K*원본 + (TX,TY)
import numpy as np, cv2, json, os, sys
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
import diagonal as DG
from hairtex import tex
R0=os.path.join(HERE,'..','assets',''); SRC=os.path.join(HERE,'..','source','neko',''); OUT=os.path.join(R0,'neko','')
K,TX,TY=2.5,-404.5,-45; OX=400; W,H=2800,2200      # 작업판은 머리좌표에서 x로 +OX
rig={'size':[2000,2000],'parts':{}}; yy,xx=np.mgrid[0:H,0:W]
P=lambda *q:np.float32([(K*x+TX+OX,K*y+TY) for x,y in q])
E=lambda n,e=cv2.MORPH_ELLIPSE:cv2.getStructuringElement(e,(n,n))
def pre(a): a=a.astype(np.float32); a[...,:3]*=a[...,3:]/255; return a
def un(p):
    al=np.clip(p[...,3:],0,255); return np.dstack([np.clip(np.where(al>.5,p[...,:3]*255/np.maximum(al,.5),0),0,255),al]).round().astype(np.uint8)
def up(a):
    p=cv2.warpAffine(pre(a),np.float32([[K,0,TX+OX],[0,K,TY]]),(W,H),flags=cv2.INTER_CUBIC)
    s=p+(p-cv2.GaussianBlur(p,(0,0),2.2))*.55     # 확대로 흐려진 선 살리기
    s[...,3]=np.clip((p[...,3]-128)*1.5+128,0,255); s[...,:3]=np.clip(s[...,:3]*(s[...,3:]/np.maximum(p[...,3:],1)),0,s[...,3:]); return un(s)
def ld(n): return cv2.imread(SRC+n+'.png',-1)
def poly(*q):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.int32(P(*q))],1); return m>0
def cut(a,m): b=a.copy(); b[~m]=0; return b
def bbox(al,pad=3):
    ys,xs=np.where(al>3); return max(0,xs.min()-pad),max(0,ys.min()-pad),min(W,xs.max()+pad+1),min(H,ys.max()+pad+1)
def save(n,a,box=None,**ex):
    x0,y0,x1,y1=box or bbox(a[...,3]); c=a[y0:y1,x0:x1].copy(); c[c[...,3]<3]=0; cv2.imwrite(OUT+n+'.png',c)
    rig['parts'][n]=dict(file=n+'.png',x=int(x0-OX),y=int(y0),w=int(x1-x0),h=int(y1-y0),**ex)
old=json.load(open(R0+'rig.json'))
def oldpart(n):
    q=old['parts'][n]; a=cv2.imread(R0+q['file'],-1); k=q['w']/a.shape[1]
    return un(cv2.warpAffine(pre(a),np.float32([[k,0,q['x']+OX],[0,k,q['y']]]),(W,H)))
head=oldpart('head'); hA=head[...,3]
for n in('head','earL','earR'): save(n,oldpart(n))
# ---------- 몸: 후드 / 초커 / 목 / 귀걸이 ----------
bs=ld('body'); bs[715:775,1016:1070]=0; n0,l0,s0,_=cv2.connectedComponentsWithStats((bs[...,3]>0).astype(np.uint8))
for i in range(1,n0):
    if s0[i,4]<60 or (s0[i,0]>950 and s0[i,4]<3000): bs[l0==i]=0   # 떠 있는 점
bod=up(bs)
cuff=poly((386,408),(416,408),(416,441),(386,441)); cross=poly((415,442),(456,442),(456,534),(415,534))
ears_=cuff|cross; choke=poly((490,578),(664,578),(664,645),(490,645))&~ears_
top=yy<(K*536+TY); hoodm=~choke&~(ears_&top&~((yy>K*533+TY)&(bod[...,3]>0)&(xx>K*452+TX+OX)))
save('hoodie',cut(bod,hoodm)); save('choker',cut(bod,choke)); save('cuffL',cut(bod,cuff))
crossimg=cut(bod,cross)
hb=np.zeros((H,W,4),np.uint8); m=poly((470,540),(490,533),(530,528),(577,526),(624,528),(664,533),(684,540),(690,650),(464,650)); hb[m]=(43,36,37,255)
cv2.polylines(hb,[np.int32(P((470,535),(490,533),(530,528),(577,526),(624,528),(664,533),(684,535)))],False,(8,6,6,255),9,cv2.LINE_AA); hb[...,3]=cv2.GaussianBlur((hb[...,3]>0).astype(np.uint8)*255,(0,0),1)
save('hoodback',hb)
sk=oldpart('body'); pm=lambda q:cv2.fillPoly(np.zeros((H,W),np.uint8),[np.int32([(x+OX,y) for x,y in q])],1)
sure=pm([(816,1010),(1264,1010),(1262,1500),(1300,1545),(1318,1620),(1285,1800),(1212,1915),(790,1915),(728,1850),(712,1770),(752,1640),(785,1555),(814,1500)])>0
core=(cv2.erode(sure.astype(np.uint8),E(23))>0)&(sk[...,3]>250)&(sk[...,:3].min(2)>150)
_,lb=cv2.distanceTransformWithLabels((~core).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
tab=np.zeros((lb.max()+1,3),np.float32); ys,xs=np.where(core); tab[lb[ys,xs]]=sk[ys,xs,:3]
far=cv2.resize(cv2.GaussianBlur(cv2.resize(tab[lb],None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA),(0,0),7),(W,H))
base=pm([(817,1010),(1263,1010),(1263,1500),(1430,1600),(1430,2150),(640,2150),(640,1600),(815,1500)])
w=cv2.GaussianBlur(cv2.erode((sure&(yy<1890)).astype(np.uint8),E(25)).astype(np.float32),(0,0),9)
edge=(yy<1500)&(sk[...,3]>0); w=np.where(edge,1,w)[...,None]
nk=np.dstack([sk[...,:3]*w+far*(1-w),np.where(yy<1500,np.where(edge,sk[...,3],0),255*base)]).clip(0,255).astype(np.uint8)
nk[~(base>0)|((yy<1500)&((xx<819+OX)|(xx>1259+OX)))]=0; 
bad=(yy<1500)&(np.abs(xx-1038-OX)>195)&(((nk[...,:3].min(2)>205)&(nk[...,2].astype(int)-nk[...,0]<8))|(nk[...,:3].max(2)<55)); nk[cv2.dilate(bad.astype(np.uint8),E(5))>0]=0
h=(base>0)&(yy>1290)&(yy<1500)&(np.abs(xx-1038-OX)<222)&(nk[...,3]<230); nk[h]=np.dstack([far*.0+np.array((104,98,116),np.float32),np.full((H,W),255,np.float32)]).astype(np.uint8)[h]
nk[2050:]=0; save('neck',nk)
# ---------- 눈 (오른쪽 그림 + 좌우 반전) ----------
es=ld('eye'); es[700:]=0; eye=up(es); ea=eye[...,3]
TP=[(620,388),(627,384),(634,380.5),(640,376),(646,373),(655,371.5),(665,372),(673,373.5),(686,374),(699,374.5)]
BP=[(620,389),(624,394.5),(630,398),(640,400),(652,401),(663,401),(674,399.5),(684,396),(692,389),(699,376)]
f=lambda Q:(lambda p,x:np.interp(x,p[:,0],p[:,1]))
def crv(Q,x): p=P(*Q); return np.interp(x,p[:,0],p[:,1])
xa,xb=int(P((620,0))[0,0]),int(P((699,0))[0,0]); XS=np.arange(W)
T=cv2.GaussianBlur(crv(TP,XS)[None].astype(np.float32),(0,0),4)[0]; B=cv2.GaussianBlur(crv(BP,XS)[None].astype(np.float32),(0,0),4)[0]
ball=(xx>=xa)&(xx<=xb)&(yy>=T[None])&(yy<=B[None])&(ea>0)
brow=yy<K*361+TY; lid=~ball&~brow; mid=(T+B)/2; low=lid&(yy>mid[None])
cx,cy=P((654,383.7))[0]; el=((xx-cx)/(20.6*K))**2+((yy-cy)/(18.0*K))**2
irm=el<=1.0; irD=el<=1.12
white=cut(eye,ball)
for y in np.where((ball&irD).any(1))[0]:
    ok=np.where(ball[y]&~irD[y]&(eye[y,:,:3].min(1)>150))[0]; hx=np.where(ball[y]&irD[y])[0]
    g=np.array([np.interp(hx,ok,eye[y,ok,c]) for c in range(3)]).T if len(ok)>2 else np.tile([205,200,202],(len(hx),1))
    white[y,hx,:3]=g
white[...,:3]=np.where((ball&irD)[...,None],cv2.GaussianBlur(white[...,:3],(0,0),2),white[...,:3]); white[ball]=np.dstack([white[...,:3],np.full((H,W),255,np.uint8)])[ball]
iris=np.zeros_like(eye); iris[irm]=(6,5,6,255); s=irm&ball; iris[s,:3]=eye[s,:3]
iris[...,3]=np.clip((1.0-el)*600,0,255)*(irm)
wb=bbox((ball*255).astype(np.uint8),16)
def both(n,a,box=None):
    save(n+'R',a,box); c=2*(1038.2+OX); b=cv2.warpAffine(pre(a),np.float32([[-1,0,c],[0,1,0]]),(W,H)); bb=None
    if box: bb=(int(round(c-box[2])),box[1],int(round(c-box[0])),box[3])
    save(n+'L',un(b),bb)
both('white',white,wb); both('iris',iris,wb); both('lidU',cut(eye,lid&~low)); both('lidL',cut(eye,low)); both('brow',cut(eye,brow))
def geo(m):
    xs=np.linspace(xa,xb,40); n=np.linspace(-1,1,40); t=np.polyval(np.polyfit(n,T[xs.astype(int)],4),n); b=np.polyval(np.polyfit(n,B[xs.astype(int)],4),n); X=xs-OX; ic=cx-OX
    if m: X=2*1038.2-X[::-1]; t=t[::-1]; b=b[::-1]; ic=2*1038.2-ic
    return dict(xa=float(X[0]),xb=float(X[-1]),step=float(X[1]-X[0]),T=[round(float(v),2) for v in t],B=[round(float(v),2) for v in b],iris=[float(ic),float(cy)])
rig['eyes']={'R':geo(0),'L':geo(1)}
# ---------- 코·흉터: 체크무늬에서 분홍만 추출 ----------
sc=ld('nose_scar')[...,:3].astype(np.int32); sat=sc[...,2]-sc[...,1]; reg=np.zeros(sat.shape,np.uint8); reg[288:472,640:680]=1; reg[418:468,574:596]=1
mk=((sat>9)&(sc[...,2]>70)&(reg>0)).astype(np.uint8); mk[450:467,576:579]|=(sc[450:467,576:579].max(2)<110)
mk=cv2.morphologyEx(mk,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8)); n,lab,st,_=cv2.connectedComponentsWithStats(mk)
for i in range(1,n):
    if st[i,4]<60: mk[lab==i]=0
mk=cv2.medianBlur(mk*255,5)//255|cv2.erode(mk,np.ones((2,2),np.uint8)); mk[472:]=0
ns=np.dstack([sc,mk*255]).astype(np.uint8)
inn=cv2.erode(mk,np.ones((3,3),np.uint8)); fillc=cv2.inpaint(ns[...,:3],((mk==0)).astype(np.uint8)*255*(cv2.dilate(mk,np.ones((7,7),np.uint8))),3,cv2.INPAINT_TELEA)
ns[...,:3]=fillc; soft=cv2.GaussianBlur(mk.astype(np.float32),(0,0),.7); ns[...,3]=np.clip(soft*1.25-.12,0,1)*255
nsu=un(cv2.warpAffine(pre(ns),np.float32([[K,0,TX+OX],[0,K,TY]]),(W,H),flags=cv2.INTER_LINEAR)); nz=xx<K*610+TX+OX
nq=np.zeros((H,W),np.uint8); cv2.fillPoly(nq,[np.int32(P((577,421),(580,421.5),(584,426),(588,434),(591,444),(589,453),(584,461),(578,465.5),(577,466)))],255,cv2.LINE_AA)
nq=cv2.GaussianBlur(nq,(0,0),2.2).astype(np.float32)*(xx>=P((577,0))[0,0]-1)*np.clip((yy-P((0,419))[0,1])/50,0,1)*.45; no=np.zeros((H,W,4),np.uint8); no[...,:3]=(172,182,226); no[...,3]=nq
cv2.fillPoly(no,[np.int32(P((576.4,453),(577.6,455),(578.2,465),(576.4,466)))],(38,32,58,235),cv2.LINE_AA)   # 콧구멍 선
save('nosefront',no); sr=cut(nsu,~nz); sr[...,3]=(sr[...,3]*.88).astype(np.uint8); save('facebase',sr)
# ---------- 입 ----------
ms=ld('mouth'); ms[600:]=0; mo=up(ms); save('mouth',mo); ma=mo[...,3]>120; cs=np.where(ma.any(0))[0]
ct=[np.where(ma[:,x])[0].min()+3 for x in cs]; tp=np.polyfit(cs-OX,ct,2); mx0,mx1=int(cs.min()-OX),int(cs.max()-OX)
rig['mouth']=dict(x0=mx0,x1=mx1,top=[float(v) for v in tp])
mi=np.zeros((H,W,4),np.uint8); c=(mx0+mx1)/2; hw=(mx1-mx0)/2*.86; u=np.linspace(-1,1,101); X=c+hw*u; yt=np.polyval(tp,X)+2; yb=yt+104*np.maximum(0,1-u*u)**.75
Q=np.int32(np.vstack([np.stack([X+OX,yt],1),np.stack([X+OX,yb],1)[::-1]])*16); cv2.fillPoly(mi,[Q],(32,22,70,255),cv2.LINE_AA,4); mm=mi[...,3].copy()
ym=np.polyval(tp,c); tg=np.zeros((H,W),np.uint8); cv2.ellipse(tg,(int(c+OX),int(ym+96)),(int(hw*.55),36),0,0,360,255,-1,cv2.LINE_AA); a=(tg/255.)[...,None]*(mm>0)[...,None]; mi[...,:3]=(mi[...,:3]*(1-a)+np.array((98,85,190))*a)
for sx in(-.62,.62):   # 송곳니
    fx=c+OX+sx*hw; fy=np.polyval(tp,fx-OX)+1; cv2.fillPoly(mi,[np.int32(np.array([(fx-9,fy),(fx+9,fy),(fx,fy+30)])*16)],(245,245,250,255),cv2.LINE_AA,4)
cv2.polylines(mi,[np.int32(np.stack([X+OX,yb],1)*16)],False,(36,30,52,255),3,cv2.LINE_AA,4); save('mouthin',mi)
# ---------- 머리카락 ----------
hs=ld('hair'); hs[700:]=0; hair=up(hs); al=hair[...,3]
S={ # 뿌리->끝, 반폭, 뒤쪽 여부, 바탕에 남길 구간
 'ahoge':([(619,82),(610,48),(580,28),(530,33)],8,0,.12),'flyL':([(362,214),(325,245),(275,264)],6,0,.3),'flyR1':([(804,187),(825,199),(855,204)],3,0,.1),
 'sideL1':([(368,238),(335,280),(318,325),(316,372)],8,0,.35),'sideL2':([(388,335),(355,366),(303,388)],5,0,.45),
 'whiteL1':([(425,165),(385,232),(365,290),(362,342)],9,0,.8),'whiteL2':([(462,170),(420,250),(405,330),(428,410),(476,466)],19,0,.42),'crossL':([(500,190),(455,290),(430,338),(385,392)],6,0,.6),
 'bang1':([(480,220),(450,320),(452,395),(476,447)],8,0,.45),'bang2':([(500,220),(468,320),(470,400),(487,440)],10,0,.6),'bang3':([(520,210),(488,310),(485,400),(499,437)],10,0,.64),
 'bang4':([(545,190),(520,290),(518,370),(497,421)],12,0,.64),'bang5':([(558,220),(545,310),(540,380),(510,436)],12,0,.45),'bang6':([(598,200),(592,300),(575,375),(551,430)],13,0,.42),
 'bang7':([(626,190),(624,260),(605,350),(560,422)],10,0,.38),'loop':([(545,205),(541,270),(555,325),(603,418)],5,0,.55),
 'bangR1':([(650,190),(680,240),(692,320),(677,389)],8,0,.3),'bangR2':([(690,200),(708,300),(727,360),(724,395),(697,446)],10,0,.42),'crossR':([(720,270),(745,320),(780,345),(812,357)],3,0,.4),
 'bangR3':([(740,190),(757,260),(745,340),(778,398)],10,0,.65),'sideR2':([(800,240),(825,300),(841,350),(841,392)],6,0,.3),'flyR2':([(798,228),(830,285),(864,313)],3,0,.15),'sideR3':([(790,250),(811,320),(808,360),(797,392)],7,0,.75),
 'tipR':([(782,362),(795,412),(830,438)],10,0,.2),'tipL':([(380,370),(358,413),(322,438)],10,0,.2),'tipL2':([(384,398),(378,420),(364,433)],3,1,0),'tipR2':([(772,402),(777,424),(791,439)],3,1,0),
 'nL1':([(390,408),(410,445),(407,472),(394,489)],6,1,0),'nL2':([(425,447),(428,475),(414,503)],6,1,0),'nL3':([(443,462),(441,500),(419,527)],9,1,0),'nL4':([(456,490),(457,520),(447,544)],4,1,0),'nL5':([(467,502),(468,535),(458,565)],5,1,0),'nL6':([(481,517),(488,550),(482,591)],7,1,0),
 'nR1':([(763,412),(744,455),(758,488)],6,1,0),'nR2':([(729,450),(726,475),(738,500)],6,1,0),'nR3':([(711,462),(712,492),(728,510)],9,1,0),'nR4':([(698,490),(697,520),(706,544)],4,1,0),'nR5':([(688,502),(685,535),(696,565)],5,1,0),'nR6':([(674,517),(664,550),(671,587)],7,1,0)}
WITH={'crossL':'whiteL2','whiteL1':'whiteL2','loop':'bang6','bang4':'bang6','bang5':'bang6','bang7':'bang6','bang1':'bang6','bang2':'bang6','bang3':'bang6','crossR':'bangR2'}
CAT={'catL':[(340,25),(462,74),(496,97),(440,138),(402,178),(378,222),(362,232),(345,215),(342,180)],'catR':[(815,25),(692,76),(660,97),(716,138),(752,180),(774,222),(788,232),(806,215),(812,180)]}
PIV={'catL':((412,190),(362,40)),'catR':((742,190),(796,40))}
names=list(S)+list(CAT); mkr=np.zeros((H,W),np.int32); mkr[al<8]=1; allow=np.zeros((H,W),np.uint8)
for n,(p,r,_,_) in S.items(): cv2.polylines(allow,[np.int32(P(*p))],False,1,int(r*K*3))
for n,q in CAT.items(): allow|=cv2.dilate(poly(*q).astype(np.uint8),E(25))
allow[poly((640,200),(672,215),(684,262),(636,258))]=0
mkr[(allow==0)&(al>=8)]=2
for i,n in enumerate(names):
    m=np.zeros((H,W),np.uint8)
    if n in S: cv2.polylines(m,[np.int32(P(*S[n][0]))],False,1,max(4,int(S[n][1]*K*.9)))
    else: m=cv2.erode(poly(*CAT[n]).astype(np.uint8),E(27))
    mkr[(m>0)&(al>=8)&((mkr!=2)|(n in S))]=i+3
rgb=(hair[...,:3]*(al[...,None]/255.)+128*(1-al[...,None]/255.)).astype(np.uint8); lab=mkr.copy(); cv2.watershed(cv2.GaussianBlur(rgb,(0,0),2),lab)
def nearest(lab,src0,want):
    _,lb=cv2.distanceTransformWithLabels(src0.astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); y,x=np.where(~src0); t=np.zeros(lb.max()+1,np.int32); t[lb[y,x]]=lab[y,x]; return np.where(want,t[lb],lab)
lab=nearest(lab,lab<2,(lab<=1)&(al>0)); lab=np.where(al>0,np.maximum(lab-2,0),0)
b=((lab==0)&(al>0)).astype(np.uint8); n_,cc,st,_=cv2.connectedComponentsWithStats(b); lab=nearest(lab,lab==0,(b>0)&(cc!=1+int(np.argmax(st[1:,4]))))
for i in range(len(names)):   # 가닥에서 떨어져 나온 조각은 이웃에 붙임
    m=(lab==i+1).astype(np.uint8); k,cc,st,_=cv2.connectedComponentsWithStats(m)
    if k>2:
        big=1+int(np.argmax(st[1:,4])); sm=(m>0)&(cc!=big)&(st[cc,4]<.2*st[big,4]); lab=nearest(lab,sm|(al==0),sm)
for q,tn,ex in ((((763,366),(802,366),(802,424),(763,424)),'tipR','tipR2'),(((338,372),(393,374),(403,382),(399,402),(374,417),(338,442)),'tipL','tipL2')):
    m=poly(*q)&(lab>0)&(lab!=names.index(ex)+1)&(lab!=names.index('nR1' if tn=='tipR' else 'nL1')+1); m|=poly(*q)&(lab==0)&(al>0)&(yy>K*384+TY); lab[m]=names.index(tn)+1   # 귀 바깥쪽 머리는 귀 뒤 가닥으로
if len(sys.argv)>1:
    c=np.random.RandomState(3).randint(70,255,(len(names)+1,3)); c[0]=(40,40,40); o=(c[lab]*.6+hair[...,:3]*.4).astype(np.uint8); o[al<8]=255; cv2.imwrite(sys.argv[1],cv2.resize(o[:1480,600:2200],None,fx=.9,fy=.9,interpolation=cv2.INTER_AREA))
inner=cv2.distanceTransform((al>200).astype(np.uint8),cv2.DIST_L2,5)>14; base=lab==0; base_=cv2.dilate(base.astype(np.uint8),E(3))>0; low=np.zeros((H,W),bool); crops=[]
def add(n,m,p0,p1,**ex):
    near=cv2.dilate(m.astype(np.uint8),E(3))>0; fr=cv2.dilate(m.astype(np.uint8),E(23))>0; im=cut(hair,m|(near&(inner|base_))|(fr&inner)); dm=cv2.distanceTransform((~m).astype(np.uint8),cv2.DIST_L2,5); im[...,3]=(im[...,3]*np.where(inner,np.clip(1-(dm-1)/10,0,1),1)).astype(np.uint8); x0,y0,x1,y1=bbox(im[...,3]); crops.append((n,im[y0:y1,x0:x1],x0,y0,p0,p1,ex))
hd=lambda q:[round(float(v),1) for v in (P(q)[0]-np.float32([OX,0]))]
for i,n in enumerate(names):
    m=lab==i+1; p0,p1=(S[WITH.get(n,n)][0][0],S[WITH.get(n,n)][0][-1]) if n in S else PIV[n]; bk=S[n][2] if n in S else 0; keep=S[n][3] if n in S else .3
    if bk: low|=m
    a,b_=P(p0,p1); d=b_-a; own=(P(S[n][0][0],S[n][0][-1]) if n in S else P(p0,p1)); dd=own[1]-own[0]; t=((xx-own[0][0])*dd[0]+(yy-own[0][1])*dd[1])/(dd**2).sum(); base|=m&(t<keep)
    if n in CAT: base|=m&(cv2.dilate(((al>200)&~m).astype(np.uint8),E(91))>0)&(cv2.erode((al>200).astype(np.uint8),E(15))>0)   # 귀 뿌리 받침
    add(n,m,hd(p0),hd(p1),back=bk,**({'cat':1} if n in CAT else {}))
x0,y0,x1,y1=bbox(crossimg[...,3]); crops.append(('cross',crossimg[y0:y1,x0:x1],x0,y0,hd((436,447)),hd((436,532)),dict(back=0,ear=1)))
hb_=cut(hair,(base|(base_&inner))&~low); save('hair',hb_)
crops.sort(key=lambda c:-c[1].shape[0]); X=Y=mh=0; AW=2048; pos=[]
for c in crops:
    h_,w_=c[1].shape[:2]
    if X+w_+4>AW: X=0;Y+=mh+4;mh=0
    pos.append((X,Y)); X+=w_+4; mh=max(mh,h_)
AH=Y+mh; at=np.zeros((AH,AW,4),np.uint8)
for (n,im,x0,y0,p0,p1,ex),(X,Y) in zip(crops,pos):
    h_,w_=im.shape[:2]; at[Y:Y+h_,X:X+w_]=im; rig['parts']['s_'+n]=dict(file='strands.png',x=int(x0-OX),y=int(y0),w=w_,h=h_,uv=[X/AW,Y/AH,(X+w_)/AW,(Y+h_)/AH],strand=dict(p0=p0,p1=p1,**ex))
at[at[...,3]<3]=0; cv2.imwrite(OUT+'strands.png',at); print('atlas',AW,AH,len(crops))
# ---------- 받침(귀 뒤, 목덜미) ----------
earA=np.maximum(oldpart('earL')[...,3],oldpart('earR')[...,3]); sil=((al>200)|(hA>200)|(earA>200)).astype(np.uint8)
clos=cv2.morphologyEx(sil,cv2.MORPH_CLOSE,E(19)); g=cv2.dilate((earA>100).astype(np.uint8),E(281)); g[1110:]=0
bk=((clos>0)&(g>0)&(yy>690)); bk&=(cv2.erode(clos,E(5))>0); hbk=np.zeros((H,W,4),np.uint8); TX_=tex(W,H,1038+OX); hbk[...,:3]=TX_.clip(0,255); hbk[...,3]=cv2.GaussianBlur(bk.astype(np.uint8)*255,(0,0),1); hbk[...,3]=(hbk[...,3]*np.clip((1112-yy)/70,0,1)).astype(np.uint8); save('hairback',hbk)
hl=pre(cut(hair,low)); la=hl[...,3]; solid=cv2.morphologyEx(((la>200)|(cv2.erode((hA>200).astype(np.uint8),E(5))>0)|(earA>200)).astype(np.uint8),cv2.MORPH_CLOSE,E(17))
dist,lb=cv2.distanceTransformWithLabels((la<200).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); ys,xs=np.where(la>=200); tab=np.zeros((lb.max()+1,3),np.float32); tab[lb[ys,xs]]=hair[ys,xs,:3]
fm=(solid>0)&(dist<170)&(yy>1040); save('hairfill',np.dstack([TX_.clip(0,255),fm*255]).astype(np.uint8))
for d,nm in((1,'Right'),(-1,'Left')):
    for kind in('Face','Nose'):
        import shutil; n='diag'+kind+nm; q=old['parts'][n]; shutil.copy(R0+q['file'],OUT+n+'.png'); rig['parts'][n]=dict(q)
rig['contour']=old['contour']; rig['faceScale']=old['faceScale']; st=['s_'+n for n in S]
B_=[n for n in st if S[n[2:]][2]]; F_=[n for n in st if not S[n[2:]][2]]
U_=['s_tipL','s_tipR','s_sideL2']; rig['earAfter']='s_catL'   # 가까운 쪽 귀는 이 앞에서 그림(옆머리 위)
rig['order']=['hairfill','hoodback','neck','choker','hoodie']+B_+['hairback','earL','cuffL','s_cross','earR','head','diagFaceRight','diagFaceLeft','facebase','nosefront','diagNoseRight','diagNoseLeft','whiteL','whiteR','irisL','irisR','lidLL','lidLR','lidUL','lidUR','browL','browR','mouthin','mouth','hair']+U_+['s_catL','s_catR']+[n for n in F_ if n not in U_]
json.dump(rig,open(OUT+'rig.json','w'),indent=1)
