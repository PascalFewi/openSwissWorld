"""Periodic height-field synthesis. Outputs 2 WebGL array layers per finish."""
from pathlib import Path
import numpy as np, json,base64,zlib
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
root=Path(__file__).parent
N=256
y,x=(np.indices((N,N))+.5)/N
rng=np.random.default_rng(2873)
def noise(s):
 a=gaussian_filter(rng.normal(size=x.shape),s,mode='wrap')
 return a/max(.001,a.std())
def sat(v):return np.clip(v,0,1)
def grain(t):return np.abs((t+.5)%1-.5)
def joint(t,w):return sat(grain(t)/w)
def block(a,b):
 row=np.floor(b*y)
 u=x*a+row*.5
 tone=rng.uniform(-1,1,(b,a))[row.astype(int),np.floor(u).astype(int)%a]
 return joint(u,.055)*joint(y*b,.092),tone
def cells(n):
 d,i=cKDTree(rng.random((n,2)),boxsize=1.).query(np.stack((x,y),-1),2)
 return sat((d[:,:,1]-d[:,:,0])*np.sqrt(n)*3),rng.uniform(-1,1,n)[i[:,:,0]]
library=[];colors=[];normals=[]
def add(name,scale,h,val,r,strength=1,tint=(1,1,1)):
 dy,dx=[(np.roll(h,1,i)-np.roll(h,-1,i))*strength for i in (0,1)]
 normal=np.stack([dx,dy,np.ones_like(x)],-1);normal/=np.linalg.norm(normal,axis=2,keepdims=True)
 rgb=(np.broadcast_to(val,x.shape)[...,None]*np.array(tint)) if np.ndim(val)<3 else val
 colors.append(np.concatenate([sat(rgb),sat(r+np.zeros_like(x))[...,None]],-1))
 normals.append(np.concatenate([normal*.5+.5,np.ones_like(x)[...,None]],-1))
 library.append(dict(layer=len(library),name=name,repeatMetres=scale,roughnessMean=round(float(colors[-1][:,:,3].mean()),3)))
a,b,c=noise(.48),noise(2),noise(12)
add('plaster',1.8,.023*a+.027*b+.028*c,.758+.021*a+.009*b+.009*c,.86+.04*b)
g=noise((18,.58));line=joint(8*x,.075);board=rng.uniform(-1,1,8)[(8*x).astype(int)]
wood=.56+.225*line+.054*g+.057*board+.024*a
add('timber',1.6,.48*line+.06*g+.015*a,wood,.66+.084*g,1.18,(1,.97,.9))
j,k=block(4,8);j=sat(j+.1*b)
add('stone',2.1,.48*j+.06*b+.03*a,.55+.22*j+.075*k+.036*b+.03*a,.81+.07*k)
j,k=block(10,8)
add('tiles',2,.35*j+.12*np.cos(20*np.pi*x)-.23*(y*8%1),.49+.28*j+.06*k+.027*a,.62+.08*k)
j,k=block(5,9)
add('slate',2.7,.46*j+.025*a+.025*b-.22*(y*9%1),.48+.29*j+.073*k+.03*a,.71+.055*b)
ridge=1-joint(4*x,.045)
add('sheet-metal',2.2,.56*ridge+.009*g,.76+.11*ridge+.012*g+.012*c,.39+.045*b)
add('asphalt',1.45,.064*a+.025*b,.746+.088*a+.027*b+.019*c,.82+.042*a)
j,k=cells(1650)
add('gravel',1.65,.27*j+.05*a,.61+.19*j+.11*k+.04*a,.78+.07*k)
j,k=block(9,12);j=sat(j+.11*b)
add('cobbles',1.8,.46*j+.06*b+.013*a,.51+.29*j+.079*k+.03*b,.74+.054*k)
v=noise((1.6,.41))
add('grass',1.45,.072*v+.041*b,.74+.092*v+.05*b+.026*c,.92+.03*b)
j,k=cells(32)
add('rock',4.5,.5*j+.22*c+.09*b+.04*a,.56+.21*j+.071*k+.049*b+.05*c+.033*a,.86+.05*k)
# Trim layers use normalised opening coordinates, bottom to top.
for cross in (1,2):
 f=np.minimum(grain(x),grain(y))
 bar=np.minimum(grain(2*x),grain((cross+1)*y))
 frame=(f<.075)|(bar<.033)
 shadow=sat(f*9)*sat((1-y)*6)
 glass=np.stack([.22+.16*y,.31+.21*y,.385+.23*y],-1)*(.59+.41*shadow[...,None])
 rgb=np.where(frame[...,None],np.array([.91,.865,.765])*(.82+.18*shadow[...,None]),glass)
 add('window-'+str(2*(cross+1)),None,frame*.72+.02*g,rgb,np.where(frame,.65,.19))
panel=np.minimum(grain(2*x),grain(y*3))
add('door',None,.3*joint(x*2,.04)+.42*joint(panel,.105)+.04*g,wood*(.63+.37*joint(panel,.1)),.61+.05*g)
edge=(grain(x)<.108)|(grain(y*2)<.076)
add('shutter',None,np.where(edge,.69,.4*(y*16%1)),np.where(edge,.84,.55+.31*(y*16%1))+.026*g,.68+.05*g)
z=np.abs(x-.5)+np.abs(y-.5)
detail=(np.abs(z-.36)<.048)|(grain(y)<.065)|(z<.105)
add('ornament',.36,detail*.13,np.where(detail,.975,.605),.84)
def encode(m):
 a=np.rint(sat(np.stack(m))*255).astype('uint8')
 return base64.b64encode(zlib.compress(a.tobytes(),6)).decode()
(root/'maps.json').write_text(json.dumps(dict(size=N,base=encode(colors),normal=encode(normals))))
(root/'library.json').write_text(json.dumps(library,indent=2))
