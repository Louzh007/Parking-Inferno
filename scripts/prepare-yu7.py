"""Prepare the imported Xiaomi YU7 for the project's +X-forward, Y-up GLB contract.
Run in Blender with the source imported. Original meshes remain in a hidden collection.
"""
from pathlib import Path
import bpy, bmesh, math, json
from mathutils import Matrix, Vector

PROJECT = str(Path(__file__).resolve().parents[1])
BLEND_PATH = PROJECT + "/assets-source/yu7/xiaomi-yu7-game-ready.blend"
SOURCE_FILE = bpy.data.filepath
TARGET_LENGTH = 2.4
CENTER_X = 0.15
GROUND_Y = 0.003

if bpy.data.collections.get("YU7_GAME_READY"):
    raise RuntimeError("YU7_GAME_READY already exists; reopen the original source before rebuilding.")
sources = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.parent and o.parent.name == "group1"]
if len(sources) < 100:
    raise RuntimeError("Expected the imported YU7 meshes under group1.")
bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
source_collection = bpy.data.collections.new("YU7_SOURCE_ORIGINAL")
bpy.context.scene.collection.children.link(source_collection)
for o in sources:
    for c in list(o.users_collection):
        c.objects.unlink(o)
    source_collection.objects.link(o)
source_collection.hide_render = True

game = bpy.data.collections.new("YU7_GAME_READY")
bpy.context.scene.collection.children.link(game)
points = [o.matrix_world @ Vector(c) for o in sources for c in o.bound_box]
source_min = Vector([min(p[i] for p in points) for i in range(3)])
source_max = Vector([max(p[i] for p in points) for i in range(3)])
source_mid = (source_min + source_max) / 2
scale = TARGET_LENGTH / (source_max.y - source_min.y)
# Source front is -Y. Rotate around Blender +Z, then export Z-up -> glTF Y-up.
transform = (Matrix.Translation(Vector((CENTER_X, 0, GROUND_Y)))
             @ Matrix.Scale(scale, 4) @ Matrix.Rotation(math.pi / 2, 4, "Z")
             @ Matrix.Translation(Vector((-source_mid.x, -source_mid.y, -source_min.z))))

def game_point(p):
    return transform @ Vector(p)

def empty(name, point, parent=None):
    ob = bpy.data.objects.new(name, None)
    game.objects.link(ob)
    ob.empty_display_type = "PLAIN_AXES"
    ob.empty_display_size = 0.07
    if parent:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = Matrix.Translation(Vector(point))
    return ob

root = empty("carParent", (0, 0, 0))
root["vehicle_id"] = "xiaomi-yu7"
root["source_file"] = SOURCE_FILE
root["source_triangle_count"] = sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in sources)
root["front_axis"] = "+X"
root["source_scale"] = scale
body = empty("carbodyParent", (CENTER_X, 0, 0.14), root)
center = empty("car_center_point", (CENTER_X, 0, 0.40), root)
empty("cheyuandian", (0, 0, 0), root)
empty("xiangjimubiao", (CENTER_X, 0, 0.40), root)
bpy.context.view_layer.update()

wheel_pivots = {}
wheel_groups = {}
caliper_groups = {}
wheel_centers_source = {}
for tire in [o for o in sources if "carTyre" in o.name]:
    corners = [tire.matrix_world @ Vector(c) for c in tire.bound_box]
    low = Vector([min(c[i] for c in corners) for i in range(3)])
    high = Vector([max(c[i] for c in corners) for i in range(3)])
    midpoint = (low + high)/2
    tag = ("zuo" if midpoint.x > 0 else "you") + ("qianlun" if midpoint.y < 0 else "houlun")
    point = game_point(midpoint)
    wheel_centers_source[tag] = list(midpoint)
    if midpoint.y < 0:
        pivot = empty(tag + "Parent", point, root)
        bpy.context.view_layer.update()
    else:
        pivot = root
    wheel_pivots[tag] = pivot
    wheel_groups[tag] = []
    caliper_groups[tag] = []

door_groups = {"zuoqianmen": [], "youqianmen": []}
door_pivots = {}
for side, x in [("zuoqianmen", 0.815), ("youqianmen", -0.815)]:
    door_pivots[side] = empty(side + "_hinge", game_point((x, -0.735, 0.75)), body)
bpy.context.view_layer.update()
body_parts = []
source_to_role = {}

def attach_preserving_world(ob, parent):
    world = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = world

def short_name(ob):
    return ob.name.replace("Yu7:", "").split("_car")[0]

def front_door_side(name, low, high):
    # Front door skins, glass, door cards, window trims, lower trims and mirrors.
    dedicated = (
        name in ("carPaint_4", "carPaint_4_1_", "carWindowTrim_1", "carWindowTrim_1_1_",
                 "carPlastic_BrilliantBlack_1_6_1_", "carPlastic_BrilliantBlack_1_6_2_")
        or name.startswith("carGlass_front_2_Side_2")
        or name.startswith("carInternal_DoorFront")
        or name.startswith("carMirror")
        or name.startswith("carRearviewMirror")
        or name in ("carPlastic_BrilliantBlack_3_2", "carPlastic_BrilliantBlack_3_3")
    )
    if dedicated and (low.x > 0.1 or high.x < -0.1):
        return "zuoqianmen" if (low.x+high.x)>0 else "youqianmen"
    return None

for source in sources:
    name = short_name(source)
    ob = bpy.data.objects.new("YU7_" + name, source.data.copy())
    game.objects.link(ob)
    ob.data.transform(source.matrix_world)
    ob.data.update()
    # Source coordinates in the copied mesh let us split paired brake parts reliably.
    rotating = name.startswith(("carWheel", "carTyre", "carBrakeDisc"))
    fixed_brake = name.startswith("carCaliper")
    if rotating or fixed_brake:
        # Separate by wheel quadrant, preserving source UVs and per-face material slots.
        bm_source = bmesh.new()
        bm_source.from_mesh(ob.data)
        for tag in wheel_groups:
            bm = bm_source.copy()
            left = tag.startswith("zuo")
            front = "qian" in tag
            delete_faces = []
            for face in bm.faces:
                pos = face.calc_center_median()
                if (pos.x > 0) != left or (pos.y < 0) != front:
                    delete_faces.append(face)
            bmesh.ops.delete(bm, geom=delete_faces, context="FACES")
            loose = [v for v in bm.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm, geom=loose, context="VERTS")
            if len(bm.faces):
                mesh = bpy.data.meshes.new("YU7_" + tag + "_" + name)
                for mat in source.data.materials:
                    mesh.materials.append(mat)
                bm.to_mesh(mesh)
                part = bpy.data.objects.new(mesh.name, mesh)
                game.objects.link(part)
                part.data.transform(transform)
                part.data.update()
                (caliper_groups[tag] if fixed_brake else wheel_groups[tag]).append(part)
            bm.free()
        bm_source.free()
        bpy.data.objects.remove(ob, do_unlink=True)
        source_to_role[source.name] = "wheel_quadrants" if rotating else "brake_calipers"
        continue
    verts = [v.co for v in ob.data.vertices]
    low = Vector([min(v[i] for v in verts) for i in range(3)])
    high = Vector([max(v[i] for v in verts) for i in range(3)])
    side = front_door_side(name, low, high)
    ob.data.transform(transform)
    ob.data.update()
    if side:
        door_groups[side].append(ob)
        source_to_role[source.name] = side
    else:
        body_parts.append(ob)
        source_to_role[source.name] = "body"

# Duplicated, simpler PBR materials for the game export.
materials = {}
image_copies = {}
def material_copy(original):
    if original.name in materials:
        return materials[original.name]
    mat = original.copy()
    mat.name = "YU7_" + original.name.replace("Yu7:", "")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            src = node.image
            if src.name not in image_copies:
                copy = src.copy()
                copy.name = "YU7_" + src.name
                limit = 512 if "Internal" in src.name else 1024
                if max(copy.size) > limit:
                    factor = limit/max(copy.size)
                    copy.scale(max(1,round(copy.size[0]*factor)), max(1,round(copy.size[1]*factor)))
                copy.pack()
                image_copies[src.name] = copy
            node.image = image_copies[src.name]
    def constant(input_name, value):
        socket = bsdf.inputs[input_name]
        for link in list(socket.links):
            mat.node_tree.links.remove(link)
        socket.default_value = value
    bsdf.inputs["Roughness"].default_value = 0.42
    if original.name == "CarPaint":
        mat.name = "Car_body"
        constant("Base Color", (0.24, 0.34, 0.27, 1))
        constant("Metallic", 0.72)
        constant("Roughness", 0.26)
        bsdf.inputs["Coat Weight"].default_value = 0.4
        bsdf.inputs["Coat Roughness"].default_value = 0.2
    elif original.name in ("Windows", "D_Glass", "Light_Glass"):
        mat.name = "Car_window" if original.name == "Windows" else "YU7_" + original.name
        constant("Base Color", (0.028,0.037,0.041,1) if original.name != "Light_Glass" else (0.7,0.76,0.8,1))
        constant("Alpha", 0.66 if original.name=="Windows" else (0.82 if original.name=="D_Glass" else 0.14))
        constant("Metallic", 0.16)
        constant("Roughness", 0.12)
        mat.surface_render_method = "DITHERED"
        mat.use_transparency_overlap = False
    elif original.name == "tyre_3":
        constant("Base Color", (0.013,0.016,0.018,1))
        constant("Roughness", 0.78)
        constant("Metallic", 0)
    elif original.name in ("ALUM", "RIM_C2", "Yu7:RIM_C1", "Mirrors", "DISK"):
        constant("Metallic", 0.9)
        constant("Roughness", 0.22 if original.name!="Mirrors" else 0.06)
        if original.name in ("ALUM","RIM_C2"):
            constant("Base Color", (0.45,0.48,0.51,1))
        elif original.name=="Yu7:RIM_C1":
            constant("Base Color", (0.027,0.03,0.034,1))
    elif original.name in ("Black_Mat","Blaack_Paint","Plastic_SH","Metal_Mat","Yu7:lambert272"):
        constant("Base Color", (0.012,0.015,0.018,1))
        constant("Roughness", 0.23 if original.name in ("Plastic_SH","Blaack_Paint") else 0.57)
    elif original.name.startswith(("INT_", "Int_")):
        constant("Roughness", 0.7)
        constant("Metallic", 0)
    mat.diffuse_color = bsdf.inputs["Base Color"].default_value
    materials[original.name] = mat
    return mat

for ob in list(game.objects):
    if ob.type != "MESH":
        continue
    for index, mat in enumerate(list(ob.data.materials)):
        if mat:
            ob.data.materials[index] = material_copy(mat)
    # Keep body silhouettes and wheel rims; simplify mostly hidden cabin details.
    tri_count = sum(len(p.vertices)-2 for p in ob.data.polygons)
    ratio = 1.0
    if "Internal" in ob.name and tri_count > 2000:
        ratio = 0.35
    elif "WheelRim" in ob.name:
        ratio = 0.8
    elif tri_count > 8000:
        ratio = 0.72
    if ratio < 1:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        mod = ob.modifiers.new("YU7_Game_Optimize", "DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

# Dedicated light materials hook into the game's acceleration / brake feedback.
def lamp_material(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color,1)
    bsdf.inputs["Metallic"].default_value = 0.2
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Emission Color"].default_value = (*color,1)
    bsdf.inputs["Emission Strength"].default_value = 0
    return mat
headlamp = lamp_material("dadeng", (0.85,0.92,1))
backlamp = lamp_material("Car_backlight", (0.65,0.01,0.005))
for ob in body_parts:
    if ob.name == "YU7_carLight_bulb_1":
        ob.data.materials.clear()
        ob.data.materials.append(headlamp)
    elif ob.name in ("YU7_carLight_bulb_2", "YU7_carLight_backbulb"):
        ob.data.materials.clear()
        ob.data.materials.append(backlamp)

def join_parts(parts, name, point, parent):
    if not parts:
        raise RuntimeError("No parts for " + name)
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name + "_mesh"
    # Bake the joined mesh into world space, then set its true rotation pivot.
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = Matrix.Identity(4)
    ob.data.transform(Matrix.Translation(-Vector(point)))
    ob.location = Vector(point)
    bpy.context.view_layer.update()
    attach_preserving_world(ob, parent)
    return ob

join_parts(body_parts, "YU7_body", (CENTER_X,0,0.14), body)
for tag, parts in wheel_groups.items():
    point = game_point(wheel_centers_source[tag])
    join_parts(parts, tag, point, wheel_pivots[tag])
    if caliper_groups[tag]:
        join_parts(caliper_groups[tag], tag + "kaqian", point, wheel_pivots[tag])
for side, parts in door_groups.items():
    pivot = door_pivots[side]
    bpy.context.view_layer.update()
    door = join_parts(parts, side, pivot.matrix_world.translation, pivot)
    # NLA track names become the existing showroom's exact animation clip names.
    pivot.rotation_mode = "XYZ"
    pivot.rotation_euler = (0,0,0)
    pivot.keyframe_insert(data_path="rotation_euler", frame=1)
    pivot.rotation_euler.z = math.radians(-62 if side=="zuoqianmen" else 62)
    pivot.keyframe_insert(data_path="rotation_euler", frame=31)
    action = pivot.animation_data.action
    action.name = side + "动作"
    track = pivot.animation_data.nla_tracks.new()
    track.name = action.name
    strip = track.strips.new(action.name, 1, action)
    pivot.animation_data.action = None

source_collection.hide_viewport = True
bpy.context.scene.frame_set(1)
bpy.context.view_layer.update()
root["wheel_radius"] = scale * 0.362548
root["wheelbase"] = scale * (wheel_centers_source["zuohoulun"][1] - wheel_centers_source["zuoqianlun"][1])
root["part_roles"] = json.dumps(source_to_role, ensure_ascii=False)
# Select the prepared asset and frame it in the current viewport.
bpy.ops.object.select_all(action="DESELECT")
for ob in game.objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = root
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        region = next(r for r in area.regions if r.type == "WINDOW")
        with bpy.context.temp_override(area=area, region=region):
            bpy.ops.view3d.view_selected(use_all_regions=False)
bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
output_meshes = [o for o in game.objects if o.type=="MESH"]
print(json.dumps({"blend":BLEND_PATH,"source_meshes":len(sources),"source_triangles":root["source_triangle_count"],"output_meshes":len(output_meshes),"output_triangles":sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in output_meshes),"scale":scale,"wheel_radius":root["wheel_radius"],"wheelbase":root["wheelbase"],"wheel_centers":{tag:list(game_point(p)) for tag,p in wheel_centers_source.items()}},ensure_ascii=False))
