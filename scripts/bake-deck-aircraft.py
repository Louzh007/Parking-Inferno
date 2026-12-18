"""Blender -b -t 4 -P scripts/bake-deck-aircraft.py -- LowPoly1.glb output.glb

Bake two static props from the supplied collection. Scene coordinates are local
to the 1.52-scale scenery group. No Blender dependency in the game.
"""
import bpy
import bmesh
import json
import math
import struct
import sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

src, dest = map(Path, sys.argv[sys.argv.index('--')+1:])
blob = src.read_bytes()
json_size = struct.unpack_from('<I', blob, 12)[0]
source = json.loads(blob[20:20+json_size])
raw = memoryview(blob)[28+json_size:]
if len(source['meshes']) != 39:
    raise ValueError('Expected the 39-mesh LowPoly1.glb collection')

def read(idx, fmt):
    a = source['accessors'][idx]
    view = source['bufferViews'][a['bufferView']]
    pos = view.get('byteOffset',0)+a.get('byteOffset',0)
    return struct.iter_unpack('<'+fmt,raw[pos:pos+a['count']*struct.calcsize('<'+fmt)])

def simplify(index, limit, center, floor, scale):
    prim = source['meshes'][index]['primitives'][0]
    vertices = [(-y*scale,(floor-z)*scale,(x-center)*scale)
                for x,y,z in read(prim['attributes']['POSITION'],'fff')]
    fmt = {5123:'H',5125:'I'}[source['accessors'][prim['indices']]['componentType']]
    ids = [i for i, in read(prim['indices'],fmt)]
    mesh = bpy.data.meshes.new('shell')
    mesh.from_pydata(vertices,[],list(zip(*[iter(ids)]*3)))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00045)
    bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.00004)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('temporary',mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new('reduce','DECIMATE')
    mod.ratio = min(1.,limit / len(mesh.polygons))
    mod.use_collapse_triangulate = True
    reduced = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    bm = bmesh.new()
    bm.from_mesh(reduced)
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    bm.normal_update()
    split = [e for e in bm.edges if e.calc_face_angle(0.)>.67]
    bmesh.ops.split_edges(bm,edges=split)
    bm.normal_update()
    bm.verts.index_update()
    verts = [(v.co.copy(),v.normal.copy()) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts,faces

gltf = dict(asset={'version':'2.0','generator':'Parking game deck prop baker'},
            scene=0,scenes=[{'nodes':[0,1]}],nodes=[],meshes=[],accessors=[],bufferViews=[],
            materials=[{'name':'Deck grey','pbrMetallicRoughness':{'metallicFactor':.21,'roughnessFactor':.52},
                        'doubleSided':True}])
binary = bytearray()
def accessor(values,fmt,kind,component,normalized=False):
    while len(binary)%4: binary.append(0)
    size=len(binary)
    for v in values: binary.extend(struct.pack('<'+fmt,*v))
    a=dict(bufferView=len(gltf['bufferViews']),componentType=component,type=kind,count=len(values))
    if fmt=='fff' and not normalized:
        a.update(min=list(map(min,zip(*values))),max=list(map(max,zip(*values))))
    if normalized: a['normalized']=True
    gltf['bufferViews'].append(dict(buffer=0,byteOffset=size,byteLength=len(binary)-size))
    gltf['accessors'].append(a)
    return len(gltf['accessors'])-1

rays = []
for j in range(48):
    h = (j+.5)/24-1
    r = math.sqrt(1-h*h)
    rays.append(Vector((r*math.sin(2.4*j),h,r*math.cos(2.4*j))))

def build(name,parts,length,span):
    center = sum(span)*.5
    scale = length/(span[1]-span[0])
    prim = source['meshes'][parts[2]]['primitives'][0]
    floor = source['accessors'][prim['attributes']['POSITION']]['max'][2]
    verts,faces,kinds = [],[],[]
    for kind,(idx,limit) in enumerate(zip(parts,[3180,280,895])):
        v,f=simplify(idx,limit,center,floor,scale)
        faces.extend([tuple(i+len(verts) for i in face) for face in f])
        verts.extend(v)
        kinds.extend([kind]*len(v))
    tree=BVHTree.FromPolygons([p for p,n in verts],faces,all_triangles=True)
    colors=[]
    for (p,n),kind in zip(verts,kinds):
        x,y,z=p
        # Vertex occlusion, plus a darker underside and rubber at ground level.
        occ=0.
        for ray in rays:
            w=n.dot(ray)
            if w>0:
                distance=tree.ray_cast(p+n*.003,ray,.56)[3]
                if distance is not None: occ+=w*(1-distance/.56)
        shade=max(.36,1.-occ/14)*(.88+.12*n.y)*min(1.,.67+.46*y)
        tint=(.51,.57,.62) if name=='Slate' else (.63,.65,.64)
        if kind==1: tint=(.032,.071,.112)
        elif kind==2: tint=(.019,.022,.025) if y<.24 else (.42,.45,.46)
        elif z>length*.399: tint=(.29,.32,.36)
        elif z<-length*.423 and abs(x)<.72: tint=(.12,.14,.16)
        elif abs(x)>1.77: tint=(.24,.285,.32)
        colors.append(tuple(round(255*k*shade) for k in tint)+(255,))
    positions=[tuple(p) for p,n in verts]
    normals=[tuple(n.normalized()) if n.length>.01 else (0.,1.,0.) for p,n in verts]
    attr={'POSITION':accessor(positions,'fff','VEC3',5126),
          'NORMAL':accessor(normals,'fff','VEC3',5126),
          'COLOR_0':accessor(colors,'BBBB','VEC4',5121,True)}
    index=accessor([(i,) for f in faces for i in f],'H','SCALAR',5123)
    gltf['nodes'].append({'mesh':len(gltf['meshes']),'name':name})
    gltf['meshes'].append({'name':name,'primitives':[dict(attributes=attr,indices=index,material=0)]})
    print(name,len(faces),'triangles',len(positions),'vertices')
    for sign in (-1,1):
        near=[p for (p,n),k in zip(verts,kinds) if k==2 and p.y<.07 and p.z*sign>0 and p.x>=0]
        if near: print('contact',tuple(round(sum(a)/len(a),3) for a in zip(*near)))

build('Slate',(19,20,24),5.58,(-65.79,117.07))
build('Pearl',(26,27,31),5.72,(-54.53,135.42))
while len(binary)%4: binary.append(0)
gltf['buffers']=[{'byteLength':len(binary)}]
meta=json.dumps(gltf,separators=(',',':')).encode()
meta+=b' '*(-len(meta)%4)
dest.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(binary),len(meta),b'JSON')+
                 meta+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
