# 뒤쪽 머리 받침용 결 무늬 (납작한 단색 면 대신)
import numpy as np, cv2
def tex(W,H,cx,dark=(27,23,24),light=(92,82,84),seed=5):
    """세로로 흐르며 아래로 갈수록 목 쪽으로 모이는 머릿결. BGR float"""
    r=np.random.RandomState(seed); n=4096
    def line(s): v=cv2.GaussianBlur(r.randn(1,n).astype(np.float32),(0,0),s)[0]; return (v-v.mean())/v.std()
    f=.5*line(22)+.35*line(8)+.2*line(3); yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    d=xx-cx; k=1+np.clip((yy-700)/1100,0,1)**1.4*.55+.03*np.sin(yy/90+d/70); u=(d*k*1.1+n/2)%n
    v=cv2.remap(f[None],u,np.zeros_like(u),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
    v=np.clip(.30+.24*v,0,1)*(.75+.25*np.sin(yy/120+np.abs(d)/160)); v=v**1.5
    line_=(np.abs(cv2.remap(line(6)[None],u,np.zeros_like(u),cv2.INTER_LINEAR))<.07).astype(np.float32); v=v*(1-.7*cv2.GaussianBlur(line_,(0,0),1))
    side=np.clip((np.abs(d)-180)/260,0,1); v=v*(.35+.65*side)   # 얼굴에 가까울수록 그늘
    return np.array(dark,np.float32)*(.7+.3*side[...,None])+(np.array(light,np.float32)-np.array(dark,np.float32))*v[...,None]
