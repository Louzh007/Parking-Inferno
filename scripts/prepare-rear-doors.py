"""Add rear-door hinges/clips to all three cars; preserve source GLBs as backups.
Run: Blender --factory-startup -b --python scripts/prepare-rear-doors.py
YU7 splits existing connected components, retaining repaired surfaces and Ultra tires.
SU7 variants append only glTF nodes/animation buffers; compressed geometry is untouched.
"""
import bpy, json, math, struct, shutil
from pathlib import Path
from collections import Counter
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / 'artifacts/rear-doors'
SOURCE = PROJECT / 'assets-source/rear-doors'
OUTPUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
(OUTPUT / 'backups').mkdir(exist_ok=True)
REPORT = {}

def backup(name):
    source = PROJECT / 'public/models' / name
    dest = OUTPUT / 'backups' / name
    if not dest.exists(): shutil.copy2(source, dest)
    return dest

def hinge(door, position):
    world = door.matrix_world.copy()
    parent = door.parent
    pivot = bpy.data.objects.new(door.name + '_hinge', None)
    door.users_collection[0].objects.link(pivot)
    pivot.parent = parent
    pivot.matrix_world = Matrix.Translation(Vector(position))
    bpy.context.view_layer.update()
    door.parent = pivot
    door.matrix_world = world
    pivot.rotation_mode = 'XYZ'
    pivot.rotation_euler = (0, 0, 0)
    pivot.keyframe_insert(data_path='rotation_euler', frame=1)
    pivot.rotation_euler.z = math.radians(-62 if door.name.startswith('zuo') else 62)
    pivot.keyframe_insert(data_path='rotation_euler', frame=31)
    action = pivot.animation_data.action
    action.name = door.name + '动作'
    track = pivot.animation_data.nla_tracks.new()
    track.name = action.name
    track.strips.new(action.name, 1, action)
    pivot.animation_data.action = None
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    return pivot

def prepare_yu7():
    backup('xiaomi-yu7.glb')
    bpy.ops.wm.open_mainfile(filepath=str(PROJECT / 'assets-source/yu7/xiaomi-yu7-ultra-tires.blend'))
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    body = bpy.data.objects['YU7_body']
    mesh = body.data
    originals = [o for o in bpy.data.collections['YU7_SOURCE_ORIGINAL'].objects if o.type == 'MESH']
    roles = json.loads(bpy.data.objects['carParent']['part_roles'])
    originals = [o for o in originals if roles[o.name] == 'body']
    scale = bpy.data.objects['carParent']['source_scale']
    # The retained source collection is X-long/Y-up. Register it against the
    # unchanged rear-window mesh (2956 faces), avoiding moved source tire bounds.
    parents = list(range(len(mesh.vertices)))
    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    for edge in mesh.edges:
        a, b = map(root, edge.vertices)
        parents[b] = a
    components = {}
    for vertex in mesh.vertices:
        components.setdefault(root(vertex.index), []).append(vertex.index)
    face_counts = Counter(root(f.vertices[0]) for f in mesh.polygons)
    glass_source = next(o for o in originals if o.name.startswith('Yu7:carGlass_back_2_Side_1_car'))
    glass_component = next(ids for c, ids in components.items() if face_counts[c] == 2956 and (body.matrix_world @ mesh.vertices[ids[0]].co).y > 0)
    source_min_y = min((glass_source.matrix_world @ v.co).y for v in glass_source.data.vertices)
    dest_min_z = min((body.matrix_world @ mesh.vertices[i].co).z for i in glass_component)
    transform = Matrix(((-scale, 0, 0, .15), (0, 0, scale, 0), (0, scale, 0, dest_min_z - source_min_y * scale), (0, 0, 0, 1)))
    tree = KDTree(sum(len(o.data.vertices) for o in originals))
    for i, obj in enumerate(originals):
        for v in obj.data.vertices: tree.insert(transform @ obj.matrix_world @ v.co, i)
    tree.balance()
    rear_sources = {'carPaint_9', 'carPaint_13', 'carWindowTrim_3', 'carWindowTrim_3_1_',
                    'carPlastic_BrilliantBlack_1_6', 'carPlastic_BrilliantBlack_1_6_3_',
                    'carGlass_back_2_Side_1', 'carGlass_back_2_Side_1_1_',
                    'carInternal_DoorBack', 'carInternal_DoorBack_1_'}
    groups = {'zuohoumen': set(), 'youhoumen': set()}
    assignment = Counter()
    for comp, ids in components.items():
        samples = ids[::max(1, len(ids) // 41)][:61]
        matches = [tree.find(body.matrix_world @ mesh.vertices[i].co) for i in samples]
        source_id, votes = Counter(match[1] for match in matches).most_common(1)[0]
        name = originals[source_id].name.replace('Yu7:', '').split('_car')[0]
        if name not in rear_sources: continue
        assert votes / len(samples) >= .75, (name, votes, len(samples))
        assert max(match[2] for match in matches) < .02, (name, max(match[2] for match in matches))
        center_y = sum((body.matrix_world @ mesh.vertices[i].co).y for i in samples) / len(samples)
        side = 'zuohoumen' if center_y > 0 else 'youhoumen'
        groups[side].update(ids)
        assignment[name] += face_counts[comp]
    assert assignment['carPaint_9'] == 4940 and assignment['carPaint_13'] == 4942
    assert assignment['carGlass_back_2_Side_1'] == 2956 and assignment['carGlass_back_2_Side_1_1_'] == 3164
    # Mark vertices before separating: the second operation changes vertex indices.
    for name, ids in groups.items():
        group = body.vertex_groups.new(name=name)
        group.add(list(ids), 1, 'REPLACE')
    before = len(mesh.polygons)
    for name in groups:
        bpy.ops.object.select_all(action='DESELECT')
        body.hide_set(False); body.select_set(True)
        bpy.context.view_layer.objects.active = body
        group = body.vertex_groups[name]
        for vertex in body.data.vertices:
            vertex.select = any(g.group == group.index and g.weight > .5 for g in vertex.groups)
        known = set(bpy.data.objects)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.separate(type='SELECTED')
        bpy.ops.object.mode_set(mode='OBJECT')
        door = next(o for o in bpy.data.objects if o not in known)
        door.name = name
        door.data.name = name + '_mesh'
        hinge(door, (.012, .444 if name.startswith('zuo') else -.444, .36))
    assert before == sum(len(bpy.data.objects[n].data.polygons) for n in ['YU7_body', 'zuohoumen', 'youhoumen'])
    game = bpy.data.collections['YU7_GAME_READY']
    bpy.context.scene.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in game.objects:
        obj.hide_set(False); obj.select_set(True)
    bpy.context.view_layer.objects.active = bpy.data.objects['carParent']
    bpy.data.objects['carParent']['rear_door_revision'] = 1
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / 'xiaomi-yu7-four-doors.blend'), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / 'xiaomi-yu7.glb'), export_format='GLB',
        use_selection=True, export_yup=True, export_apply=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_extras=False, export_image_format='JPEG', export_image_quality=85,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
    REPORT['xiaomi-yu7.glb'] = {'body_faces_before': before, 'rear_sources': dict(assignment),
        'doors': {n: len(bpy.data.objects[n].data.polygons) for n in groups}}

def prepare_su7(filename, pivot_x, pivot_y, pivot_z):
    original = backup(filename)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(original))
    bpy.context.scene.frame_set(1)
    # Capture parent transforms before adding the Blender hinges.
    info = {}
    for name in ['zuohoumen', 'youhoumen']:
        door = bpy.data.objects[name]
        position = Vector((pivot_x, pivot_y if name.startswith('zuo') else -pivot_y, pivot_z))
        local = door.parent.matrix_world.inverted() @ position
        info[name] = (local.x, local.z, -local.y)  # glTF Y-up
        hinge(door, position)
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / (Path(filename).stem + '-four-doors.blend')), compress=True)
    raw = original.read_bytes()
    json_size = struct.unpack_from('<I', raw, 12)[0]
    data = json.loads(raw[20:20 + json_size])
    bin_offset = 20 + json_size
    bin_size = struct.unpack_from('<I', raw, bin_offset)[0]
    binary = bytearray(raw[bin_offset + 8:bin_offset + 8 + bin_size])
    original_binary = bytes(binary)
    def accessor(values, kind, count, low=None, high=None):
        while len(binary) % 4: binary.append(0)
        packed = struct.pack('<' + 'f' * len(values), *values)
        view_id = len(data['bufferViews'])
        data['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(packed)})
        binary.extend(packed)
        acc = {'bufferView': view_id, 'componentType': 5126, 'count': count, 'type': kind}
        if low is not None: acc.update(min=low, max=high)
        data['accessors'].append(acc)
        return len(data['accessors']) - 1
    times = [i / 30 for i in range(31)]
    time_accessor = accessor(times, 'SCALAR', 31, [0], [1])
    for name, local in info.items():
        idx = next(i for i, n in enumerate(data['nodes']) if n.get('name') == name)
        parent = next(n for n in data['nodes'] if idx in n.get('children', []))
        node = data['nodes'][idx]
        assert 'matrix' not in node
        translation = node.get('translation', [0, 0, 0])
        node['translation'] = [translation[i] - local[i] for i in range(3)]
        hinge_id = len(data['nodes'])
        data['nodes'].append({'name': name + '_hinge', 'translation': list(local), 'children': [idx]})
        parent['children'] = [hinge_id if n == idx else n for n in parent['children']]
        rotation = []
        sign = -1 if name.startswith('zuo') else 1
        for t in times:
            angle = sign * math.radians(62) * t*t*(3-2*t)
            rotation.extend([0, math.sin(angle / 2), 0, math.cos(angle / 2)])
        rot_accessor = accessor(rotation, 'VEC4', 31)
        data.setdefault('animations', []).append({'name': name + '动作',
            'samplers': [{'input': time_accessor, 'output': rot_accessor, 'interpolation': 'LINEAR'}],
            'channels': [{'sampler': 0, 'target': {'node': hinge_id, 'path': 'rotation'}}]})
    assert bytes(binary[:len(original_binary)]) == original_binary
    data['buffers'][0]['byteLength'] = len(binary)
    encoded = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    encoded += b' ' * (-len(encoded) % 4)
    binary += b'\0' * (-len(binary) % 4)
    result = struct.pack('<III', 0x46546C67, 2, 12+8+len(encoded)+8+len(binary))
    result += struct.pack('<II', len(encoded), 0x4E4F534A)+encoded
    result += struct.pack('<II', len(binary), 0x004E4942)+binary
    (OUTPUT / filename).write_bytes(result)
    REPORT[filename] = {'geometry_and_textures_binary_unchanged': True, 'hinges_local': info}

prepare_yu7()
prepare_su7('xiaomi su7-action3.glb', .045, .44, .36)
prepare_su7('su7U2.glb', .04, .463, .38)
(OUTPUT / 'preparation.json').write_text(json.dumps(REPORT, ensure_ascii=False, indent=2))
print('REAR_DOORS_COMPLETE', json.dumps(REPORT, ensure_ascii=False))
