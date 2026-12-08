"""Build Nora's surface details in Blender from the original, unmodified Tripo GLB.

blender -b --python nora_details.py -- input.glb assets/models/amina.js editable.blend
"""
import base64
import json
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

source, web_path, blend_path = map(Path, sys.argv[-3:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
head = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH')
bpy.ops.object.select_all(action='DESELECT')
head.select_set(True)
bpy.context.view_layer.objects.active = head
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
surface = None
rng = random.Random(8903)
verts, colors, faces = [], [], []

def anchor(x, row):
    hit, normal, _, _ = surface.ray_cast(((x - 320) / 1000, -1, .96 - row / 1000), (0, 1, 0), 2)
    if hit is None:
        raise ValueError('Missing facial surface')
    return hit, normal

def filament(samples, width, rgb):
    first = len(verts)
    centers = []
    for x, row, lift in samples:
        hit, normal = anchor(x, row)
        centers.append((hit + normal * lift, normal))
    for k, (center, normal) in enumerate(centers):
        u = k / (len(centers)-1)
        tangent = centers[min(k+1,len(centers)-1)][0] - centers[max(0,k-1)][0]
        side = tangent.cross(normal).normalized()
        radius = width * (.55 + .45 * min(1,u*7)) * max(.06,(1-u)**.56)
        for offset in (side,normal,-side,-normal):
            verts.append(tuple(center + offset * radius))
            colors.append(rgb)
        if k:
            for j in range(4):
                a = first + 4*(k-1) + j
                b = first + 4*(k-1) + (j+1)%4
                faces.extend(((a,b,a+4),(b,b+4,a+4)))

# Measurements in the frontal orthographic view of this particular mesh.
brows = [[(292,300),(268,289),(242,281),(218,276),(198,275),(183,284),(166,308)],
         [(366,302),(387,294),(411,285),(434,278),(448,282),(463,293),(477,311)]]
lids = [[(280,356),(268,347),(254,339),(236,335),(220,334),(203,339),(187,350)],
        [(370,357),(384,347),(400,341),(417,338),(436,339),(451,344),(466,352)]]

def lid_relief(x, y, z):
    """Round the upper lid roll and define the fold immediately above it."""
    column, row = 320+1000*x, 960-1000*z
    result = np.zeros_like(x)
    for guide in lids:
        xs, ys = np.asarray(sorted(guide)).T
        edge = np.interp(column,xs,ys)
        fraction = np.clip((column-xs[0])/(xs[-1]-xs[0]),0,1)
        fade = np.sin(np.pi*fraction)**1.4
        d = row-edge
        roll = .00095*np.exp(-((d+2.7)/2.8)**2)
        fold = .0008*np.exp(-((d+8.8)/2.4)**2)
        result += fade*(roll-fold)*(y<-.04)
    return result

coords = np.empty(len(head.data.vertices)*3,dtype='f')
head.data.vertices.foreach_get('co',coords)
coords=coords.reshape(-1,3)
coords[:,1]-=lid_relief(*coords.T)
head.data.vertices.foreach_set('co',coords.ravel())
head.data.update()
bpy.context.view_layer.update()
surface = BVHTree.FromObject(head,bpy.context.evaluated_depsgraph_get())

def trace(points, t):
    ix = min(len(points)-2, int(t*(len(points)-1)))
    a,b = np.array(points[ix]),np.array(points[ix+1])
    return a+(b-a)*(t*(len(points)-1)-ix)

for brow, lid in zip(brows,lids):
    outward = np.sign(brow[-1][0]-brow[0][0])
    for i in range(260):
        t = (i+rng.random())/260
        x,y = trace(brow,t)
        breadth = 1.6 + 4.7*np.sin(np.pi*t)**.7
        start = y + rng.uniform(-.6,.95)*breadth
        length = rng.uniform(3.4,8.5)*(1-.42*t)
        rise = rng.uniform(3,8)*(1-t)-3*t
        tone = rng.uniform(.72,1.30)
        rgb = tuple(int(v*tone) for v in (68,45,36))
        filament([(x+outward*length*u,start-rise*u-1.6*np.sin(np.pi*u),
                   .00045+.00034*np.sin(np.pi*u)) for u in np.linspace(0,1,6)],
                 rng.uniform(.00017,.00039),rgb)
    for i in range(58):
        t = .04+.92*(i+rng.random())/58
        x,y = trace(lid,t)
        length = rng.uniform(1.7,4.0)*(.65+.6*t)
        filament([(x+outward*length*(.25+t)*u,y-length*u*u,
                   .0005+.0024*u) for u in np.linspace(0,1,6)],
                 rng.uniform(.00014,.00029),(48,32,28))

mesh = bpy.data.meshes.new('Brow fibres and upper lash margins')
mesh.from_pydata(verts,[],faces)
mesh.update()
obj = bpy.data.objects.new('Nora | brows and lashes',mesh)
bpy.context.collection.objects.link(obj)
attribute = mesh.color_attributes.new(name='Melanin',type='BYTE_COLOR',domain='POINT')
rgba = np.column_stack((np.asarray(colors)/255,np.ones(len(colors)))).astype('f')
attribute.data.foreach_set('color_srgb',rgba.ravel())
mat=bpy.data.materials.new('Brow and lash pigment')
mat.use_nodes=True
color=mat.node_tree.nodes.new('ShaderNodeVertexColor')
color.layer_name=attribute.name
mat.node_tree.links.new(color.outputs['Color'],mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
obj.data.materials.append(mat)
for p in mesh.polygons: p.use_smooth=True
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

def pack(values, dtype):
    return base64.b64encode(np.asarray(values,dtype=dtype).tobytes()).decode()

# The base bust was packed around its bounding-box midpoint in Y-up coordinates.
points=np.asarray(verts)[:,[0,2,1]]
points[:,2]*=-1
points=(points-np.array([-.00000277,.463866085,.000007065]))*2.0000411
norm=np.array([v.normal[:] for v in mesh.vertices])[:,[0,2,1]]
norm[:,2]*=-1
part=dict(name='Brows and lashes',positions=pack(np.rint(points*10000),'<i2'),
          normals=pack(np.rint(norm*127),'i1'),indices=pack(faces,'<u2'),
          indexBytes=2,vertexColors=pack(colors,'u1'),gloss=.18)
prefix,payload=web_path.read_text(encoding='utf-8').split('amina=',1)
model=json.loads(payload.strip().rstrip(';'))
if not model.get('noraLidRelief'):
    base=model['meshes'][0]
    original=np.frombuffer(base64.b64decode(base['positions']),dtype='<i2').reshape(-1,3)
    local=original.astype('f')/10000/2.0000411+[-.00000277,.463866085,.000007065]
    x,z,depth=local.T
    relief=lid_relief(x,-depth,z)
    updated=original.copy()
    updated[:,2]+=np.rint(relief*20000.411).astype('<i2')
    base['positions']=pack(updated,'<i2')
    # Transform the original smooth normals by the inverse transpose of the relief.
    normals=np.frombuffer(base64.b64decode(base['normals']),dtype='i1').reshape(-1,3).astype('f')/127
    for axis,delta in enumerate([(0.0002,0),(0,0.0002)]):
        dx,dz=delta
        slope=(lid_relief(x+dx,-depth,z+dz)-lid_relief(x-dx,-depth,z-dz))/.0004
        normals[:,axis]-=slope*normals[:,2]
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),.001)
    base['normals']=pack(np.rint(normals*127),'i1')
    model['noraLidRelief']=True
model['meshes']=[p for p in model['meshes'] if p['name']!=part['name']]+[part]
web_path.write_text(prefix+'amina='+json.dumps(model,separators=(',',':'))+';\n',encoding='utf-8')
print('BROW_AND_LASH_TRIANGLES',len(faces))
