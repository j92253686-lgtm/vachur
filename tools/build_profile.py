# 완전한 옆모습: source/neko/side4x.png (시트의 SIDE를 4배 확대) -> assets/neko/side/ + rig.json 의 profile
# 좌표는 side4x.png 픽셀. L=왼쪽을 봄(그림 그대로), R=오른쪽을 봄(실행할 때 뒤집음, 흉터 없음·흰 가닥 있음). build_turn.py 다음에 실행
import numpy as np, cv2, json, os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..',''); OUT=R+'assets/neko/side/'; a=cv2.imread(R+'source/neko/side4x.png'); H,W=a.shape[:2]; yy,xx=np.mgrid[0:H,0:W]
E=lambda n:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(n,n))
def poly(*q): m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.int32(q)],1); return m>0
def soft(m,s=1.0): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
# ---------- 흰 배경 빼기 ----------
g=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY); near=((a.min(2)>226)).astype(np.uint8); n,lab,st,_=cv2.connectedComponentsWithStats(near,connectivity=4)
bg=np.zeros((H,W),bool)
for i in range(1,n):
    x,y,w,h,ar=st[i]
    if x==0 or y==0 or x+w==W or y+h==H or (ar>40 and (x>930 or (y>1500 and x<420) or (y+h<330 and ar<9000))): bg|=lab==i
edge=(cv2.dilate(bg.astype(np.uint8),E(7))>0)&~bg
al=np.where(bg,0,255).astype(np.float32); ea=np.clip((250-g.astype(np.float32))/190,0,1); al=np.where(edge,ea*255,al)
n,lab,st,_=cv2.connectedComponentsWithStats((al>100).astype(np.uint8)); al[lab!=1+int(np.argmax(st[1:,4]))]=0
col=a.astype(np.float32); e_=edge[...,None]; col=np.where(e_,np.clip((col-255*(1-ea[...,None]))/np.maximum(ea[...,None],.05),0,255),col)
# 피부색을 정면 그림 톤에 맞춤
sk=np.clip((col[...,2]-col[...,0]-8)/22,0,1)*np.clip((col.min(2)-95)/60,0,1); col=np.clip(col+np.array([13,2,-5],np.float32)*soft(sk,1.5)[...,None]*1.0,0,255)
lum=col@np.array([.114,.587,.299],np.float32)
# ---------- 마스크 ----------
strand=poly((425,500),(490,560),(482,640),(474,700),(469,745),(449,747),(453,660),(448,560))
eyezone=poly((338,655),(325,680),(314,704),(306,740),(308,845),(540,845),(548,760),(540,715),(513,674),(492,652))
dark=(col.max(2)<135)&((col.max(2)-col.min(2))<52)
fr=dark&(yy>560)&(xx<672)&(yy<960)&(~eyezone|strand)&(al>0)
fr&=~poly((182,905),(240,838),(258,828),(290,850),(290,960),(175,960))   # 콧대 선은 얼굴
k,cc,st,_=cv2.connectedComponentsWithStats(fr.astype(np.uint8))
for i in range(1,k):
    if st[i,4]<150: fr[cc==i]=False
frw=cv2.dilate(fr.astype(np.uint8),E(9))>0; frw&=~(eyezone&~strand)|(cv2.dilate(fr.astype(np.uint8),E(5))>0)
face=poly((228,560),(226,620),(234,680),(250,735),(262,790),(258,832),(190,915),(300,1000),(700,1000),(700,560))
cross=(poly((670,908),(694,908),(706,944),(698,968),(694,970),(694,1092),(675,1092),(675,970),(670,965),(666,940))|poly((646,997),(720,997),(720,1021),(646,1021)))
def fillskin(img,m,src):
    """m 자리를 가까운 피부색(src)으로 부드럽게 채움"""
    _,lb=cv2.distanceTransformWithLabels((~src).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); y,x=np.where(src); t=np.zeros((lb.max()+1,3),np.float32); t[lb[y,x]]=img[y,x]
    f=cv2.GaussianBlur(t[lb],(0,0),9); w=soft(m,1.2)[...,None]; w=np.maximum(w,m[...,None]); return img*(1-w)+f*w
skin=(col.min(2)>165)&(col[...,2]-col[...,0]>8)&~bg
# 눈: 속눈썹+눈알 자리
eyem=poly((316,790),(318,752),(345,744),(372,738),(420,735),(520,728),(512,750),(492,772),(484,792),(470,808),(440,822),(400,832),(360,832),(352,800),(345,786))
scar=poly((372,585),(384,585),(415,690),(420,742),(392,742),(380,690))|poly((390,812),(420,812),(428,900),(428,960),(416,960),(392,850))
res={}
def crop(im,pad=3):
    y,x=np.where(im[...,3]>2); return max(0,x.min()-pad),max(0,y.min()-pad),min(W,x.max()+pad+1),min(H,y.max()+pad+1)
def save(n,c,m,box=None):
    im=np.dstack([c.clip(0,255),np.clip(m,0,255)]).round().astype(np.uint8); b=box or crop(im); o=im[b[1]:b[3],b[0]:b[2]].copy(); o[o[...,3]<3]=0; cv2.imwrite(OUT+n+'.png',o); res[n]=dict(file='side/'+n+'.png',x=int(b[0]),y=int(b[1]),w=int(b[2]-b[0]),h=int(b[3]-b[1]))
for side in('L','R'):
    c=col.copy(); cskin=skin&~cv2.dilate((eyem|frw|scar).astype(np.uint8),E(9)).astype(bool)
    if side=='R':
        c=fillskin(c,(cv2.dilate(scar.astype(np.uint8),E(7))>0)&~fr&~poly((300,655),(530,655),(530,700),(300,725)),cskin)
        # 눈썹을 가로지르던 흉터 자리는 눈썹으로 이음
        m=np.zeros((H,W),np.uint8); cv2.polylines(m,[np.int32([(366,692),(390,685),(418,677)])],False,255,8,cv2.LINE_AA); q=fillskin(c,poly((376,655),(408,655),(420,715),(384,715)),cskin); w=soft(m>0,1)[...,None]; z=poly((378,650),(410,650),(422,725),(386,725))[...,None]; c=np.where(z,q*(1-w)+np.array([28,22,24])*w,c)
        # 흰 가닥
        lk=poly((520,330),(566,392),(604,510),(634,630),(648,740),(640,820),(578,912),(592,830),(598,740),(576,640),(545,520),(500,392)); w=soft(lk&dark,2.5)[...,None]*soft(lk,5)[...,None]; L=(c@np.array([.114,.587,.299],np.float32))[...,None]
        br=np.clip((L-14)*4.3,0,222); w=w*np.clip((yy-345)/130,0,1)[...,None]; c=c*(1-w)+np.maximum(c,br*np.array([1.03,1.0,1.0]))*w
    base=c.copy(); A=al.copy()
    base=fillskin(base,eyem,cskin); low=frw&(yy>640)&~(cv2.dilate((dark&~fr&~eyezone&(xx>560)).astype(np.uint8),E(15))>0)
    fade=np.clip((yy-640)/50,0,1)
    base=np.where((low&face)[...,None],fillskin(base,low&face,cskin),base)
    A=np.where(low&~face,A*(1-fade),A); A[(low&~face&(yy>690))]=0
    A[(xx<262)&(yy>690)&(yy<905)&~face]=0
    base=np.where(cross[...,None],cv2.inpaint(base.clip(0,255).astype(np.uint8),cv2.dilate(cross.astype(np.uint8),E(5)),7,cv2.INPAINT_TELEA),base)
    # 앞머리에 가려졌던 이마 선
    ln=np.zeros((H,W),np.uint8); cv2.polylines(ln,[np.int32([(234,680),(250,735),(262,790),(258,832)])],False,255,5,cv2.LINE_AA); w=(ln/255.)[...,None]; base=base*(1-w)+np.array([30,22,30])*w; A=np.maximum(A,ln*(yy>690))
    save('base'+side,base,A)
    save('bangs'+side,c,soft(fr,.9)*255*np.minimum(1,al/255)*np.clip((yy-562)/40,0,1)*1.0)
# ---------- 눈 ----------
TP=[(352,768),(362,766),(376,762),(400,758),(430,755),(464,752)]; BP=[(352,770),(360,786),(367,803),(376,815),(384,819),(400,815.5),(418,808),(434,798),(446,784),(464,753)]
xs=np.arange(W); f=lambda q:cv2.GaussianBlur(np.interp(xs,[p[0] for p in q],[p[1] for p in q])[None].astype(np.float32),(0,0),2)[0]
T,B=f(TP),f(BP); ball=(xx>=354)&(xx<=463)&(yy>=T[None]-3)&(yy<=B[None]+2)
iris=((xx-381)/20.5)**2+((yy-784)/36.)**2<=1; wh=np.full((H,W,3),252,np.float32); sh=np.clip((782-yy)/9,0,1)[...,None]; wh=wh*(1-sh*.20); wh[ball&(xx>404)]=col[ball&(xx>404)]; wh=np.where((lum<120)[...,None]&(xx>404)[...,None],225,wh); wh=cv2.GaussianBlur(wh.astype(np.float32),(0,0),1.2)
bx=(340,742,478,832); save('white',wh,soft(ball,.8)*255,bx); ic=col.copy(); ic[iris&(yy<768)]=(12,10,10); save('iris',ic,soft(iris,1)*255,bx)
fillc=225.; da=np.clip((205-lum)/165,0,1)
up=poly((316,790),(318,752),(345,744),(372,738),(420,735),(520,728),(512,748),(493,757),(470,764),(462,753),(430,757),(400,760),(376,765),(360,769),(352,778),(345,786))
lo=poly((356,812),(380,816),(400,812.5),(418,805),(434,795),(446,781),(462,754),(470,764),(493,757),(488,790),(470,808),(440,822),(414,826),(414,818),(394,820),(394,832),(356,832))
dk=lambda m,t:(np.clip(np.where(da[...,None]>.02,(col-(1-da[...,None])*t)/np.maximum(da[...,None],.1),0),0,255),soft(m,.7)*da*255)
c,m=dk(up,np.array([216,226,246])); save('lidU',c,m); c,m=dk(lo,np.array([225,232,248])); save('lidL',c,m)
# ---------- 귀걸이, 입속 ----------
save('cross',col,soft(cv2.erode(cross.astype(np.uint8),E(5)),.9)*255*np.clip((238-col[...,2]+ (np.abs(col[...,2]-col[...,0])<14)*200)/40,0,1))
S=4; mw,mh=104,56; mi=np.zeros((mh*S,mw*S,4),np.uint8); u=np.linspace(0,1,60); xt=(3+u*96)*S; yt=np.full(60,2*S); yb=(2+50*np.minimum(1,(u+.02)*9)**.5*(1-u)**.75)*S
cv2.fillPoly(mi,[np.int32(np.vstack([np.stack([xt,yt],1),np.stack([xt,yb],1)[::-1]]))],(40,26,84,255),cv2.LINE_AA); t=np.zeros(mi.shape[:2],np.uint8); cv2.ellipse(t,(36*S,46*S),(34*S,16*S),8,0,360,255,-1,cv2.LINE_AA); w=(t/255.)[...,None]*(mi[...,3:]>0); mi[...,:3]=mi[...,:3]*(1-w)+np.array([108,96,196])*w
cv2.fillPoly(mi,[np.int32([(58*S,2*S),(74*S,2*S),(67*S,22*S)])],(248,248,252,255),cv2.LINE_AA); mi=cv2.resize(mi,(mw,mh),interpolation=cv2.INTER_AREA); cv2.imwrite(OUT+'mouth.png',mi); res['mouth']=dict(file='side/mouth.png',x=281,y=1026,w=mw,h=mh)
p=R+'assets/neko/rig.json'; r=json.load(open(p)); X=np.arange(300,521,5); inb=lambda v:np.interp(X,[300,325,354,464,505,520],[v[0],v[0],v[1],v[2],0,0])
D=np.maximum(0,np.interp(X,xs,B-T)); D[X<366]=np.interp(X[X<366],[300,325,366],[30,40,float((B-T)[366])]); D[X>462]=0; D=np.convolve(np.pad(D,2,'edge'),np.ones(5)/5,'valid')
r['profile']=dict(parts=res,k=[1.26,515*5.04-2419,80*5.04-473],eye=dict(x0=300,step=5,T=[round(float(v),1) for v in np.interp(X,xs,T)],D=[round(float(v),1) for v in D])); json.dump(r,open(p,'w'),indent=1)
if __name__=='__main__':
    def prev(s):
        o=np.zeros((H,W,3),np.float32); o[:]=(0,220,0)
        for n in('base'+s,'white','iris','lidL','lidU','bangs'+s,'cross'):
            q=res[n]; i=cv2.imread(OUT+n+'.png',-1).astype(np.float32); k_=i[...,3:]/255; v=o[q['y']:q['y']+q['h'],q['x']:q['x']+q['w']]; v[:]=v*(1-k_)+i[...,:3]*k_
        return o
    b=cv2.imread(OUT+'baseL.png',-1).astype(np.float32); k_=b[...,3:]/255; bb=b[...,:3]*k_+np.array([0,220,0])*(1-k_); bb=cv2.copyMakeBorder(bb,res['baseL']['y'],0,res['baseL']['x'],0,cv2.BORDER_CONSTANT)
    import sys; cv2.imwrite(sys.argv[1] if len(sys.argv)>1 else '/dev/null.png',np.hstack([v[:1300,:1180] for v in(prev('L'),bb,prev('R'))])) if len(sys.argv)>1 else None
