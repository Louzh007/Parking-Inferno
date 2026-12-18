"""Run from repo root with Blender 5.2: blender -b -P scripts/trailer/studio.py.
Optional environment variables HERO_DIR, HERO_SHOTS=012, HERO_SCALE=100,
HERO_SAMPLES=16, HERO_FRAMES=0,23,47 (frame indices local to each shot).
"""

import math
import os
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(os.environ.get("HERO_DIR", "/tmp/pi40/hero"))
out.mkdir(parents=True, exist_ok=True)
files = ["xiaomi su7-action3", "xiaomi-yu7", "su7U2"]


def track(o, p):
    o.rotation_euler = (Vector(p) - o.location).to_track_quat("-Z", "Y").to_euler()


def light(pos, pow, col, w, h, to=(0, 0, 0.28), shadow=False):
    bpy.ops.object.light_add(type="AREA", location=pos)
    l = bpy.context.object
    l.data.shape = "RECTANGLE"
    l.data.size = w
    l.data.size_y = h
    l.data.color = col
    l.data.energy = pow * 0.42
    l.data.use_shadow = shadow
    track(l, to)
    return l


def shader(m, col, metal, rough, coat=0, emit=None):
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    s = t.nodes.new("ShaderNodeBsdfPrincipled")
    s.inputs["Base Color"].default_value = (*col, 1)
    s.inputs["Roughness"].default_value = rough
    s.inputs["Metallic"].default_value = metal
    s.inputs["Coat Weight"].default_value = coat
    s.inputs["Coat Roughness"].default_value = 0.09
    if emit:
        s.inputs["Emission Color"].default_value = (*emit, 1)
        s.inputs["Emission Strength"].default_value = 3
    t.links.new(s.outputs[0], t.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    return s


def render(i):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(
        filepath=str(Path("public/models") / (files[i] + ".glb")), import_pack_images=False
    )
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = int(os.getenv("HERO_SAMPLES", "16"))
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 840
    scene.render.resolution_percentage = int(os.getenv("HERO_SCALE", "100"))
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 98
    scene.render.fps = 24
    scene.world = bpy.data.worlds.new("Stage")
    scene.world.color = (0.002, 0.005, 0.01)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.008, 0.016, 1)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    paint = [(0.012, 0.165, 0.10), (0.009, 0.085, 0.32), (0.75, 0.016, 0.009)][i]
    for m in bpy.data.materials:
        n = m.name
        if n == "Car_body":
            shader(m, paint, 0.62, 0.205, 0.68)
        elif n == "dadeng":
            led = shader(m, (0.3, 0.5, 0.61), 0.4, 0.12, 0, (0.63, 0.86, 1))
        elif n.startswith(("Car_window", "toumingboli", "顶部玻璃")):
            shader(m, (0.011, 0.021, 0.029), 0.69, 0.105, 0.7)
        elif n == "Car_backlight":
            shader(m, (0.6, 0, 0), 0.4, 0.2, 0.5, (0.75, 0.002, 0))
        elif "aliper" in n:
            shader(m, (0.94, 0.23, 0.01), 0.32, 0.33, 0.4)
        elif "rim" in n.lower():
            shader(
                m, ((0.42, 0.45, 0.49) if n.endswith("1") else (0.07, 0.08, 0.09)), 0.9, 0.22, 0.35
            )
        elif n in ["glass_clear", "YU7_Light_Glass"]:
            shader(m, (0.04, 0.08, 0.11), 0.2, 0.1, 0.2).inputs["Alpha"].default_value = 0.12
    bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, 0.004))
    floor = bpy.context.object
    m = bpy.data.materials.new("Slate")
    floor.data.materials.append(m)
    shader(m, (0.023, 0.029, 0.039), 0.31, 0.43)
    # Ground the car with a soft, rounded contact shadow.
    tree = m.node_tree

    def node(kind, op=None):
        a = tree.nodes.new(kind)
        if op:
            a.operation = op
        return a

    def connect(x, y):
        tree.links.new(x, y)

    geom = node("ShaderNodeNewGeometry")
    coords = geom.outputs["Position"]
    for op, value in [("SUBTRACT", (0.14, 0, 0)), ("MULTIPLY", (0.79, 1.66, 1))]:
        a = node("ShaderNodeVectorMath", op)
        connect(coords, a.inputs[0])
        a.inputs[1].default_value = value
        coords = a.outputs[0]
    a = node("ShaderNodeVectorMath", "MULTIPLY")
    connect(coords, a.inputs[0])
    connect(coords, a.inputs[1])
    b = node("ShaderNodeVectorMath", "LENGTH")
    connect(a.outputs[0], b.inputs[0])
    c = node("ShaderNodeMapRange")
    c.interpolation_type = "SMOOTHERSTEP"
    connect(b.outputs["Value"], c.inputs[0])
    c.inputs[1].default_value = 0.58
    c.inputs[2].default_value = 1.9
    mix = node("ShaderNodeMixShader")
    connect(c.outputs[0], mix.inputs[0])
    connect(node("ShaderNodeEmission").outputs[0], mix.inputs[1])
    mix.inputs[1].links[0].from_node.inputs["Color"].default_value = (0.0006, 0.0009, 0.002, 1)
    connect(tree.nodes.get("Principled BSDF").outputs[0], mix.inputs[2])
    connect(mix.outputs[0], tree.nodes.get("Material Output").inputs[0])
    cold = (0.44, 0.76, 1)
    hot = (1, 0.84, 0.74)
    # Long softboxes cast distinct streaks on the lacquer.
    sweep = light((1.5, -2.2, 1.6), 84, cold, 4.1, 0.19)
    light((-1, 1.75, 1.3), 175, cold, 4.4, 0.155)
    light((-0.6, -0.15, 2.6), 34, (1, 1, 1), 3.8, 0.8, shadow=True)
    light((2.9, 0.8, 0.56), 32, hot, 1.55, 0.07)
    light((-2.2, -0.45, 0.75), 42, hot, 2, 0.15)
    light((1.65, -1.4, 0.75), 17, (0.85, 0.93, 1), 0.05, 1.35)
    light((-2.3, 1.6, 1.45), 164, (0.31, 0.54, 1), 4, 0.48, (-2.1, 1.6, 0))
    if i == 2:
        light((1.1, -1.8, 0.56), 14, (1, 0.33, 0.22), 3, 0.18)
        light((-2.5, 2.1, 1.55), 324, (0.18, 0.45, 1), 4, 0.48, (-2.6, 2.1, 0))
    bpy.ops.object.camera_add()
    cam = bpy.context.object
    scene.camera = cam
    cam.data.clip_start = 0.02
    for f in map(int, os.getenv("HERO_FRAMES", ",".join(map(str, range(48)))).split(",")):
        t = f / 47
        sweep.location.x = 2 - t * 3
        track(sweep, (0, 0, 0.24))
        led.inputs["Emission Strength"].default_value = (
            6 if i else 0.15 + 10 * min(1, max(0, (t - 0.20) * 13))
        )
        if i == 0:
            cam.location = (1.78 + 0.23 * t, -0.41 - 0.66 * t, 0.51 - 0.21 * t)
            aim = (1.24 - 0.08 * t, -0.31 + 0.1 * t, 0.36 - 0.015 * t)
            cam.data.lens = 55
        elif i == 1:
            cam.location = (0.43 + t * 1.44, -1.29 - t * 0.78, 0.14 + t * 0.23)
            aim = (0.86 - 0.29 * t, -0.40, 0.224 + 0.087 * t)
            cam.data.lens = 48
        else:
            a = 0.86 - 0.42 * t
            r = 3.55 + 0.92 * t
            cam.location = (0.16 + r * math.cos(a), -r * math.sin(a), 0.85 - 0.56 * t)
            aim = (0.35, 0, 0.352)
            cam.data.lens = 43 + 10 * t
        track(cam, aim)
        scene.render.filepath = str(out / f"{48 * i + f:04}.jpg")
        bpy.ops.render.render(write_still=True)


for shot in os.getenv("HERO_SHOTS", "012"):
    render(int(shot))
