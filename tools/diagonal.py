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
HI=(1.0,.985,.975)
def face(d,head_alpha):
    """d=+1 오른쪽을 볼 때, -1 왼쪽을 볼 때 (빛은 왼쪽 위). 경계가 보이는 면으로 얼굴 골격을 그림"""
    R=d>0; a=np.zeros((2000,2000,4),np.float32); m=lambda q:mir(q,d)
    def add(q,c,al,b):
        nonlocal a; a=over(a,soft(m(q),c,al,b))
    # 3) 눈두덩: 콧대 양옆과 눈썹뼈 밑
    add([(1052,842),(1100,862),(1118,900),(1092,940),(1072,985),(1058,1010),(1052,930)],DEEP,.46 if R else .30,6)
    add([(1006,850),(962,868),(944,905),(968,940),(994,985),(1010,950)],DEEP,.20 if R else .42,7)
    add([(690,842),(800,822),(930,838),(960,862),(830,850),(715,872)],SH,.26,7)
    # 4) 입 둘레: 인중, 입꼬리, 아랫입술 밑, 턱
    add([(1034,1140),(1043,1140),(1052,1188),(1026,1188)],SH,.30,6)
    add([(985,1236),(1038,1242),(1092,1236),(1076,1258),(1038,1266),(1000,1258)],DEEP,.50,4)
    add([(925,1190),(944,1200),(940,1228),(918,1224)],SH,.30,9); add([(1132,1200),(1150,1190),(1158,1224),(1138,1228)],SH,.30,9)
    # 5) 밝은 면: 광대, 이마, 아랫입술, 턱끝
    add([(742,985),(830,972),(900,1000),(880,1046),(800,1050),(752,1028)],HI,.62 if R else .40,12)
    add([(1000,1216),(1038,1222),(1076,1216),(1060,1230),(1014,1230)],HI,.55,3)
    add([(1000,1300),(1040,1290),(1078,1304),(1062,1348),(1016,1346)],HI,.50,9)
    add([(1180,1000),(1262,985),(1320,1002),(1290,1040),(1210,1044)],HI,.34,11)
    # 홍조
    add([(760,1030),(850,1022),(900,1058),(840,1092),(770,1082)],(.95,.66,.68),.20,16); add([(1220,1036),(1296,1026),(1322,1058),(1262,1086)],(.95,.66,.68),.18,14)
    return a*(cv2.erode(head_alpha,np.ones((5,5),np.uint8)).astype(np.float32)/255)[...,None]
def nose(d):
    R=d>0; a=np.zeros((2000,2000,4),np.float32); m=lambda q:mir([(1038+(x-1038)*.80,1112+(y-1112)*.93) for x,y in q],d)
    # 옆면(가까운 쪽 콧볼 면)과 콧등 밝은 띠
    a=over(a,soft(m([(1022,930),(1036,960),(1040,1020),(1044,1078),(1030,1106),(996,1112),(980,1094),(990,1056),(1008,1010)]),SH,.34 if R else .66,3.5))
    a=over(a,soft(m([(1038,940),(1050,945),(1064,1030),(1078,1080),(1070,1092),(1052,1076),(1042,1010)]),HI,.80 if R else .62,3))
    # 코 밑면과 드리운 그림자
    a=over(a,soft(m([(990,1108),(1030,1100),(1076,1100),(1062,1122),(1030,1130),(1002,1124)]),DEEP,.72,2.5))
    a=over(a,soft(m([(1010,1126),(1062,1120),(1050,1152),(1024,1156)]),SH,.45,5))
    # 콧대~코끝, 콧볼, 콧구멍 선
    a=over(a,taper(m([(1046,905),(1062,945),(1052,975),(1062,1012),(1070,1046),(1086,1072),(1088,1092),(1086,1108),(1072,1114),(1056,1116)]),5.0,LINE,.85))
    a=over(a,taper(m([(992,1070),(976,1086),(978,1112),(1000,1114)]),3.6,LINE,.42))
    a=over(a,taper(m([(1012,1112),(1020,1104),(1034,1106),(1040,1116)]),4.8,(.28,.14,.17),.80))
    return a
def straight(a):
    al=a[...,3:]; rgb=np.where(al>0,a[...,:3]*255/np.maximum(al,1e-3),0)
    return np.clip(np.dstack([rgb[...,2],rgb[...,1],rgb[...,0],al[...,0]])+.5,0,255).astype(np.uint8)
