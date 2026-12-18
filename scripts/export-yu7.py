"""Export the prepared YU7, its convex collision proxy and showroom flow strips."""
from pathlib import Path
import bpy, bmesh, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PROJECT = str(Path(__file__).resolve().parents[1])
game = bpy.data.collections["YU7_GAME_READY"]
if bpy.data.objects['carParent'].get('yu7_surface_revision', 0) < 2:
    raise RuntimeError('Run scripts/yu7-materials.py on the prepared asset before exporting.')
bpy.context.scene.frame_set(1)
bpy.context.view_layer.update()

def select_collection(collection):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in collection.objects:
        ob.hide_set(False)
        ob.select_set(True)

def generated_collection(name):
    """Replace only this pipeline's generated helpers when exporting again."""
    collection = bpy.data.collections.get(name)
    if collection:
        for ob in list(collection.objects):
            data = ob.data
            bpy.data.objects.remove(ob, do_unlink=True)
            if isinstance(data, bpy.types.Mesh) and data.users == 0:
                bpy.data.meshes.remove(data)
        collection.hide_viewport = False
        collection.hide_render = False
        return collection
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    return collection

# A low-vertex convex body proxy; side mirrors stay visual, matching the SU7 setup.
collision = generated_collection("YU7_COLLISION")
hull_points = []
for z, rear, front, width, bevel in [
    (0.07, -1.05, 1.35, 0.455, 0.14),
    (0.43, -1.02, 1.30, 0.480, 0.16),
    (0.60, -0.85, 0.77, 0.395, 0.10),
    (0.762, -0.50, 0.22, 0.307, 0.07),
]:
    hull_points.extend([(rear+bevel,-width,z),(front-bevel,-width,z),
                        (front,-width+bevel,z),(front,width-bevel,z),
                        (front-bevel,width,z),(rear+bevel,width,z),
                        (rear,width-bevel,z),(rear,-width+bevel,z)])
bm = bmesh.new()
for point in hull_points:
    bm.verts.new(point)
bmesh.ops.convex_hull(bm, input=list(bm.verts))
bmesh.ops.triangulate(bm, faces=list(bm.faces))
mesh = bpy.data.meshes.new("YU7_collision_mesh")
bm.to_mesh(mesh)
bm.free()
hull = bpy.data.objects.new("YU7_collision",mesh)
collision.objects.link(hull)
hull.display_type = "WIRE"
hull.hide_render = True

# Sample the prepared surface so flow lines follow the YU7 instead of reusing SU7 lines.
vertices = []
polygons = []
for ob in game.objects:
    if ob.type != "MESH":
        continue
    offset = len(vertices)
    vertices.extend([ob.matrix_world @ v.co for v in ob.data.vertices])
    polygons.extend([tuple(offset+i for i in p.vertices) for p in ob.data.polygons])
bvh = BVHTree.FromPolygons(vertices,polygons)
flow = generated_collection("YU7_SHOWROOM_FLOW")
flowmat = bpy.data.materials.get("YU7_Flow") or bpy.data.materials.new("YU7_Flow")
flowmat.diffuse_color = (0.1,0.7,0.8,1)
def strip(name, top, lateral):
    points = []
    for i in range(72):
        x = 1.28 - 2.25*i/71
        origin = Vector((x,lateral,2)) if top else Vector((x,2*lateral,0.43))
        direction = Vector((0,0,-1)) if top else Vector((0,-lateral,0))
        hit, normal, index, distance = bvh.ray_cast(origin,direction,4)
        if hit is not None:
            points.append(hit+normal*0.004)
    if len(points)<3:
        return
    verts = []
    across = Vector((0,0.0025,0)) if top else Vector((0,0,0.0025))
    for p in points:
        verts.extend([p-across,p+across])
    faces = [(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(points)-1)]
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(flowmat)
    uv = data.uv_layers.new(name="UVMap")
    for polygon in data.polygons:
        for loop in polygon.loop_indices:
            vi=data.loops[loop].vertex_index
            uv.data[loop].uv=(vi//2/(len(points)-1),vi%2)
    obj = bpy.data.objects.new(name,data)
    flow.objects.link(obj)
for index,lateral in enumerate([-0.25,-0.10,0.10,0.25]):
    strip("YU7_flow_top_"+str(index),True,lateral)
for side in [-1,1]:
    strip("YU7_flow_side_"+str(side),False,side)

select_collection(game)
bpy.ops.export_scene.gltf(
    filepath=PROJECT+"/public/models/xiaomi-yu7.glb",
    export_format="GLB",use_selection=True,export_yup=True,export_apply=True,
    export_animations=True,export_animation_mode="NLA_TRACKS",export_extras=False,
    export_image_format="JPEG",export_image_quality=85,
    export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6,
)
select_collection(collision)
bpy.ops.export_scene.gltf(
    filepath=PROJECT+"/public/models/xiaomi-yu7-collision.glb",
    export_format="GLB",use_selection=True,export_yup=True,export_animations=False,
    export_materials="NONE",export_normals=False,export_texcoords=False,
)
select_collection(flow)
bpy.ops.export_scene.gltf(
    filepath=PROJECT+"/public/models/xiaomi-yu7-flow.glb",
    export_format="GLB",use_selection=True,export_yup=True,export_animations=False,
)
for ob in collision.objects:
    ob.hide_set(True)
for ob in flow.objects:
    ob.hide_set(True)
flow.hide_render = True
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = bpy.data.objects["carParent"]
bpy.ops.wm.save_as_mainfile(filepath=PROJECT+"/assets-source/yu7/xiaomi-yu7-game-ready.blend")
print(json.dumps({"exported":["xiaomi-yu7.glb","xiaomi-yu7-collision.glb","xiaomi-yu7-flow.glb"],"collision_vertices":len(mesh.vertices),"collision_triangles":len(mesh.polygons),"flow_strips":len(flow.objects)}))
