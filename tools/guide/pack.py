import json,math,numpy as np
from PIL import Image
P=json.load(open('/tmp/gen/pose/all.json'));N=440;k=N/520
box=[int(v*k) for v in(70,12,458,436)];cw,ch=box[2]-box[0],box[3]-box[1];C=12;R=-(-len(P)//C)
S=np.zeros((R*ch,C*cw,4),np.uint8)
yy,xx=np.mgrid[:ch,:cw];edge=np.minimum.reduce([xx,cw-1-xx,yy,ch-1-yy])/22.;edge=np.clip(edge,0,1)
for i in range(len(P)):
    a=np.asarray(Image.open(f'/tmp/gen/t/f{i:03d}.png').crop(box)).astype(np.float32)/255
    cov=a[...,3];c=a[...,:3];glow=np.clip(c.max(2)-.12,0,1)*edge*.55
    al=np.maximum(cov,np.where(cov>.98,0,np.minimum(glow,1)))
    m=c/np.maximum(c.max(2,keepdims=True),1e-3); w=cov[...,None]
    col=np.where(w>.5,c,m*np.array([.75,.95,1.]))
    r,q=divmod(i,C);S[r*ch:r*ch+ch,q*cw:q*cw+cw]=np.dstack([np.clip(col,0,1),np.clip(al,0,1)])*255
im=Image.fromarray(S);im.save('/tmp/gen/guide.webp',quality=70,alpha_quality=75,method=4)
first=im.crop((0,0,cw,ch))
# where the face sits: eyes and mouth on the glass, as pixels in the cell
HD=np.array([0,.30,0]);HR=np.array([.64,.50,.50]);NY=-.165;VR=.49
def rot(a): c,s=math.cos(a),math.sin(a);return np.array([[c,-s],[s,c]]).T   # glsl mat2 is column major
def ap(p,ax,a):  # p.ax *= rot(a)  (row vector times matrix)
    M=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]]).T
    p=p.copy();v=p[ax]@M.T.T;p[ax]=v;return p
def G(p,ax,a,inv=False):
    # GLSL: mat2(c,-s,s,c) has columns (c,-s),(s,c); v*M = (dot(v,col0),dot(v,col1))
    if inv:a=-a
    c,s=math.cos(a),math.sin(a);x,y=p[ax[0]],p[ax[1]];p=p.copy();p[ax[0]]=x*c-y*s;p[ax[1]]=x*s+y*c;return p
X,Y,Z=0,1,2
def proj(e,u):
    x,y=e[0]*VR,e[1]*VR;z=(HR[2]-.045)*math.sqrt(max(0,1-(x/(HR[0]-.045))**2-(y/(HR[1]-.045))**2))
    p=np.array([x,y+HD[1],z+HD[2]])
    q=p-[0,NY,0]
    for ax,a in(((Y,Z),u['hp']),((X,Z),u['hy']),((X,Y),u['hr'])):q=G(q,ax,a,True)
    p=q+[0,NY,0]
    for ax,a in(((Y,Z),-.04),((X,Z),.20+u['by']),((X,Y),-.08)):p=G(p,ax,a,True)
    w=3.35*p[:2]/(5.2-p[2])/.98
    px=(w-[.055,-.075])/(2*.90)*N+N/2
    return px[0]-box[0],(N-px[1])-box[1]
F=[]
for u in P:
    row=[]
    for e in((-.40,.03),(.40,.03),(0,-.24)):
        o=proj(e,u);a=proj((e[0]+.1,e[1]),u);b=proj((e[0],e[1]+.1),u)
        row+=[round(o[0],1),round(o[1],1),*[round(v,1) for v in((a[0]-o[0])*10,(a[1]-o[1])*10,(b[0]-o[0])*10,(b[1]-o[1])*10)]]
    F.append(row)
json.dump(dict(w=cw,h=ch,columns=C,faces=F),open('/tmp/gen/guide.json','w'),separators=(',',':'))
import os;print(im.size,cw,ch,os.path.getsize('/tmp/gen/guide.webp')//1024,'KB',F[0])
from PIL import ImageDraw
o=Image.new('RGB',(cw*6,ch*2),(40,30,24))
for n,i in enumerate((0,8,24,36,40,44,48,52,56,60,64,70)):
    r,q=divmod(i,C);t=im.crop((q*cw,r*ch,q*cw+cw,r*ch+ch));d=ImageDraw.Draw(t)
    for j in range(3):
        x,y,ax,ay,bx,by=F[i][j*6:j*6+6];d.line((x,y,x+ax*.2,y+ay*.2),fill='yellow',width=2);d.line((x,y,x+bx*.2,y+by*.2),fill='red',width=2)
    o.paste(t,(n%6*cw,n//6*ch),t)
o.save('/tmp/s2.jpg')
