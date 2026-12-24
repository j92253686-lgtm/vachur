# 대각선(3/4) 얼굴 레이어 그리기: 좌우 볼·턱 면과 옆코
import cairocffi as C, numpy as np, cv2
def canvas():
    s=C.ImageSurface(C.FORMAT_ARGB32,2000,2000); return s,C.Context(s)
def arr(s):
    a=np.frombuffer(bytes(s.get_data()),np.uint8).reshape(2000,2000,4).astype(np.float32); return a   # 프리멀티 BGRA
def soft(pts,rgb,al,blur):
    m=np.zeros((2000,2000),np.uint8); cv2.fillPoly(m,[np.int32(pts)],255,cv2.LINE_AA)
    m=cv2.GaussianBlur(m,(0,0),blur).astype(np.float32)/255*al
    return np.dstack([m*rgb[2]*255,m*rgb[1]*255,m*rgb[0]*255,m*255])
def over(a,b): return b+a*(1-b[...,3:]/255)
def curve(c,p):
    c.move_to(*p[0])
    for i in range(1,len(p),3): c.curve_to(*p[i],*p[i+1],*p[i+2])
def taper(p,w,rgb,al):
    """굵기가 변하는 선"""
    s,c=canvas(); q=[]
    for i in range(0,len(p)-1,3):
        P=np.array(p[i:i+4],float)
        for t in np.linspace(0,1,40): q.append((1-t)**3*P[0]+3*(1-t)**2*t*P[1]+3*(1-t)*t*t*P[2]+t**3*P[3])
    q=np.array(q); n=np.gradient(q,axis=0); n=np.stack([-n[:,1],n[:,0]],1)/(np.linalg.norm(n,axis=1,keepdims=True)+1e-6)
    tt=np.linspace(0,1,len(q)); ww=np.interp(tt,[0,.55,.85,1],[0,w*.7,w,0])/2
    L=np.vstack([q+n*ww[:,None],(q-n*ww[:,None])[::-1]]); c.move_to(*L[0]); [c.line_to(*v) for v in L[1:]]; c.close_path(); c.set_source_rgba(*rgb,al); c.fill(); return arr(s)
CX=1038
def mir(p,d): return [(CX+(x-CX)*d,y) for x,y in p]
LINE=(.33,.22,.25); SH=(.76,.60,.64); DEEP=(.70,.52,.57)
def face(d,head_alpha):
    """d=+1 오른쪽을 볼 때, -1 왼쪽을 볼 때 (빛은 왼쪽 위)"""
    near=mir([(560,700),(640,800),(672,930),(742,1060),(800,1170),(905,1300),(1010,1395),(1038,1440),(560,1440)],d)
    under=mir([(700,1180),(800,1215),(905,1305),(1038,1392),(1130,1345),(1038,1450),(700,1450)],d)
    far=mir([(1470,760),(1412,880),(1418,960),(1440,1040),(1395,1120),(1330,1215),(1215,1330),(1300,1400),(1600,1400),(1600,760)],d)
    a=np.zeros((2000,2000,4),np.float32)
    a=over(a,soft(near,SH,.20 if d>0 else .50,20)); a=over(a,soft(under,SH,.28,14)); a=over(a,soft(far,SH,.50 if d>0 else .22,16))
    # 광대 아래 옅은 홍조로 볼 면을 나눔
    a=over(a,soft(mir([(745,1010),(850,1000),(905,1050),(850,1095),(765,1085)],d),(.93,.72,.74),.16,24))
    return a*(cv2.erode(head_alpha,np.ones((5,5),np.uint8)).astype(np.float32)/255)[...,None]
def nose(d):
    a=np.zeros((2000,2000,4),np.float32)
    # 옆면 그늘: 빛 반대쪽(오른쪽)이 어두움
    side=[(1030,945),(1046,1010),(1062,1080),(1050,1112),(1015,1108),(1000,1060),(1012,1000)]
    a=over(a,soft(mir(side,d),SH,.12 if d>0 else .55,6))
    a=over(a,soft(mir([(1008,1112),(1035,1106),(1062,1104),(1048,1130),(1022,1134)],d),DEEP,.42,4))   # 코 밑 그림자
    a=over(a,taper(mir([(1046,985),(1050,1020),(1058,1050),(1068,1078),(1074,1092),(1070,1106),(1052,1114)],d),5.0,LINE,.85))   # 콧날~코끝
    a=over(a,taper(mir([(1010,1106),(1016,1114),(1026,1119),(1036,1117)],d),4.2,LINE,.62))   # 콧구멍
    return a
def straight(a):
    al=a[...,3:]; rgb=np.where(al>0,a[...,:3]*255/np.maximum(al,1e-3),0)
    return np.clip(np.dstack([rgb[...,2],rgb[...,1],rgb[...,0],al[...,0]])+.5,0,255).astype(np.uint8)
