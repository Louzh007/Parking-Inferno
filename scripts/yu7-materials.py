"""Run after prepare-yu7.py, before export-yu7.py; safe to repeat on the prepared asset."""
import bpy

# Read from the project's existing GLBs, in linear color space.
# SU7 Ultra: Car_window. SU7: brakeCaliper.
GLASS_COLOR = (0.007499032188206911, 0.007499032188206911, 0.007499032188206911, 0.5137255191802979)
GLASS_METALLIC = 0.6299999952316284
CALIPER_COLOR = (0.6000000238418579, 0.3077350854873657, 0.006211827974766493, 1)
CALIPER_METALLIC = 0.6090908646583557
CALIPER_ROUGHNESS = 0.1900452971458435


def apply_surface_material(mat):
    """Touch only the prepared asset, preserving the original source materials."""
    glass = mat.name in ('Car_window', 'YU7_D_Glass')
    vent = mat.name == 'YU7_dark_Gray_Map'
    caliper = mat.name in ('YU7_Caliper_C1', 'YU7_Caliper_C2')
    if not (glass or vent or caliper):
        return False
    tree = mat.node_tree
    bsdf = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED')

    def constant(name, value):
        socket = bsdf.inputs[name]
        for link in list(socket.links):
            tree.links.remove(link)
        socket.default_value = value

    constant('Emission Color', (0, 0, 0, 1))
    constant('Emission Strength', 0)
    constant('Transmission Weight', 0)
    constant('Coat Weight', 0)
    constant('IOR', 1.5)
    constant('Specular IOR Level', 0.5)
    constant('Specular Tint', (1, 1, 1, 1))
    if glass:
        color = GLASS_COLOR
        constant('Base Color', (*color[:3], 1))
        constant('Alpha', color[3])
        constant('Metallic', GLASS_METALLIC)
        constant('Roughness', 0)
        constant('Specular Tint', (2, 2, 2, 1))
        mat.surface_render_method = 'DITHERED'
        mat.use_transparency_overlap = False
        mat.use_backface_culling = False
    else:
        # The original textures provide AO/detail, but their white pixels need a pigment.
        if vent:
            color, metallic, roughness = (0.012, 0.015, 0.018, 1), 0.15, 0.38
        elif mat.name == 'YU7_Caliper_C2':
            color, metallic, roughness = CALIPER_COLOR, CALIPER_METALLIC, CALIPER_ROUGHNESS
        else:
            # Fasteners and the rear caliper's secondary metal parts stay graphite.
            color, metallic, roughness = (0.028, 0.032, 0.038, 1), 0.7, 0.27
        constant('Alpha', 1)
        constant('Metallic', metallic)
        constant('Roughness', roughness)
        texture = next((node for node in tree.nodes if node.type == 'TEX_IMAGE' and node.image), None)
        constant('Base Color', color)
        if texture:
            tint = tree.nodes.get('YU7_Surface_Tint')
            if tint is not None and tint.type != 'MIX':
                tree.nodes.remove(tint)
                tint = None
            if tint is None:
                # Blender's glTF exporter preserves this modern Mix node's color factor.
                # Legacy ShaderNodeMixRGB loses the constant tint during export.
                tint = tree.nodes.new('ShaderNodeMix')
                tint.name = 'YU7_Surface_Tint'
            tint.data_type = 'RGBA'
            tint.blend_type = 'MULTIPLY'
            tint.inputs[0].default_value = 1
            tint.inputs[7].default_value = color
            tree.links.new(texture.outputs['Color'], tint.inputs[6])
            tree.links.new(tint.outputs[2], bsdf.inputs['Base Color'])
        mat.use_backface_culling = False
    mat.diffuse_color = (*color[:3], color[3] if glass else 1)
    return True


game = bpy.data.collections['YU7_GAME_READY']
changed = []
for material in {m for ob in game.objects if ob.type == 'MESH' for m in ob.data.materials if m}:
    if apply_surface_material(material):
        changed.append(material.name)
bpy.data.objects['carParent']['yu7_surface_revision'] = 2
print('Updated YU7 materials:', sorted(changed))
