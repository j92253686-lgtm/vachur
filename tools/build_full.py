# 전신: source/neko/full_{F,S,B}{4,8}.png (시트의 FRONT/SIDE/BACK 을 4배·8배 확대) -> assets/neko/full/ + rig.json 의 full
# 좌표는 4배 그림 픽셀(px). 머리 좌표로는 아래 MAP. build_profile.py, build_morph.py 다음에 실행
import numpy as np, cv2, json, os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..',''); A=R+'assets/neko/'; OUT=A+'full/'; os.makedirs(OUT,exist_ok=True)
K=3.42; MAP=dict(F=(492,470,1038,1414),S=(353,486,1023,1483),B=(487,470,1038,1414)); HI=6   # HI: 상체 해상도(시트의 몇 배)
U=lambda f,x,y:((np.asarray(x,float)-MAP[f][0])*K+MAP[f][2],(np.asarray(y,float)-MAP[f][1])*K+MAP[f][3])
def poly(shape,q,s=1): m=np.zeros(shape[:2],np.uint8); cv2.fillPoly(m,[np.int32(np.array(q,float)*s*16)],255,cv2.LINE_AA,4); return m/255.
soft=lambda m,s:cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
E=lambda n:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(n,n))
def matte(a,s,keep=None):
    """흰 배경 빼기 (s: 4배 그림 대비 크기)"""
    mn=a.min(2); g=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY).astype(np.float32); n,lab,st,_=cv2.connectedComponentsWithStats((mn>236).astype(np.uint8),connectivity=4); H,W=g.shape; bg=np.zeros((H,W),bool)
    for i in range(1,n):
        x,y,w,h,ar=st[i]; c=(x+w/2)/s,(y+h/2)/s
        if x==0 or y==0 or x+w==W or y+h==H or (ar>60*s*s and c[1]<2350 and mn[lab==i].mean()>249): bg|=lab==i
    ring=(cv2.dilate(bg.astype(np.uint8),E(2*int(2*s)+1))>0)&~bg; ea=np.clip((252-g)/200,0,1); dark=cv2.erode(g,E(2*int(2*s)+1))<110
    al=np.where(bg,0.,1.); al=np.where(ring&dark,np.clip(ea*1.15,0,1),al); e=np.maximum(ea,.06)[...,None]; col=a.astype(np.float32); col=np.where((ring&dark)[...,None],np.clip((col-255*(1-e))/e,0,255),col)
    return col,al
def big(al,m=100): 
    n,lab,st,_=cv2.connectedComponentsWithStats((al>.4).astype(np.uint8)); k=np.zeros(n,bool); k[1+int(np.argmax(st[1:,4]))]=True; return al*(cv2.dilate(k[lab].astype(np.uint8),E(5))>0)
parts={}
def save(name,f,c,al,s,box=None):
    """s: 이 그림의 4배 대비 배율. 위치는 머리 좌표로 저장"""
    y,x=np.where(al>.01); b=box or (max(0,x.min()-2),max(0,y.min()-2),min(al.shape[1],x.max()+3),min(al.shape[0],y.max()+3)); im=np.dstack([c.clip(0,255),al.clip(0,1)*255])[b[1]:b[3],b[0]:b[2]].round().astype(np.uint8); im[im[...,3]<2]=0
    cv2.imwrite(OUT+name+'.png',im,[cv2.IMWRITE_PNG_COMPRESSION,9]); X,Y=U(f,b[0]/s,b[1]/s) if f else (b[0],b[1]); parts[name]=dict(file='full/'+name+'.png',x=round(float(X),1),y=round(float(Y),1),w=round((b[2]-b[0])/s*K,1),h=round((b[3]-b[1])/s*K,1)); print(name,im.shape)
# 목·머리를 빼는 자리 (이 안은 지움), 꼬리 자리
CUT=dict(F=[(0,0),(1088,0),(1088,520),(760,520),(700,500),(688,488),(668,458),(620,436),(575,429),(552,430),(552,470),(557,498),(594,521),(577,545),(567,562),(546,589),(521,606),(501,621),(481,637),(465,627),(445,611),(425,599),(405,574),(391,546),(377,522),(421,491),(424,470),(424,428),(410,428),(380,431),(330,444),(298,466),(286,500),(240,530),(0,540)],
 S=[(0,0),(900,0),(900,440),(426,440),(423.5,468),(422,486),(400,491),(375,499),(350,512),(325,530),(299,553),(298,540),(291,522),(286,514),(0,514)])
TAIL=dict(F=[(738,1417),(741,1440),(745,1500),(750,1570),(758,1602),(768,1622),(778,1640),(830,1720),(900,1790),(910,1900),(870,1960),(835,2000),(835,2110),(1087,2110),(1087,1600),(850,1480),(745,1408)],
 S=[(503,1437),(501,1480),(495,1522),(492,1535),(512,1615),(570,1690),(640,1750),(700,1790),(710,1880),(690,1960),(640,2020),(640,2130),(899,2130),(899,1700),(650,1500),(530,1420),(523,1431)],
 B=[(479,1464),(481,1490),(493,1540),(520,1595),(560,1645),(610,1693),(650,1722),(688,1741),(713,1758),(765,1791),(785,1806),(808,1832),(833,1880),(833,2130),(1039,2130),(1039,1760),(840,1690),(770,1689),(745,1674),(700,1649),(660,1627),(625,1599),(590,1554),(560,1489),(546,1461)])
res={}
for f in 'FSB':
    for s,n in((1,4),(HI/4,8)):
        a=cv2.imread(R+f'source/neko/full_{f}{n}.png')
        if n==8: a=cv2.resize(a,None,fx=HI/8,fy=HI/8,interpolation=cv2.INTER_AREA)
        c,al=matte(a,s); al=big(al)
        tail=poly(a.shape,TAIL[f],s)
        if f=='B' and n==4:
            tb=tail*al; over=tail*poly(a.shape,[(440,1380),(775,1380),(775,1830),(440,1830)]); m=(cv2.dilate((over>.02).astype(np.uint8),E(9))>0)&(al>.5)
            tc=c.copy(); body=cv2.inpaint(c.clip(0,255).astype(np.uint8),m.astype(np.uint8),9,cv2.INPAINT_TELEA).astype(np.float32); w=soft(m,1.5)[...,None]; gr=np.random.default_rng(1).normal(0,1.2,a.shape[:2])[...,None]; c=c*(1-w)+(soft(body,2.5)+gr)*w
            keep=poly(a.shape,[(440,1380),(757,1380),(762,1600),(774,1660),(766,1700),(770,1840),(440,1840)]); free=tail*(1-keep); al=al*(1-free); res['tb']=(tc,tb)
        elif f!='B':
            if f=='S' and n==4: res['t']=(c.copy(),al*tail)
            al=al*(1-tail)
        if n==4: res['sil'+f]=big(al)   # 꼬리를 뺀 전체 윤곽
        if f in CUT: al=al*(1-poly(a.shape,CUT[f],s)); al=big(al)
        res[f+str(n)]=(c,al)
# 정면 목 구멍 가장자리에 남은 살색은 지움
for n,s in((4,1),(8,HI/4)):
    for f,box in(('F',(360,420,610,650)),('S',(270,470,430,570))):
        c,al=res[f+str(n)]; x0,y0,x1,y1=[int(v*s) for v in box]; q=c[y0:y1,x0:x1]; l=q.max(2); al[y0:y1,x0:x1]*=1-np.clip((l-95)/60,0,1)
for f,cut,y0 in(('F',1400,0),('S',1400,0),('B',1390,0)):
    c,al=res[f+'4']; yy=np.arange(al.shape[0])[:,None]; lo=al*(yy>cut-70); save(f+'low',f,c,lo,1)
    c,al=res[f+'8']; s=HI/4; yy=np.arange(al.shape[0])[:,None]/s; save(f+'top',f,c,al*np.clip((cut-yy)/36,0,1),s)
# 꼬리: 뿌리는 바지 밑으로 더 이어 그림
c,al=res['t']; ext=poly(al.shape,[(452,1385),(512,1385),(524,1432),(510,1440),(503,1470),(498,1524),(480,1500),(452,1430)]); w=soft(ext,1)*(1-al); col=np.array([56,48,50.]); c=c*al[...,None]+col*(1-al[...,None]); save('tail','S',c,np.maximum(al,w),1)
c,al=res['tb']; save('tailB','B',c,al,1)
# 모자 안쪽(목 뒤)
m=np.zeros((120,240),np.float32); cv2.fillPoly(m,[np.int32([(20,8),(220,8),(238,118),(2,118)])],1.); m=soft(m,1.5); X,Y=U('F',372,436); cv2.imwrite(OUT+'hoodin.png',np.dstack([np.full_like(m,34),np.full_like(m,27),np.full_like(m,28),m*255]).astype(np.uint8)); parts['hoodin']=dict(file='full/hoodin.png',x=float(X),y=float(Y),w=236*K,h=100*K)
# ---------- 옆모습 머리: 옛 후드를 떼고 새 옷깃 위만 남김 ----------
p=A+'rig.json'; r=json.load(open(p)); sx=lambda x:((np.asarray(x,float)-353)*K+1023-176.6)/1.26; sy=lambda y:((np.asarray(y,float)-486)*K+1483+69.8)/1.26
for d in 'LR':
    im=cv2.imread(A+f'side/base{d}.png',-1); q=r['profile']['parts']['base'+d]; H,W=im.shape[:2]; cx,cy=sx([299,325,350,375,400,422,426])-q['x'],sy([553,530,512,499,491,486,470])-q['y']
    top=[(0,0),(W,0),(W,1157-q['y']),(868-q['x'],1157-q['y']),(862-q['x'],1185-q['y'])]+[(x,y+5) for x,y in list(zip(cx,cy))[::-1][1:]]+[(519-q['x'],1400-q['y']),(524-q['x'],1375-q['y']),(524-q['x'],1345-q['y']),(513-q['x'],1311-q['y']),(480-q['x'],1306-q['y']),(0,1306-q['y'])]
    k=poly(im.shape,top); im[...,3]=(im[...,3]*k).round(); im=im[:int(1440-q['y'])]; im[im[...,3]<2]=0; cv2.imwrite(OUT+f'side{d}.png',im); r['profile']['parts']['base'+d]=dict(file=f'full/side{d}.png',x=q['x'],y=q['y'],w=W,h=im.shape[0])
# ---------- 몸 대응점 (시트 그림의 px*0.6) ----------
# 높이마다 몸의 왼쪽·오른쪽 윤곽(과 목 양옆)을 서로 맞춤. 가운데 단계에서 두 그림의 윤곽이 같아져 매끈하게 돎
def edges(f,ys,sm):
    a=res['sil'+f]>.5; l=np.where(a.any(1),a.argmax(1),-1).astype(float); q=np.where(a.any(1),a.shape[1]-1-a[:,::-1].argmax(1),-1).astype(float); k=np.where(l>=0)[0]; k=k[k<2780]; out=[]
    for e in(l,q): e=np.interp(np.arange(len(e)),k,e[k]); e=np.convolve(np.pad(e,90,'edge'),np.exp(-np.linspace(-3,3,sm*2+1)**2/2)/np.exp(-np.linspace(-3,3,sm*2+1)**2/2).sum(),'same')[90:-90]; e[2590:]=e[2590]; out.append(e)   # 신발 밑창은 한 덩어리로

    y=(ys-MAP[f][3])/K+MAP[f][1]; return [U(f,np.interp(y,np.arange(len(l)),e),0)[0] for e in out]
mo={}
def rows(name,a,b,x0,y0,nx,ny,step,mirror=False,neck=None,sm=40):
    ys=y0+step*np.arange(ny).astype(float); xs=x0+step*np.arange(nx).astype(float); al,ar=edges(a,ys,sm); bl,br=edges(b,ys,sm); D=np.zeros((ny,nx,2)); I=D.copy()
    if mirror: bl,br=2076-br,2076-bl
    for i,y in enumerate(ys):
        p,q=[al[i],ar[i]],[bl[i],br[i]]
        if neck:
            w=1-np.clip((y-1650)/700,0,1); w=w*w*(3-2*w); lin=lambda v:q[0]+(v-p[0])*(q[1]-q[0])/(p[1]-p[0]); n0,n1=neck[:2]; m0,m1=neck[2:]; n0,n1=max(n0,p[0]+(p[1]-p[0])*.2),min(n1,p[0]+(p[1]-p[0])*.8); q=[q[0],lin(n0)*(1-w)+m0*w,lin(n1)*(1-w)+m1*w,q[1]]; p=[p[0],n0,n1,p[1]]
        ext=lambda p,q:(np.r_[p[0]-900,p,p[-1]+900],np.r_[q[0]-900,q,q[-1]+900])
        P,Q=ext(p,q); D[i,:,0]=np.interp(xs,P,Q,xs[0] if 0 else Q[0],Q[-1])-np.clip(xs,P[0],P[-1]); I[i,:,0]=np.interp(xs,Q,P,P[0],P[-1])-np.clip(xs,Q[0],Q[-1])
    for n,d in zip(name,(D,I)): d=cv2.GaussianBlur(d,(0,0),sigmaX=.5,sigmaY=.6); mo[n]=dict(x=x0,y=y0,nx=nx,ny=ny,step=step,d=np.round(d).astype(int).ravel().tolist()); print(n,'최소 폭 비율 %.2f'%(1+np.diff(d[...,0]*.5,axis=1)/step).min())
rows(('LC','LD'),'F','S',-1300,1100,56,98,85,neck=(820,1258,790,1251)); rows(('RC','RD'),'F','S',-1300,1100,56,98,85,True,neck=(820,1258,825,1286)); rows(('E','G'),'S','B',-1300,-200,50,97,100,sm=60)
# ---------- 기록 ----------
for n in('hoodie','hoodback'): r['parts'].pop(n,None)
r['parts'].update({n:parts[n] for n in('hoodin','Flow','Ftop')}); o=[n for n in r['order'] if n not in('hoodie','hoodback','hoodin','Flow','Ftop')]; i=o.index('neck'); o.insert(i,'hoodin'); i=o.index('choker')+1; o[i:i]=['Flow','Ftop']; r['order']=o
def side4(q): return dict(file=q['file'],x=round((q['x']-176.6)/1.26,1),y=round((q['y']+69.8)/1.26,1),w=round(q['w']/1.26,1),h=round(q['h']/1.26,1))
# 옷깃과 목 사이 틈을 메우는 살색 (몸 그림 뒤)
q=[(299,530),(325,505),(350,490),(375,478),(400,470),(419,466),(419,500),(400,510),(375,520),(350,535),(325,552),(303,570)]; m=soft(poly((700,900),q),1.2); save('Sskin','S',np.dstack([np.full_like(m,214),np.full_like(m,226),np.full_like(m,248)]),m,1)
for n in('Slow','Stop','Sskin'): r['profile']['parts'][n]=side4(parts[n])
path=lambda f,q:[[round(float(v),1) for v in t] for t in np.stack(U(f,*np.array(q,float).T),-1)]
tS=path('S',[(508,1440),(545,1540),(600,1630),(665,1700),(725,1770),(765,1850),(778,1930),(762,2000),(725,2050),(685,2085)]); tB=path('B',[(512,1466),(545,1560),(610,1640),(690,1695),(770,1740),(840,1790),(890,1860),(915,1940),(912,2020),(880,2085)]); fx,fy=U('F',508+198,1440-18)
r['full']=dict(tail=dict(part=parts['tail'],path=tS,front=[round(float(fx),1),round(float(fy),1)]),tailB=dict(part=parts['tailB'],path=tB),back={n:parts[n] for n in('Blow','Btop')},morph=mo,tone=[1.066,1.036,.982],height=[-120,9330])
full,prof=r.pop('full'),r.pop('profile'); s=json.dumps(r,indent=1); s=s[:s.rindex('}')].rstrip()+',\n"profile": '+json.dumps(prof,separators=(',',':'))+',\n"full": '+json.dumps(full,separators=(',',':'))+'\n}'; open(p,'w').write(s); json.loads(s)
if __name__=='__main__':
    import sys
    if len(sys.argv)>1:
        v=[]
        for f in 'FSB':
            o=np.zeros((2816,res[f+'4'][0].shape[1],3),np.float32); o[:]=(0,200,0)
            for n in(['tail'] if f!='B' else [])+[f+'low',f+'top']+(['tailB'] if f=='B' else []):
                if n=='tail' and f=='F': dx,dy=198,-18
                else: dx=dy=0
                q=parts[n]; im=cv2.imread(OUT+n+'.png',-1); g='S' if n=='tail' else f; x=int(round((q['x']-MAP[g][2])/K+MAP[g][0]))+dx; y=int(round((q['y']-MAP[g][3])/K+MAP[g][1]))+dy; im=cv2.resize(im,(int(q['w']/K),int(q['h']/K)),interpolation=cv2.INTER_AREA).astype(np.float32); im=im[:,:o.shape[1]-x]; k=im[...,3:]/255; t=o[y:y+im.shape[0],x:x+im.shape[1]]; t[:]=t*(1-k)+im[...,:3]*k
            v.append(o)
        cv2.imwrite(sys.argv[1],cv2.resize(np.hstack(v),None,fx=.55,fy=.55,interpolation=cv2.INTER_AREA))
