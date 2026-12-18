"""Blender 5.2: blender -b --factory-startup -P scripts/export-coast-whale.py -- /path/to/blue-whale-textured"""
from pathlib import Path
import sys
import bpy

folder = Path(sys.argv[sys.argv.index("--") + 1])
out = Path(__file__).resolve().parents[1] / "public/models/coast/blue-whale.glb"
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(next(folder.rglob("WhaleAnim03.fbx"))))
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 2, 100
scene.frame_set(2)
bpy.data.actions[0].name = "Swimming"
bpy.data.objects.remove(bpy.data.objects["pSphere2"], do_unlink=True)

# A uniform wet sheen is sufficient at this distance. Keep the painted skin,
# belly grooves and blue mottling, with no external texture dependencies.
skin = bpy.data.materials.new("Blue whale")
skin.use_nodes = True
skin.use_backface_culling = True
nodes = skin.node_tree.nodes
surface = nodes.get('Principled BSDF')
surface.inputs['Roughness'].default_value = .32
texture = nodes.new("ShaderNodeTexImage")
texture.image = bpy.data.images.load(str(folder / "textures/WhaleLow_lambert1_BaseColor.png"))
texture.image.scale(1024, 1024)
skin.node_tree.links.new(texture.outputs["Color"], surface.inputs["Base Color"])
for obj in scene.objects:
    if obj.type == "MESH":
        obj.data.materials.clear()
        obj.data.materials.append(skin)
        for face in obj.data.polygons:
            face.use_smooth = True

bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB",
    export_image_format="JPEG", export_jpeg_quality=89, export_animation_mode="ACTIVE_ACTIONS",
    export_frame_range=True, export_frame_step=2, export_force_sampling=True,
    export_anim_slide_to_zero=True, export_skins=True, export_optimize_animation_size=True)
