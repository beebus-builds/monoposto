# Builds the low-poly F1 car for Monoposto Racing and exports public/assets/f1-car.glb
#
# Run (background, no UI needed):
#   & 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b --python scripts\blender\build-f1-car.py
#
# Conventions:
#   - Blender Z-up, car nose toward -Y (Blender front view convention).
#     The glTF exporter maps this to +Z forward in three.js, matching the
#     game's heading convention (nose at +Z, rotation.y = heading).
#   - Units: metres. Real F1 proportions, slightly hero-ised:
#     length ~5.7 m, wheelbase 3.65 m, width ~2.06 m, wheel radius 0.37 m.
#   - Origin: centre of the wheelbase, on the ground (z = 0).
#   - Materials are named for runtime lookup in game.js:
#       Body   -> white base, tinted per player color at runtime
#       Dark   -> wings, suspension, cockpit, diffuser
#       Tire   -> wheel rubber
#       Hub    -> wheel hub discs
#       Helmet -> driver helmet
#   - Wheel objects are named Wheel_FL/FR/RL/RR with their origin at the wheel
#     centre and the axle baked along local X, so game.js can spin them with
#     rotation.x.
#
# Rebuild any time with the command above; the .blend is saved next to this
# script for manual tweaking.

import bpy
import bmesh
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_GLB = os.path.join(ROOT, 'public', 'assets', 'f1-car.glb')
OUT_BLEND = os.path.join(HERE, 'f1-car.blend')

# ------------------------------------------------------------
# Fresh empty scene
# ------------------------------------------------------------
bpy.ops.wm.read_homefile(use_empty=True)

# ------------------------------------------------------------
# Materials (values are linear; Body stays white for runtime tinting)
# ------------------------------------------------------------
def mat(name, rgb, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m

MAT_BODY = mat('Body',   (1.00, 1.00, 1.00), rough=0.38)
MAT_DARK = mat('Dark',   (0.030, 0.030, 0.036), rough=0.62)
MAT_TIRE = mat('Tire',   (0.016, 0.016, 0.020), rough=0.90)
MAT_HUB  = mat('Hub',    (0.550, 0.560, 0.600), rough=0.35, metal=0.40)
MAT_HELM = mat('Helmet', (0.920, 0.920, 0.940), rough=0.25)

# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------
def frustum(name, y0, y1, hw0, hw1, z0b, z0t, z1b, z1t, material, x=0.0):
    """Tapered hexahedron along Y. Ring at y0: half-width hw0, z from z0b..z0t.
    Ring at y1: half-width hw1, z from z1b..z1t. x offsets the centre line."""
    verts = [
        (x - hw0, y0, z0b), (x + hw0, y0, z0b), (x + hw0, y0, z0t), (x - hw0, y0, z0t),
        (x - hw1, y1, z1b), (x + hw1, y1, z1b), (x + hw1, y1, z1t), (x - hw1, y1, z1t),
    ]
    faces = [
        (0, 1, 2, 3), (7, 6, 5, 4),
        (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0),
    ]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material)
    bpy.context.collection.objects.link(ob)
    return ob


def box(name, cx, cy, cz, sx, sy, sz, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sy, sz)
    ob.data.materials.append(material)
    return ob


def wheel(name, cx, cy, r, w):
    """Tyre cylinder (axis along X) + outboard hub disc, joined into one object."""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=r, depth=w,
        location=(cx, cy, r), rotation=(0, math.pi / 2, 0),
    )
    tire = bpy.context.active_object
    tire.name = name
    tire.data.materials.append(MAT_TIRE)

    outboard = 1 if cx > 0 else -1
    hx = cx + outboard * (w / 2 + 0.012)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=r * 0.55, depth=0.024,
        location=(hx, cy, r), rotation=(0, math.pi / 2, 0),
    )
    hub = bpy.context.active_object
    hub.name = name + '_Hub'
    hub.data.materials.append(MAT_HUB)

    bpy.ops.object.select_all(action='DESELECT')
    tire.select_set(True)
    hub.select_set(True)
    bpy.context.view_layer.objects.active = tire
    bpy.ops.object.join()
    return tire

# ------------------------------------------------------------
# Car geometry (nose toward -Y, ground at z=0, axles at y = -/+1.825)
# ------------------------------------------------------------
AXLE_F, AXLE_R = -1.825, 1.825

# Floor plank
frustum('Floor', -1.95, 2.05, 0.46, 0.42, 0.09, 0.15, 0.13, 0.17, MAT_DARK)

# Nose cone
frustum('Nose', -2.85, -1.30, 0.055, 0.27, 0.20, 0.33, 0.16, 0.50, MAT_BODY)

# Monocoque tub (raised cockpit rim at the rear)
frustum('Tub', -1.30, 0.55, 0.27, 0.36, 0.16, 0.50, 0.13, 0.68, MAT_BODY)

# Cockpit opening (dark insert on top of the tub)
box('Cockpit', 0, 0.05, 0.70, 0.42, 0.85, 0.06, MAT_DARK)

# Engine cover + shark fin + airbox
frustum('EngineCover', 0.55, 2.15, 0.36, 0.09, 0.13, 0.60, 0.22, 0.40, MAT_BODY)
frustum('SharkFin', 0.75, 1.95, 0.018, 0.018, 0.42, 0.72, 0.36, 0.52, MAT_BODY)
frustum('Airbox', 0.42, 0.72, 0.10, 0.07, 0.56, 0.80, 0.52, 0.70, MAT_BODY)
box('AirboxIntake', 0, 0.415, 0.68, 0.14, 0.03, 0.14, MAT_DARK)

# Sidepods + radiators inlets
for side, sx in (('L', -1), ('R', 1)):
    frustum(f'Sidepod_{side}', -0.40, 1.10, 0.155, 0.20, 0.15, 0.48, 0.13, 0.40, MAT_BODY, x=sx * 0.50)
    box(f'SidepodInlet_{side}', sx * 0.50, -0.42, 0.33, 0.26, 0.06, 0.22, MAT_DARK)
    box(f'Mirror_{side}', sx * 0.42, -0.28, 0.66, 0.10, 0.05, 0.07, MAT_DARK)

# Halo (flat hoop over the cockpit) + front strut
bpy.ops.mesh.primitive_torus_add(
    major_radius=0.30, minor_radius=0.032,
    major_segments=16, minor_segments=6,
    location=(0, -0.05, 0.90),
)
halo = bpy.context.active_object
halo.name = 'Halo'
halo.data.materials.append(MAT_DARK)
frustum('HaloStrut', -0.62, -0.32, 0.035, 0.030, 0.62, 0.70, 0.83, 0.90, MAT_DARK)

# Driver helmet + visor
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.145, location=(0, 0.02, 0.80))
helmet = bpy.context.active_object
helmet.name = 'Helmet'
helmet.data.materials.append(MAT_HELM)
box('Visor', 0, -0.10, 0.81, 0.19, 0.06, 0.07, MAT_DARK)

# Suspension arms (simple boxes hub-to-chassis)
for side, sx in (('L', -1), ('R', 1)):
    box(f'Suspension_F{side}', sx * 0.52, AXLE_F, 0.33, 0.32, 0.09, 0.11, MAT_DARK)
    box(f'Suspension_R{side}', sx * 0.54, AXLE_R, 0.33, 0.34, 0.09, 0.11, MAT_DARK)

# Rear wing: main plane (Body color so players are identifiable from behind),
# flap, endplates, centre pylons, diffuser
box('RearWing', 0, 2.60, 0.90, 1.50, 0.34, 0.05, MAT_BODY)
box('RearWingFlap', 0, 2.38, 0.80, 1.46, 0.16, 0.04, MAT_DARK)
for side, sx in (('L', -1), ('R', 1)):
    box(f'RearWingEndplate_{side}', sx * 0.765, 2.55, 0.85, 0.035, 0.55, 0.30, MAT_DARK)
frustum('RearWingPylon', 1.95, 2.45, 0.030, 0.030, 0.40, 0.50, 0.83, 0.90, MAT_DARK)
box('Diffuser', 0, 2.20, 0.20, 0.70, 0.50, 0.16, MAT_DARK)

# Front wing: main plane, flaps (upper flap in Body color), endplates, nose pylons
box('FrontWing', 0, -2.72, 0.115, 1.76, 0.34, 0.045, MAT_DARK)
box('FrontWingFlap', 0, -2.56, 0.185, 1.70, 0.18, 0.04, MAT_DARK)
box('FrontWingFlap2', 0, -2.44, 0.24, 1.60, 0.12, 0.035, MAT_BODY)
for side, sx in (('L', -1), ('R', 1)):
    box(f'FrontWingEndplate_{side}', sx * 0.895, -2.66, 0.17, 0.03, 0.46, 0.26, MAT_DARK)
    box(f'FrontWingPylon_{side}', sx * 0.09, -2.62, 0.155, 0.045, 0.22, 0.10, MAT_DARK)

# Wheels (named Wheel_* and origin at wheel centre for game.js spin)
wheel('Wheel_FL', -0.80, AXLE_F, 0.37, 0.32)
wheel('Wheel_FR', 0.80, AXLE_F, 0.37, 0.32)
wheel('Wheel_RL', -0.82, AXLE_R, 0.37, 0.42)
wheel('Wheel_RR', 0.82, AXLE_R, 0.37, 0.42)

# ------------------------------------------------------------
# Bake transforms (keep origins), then export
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

# ------------------------------------------------------------
# Stats
# ------------------------------------------------------------
tris = 0
quads = 0
mins = [1e9, 1e9, 1e9]
maxs = [-1e9, -1e9, -1e9]
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    for p in ob.data.polygons:
        quads += 1
        tris += len(p.vertices) - 2
    for c in ob.bound_box:
        w = ob.matrix_world @ __import__('mathutils').Vector(c)
        for i in range(3):
            mins[i] = min(mins[i], w[i])
            maxs[i] = max(maxs[i], w[i])

print(f'PARTS: {sum(1 for o in bpy.context.scene.objects if o.type == "MESH")}')
print(f'FACES: {quads}  TRIS: {tris}')
print('BOUNDS min: ' + ', '.join(f'{v:.3f}' for v in mins))
print('BOUNDS max: ' + ', '.join(f'{v:.3f}' for v in maxs))
print(f'WROTE: {OUT_GLB}')
