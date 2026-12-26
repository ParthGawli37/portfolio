import numpy as np
from scipy.spatial import ConvexHull,cKDTree
rng=np.random.default_rng(5)
d=open('out.bin','rb').read();N,F=np.frombuffer(d,'i4',2);b=np.frombuffer(d,'i4',N,8)
fr=np.frombuffer(d,'f4',N*4*F,8+4*N).reshape(F,4*N)
X=fr[:,:3*N].reshape(F,N,3).astype('f8').copy();U=fr[:,3*N:]
t=np.linspace(0,4.2,F);who=b&1;layer=b>>1
cen=[X[0][who==k].mean(0) for k in(0,1)];R=[1,1.28]
V=[(X[2]-X[0])[who==k].mean(0)/(t[2]-t[0]) for k in(0,1)]
# when the shock arrives: the piece leaves its free path
free=X[0]+np.array(V)[who]*t[:,None,None]
off=np.linalg.norm(X-free,axis=2)>.03
arr=np.where(off.any(0),off.argmax(0),F-1);arr_t=t[arr]
# slabs of crust: cells on each sphere, small near the hit and large far from it
plate=np.zeros(N,int);np_=0
for k in(0,1):
    I=np.where((who==k))[0];dirs=(X[0][I]-cen[k]);dirs/=np.linalg.norm(dirs,axis=1)[:,None]+1e-9
    n=70 if k==0 else 95;ax=np.array([1,0,0])*(1 if k==0 else -1);seeds=[]
    while len(seeds)<n:
        s=rng.normal(size=3);s/=np.linalg.norm(s)
        if rng.random()<.35+.65*(s@ax>.2) and all(np.dot(s,q)<np.cos(.17) for q in seeds):seeds.append(s)
    seeds=np.array(seeds);w=dirs+rng.normal(size=dirs.shape)*.02
    lab=(w@seeds.T).argmax(1);plate[I]=lab+np_;np_+=n
# inside each slab the pieces keep together (one stiff motion) until the slab itself has been torn up
def rigid(P,Q):
    p,q=P.mean(0),Q.mean(0);H=(P-p).T@(Q-q);u,_,vt=np.linalg.svd(H);D=np.diag([1,1,np.sign(np.linalg.det(vt.T@u.T))]);return (P-p)@(vt.T@D@u.T).T+q
crust=layer<=1
for g in range(np_):
    I=np.where((plate==g)&crust)[0]
    if len(I)<4:continue
    ta=np.median(arr_t[I]);k=who[I[0]]
    out=(X[0][I].mean(0)-cen[k]);out/=np.linalg.norm(out);side=X[0][I].mean(0);side=side*np.array([.25,1,1]);side/=np.linalg.norm(side)+1e-6
    v=(out*.55+side*.5)*rng.uniform(.25,1.25)*(1+.6*rng.random())+rng.normal(size=3)*.12
    spin=rng.normal(size=3);spin/=np.linalg.norm(spin);rate=rng.uniform(.3,1.3)
    late=ta+.28+rng.uniform(0,.3)
    for f in range(F):
        if t[f]<=ta:continue
        q=rigid(X[0][I],X[f][I]);res=np.linalg.norm(X[f][I]-q,axis=1).mean();soft=np.clip((res-.05)/.16,0,1)*.8
        Y=q*(1-soft)+X[f][I]*soft
        s=max(0,t[f]-late)
        if s>0:
            c=Y.mean(0);a=rate*s;K=np.array([[0,-spin[2],spin[1]],[spin[2],0,-spin[0]],[-spin[1],spin[0],0]]);M=np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
            Y=(Y-c)@M.T+c+v*s*min(1,s/.5)
        X[f][I]=Y
# the inside follows more loosely
for I_ in [np.where(~crust)[0]]:
    s=np.clip(t[:,None]-arr_t[I_]-.45,0,None);dirn=X[0][I_]-np.array(cen)[who[I_]];dirn+=rng.normal(size=dirn.shape)*.25
    X[:,I_]+=dirn[None]*(s*.42)[:,:,None]
keys=np.array([0,.06,.13,.21,.3,.41,.54,.69,.86,1.06,1.3,1.6,1.95,2.4,3.1,4.2]);fi=[np.abs(t-k).argmin() for k in keys];keys=t[fi]
Y=X[fi];lim=6.5;Q=np.clip((Y/lim*.5+.5)*65535,0,65535).astype('<u2')
print('clipped',(np.abs(Y)>lim).any(2).mean(1).round(3))
umax=np.maximum.accumulate(U,0)[-1];heat=np.clip(np.sqrt(umax/1.6),0,1)*255
when=np.clip(arr_t/4.2*255,0,255)
# surface first
order=np.concatenate([np.where((who==k)&(layer==0))[0] for k in(0,1)]+[np.where((who==k)&(layer>0))[0] for k in(0,1)])
S=[int(((who==k)&(layer==0)).sum()) for k in(0,1)];I=[int(((who==k)&(layer>0)).sum()) for k in(0,1)]
tri=[]
for k in(0,1):
    a=order[(0 if k==0 else S[0]):][:S[k]];P=X[0][a]-cen[k];h=ConvexHull(P)
    for s in h.simplices:
        n=np.cross(P[s[1]]-P[s[0]],P[s[2]]-P[s[0]]);s=s if n@P[s[0]]>0 else s[[0,2,1]];tri.append(s+(0 if k==0 else S[0]))
tri=np.array(tri,'<u2');print('S',S,'I',I,'tri',len(tri),'plates',np_)
# when a tile leaves its neighbours: stretched, or crumpled
Xo=X[:,order[:S[0]+S[1]]];nb=[set() for _ in range(S[0]+S[1])]
for a_,b_,c_ in tri.astype(int):
    for p,q in((a_,b_),(b_,c_),(c_,a_)):nb[p].add(q);nb[q].add(p)
tear=np.full(N,255.)
for p,ns in enumerate(nb):
    ns=np.array(list(ns));same=plate[order[ns]]==plate[order[p]]
    d=np.linalg.norm(Xo[:,ns]-Xo[:,[p]],axis=2);r=d/d[0]
    use=r[:,same] if same.sum()>1 else r
    bad=(np.median(use,axis=1)>1.32)|(np.median(use,axis=1)<.6);
    if bad.any():tear[p]=t[bad.argmax()]/4.2*255
print('torn',(tear[:S[0]+S[1]]<255).mean(),'when',np.percentile(arr_t[order[:sum(S)]],[1,10,50,90]))
head=np.array([S[0],S[1],I[0],I[1],len(tri),len(keys)],'<u2')
import base64,json
blob=head.tobytes()+(keys*10000).astype('<u2').tobytes()+tri.tobytes()+Q[:,order].tobytes()+heat[order].astype('u1').tobytes()+when[order].astype('u1').tobytes()+plate[order].astype('u1').tobytes()+np.clip(tear,0,255).astype('u1').tobytes()
open('smash.txt','w').write(base64.b64encode(blob).decode());print(len(blob),'V',V,'cen',cen)
import gzip;print('gz',len(gzip.compress(open('smash.txt','rb').read())))
np.save('X.npy',Y[:,order]);np.save('h.npy',heat[order]);np.save('w.npy',who[order]);np.save('l.npy',layer[order])
