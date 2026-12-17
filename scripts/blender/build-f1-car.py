# Builds the F1 car for Monoposto Racing and exports public/assets/f1-car.glb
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
#   - Materials are named for runtime lookup in carModel.js:
#       Body   -> white base, tinted per player color at runtime (clearcoat)
#       Dark   -> wings, suspension, cockpit, diffuser (semi-gloss carbon)
#       Tire   -> wheel rubber
#       Rim    -> metallic wheel rims + spokes + hubs
#       Helmet -> driver helmet (glossy)
#   - Wheel objects are empty groups named Wheel_FL/FR/RL/RR with their
#     origin at the wheel centre and the axle along local X, so the game can
#     spin them with rotation.x and steer with rotation.y. A child mesh named
#     'BrakeDisc' gets the runtime brake glow.
#
# Look development notes (v2 — "not hand-made anymore" pass):
#   - Bodies are lofted from superellipse cross-section rings, then the key
#     stations are densified with a Catmull-Rom spline so noses/tubs/sidepods
#     read as smooth designed surfaces instead of faceted hulls.
#   - Tyres are lathed with rounded shoulders AND three circumferential tread
#     grooves; rims get an outboard lip, ten spokes, a hub and a hex wheel nut.
#   - Aero detail: multi-element front wing with endplate fences, DRS actuator
#     pod, diffuser strakes, brake ducts to the front wheels, sidepod and
#     engine-cover louvres, radiator outlets, T-cam, halo cameras.
#   - Hard-surface parts carry a small Bevel modifier so edges catch a
#     highlight line like a real panel edge.
#   - Suspension is round tubular wishbones + pushrods, not boxes.
#   - After building, two preview renders are written next to this script
#     (preview-front.png / preview-rear.png) so the model can be eyeballed
#     headlessly; the temp preview objects are removed before export.
#
# Rebuild any time with the command above; the .blend is saved next to this
# script for manual tweaking.

import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_GLB = os.path.join(ROOT, 'public', 'assets', 'f1-car.glb')
OUT_BLEND = os.path.join(HERE, 'f1-car.blend')
PREVIEW = os.environ.get('CAR_PREVIEW', '1') != '0'   # set CAR_PREVIEW=0 to skip renders

# ------------------------------------------------------------
# Fresh empty scene
# ------------------------------------------------------------
bpy.ops.wm.read_homefile(use_empty=True)

# ------------------------------------------------------------
# Materials (values are linear; Body stays white for runtime tinting)
# ------------------------------------------------------------
def mat(name, rgb, rough=0.6, metal=0.0, coat=0.0, emissive=None, emissive_str=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if coat:
        for socket in ('Coat Weight', 'Clearcoat'):
            if socket in bsdf.inputs:
                bsdf.inputs[socket].default_value = coat
                break
    if emissive is not None:
        for socket in ('Emission Color', 'Emission'):
            if socket in bsdf.inputs:
                bsdf.inputs[socket].default_value = (*emissive, 1.0)
                break
        bsdf.inputs['Emission Strength'].default_value = emissive_str
    return m

MAT_BODY = mat('Body',   (1.00, 1.00, 1.00), rough=0.26, coat=0.75)
MAT_DARK = mat('Dark',   (0.030, 0.030, 0.036), rough=0.44, metal=0.30)
MAT_TIRE = mat('Tire',   (0.016, 0.016, 0.020), rough=0.92)
MAT_RIM  = mat('Rim',    (0.52, 0.53, 0.57), rough=0.22, metal=0.95)
MAT_HELM = mat('Helmet', (0.92, 0.92, 0.94), rough=0.10, coat=1.0)
MAT_DISC = mat('Brake',  (0.13, 0.13, 0.14), rough=0.38, metal=0.75)
MAT_RAIN = mat('RainLight', (0.45, 0.02, 0.02), rough=0.30,
               emissive=(1.0, 0.05, 0.02), emissive_str=1.6)
# livery / tyre-markings materials (tutorial-style sidewall bands + flank stripes)
MAT_BAND_Y = mat('BandYellow', (0.95, 0.62, 0.03), rough=0.6)
MAT_BAND_R = mat('BandRed',    (0.78, 0.09, 0.05), rough=0.6)
MAT_BAND_W = mat('BandWhite',  (0.88, 0.88, 0.86), rough=0.7)
MAT_HUB    = mat('HubAccent',  (0.45, 0.78, 0.06), rough=0.35, metal=0.2)

# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------
def link(ob):
    bpy.context.collection.objects.link(ob)
    return ob


def ring_pts(hw, hz, zc, n, segs):
    """Superellipse cross-section in XZ: |x/hw|^n + |(z-zc)/hz|^n = 1."""
    pts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        c, s = math.cos(a), math.sin(a)
        x = hw * math.copysign(abs(c) ** (2.0 / n), c)
        z = zc + hz * math.copysign(abs(s) ** (2.0 / n), s)
        pts.append((x, z))
    return pts


def densify(stations, per=2):
    """Catmull-Rom densify loft stations (y, hw, hz, zc, n) so the body
    surface flows instead of stepping between hand-placed rings."""
    if len(stations) < 3 or per <= 0:
        return [tuple(s) for s in stations]
    pts = [tuple(stations[0])] + [tuple(s) for s in stations] + [tuple(stations[-1])]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for j in range(per):
            t = j / per
            row = []
            for k in range(5):
                v0, v1, v2, v3 = p0[k], p1[k], p2[k], p3[k]
                row.append(0.5 * ((2 * v1) + (-v0 + v2) * t
                                  + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t * t
                                  + (-v0 + 3 * v1 - 3 * v2 + v3) * t * t * t))
            out.append(tuple(row))
    out.append(tuple(stations[-1]))
    # keep y strictly increasing so rings never cross
    for i in range(1, len(out)):
        if out[i][0] <= out[i - 1][0]:
            out[i] = (out[i - 1][0] + 1e-4,) + out[i][1:]
    return out


def loft(name, stations, material, segs=24, smooth=True, dense=0):
    """Loft a closed surface along Y. stations: list of (y, hw, hz, zc, n).
    Side quads are smooth-shaded; the two ngon caps stay flat.
    dense>0 Catmull-Rom-densifies the stations first."""
    if dense:
        stations = densify(stations, dense)
    rings = [ring_pts(hw, hz, zc, n, segs) for (y, hw, hz, zc, n) in stations]
    verts, faces = [], []
    n = segs
    for st, pts in zip(stations, rings):
        y = st[0]
        for (x, z) in pts:
            verts.append((x, y, z))
    nr = len(stations)
    for ri in range(nr - 1):
        a, b = ri * n, (ri + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    faces.append(tuple(range(n - 1, -1, -1)))
    faces.append(tuple(range((nr - 1) * n, nr * n)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    ob.data.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        me.polygons[-1].use_smooth = False
        me.polygons[-2].use_smooth = False
    return ob


def box(name, cx, cy, cz, sx, sy, sz, material, rot=(0, 0, 0), bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz), rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sy, sz)
    ob.data.materials.append(material)
    if bevel:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    return ob


def strut(name, p0, p1, r, material, verts=10):
    """Round tubular member between two points (suspension arms, stays)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length,
                                        location=(p0 + p1) / 2)
    ob = bpy.context.active_object
    ob.name = name
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = d.to_track_quat('Z', 'Y')
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = abs(p.normal.z) < 0.9
    return ob


def strip(name, pts, h, material, t=0.014):
    """Chain of thin boxes following a polyline — livery stripes that hug
    the body flank instead of floating off it."""
    parts = []
    for i in range(len(pts) - 1):
        a = Vector(pts[i])
        b = Vector(pts[i + 1])
        d = b - a
        bpy.ops.mesh.primitive_cube_add(size=1, location=(a + b) / 2)
        ob = bpy.context.active_object
        ob.name = f'{name}_{i}'
        ob.scale = (t, d.length * 0.5 + 0.02, h * 0.5)
        ob.rotation_mode = 'QUATERNION'
        ob.rotation_quaternion = d.to_track_quat('Y', 'Z')
        ob.data.materials.append(material)
        parts.append(ob)
    return parts


def bevel_all(parts, width=0.012):
    for ob in parts:
        if ob.type != 'MESH' or ob.modifiers:
            continue
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = width
        b.segments = 2
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)

# ------------------------------------------------------------
# Car geometry (nose toward -Y, ground at z=0, axles at y = -/+1.825)
# ------------------------------------------------------------
AXLE_F, AXLE_R = -1.825, 1.825

# Floor plank (wide, flat, slightly rounded edges)
loft('Floor', [
    (-1.95, 0.44, 0.035, 0.115, 4.0),
    ( 0.00, 0.47, 0.040, 0.120, 4.0),
    ( 1.20, 0.44, 0.040, 0.120, 4.0),
    ( 2.05, 0.40, 0.035, 0.130, 4.0),
], MAT_DARK, segs=16)
for sx, tag in ((-1, 'L'), (1, 'R')):
    box(f'FloorEdge_{tag}', sx * 0.475, -0.15, 0.16, 0.022, 2.7, 0.09, MAT_DARK, bevel=0.008)

# Nose cone (droops toward the tip, flares into the tub — densified).
# The tip rides HIGH (~0.36 m) so the front wing stack fits underneath it
# without intersecting, exactly like a real F1 nose over the wing.
loft('Nose', [
    (-2.85, 0.050, 0.060, 0.360, 2.2),
    (-2.55, 0.090, 0.095, 0.375, 2.4),
    (-2.15, 0.150, 0.140, 0.370, 2.6),
    (-1.75, 0.210, 0.190, 0.345, 2.8),
    (-1.35, 0.260, 0.250, 0.310, 3.0),
], MAT_BODY, dense=2)

# Crash-structure tip at the very front
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.045, depth=0.14,
                                    location=(0, -2.88, 0.355),
                                    rotation=(math.pi / 2, 0, 0))
tip = bpy.context.active_object
tip.name = 'NoseTip'
tip.data.materials.append(MAT_DARK)
for p in tip.data.polygons:
    p.use_smooth = abs(p.normal.y) < 0.9

# Monocoque tub (raised cockpit rim at the rear — densified)
loft('Tub', [
    (-1.40, 0.260, 0.250, 0.310, 3.0),
    (-1.00, 0.300, 0.300, 0.360, 3.2),
    (-0.45, 0.360, 0.320, 0.380, 3.4),
    ( 0.10, 0.380, 0.340, 0.390, 3.4),
    ( 0.55, 0.340, 0.310, 0.410, 3.2),
    ( 0.80, 0.300, 0.280, 0.430, 3.0),
], MAT_BODY, dense=2)

# Side-impact protection pods on the tub flanks
for sx, tag in ((-1, 'L'), (1, 'R')):
    box(f'SideImpact_{tag}', sx * 0.375, -0.30, 0.40, 0.025, 0.80, 0.14, MAT_BODY, bevel=0.008)

# Cockpit opening (dark insert sitting in the tub top)
box('Cockpit', 0, -0.02, 0.70, 0.44, 0.90, 0.07, MAT_DARK, bevel=0.010)
box('Headrest', 0, 0.42, 0.74, 0.26, 0.22, 0.10, MAT_DARK, bevel=0.010)

# Engine cover + shark fin + airbox (cover densified)
loft('EngineCover', [
    ( 0.75, 0.300, 0.280, 0.430, 3.0),
    ( 1.15, 0.270, 0.260, 0.420, 2.8),
    ( 1.60, 0.180, 0.180, 0.370, 2.6),
    ( 2.00, 0.090, 0.100, 0.300, 2.4),
    ( 2.18, 0.050, 0.060, 0.260, 2.2),
], MAT_BODY, dense=2)
loft('SharkFin', [
    ( 0.95, 0.016, 0.160, 0.620, 6.0),
    ( 1.40, 0.015, 0.140, 0.550, 6.0),
    ( 1.95, 0.013, 0.100, 0.450, 6.0),
], MAT_DARK, segs=10)
loft('Airbox', [
    ( 0.40, 0.100, 0.120, 0.680, 2.2),
    ( 0.55, 0.110, 0.130, 0.680, 2.2),
    ( 0.75, 0.090, 0.110, 0.680, 2.2),
    ( 0.90, 0.060, 0.080, 0.680, 2.2),
], MAT_BODY, segs=14)
bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.085, depth=0.03,
                                    location=(0, 0.40, 0.68), rotation=(math.pi / 2, 0, 0))
intake = bpy.context.active_object
intake.name = 'AirboxIntake'
intake.data.materials.append(MAT_DARK)
for p in intake.data.polygons:
    p.use_smooth = abs(p.normal.y) < 0.9

# Engine-cover louvres (heat extractors)
for sx in (-1, 1):
    for i, (ly, lz, lw) in enumerate(((1.02, 0.655, 0.065), (1.22, 0.615, 0.055), (1.42, 0.565, 0.045))):
        box(f'CoverLouver_{ "L" if sx < 0 else "R"}{i}', sx * (0.15 - i * 0.025), ly, lz,
            lw, 0.10, 0.014, MAT_DARK, rot=(math.radians(-24), 0, 0), bevel=0.004)

# Sidepods + radiator inlets + louvres + outlets (densified)
for sx, tag in ((-1, 'L'), (1, 'R')):
    x = sx * 0.50
    pod = loft(f'Sidepod_{tag}', [
        (-0.50, 0.140, 0.140, 0.300, 3.0),
        (-0.10, 0.170, 0.170, 0.310, 3.2),
        ( 0.40, 0.190, 0.180, 0.300, 3.2),
        ( 0.90, 0.170, 0.150, 0.280, 3.0),
        ( 1.20, 0.120, 0.110, 0.260, 2.8),
    ], MAT_BODY, segs=18, dense=2)
    # loft is centred on x=0; shift the whole pod outward
    pod.location.x = x
    box(f'SidepodInlet_{tag}', x, -0.52, 0.31, 0.24, 0.08, 0.20, MAT_DARK, bevel=0.008)
    # radiator outlet at the pod tail
    box(f'SidepodOutlet_{tag}', x, 1.21, 0.29, 0.15, 0.06, 0.15, MAT_DARK, bevel=0.006)
    # louvre stack on the pod shoulder
    for i, (ly, lz) in enumerate(((0.52, 0.468), (0.72, 0.452), (0.92, 0.432))):
        box(f'PodLouver_{tag}{i}', x + sx * 0.04, ly, lz, 0.13, 0.045, 0.016,
            MAT_DARK, rot=(math.radians(-18), 0, 0), bevel=0.004)
    # mirror on a slim stay
    box(f'Mirror_{tag}', sx * 0.44, -0.26, 0.64, 0.11, 0.06, 0.08, MAT_DARK, bevel=0.008)
    strut(f'MirrorStay_{tag}', (sx * 0.30, -0.20, 0.55), (sx * 0.42, -0.26, 0.62),
          0.011, MAT_DARK, verts=8)
    # bargeboard ahead of the sidepod
    box(f'Bargeboard_{tag}', sx * 0.44, -0.85, 0.24, 0.02, 0.42, 0.20, MAT_DARK,
        rot=(0, 0, sx * math.radians(12)), bevel=0.006)

# Flank livery stripes: thin ribbons hugging tub + sidepod outer surface,
# running nose → pod tail like the tutorial car's side graphic
for sx, tag in ((-1, 'L'), (1, 'R')):
    strip(f'StripeYellow_{tag}', [
        (sx * 0.27, -1.55, 0.40), (sx * 0.32, -1.05, 0.42), (sx * 0.37, -0.55, 0.42),
        (sx * 0.66, -0.10, 0.40), (sx * 0.70, 0.40, 0.38), (sx * 0.67, 0.95, 0.35),
        (sx * 0.63, 1.30, 0.32),
    ], 0.055, MAT_BAND_Y)
    strip(f'StripeRed_{tag}', [
        (sx * 0.265, -1.55, 0.34), (sx * 0.315, -1.05, 0.36), (sx * 0.365, -0.55, 0.36),
        (sx * 0.655, -0.10, 0.34), (sx * 0.695, 0.40, 0.32), (sx * 0.665, 0.95, 0.29),
        (sx * 0.625, 1.30, 0.26),
    ], 0.035, MAT_BAND_R)

# Halo (hoop over the cockpit, squashed front-to-back) + front strut + cameras
bpy.ops.mesh.primitive_torus_add(
    major_radius=0.30, minor_radius=0.032,
    major_segments=24, minor_segments=10,
    location=(0, -0.05, 0.88),
)
halo = bpy.context.active_object
halo.name = 'Halo'
halo.scale = (1.0, 0.85, 1.0)
halo.data.materials.append(MAT_DARK)
for p in halo.data.polygons:
    p.use_smooth = True
strut('HaloStrut', (0, -0.60, 0.60), (0, -0.32, 0.88), 0.034, MAT_DARK)
box('HaloCam', 0, -0.335, 0.885, 0.06, 0.09, 0.05, MAT_DARK, bevel=0.005)
for sx, tag in ((-1, 'L'), (1, 'R')):
    box(f'HaloCam_{tag}', sx * 0.27, -0.10, 0.90, 0.045, 0.08, 0.045, MAT_DARK, bevel=0.005)

# Driver helmet + visor
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.145, location=(0, 0.05, 0.80))
helmet = bpy.context.active_object
helmet.name = 'Helmet'
helmet.data.materials.append(MAT_HELM)
for p in helmet.data.polygons:
    p.use_smooth = True
box('Visor', 0, -0.07, 0.81, 0.19, 0.07, 0.07, MAT_DARK, bevel=0.008)

# T-cam above the airbox
strut('TCamStrut', (0, 0.62, 0.80), (0, 0.62, 1.00), 0.016, MAT_DARK, verts=8)
box('TCam', 0, 0.62, 1.035, 0.05, 0.13, 0.07, MAT_DARK, bevel=0.006)

# Exhaust + rain light + tow hook
strut('Exhaust', (0, 1.95, 0.40), (0, 2.26, 0.38), 0.050, MAT_DARK, verts=12)
box('RainLight', 0, 2.27, 0.28, 0.08, 0.02, 0.08, MAT_RAIN, bevel=0)
box('TowHook', 0, -2.50, 0.19, 0.06, 0.12, 0.06, MAT_DARK, bevel=0.006)

# Gearbox casing between the rear suspension
box('GearboxCase', 0, 1.50, 0.30, 0.30, 0.80, 0.36, MAT_DARK, bevel=0.02)

# Rear wing: main plane (Body colour so players are identifiable from behind),
# DRS flap, endplates with vortex fences, centre pylon, actuator pod,
# diffuser with strakes — elements angled like real aero
box('RearWing', 0, 2.55, 0.92, 1.50, 0.36, 0.05, MAT_BODY, rot=(math.radians(12), 0, 0))
box('RearWingFlap', 0, 2.36, 0.80, 1.46, 0.18, 0.045, MAT_DARK, rot=(math.radians(22), 0, 0))
box('RearWingDRS', 0, 2.62, 1.00, 1.46, 0.16, 0.035, MAT_DARK, rot=(math.radians(18), 0, 0))
for sx, tag in ((-1, 'L'), (1, 'R')):
    box(f'RearWingEndplate_{tag}', sx * 0.78, 2.50, 0.85, 0.035, 0.55, 0.32, MAT_DARK)
    for i, fy in enumerate((2.40, 2.60)):
        box(f'RearWingFence_{tag}{i}', sx * 0.80, fy, 0.66, 0.014, 0.12, 0.16, MAT_DARK, bevel=0.004)
box('DRSActuator', 0.83, 2.50, 0.88, 0.07, 0.16, 0.12, MAT_DARK, bevel=0.008)
loft('RearWingPylon', [
    (1.95, 0.030, 0.050, 0.450, 3.0),
    (2.45, 0.030, 0.050, 0.860, 3.0),
], MAT_DARK, segs=10, smooth=False)
loft('Diffuser', [
    (1.95, 0.360, 0.060, 0.160, 4.0),
    (2.45, 0.360, 0.140, 0.260, 4.0),
], MAT_DARK, segs=10, smooth=False)
for i, fx in enumerate((-0.24, -0.08, 0.08, 0.24)):
    box(f'DiffuserStrake_{i}', fx, 2.20, 0.135, 0.016, 0.44, 0.13, MAT_DARK, bevel=0.004)

# Front wing: main plane, three flaps (upper two in Body colour), endplates
# with fences, pylons to the nose, brake ducts to the front wheels.
# The whole stack sits UNDER the raised nose tip, ahead of the front axle.
box('FrontWing', 0, -2.98, 0.10, 1.78, 0.32, 0.05, MAT_DARK, rot=(math.radians(-8), 0, 0))
box('FrontWingFlap', 0, -2.86, 0.165, 1.70, 0.20, 0.04, MAT_DARK, rot=(math.radians(-14), 0, 0))
box('FrontWingFlap2', 0, -2.74, 0.22, 1.58, 0.16, 0.035, MAT_BODY, rot=(math.radians(-20), 0, 0))
box('FrontWingFlap3', 0, -2.63, 0.265, 1.44, 0.14, 0.03, MAT_BODY, rot=(math.radians(-26), 0, 0))
for sx, tag in ((-1, 'L'), (1, 'R')):
    box(f'FrontWingEndplate_{tag}', sx * 0.90, -2.90, 0.18, 0.03, 0.50, 0.32, MAT_DARK)
    box(f'FrontWingPylon_{tag}', sx * 0.09, -2.62, 0.27, 0.045, 0.20, 0.08, MAT_DARK)
    for i, fy in enumerate((-3.00, -2.78)):
        box(f'FrontWingFence_{tag}{i}', sx * 0.915, fy, 0.12, 0.012, 0.13, 0.15, MAT_DARK, bevel=0.004)
    # brake duct: angled tubular run from the wing inboard end to the wheel
    ang = math.radians(32) * sx
    strut(f'BrakeDuct_{tag}', (sx * 0.32, -2.82, 0.13), (sx * 0.62, -2.10, 0.20),
          0.045, MAT_DARK, verts=10)
    box(f'BrakeDuctMouth_{tag}', sx * 0.60, -2.08, 0.20, 0.11, 0.10, 0.17, MAT_DARK,
        rot=(0, 0, ang), bevel=0.006)

# Suspension: round tubular wishbones, upright, damper, pushrod
for side, sx in (('L', -1), ('R', 1)):
    for axle, ay in (('F', AXLE_F), ('R', AXLE_R)):
        up_o = (sx * 0.62, ay, 0.46)
        lo_o = (sx * 0.62, ay, 0.26)
        strut(f'Suspension_{axle}{side}_UpOut', up_o, (sx * 0.30, ay - 0.22, 0.50), 0.020, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_UpIn', up_o, (sx * 0.30, ay + 0.22, 0.50), 0.020, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_LoOut', lo_o, (sx * 0.34, ay - 0.24, 0.20), 0.024, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_LoIn', lo_o, (sx * 0.34, ay + 0.24, 0.20), 0.024, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_Upright', (sx * 0.63, ay, 0.20), (sx * 0.63, ay, 0.50), 0.034, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_Damper', (sx * 0.40, ay, 0.54), (sx * 0.60, ay, 0.30), 0.028, MAT_DARK, verts=8)
        strut(f'Suspension_{axle}{side}_Pushrod',
              (sx * 0.58, ay, 0.47), (sx * 0.26, ay - math.copysign(0.34, ay), 0.33),
              0.016, MAT_DARK, verts=8)

# ------------------------------------------------------------
# Wheels: lathed tyre with rounded shoulders, three tread grooves,
# dished rim with lip, ten spokes, hub + hex nut, brake disc + hat,
# parented to an empty at the wheel centre
# ------------------------------------------------------------
def lathe_x(name, stations, material, segs=32, caps=True):
    """Surface of revolution about local X. stations: list of (x, radius).
    caps=False leaves the ends open (tyres: the rim barrel closes the view)."""
    verts, faces = [], []
    n = segs
    for (x, rad) in stations:
        for i in range(segs):
            a = 2 * math.pi * i / segs
            verts.append((x, rad * math.cos(a), rad * math.sin(a)))
    nr = len(stations)
    for ri in range(nr - 1):
        a, b = ri * n, (ri + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    if caps:
        faces.append(tuple(range(n - 1, -1, -1)))
        faces.append(tuple(range((nr - 1) * n, nr * n)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    ob.data.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    if caps:
        me.polygons[-1].use_smooth = False
        me.polygons[-2].use_smooth = False
    return ob


def wheel(name, cx, cy, R, w):
    hw = w / 2.0
    out = 1 if cx > 0 else -1

    # Tyre: rounded shoulder profile, tread band with three grooves
    prof = [
        (-hw,         0.58 * R),
        (-hw * 0.72,  0.80 * R),
        (-hw * 0.50,  0.94 * R),
        (-hw * 0.34,  0.995 * R),
    ]
    for gx in (-0.17, 0.0, 0.17):
        x = gx * hw
        prof += [
            (x - 0.040 * hw, 0.997 * R),
            (x - 0.018 * hw, 0.976 * R),
            (x + 0.018 * hw, 0.976 * R),
            (x + 0.040 * hw, 0.997 * R),
        ]
    prof += [
        ( hw * 0.34,  0.995 * R),
        ( hw * 0.50,  0.94 * R),
        ( hw * 0.72,  0.80 * R),
        ( hw,         0.58 * R),
    ]
    tire = lathe_x(name + '_Tyre', prof, MAT_TIRE, segs=40, caps=False)

    # Rim barrel — RECESSED and dark so the outboard face reads as a dished
    # rim well with bright spokes standing proud of it (not a flat disc)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.60 * R, depth=hw * 0.9,
                                        location=(0, 0, 0), rotation=(0, math.pi / 2, 0))
    barrel = bpy.context.active_object
    barrel.name = name + '_Rim'
    barrel.data.materials.append(MAT_DARK)
    # cylinder primitive axis is local Z; side faces are those whose
    # local normal is not +/-Z (object rotation is baked on export)
    for p in barrel.data.polygons:
        p.use_smooth = abs(p.normal.z) < 0.9

    # Outboard rim lip (ring the spokes spring from)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.595 * R, minor_radius=0.030 * R,
        major_segments=32, minor_segments=8,
        location=(out * hw * 0.55, 0, 0), rotation=(0, math.pi / 2, 0))
    lip = bpy.context.active_object
    lip.name = name + '_Lip'
    lip.data.materials.append(MAT_RIM)
    for p in lip.data.polygons:
        p.use_smooth = True

    # Spokes + hub + hex nut as one bmesh part on the outboard face
    me = bpy.data.meshes.new(name + '_Spokes')
    bm = bmesh.new()
    ox = out * hw * 0.58
    for i in range(10):
        ang = i * math.pi / 5
        m = (Matrix.Rotation(ang, 4, 'X')
             @ Matrix.Translation((ox, 0, R * 0.30))
             @ Matrix.Diagonal(Vector((0.06, 0.055, R * 0.60, 1.0))))
        bmesh.ops.create_cube(bm, size=1, matrix=m)
    hub_m = (Matrix.Translation((ox + out * 0.03, 0, 0))
             @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14,
                          radius1=0.13 * R, radius2=0.13 * R, depth=0.05, matrix=hub_m)
    nut_m = (Matrix.Translation((ox + out * 0.065, 0, 0))
             @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6,
                          radius1=0.055 * R, radius2=0.055 * R, depth=0.045, matrix=nut_m)
    bm.to_mesh(me)
    bm.free()
    spokes = link(bpy.data.objects.new(name + '_Spokes', me))
    spokes.data.materials.append(MAT_RIM)

    # Tutorial livery on the rolling stock: compound bands lathed onto the
    # sloped sidewall (they hug the surface instead of floating), white
    # concentric rings on the rim face and an accent hub cap
    extra = []
    for band_name, stations, bmat in (
        ('BandA', ((0.42, 0.955), (0.60, 0.860)), MAT_BAND_Y),
        ('BandB', ((0.62, 0.850), (0.78, 0.780)), MAT_BAND_W),
    ):
        prof = [(out * hw * fx, R * fr + 0.006 * R) for (fx, fr) in stations]
        extra.append(lathe_x(name + '_' + band_name, prof, bmat, segs=28, caps=False))
    for ring_name, rad, rmat in (('RimRingOuter', 0.45 * R, MAT_BAND_W),
                                 ('RimRingInner', 0.32 * R, MAT_RIM)):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=rad, minor_radius=0.012 * R,
            major_segments=28, minor_segments=6,
            location=(out * hw * 0.60, 0, 0), rotation=(0, math.pi / 2, 0))
        ring = bpy.context.active_object
        ring.name = name + '_' + ring_name
        ring.data.materials.append(rmat)
        for p in ring.data.polygons:
            p.use_smooth = True
        extra.append(ring)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.16 * R, depth=0.03,
                                        location=(out * hw * 0.64, 0, 0),
                                        rotation=(0, math.pi / 2, 0))
    hubcap = bpy.context.active_object
    hubcap.name = name + '_HubCap'
    hubcap.data.materials.append(MAT_HUB)
    extra.append(hubcap)

    # Brake disc (inboard) + hat, named for the runtime glow
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.50 * R, depth=0.035,
                                        location=(-out * hw * 0.55, 0, 0),
                                        rotation=(0, math.pi / 2, 0))
    disc = bpy.context.active_object
    disc.name = 'BrakeDisc'
    disc.data.materials.append(MAT_DISC)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.30 * R, depth=hw * 0.5,
                                        location=(-out * hw * 0.32, 0, 0),
                                        rotation=(0, math.pi / 2, 0))
    hat = bpy.context.active_object
    hat.name = name + '_DiscHat'
    hat.data.materials.append(MAT_DISC)

    # Parent everything to an empty at the wheel centre
    root = bpy.data.objects.new(name, None)
    link(root)
    for part in (tire, barrel, lip, spokes, disc, hat, *extra):
        part.parent = root
    root.location = (cx, cy, R)
    return root

wheel('Wheel_FL', -0.80, AXLE_F, 0.37, 0.32)
wheel('Wheel_FR', 0.80, AXLE_F, 0.37, 0.32)
wheel('Wheel_RL', -0.82, AXLE_R, 0.37, 0.42)
wheel('Wheel_RR', 0.82, AXLE_R, 0.37, 0.42)

# ------------------------------------------------------------
# Preview renders (temp objects — removed before export)
# ------------------------------------------------------------
def render_previews():
    scene = bpy.context.scene
    temp = []

    # ground card for contact shadows
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.005))
    ground = bpy.context.active_object
    ground.name = '_PreviewGround'
    gm = bpy.data.materials.new('_PreviewGroundMat')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.16, 0.17, 0.19, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    ground.data.materials.append(gm)
    temp.append(ground)

    # world
    world = bpy.data.worlds.new('_PreviewWorld')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.30, 0.36, 0.46, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    scene.world = world

    # sun
    sun_data = bpy.data.lights.new('_PreviewSun', 'SUN')
    sun_data.energy = 3.0
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new('_PreviewSun', sun_data)
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    bpy.context.collection.objects.link(sun)
    temp.append(sun)

    # camera
    cam_data = bpy.data.cameras.new('_PreviewCam')
    cam_data.lens = 55
    cam = bpy.data.objects.new('_PreviewCam', cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    temp.append(cam)

    def aim(target):
        d = Vector(target) - cam.location
        cam.rotation_mode = 'QUATERNION'
        cam.rotation_quaternion = d.to_track_quat('-Z', 'Y')

    # engine preference: EEVEE if available, else Cycles CPU
    engines = [i.identifier for i in
               bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    chosen = None
    for pref in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE', 'CYCLES'):
        if pref in engines:
            try:
                scene.render.engine = pref
                chosen = pref
                break
            except TypeError:
                continue
    if chosen == 'CYCLES':
        scene.cycles.samples = 48
        scene.cycles.use_denoising = True
        scene.cycles.device = 'CPU'
    else:
        try:
            scene.eevee.taa_render_samples = 64
        except Exception:
            pass
        try:
            scene.eevee.use_shadows = True
        except Exception:
            pass

    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False

    shots = [
        ('preview-front.png', (-5.0, -6.2, 2.3), (0, -0.3, 0.45)),
        ('preview-rear.png',  (4.8, 6.4, 2.6),  (0, 0.7, 0.50)),
    ]
    for fname, loc, target in shots:
        cam.location = loc
        aim(target)
        scene.render.filepath = os.path.join(HERE, fname)
        try:
            bpy.ops.render.render(write_still=True)
            print(f'PREVIEW: {scene.render.filepath}')
        except Exception as e:
            print(f'PREVIEW FAILED with {chosen}: {e}')
            # fall back to Cycles CPU once
            if chosen != 'CYCLES' and 'CYCLES' in engines:
                scene.render.engine = 'CYCLES'
                scene.cycles.samples = 48
                scene.cycles.use_denoising = True
                scene.cycles.device = 'CPU'
                try:
                    bpy.ops.render.render(write_still=True)
                    print(f'PREVIEW (cycles): {scene.render.filepath}')
                except Exception as e2:
                    print(f'PREVIEW FAILED (cycles): {e2}')

    # remove temp preview objects
    for ob in temp:
        bpy.data.objects.remove(ob, do_unlink=True)
    for m in list(bpy.data.materials):
        if m.name.startswith('_Preview'):
            bpy.data.materials.remove(m)

if PREVIEW:
    render_previews()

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
# Stats (evaluated — includes bevel modifiers, as exported)
# ------------------------------------------------------------
depsgraph = bpy.context.evaluated_depsgraph_get()
tris = 0
quads = 0
parts = 0
mins = [1e9, 1e9, 1e9]
maxs = [-1e9, -1e9, -1e9]
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    parts += 1
    ev = ob.evaluated_get(depsgraph)
    me = ev.to_mesh()
    for p in me.polygons:
        quads += 1
        tris += len(p.vertices) - 2
    for c in ob.bound_box:
        w = ob.matrix_world @ Vector(c)
        for i in range(3):
            mins[i] = min(mins[i], w[i])
            maxs[i] = max(maxs[i], w[i])
    ev.to_mesh_clear()

print(f'PARTS: {parts}')
print(f'FACES: {quads}  TRIS: {tris}')
print('BOUNDS min: ' + ', '.join(f'{v:.3f}' for v in mins))
print('BOUNDS max: ' + ', '.join(f'{v:.3f}' for v in maxs))
print(f'WROTE: {OUT_GLB}')