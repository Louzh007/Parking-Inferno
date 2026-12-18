"""Build seven YU7 wind-tunnel streams using the SU7 layout and YU7 surface envelope.
Run with Blender --factory-startup -b --python scripts/prepare-yu7-flow.py.
Writes a candidate GLB plus editable .blend; never overwrites the four-door source.
"""
import bpy, math, json, shutil
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PROJECT = Path(__file__).resolve().parents[1]
OUT = PROJECT / 'artifacts/yu7-flow'
OUT.mkdir(parents=True, exist_ok=True)
old = PROJECT / 'public/models/xiaomi-yu7-flow.glb'
if not (OUT / 'flow-before.glb').exists(): shutil.copy2(old, OUT / 'flow-before.glb')
bpy.ops.wm.open_mainfile(filepath=str(PROJECT / 'assets-source/rear-doors/xiaomi-yu7-four-doors.blend'))
bpy.context.scene.frame_set(1)
bpy.context.view_layer.update()
existing = bpy.data.collections.get('YU7_SHOWROOM_FLOW')
if existing:
    for obj in list(existing.objects): bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(existing)
flow = bpy.data.collections.new('YU7_SHOWROOM_FLOW')
bpy.context.scene.collection.children.link(flow)
verts, faces = [], []
for obj in bpy.data.collections['YU7_GAME_READY'].objects:
    if obj.type != 'MESH' or 'lun' in obj.name: continue
    offset = len(verts)
    verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    faces.extend(tuple(offset+i for i in p.vertices) for p in obj.data.polygons)
bvh = BVHTree.FromPolygons(verts, faces)
steps, sides, radius = 256, 8, .006
xs = [-3.15 + 6.45*i/steps for i in range(steps+1)]

def envelope(samples, base, clearance, slope):
    values = [max([base] + [height+clearance-slope*abs(x-sx) for sx,height in samples]) for x in xs]
    # A short Gaussian smoothing pass removes ray-sample changes without cutting
    # through the car: a conservative clearance remains after smoothing.
    return [sum(values[max(0,min(steps,i+j))]*math.exp(-j*j/10) for j in range(-6,7)) /
            sum(math.exp(-j*j/10) for j in range(-6,7)) for i in range(steps+1)]

material = bpy.data.materials.new('YU7_Stream_Preview')
material.diffuse_color=(.35,.85,.63,1)
material.use_nodes=True
bsdf=material.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value=(.35,.85,.63,1)
bsdf.inputs['Emission Color'].default_value=(.35,.85,.63,1)
bsdf.inputs['Emission Strength'].default_value=2

def tube(name, points):
    vs, fs = [], []
    for i, point in enumerate(points):
        tangent=(points[min(steps,i+1)]-points[max(0,i-1)]).normalized()
        across=tangent.cross(Vector((0,0,1))).normalized()
        up=tangent.cross(across).normalized()
        for j in range(sides):
            a=2*math.pi*j/sides
            vs.append(point+radius*(across*math.cos(a)+up*math.sin(a)))
    for i in range(steps):
        for j in range(sides):
            nj=(j+1)%sides
            fs.append((i*sides+j,i*sides+nj,(i+1)*sides+nj,(i+1)*sides+j))
    mesh=bpy.data.meshes.new(name+'_mesh');mesh.from_pydata(vs,[],fs);mesh.materials.append(material)
    uv=mesh.uv_layers.new(name='UVMap')
    for face in mesh.polygons:
        face.use_smooth=True
        for li in face.loop_indices:
            vi=mesh.loops[li].vertex_index
            # U=0 at the rear and U=1 ahead of the nose, matching the SU7 shader.
            uv.data[li].uv=(vi//sides/steps,(vi%sides)/sides)
    obj=bpy.data.objects.new(name,mesh);flow.objects.link(obj)
    obj['flow_direction']='U1 front to U0 rear at positive speed'
    obj['source_layout']='SU7: center + two roof pairs + side pair'
    return obj

report=[]
for index,lateral in enumerate([-.29,-.145,0,.145,.29]):
    samples=[]
    for x in xs:
        hit,normal,face,distance=bvh.ray_cast(Vector((x,lateral,2)),Vector((0,0,-1)),3)
        if hit is not None:samples.append((x,hit.z))
    heights=envelope(samples,.31,.105,.50)
    points=[Vector((x,lateral,z)) for x,z in zip(xs,heights)]
    tube('YU7_flow_roof_'+str(index),points)
    clearance=min(heights[min(range(len(xs)),key=lambda i:abs(xs[i]-x))]-z-radius for x,z in samples)
    assert clearance>.075,clearance
    report.append({'name':'roof_'+str(index),'minimum_surface_clearance':clearance})
for sign in [-1,1]:
    samples=[]
    for x in xs:
        hit,normal,face,distance=bvh.ray_cast(Vector((x,2*sign,.44)),Vector((0,-sign,0)),3)
        if hit is not None:samples.append((x,abs(hit.y)))
    widths=envelope(samples,.30,.11,.32)
    points=[Vector((x,sign*y,.44)) for x,y in zip(xs,widths)]
    tube('YU7_flow_side_'+str(sign),points)
    clearance=min(widths[min(range(len(xs)),key=lambda i:abs(xs[i]-x))]-y-radius for x,y in samples)
    assert clearance>.075,clearance
    report.append({'name':'side_'+str(sign),'minimum_surface_clearance':clearance})
bpy.ops.object.select_all(action='DESELECT')
for obj in flow.objects:obj.select_set(True)
bpy.context.view_layer.objects.active=list(flow.objects)[0]
bpy.ops.export_scene.gltf(filepath=str(OUT/'xiaomi-yu7-flow.glb'),export_format='GLB',use_selection=True,
    export_yup=True,export_animations=False,export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6)
# Keep this source's old collision helpers hidden. Prepared four-door source is untouched.
for collection in bpy.data.collections:
    if collection.name in ['YU7_COLLISION','YU7_SOURCE_ORIGINAL']:collection.hide_viewport=True;collection.hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=str(PROJECT/'assets-source/rear-doors/xiaomi-yu7-four-doors-flow.blend'),compress=True)
(OUT/'preparation.json').write_text(json.dumps({'streams':report,'length':6.45,'tube_radius':radius,
    'vertices':7*(steps+1)*sides,'triangles':7*steps*sides*2,'uv_direction':'rear=0, front=1'},indent=2))
print('YU7_FLOW_COMPLETE',json.dumps(report))
