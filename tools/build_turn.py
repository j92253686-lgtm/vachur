# 옆면(3/4) 머리: source/turn_left.png 을 그대로 써서 assets/turn/ 레이어와 윤곽표를 만들고 두 캐릭터 rig.json에 넣음
# build_parts.py / build_neko.py 다음에 실행
import numpy as np, cv2, json, os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..',''); OUT=R+'assets/turn/'; K,TX,TY=2.315,-294.3,3.6; W=H=2000; CX=1038
P=lambda q:np.float32([(K*x+TX,K*y+TY) for x,y in q])
a=cv2.imread(R+'source/turn_left.png',-1); al=a[...,3:]/255.; im=(a[...,:3]*al+255*(1-al)).astype(np.uint8); g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
L=[];Rr=[]
for y in range(91,366,4):
    d=np.where(g[y]<150)[0]; L.append((d[0]-.5,y)); Rr.append((d[-1]+.5,y))
L+=[(377,372),(383,386),(387,400),(391.5,420),(395.5,440),(399,458)]
for y in range(466,574,6): d=np.where(g[y]<150)[0]; L.append((d[d>390][0]-.5,y))
L+=[(478,585),(492,600),(500,608),(507,612.5),(513,613.5)]
JAW=[(686,468),(679,482),(667,502),(657,517),(645,532),(632,543),(600,568),(580,579.5),(560,590),(540,600),(524,609),(513,613.5)]
Rr+=[(757,366),(750,378)]
ear=[(711,389),(722,381),(735,376.5),(744,376.5),(752,381),(757,392),(757.8,404),(755,418),(747,434),(735,448),(720,460),(707,469.5),(698,471.5),(690,470),(686,466),(686,458),(691,444),(697,428),(703,408)]
def up(m):
    M=np.float32([[K,0,TX],[0,K,TY]]); p=cv2.warpAffine(im.astype(np.float32),M,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); p+= (p-cv2.GaussianBlur(p,(0,0),2))*.5
    return np.dstack([p.clip(0,255),m]).astype(np.uint8)
def pm(q,b=.9): m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.int32(P(q)*16)],255,cv2.LINE_AA,4); return cv2.GaussianBlur(m,(0,0),b)
headq=L+[(x,y) for x,y in JAW[::-1]]+ [(690,455),(700,420),(711,389),(750,378)]+Rr[::-1]
thin=lambda m:cv2.erode(m,np.ones((5,5),np.uint8))   # 바탕 흰색이 묻은 가장자리 제거
em=thin(pm(ear)).astype(np.float32); hm=thin(np.maximum(pm(headq),pm(ear))).astype(np.float32)
# 얼굴 쪽 귀 경계는 피부에 스며들게
inner=np.zeros((H,W),np.uint8); cv2.polylines(inner,[np.int32(P([(711,387),(703,408),(697,428),(691,444),(686,456),(685,464)]))],False,255,9); ins=cv2.distanceTransform(255-inner,cv2.DIST_L2,5)
em=em*np.clip((ins-4)/16,0,1)
neck=[(480,560),(480,640),(472,690),(470,720),(684,720),(684,690),(671,640),(671,575),(675,540),(681,505),(688,486),(695,468),(686,450),(600,520)]
nm=thin(pm(neck)).astype(np.float32); yy=np.mgrid[0:H,0:W][0]; nm*=np.clip((TY+K*672-yy)/90,0,1)
parts={}
def save(n,m,order):
    o=up(m.astype(np.uint8)); 
    if n=='turnNeck': o[...,:3]=NK
    ys,xs=np.where(m>2); x0,y0,x1,y1=xs.min()-2,ys.min()-2,xs.max()+3,ys.max()+3; c=o[y0:y1,x0:x1]; c[c[...,3]<3]=0
    cv2.imwrite(OUT+n+'Left.png',c); cv2.imwrite(OUT+n+'Right.png',c[:,::-1]); w=int(x1-x0)
    parts[n+'Left']=(n+'Left.png',int(x0),int(y0),w,int(y1-y0)); parts[n+'Right']=(n+'Right.png',int(2*CX-x1),int(y0),w,int(y1-y0))
# 목 그림에 찍힌 턱선 지우기: 머리 자리는 바로 밑 목 그늘색으로 이어 칠함
neckonly=up(np.zeros((H,W),np.uint8))[...,:3]; bad=cv2.dilate((pm(headq)>20).astype(np.uint8),np.ones((27,27),np.uint8))>0; okm=(nm>200)&~bad&(yy>TY+K*470)
_,lb=cv2.distanceTransformWithLabels((~okm).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); y_,x_=np.where(okm); tb=np.zeros((lb.max()+1,3),np.float32); tb[lb[y_,x_]]=neckonly[y_,x_]
fl=cv2.GaussianBlur(tb[lb],(0,0),12); w_=cv2.GaussianBlur(bad.astype(np.float32),(0,0),5)[...,None]; NK=(neckonly*(1-w_)+fl*w_).clip(0,255).astype(np.uint8)
save('turnHead',hm,0); save('turnEar',em,0); save('turnNeck',nm,0)
ys=np.arange(200,1441,20); near=Rr+[(737,395),(716,420),(700,445)]+JAW
def tab(q): q=P(q); i=np.argsort(q[:,1]); return np.interp(ys,q[i,1],q[i,0])-CX
tl,tr=tab(L),tab(near)
for f,pre in((R+'assets/rig.json','turn/'),(R+'assets/neko/rig.json','../turn/')):
    r=json.load(open(f)); od=[o for o in r['order'] if not o.startswith('turn')]
    for n,(fi,x,y,w,h) in parts.items(): r['parts'][n]=dict(file=pre+fi,x=x,y=y,w=w,h=h)
    i=od.index('neck' if 'neck' in od else 'body')+1; od[i:i]=['turnNeckLeft','turnNeckRight']
    i=od.index('head')+1; od[i:i]=['turnHeadLeft','turnHeadRight','turnEarLeft','turnEarRight']
    r['order']=od; r['turn']=dict(y0=200,step=20,far=[round(float(-v),1) for v in tl],near=[round(float(v),1) for v in tr]); json.dump(r,open(f,'w'),indent=1)
    print([(int(y),int(-l),int(n)) for y,l,n in zip(ys[::6],tl[::6],tr[::6])])
