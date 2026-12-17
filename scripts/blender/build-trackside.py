# Builds trackside furniture for Monoposto Racing and exports public/assets/trackside.glb
#
# Run (background, no UI needed):
#   & 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b --python scripts\blender\build-trackside.py
#
# Conventions (same as build-f1-car.py):
#   - Blender Z-up, props face -Y in Blender => +Z forward in three.js after glTF export.
#     game.js orients instances with rotation.y = atan2(tangent.x, tangent.z), so prop
#     local +Z must run ALONG the track direction and local X across it.
#   - Units: metres, ground at z = 0, origin at each prop's centre.
#   - Three named roots so game.js can pick templates apart:
#       Gantry   - start/finish gantry, posts at x = +/-8 (ROAD_HALF 7 + 1)
#       Armco    - 5 m guardrail segment
#       TireWall - 5 m two-row tire barrier segment
#   - Materials are named for runtime lookup (game.js clones geometry+material per build).

import bpy
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_GLB = os.path.join(ROOT, 'public', 'assets', 'trackside.glb')
OUT_BLEND = os.path.join(HERE, 'trackside.blend')

bpy.ops.wm.read_homefile(use_empty=True)

# ------------------------------------------------------------
# Materials
# ------------------------------------------------------------
def mat(name, rgb, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m

M_STEEL = mat('GantrySteel', (0.62, 0.65, 0.68), rough=0.5, metal=0.3)
M_DARK  = mat('GantryDark',  (0.05, 0.06, 0.07), rough=0.6)
M_LAMP  = mat('GantryLights', (0.28, 0.02, 0.02), rough=0.35)
M_PANEL = mat('ArmcoPanel', (0.55, 0.57, 0.60), rough=0.45, metal=0.5)
M_POST  = mat('ArmcoPost',  (0.20, 0.21, 0.23), rough=0.6, metal=0.3)
M_TIRE  = mat('TireBlack', (0.03, 0.03, 0.035), rough=0.9)
M_WHT   = mat('TireWhite', (0.75, 0.75, 0.74), rough=0.7)

# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------
def box(name, cx, cy, cz, sx, sy, sz, material, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz), rotation=(0, 0, rot_z))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sy, sz)
    ob.data.materials.append(material)
    return ob


def parent_to(name, children, root):
    """Create an empty named `root` and parent children under it."""
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    for ob in children:
        ob.parent = empty
    return empty

# ------------------------------------------------------------
# Gantry: posts at x=+/-8, beam across at y=8, start-light panel centre
# (Blender: beam spans X, depth along Y; export flips Y->Z for us)
# ------------------------------------------------------------
gantry_parts = []
for sx in (-8.0, 8.0):
    gantry_parts.append(box('GantryPost', sx, 0, 4.25, 0.55, 0.55, 8.5, M_STEEL))
    gantry_parts.append(box('GantryBase', sx, 0, 0.15, 1.1, 1.1, 0.3, M_DARK))
gantry_parts.append(box('GantryBeam', 0, 0, 8.0, 17.4, 0.7, 1.3, M_STEEL))
gantry_parts.append(box('GantryBeamTop', 0, 0, 8.85, 17.4, 0.9, 0.25, M_DARK))
gantry_parts.append(box('LightPanel', 0, 0.45, 7.1, 3.4, 0.25, 1.0, M_DARK))
for i in range(5):
    x = (i - 2) * 0.72
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.26, depth=0.12,
                                        location=(x, 0.62, 7.1), rotation=(math.pi / 2, 0, 0))
    lamp = bpy.context.active_object
    lamp.name = f'LightLamp{i}'
    lamp.data.materials.append(M_LAMP)
    gantry_parts.append(lamp)
gantry = parent_to('Gantry', gantry_parts, None)

# ------------------------------------------------------------
# Armco: 5 m segment, two W-beam rails on two posts (runs along Y in Blender)
# ------------------------------------------------------------
armco_parts = []
for ry in (0.55, 0.90):
    armco_parts.append(box('ArmcoRail', 0, 0, ry, 0.10, 5.0, 0.30, M_PANEL))
for py in (-2.3, 0.0, 2.3):
    armco_parts.append(box('ArmcoPost', 0, py, 0.5, 0.14, 0.14, 1.0, M_POST))
armco = parent_to('Armco', armco_parts, None)

# ------------------------------------------------------------
# TireWall: 5 m segment, columns of stacked tires, white-painted top row
# (tires with vertical axes, like real stacked tire barriers)
# ------------------------------------------------------------
tire_parts = []
col_y = [-1.9, -0.95, 0.0, 0.95, 1.9]
for ci, cy in enumerate(col_y):
    for row in range(4):
        z = 0.15 + row * 0.30
        m = M_WHT if row == 3 else M_TIRE
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.44, depth=0.28,
                                            location=(0, cy, z))
        tire = bpy.context.active_object
        tire.name = f'Tire_{ci}_{row}'
        tire.data.materials.append(m)
        tire_parts.append(tire)
tirewall = parent_to('TireWall', tire_parts, None)

# ------------------------------------------------------------
# Bake transforms, export, save
# ------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    export_apply=True,
    export_cameras=False,
    export_lights=False,
)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

tris = 0
for ob in bpy.context.scene.objects:
    if ob.type == 'MESH':
        for p in ob.data.polygons:
            tris += len(p.vertices) - 2
print(f'PARTS: {sum(1 for o in bpy.context.scene.objects if o.type == "MESH")}')
print(f'TRIS: {tris}')
print(f'WROTE: {OUT_GLB}')
