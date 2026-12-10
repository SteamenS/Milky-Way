import sys, gzip, numpy as np,json,struct,pathlib,base64
b=pathlib.Path(sys.argv[1]).read_bytes();n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]);data=b[28+n:]
def attr(k):
 a=g['accessors'][k];v=g['bufferViews'][a['bufferView']];dtype={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']];d=np.dtype(dtype).itemsize;c={'SCALAR':1,'VEC3':3}[a['type']]
 return np.ndarray((a['count'],c),dtype,buffer=data,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',d*c),d))
positions=[];normals=[];tri=[];start=0
for m in g['meshes']:
 p=m['primitives'][0];v=attr(p['attributes']['POSITION']);positions.append(v);normals.append(attr(p['attributes']['NORMAL']));tri.append(attr(p['indices']).ravel()+np.uint32(start));start+=len(v)
v=np.vstack(positions)[:,[0,2,1]].copy();v[:,2]*=-1
norm=np.vstack(normals)[:,[0,2,1]].copy();norm[:,2]*=-1
q=np.rint(v*10000).astype('<i2');_,idx,inv=np.unique(q,axis=0,return_index=True,return_inverse=True)
q=q[idx];v=v[idx];norm=norm[idx];tris=inv.ravel()[np.concatenate(tri).astype(int)].reshape(-1,3)
_,ids=np.unique(np.sort(tris,axis=1),axis=0,return_index=True);tris=tris[np.sort(ids)]
parent=list(range(len(v)))
def root(i):
 while i!=parent[i]:parent[i]=parent[parent[i]];i=parent[i]
 return i
for a,b,c in tris:
 a=root(a);parent[root(b)]=a;parent[root(c)]=a
ids=np.array([root(i) for i in range(len(v))]);groups,counts=np.unique(ids,return_counts=True)
skin=groups[counts.argmax()]
eyes=groups[counts.argsort()[-3:-1]]
if any(np.max(np.abs(v[ids==group,0]))>.22 for group in eyes): raise ValueError("Unexpected topology for the Rectro eyeballs")
def encode(array):
 return base64.b64encode(array.tobytes()).decode()
mesh_list=[]
for name,mask in [('Face and neck',ids==skin),('Eyeballs',np.isin(ids,eyes)),('Lashes',~np.isin(ids,np.r_[skin,eyes]))]:
 faces=tris[mask[tris[:,0]]]
 used,local=np.unique(faces,return_inverse=True)
 points=v[used].copy();x,y,z=points.T;a=np.abs(x)
 # Relax the upper eyelid toward the eye and shade the cornea beneath it.
 lid=np.exp(-((a-.129)/.061)**4-((y+.095)/.022)**2)*np.clip((z-.395)/.045,0,1)
 if name!='Eyeballs':points[:,1]-=.009*lid
 else:points[:,2]-=.003
 colors=np.tile([184.,132.,104.],(len(used),1))
 def mix(rgb,weight):
  colors[:]+=(rgb-colors)*np.clip(weight,0,1)[:,None]
 front=np.clip((z-.24)/.11,0,1)
 def oval(cx,cy,w,h):
  return np.exp(-((a-cx)/w)**2-((y-cy)/h)**2)*front
 if name=='Face and neck':
  mix([167,94,83],oval(.185,-.239,.078,.073)*.6)
  mix([153,81,78],oval(0,-.378,.094,.022)*.85)
  mix([92,65,56],oval(.137,-.074,.089,.015)*.85)
  collar=-.74-.09*np.clip(z,0,.4)
  mix([39,65,75],np.clip((collar-y)*220,0,1))
  mix([140,157,150],np.clip(1-abs(y-collar+.014)*190,0,1))
 elif name=='Eyeballs':
  radius=np.hypot(a-.129,y+.112)
  colors[:]=[165,155,146]
  mix([58,54,49],np.clip((.026-radius)*650,0,1))
  mix([79,70,55],np.clip((.022-radius)*650,0,1))
  mix([29,26,23],np.clip((.010-radius)*550,0,1))
  colors*=np.clip(.86-(y+.112)*3.2,.65,.99)[:,None]
 else: colors[:]=[74,51,43]
 wide=len(used)>65535
 mesh_list.append(dict(name=name,positions=encode(np.rint(points*10000).astype('<i2')),normals=encode(np.rint(norm[used]*127).astype('i1')),vertexColors=encode(np.rint(colors).astype('u1')),indices=encode(local.astype('<u4' if wide else '<u2')),indexBytes=4 if wide else 2,gloss=.62 if name=='Eyeballs' else .31))
out=pathlib.Path('assets/models/rectro.mesh')
out.write_bytes(gzip.compress(json.dumps(dict(meshes=mesh_list,orbitHeight=.10),separators=(',',':')).encode(),mtime=0))