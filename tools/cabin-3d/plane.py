"""Sarvadhara aircraft, rendered in separate layers for a peel-away effect.
Usage: python3 plane.py <layer> <width> <samples> <out.png>
layers: bg (clouds only), base (plane without roof), roof (roof only),
        glow-economy | glow-premium | glow-business (gold zone highlight only)
"""
import bpy, math, sys
from mathutils import Vector

LAYER, W, SPP, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
H = int(W * 9 / 16)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def mat(name, col, rough=0.5, metal=0.0, emit=None, strength=1.0, coat=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat: p.inputs['Coat Weight'].default_value = coat
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
    if alpha < 1: p.inputs['Alpha'].default_value = alpha
    return m

def box(name, size, loc, m, bevel=0.0, rot=(0, 0, 0), coll=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new('bv', 'BEVEL'); b.width = bevel; b.segments = 2
    o.data.materials.append(m)
    return o

def coll(name):
    c = bpy.data.collections.new(name); S.collection.children.link(c); return c

def move(o, c):
    for cc in o.users_collection: cc.objects.unlink(o)
    c.objects.link(o)

BASE, ROOF, GLOW, BG = coll('base'), coll('roof'), coll('glow'), coll('bg')

M = dict(
    body=mat('body', (0.93, 0.93, 0.92), 0.22, coat=0.6),
    maroon=mat('maroon', (0.30, 0.03, 0.06), 0.3, coat=0.5),
    gold=mat('gold', (0.78, 0.58, 0.22), 0.25, metal=0.8),
    inner=mat('inner', (0.80, 0.79, 0.76), 0.6),
    floor=mat('floor', (0.55, 0.56, 0.60), 0.9),
    aisle=mat('aisle', (0.28, 0.06, 0.09), 0.95),
    seatE=mat('seatE', (0.30, 0.04, 0.07), 0.8),
    seatP=mat('seatP', (0.18, 0.03, 0.05), 0.8),
    seatB=mat('seatB', (0.36, 0.05, 0.08), 0.7),
    head=mat('head', (0.86, 0.80, 0.66), 0.7),
    headP=mat('headP', (0.70, 0.55, 0.25), 0.6),
    wood=mat('wood', (0.36, 0.22, 0.12), 0.4, coat=0.3),
    win=mat('win', (0.05, 0.06, 0.08), 0.1, coat=1.0),
    wing=mat('wing', (0.82, 0.83, 0.85), 0.3, metal=0.3, coat=0.4),
    eng=mat('eng', (0.75, 0.76, 0.78), 0.3, metal=0.4),
)

R, ZC, Y0, Y1, CUT = 2.0, 1.05, -17.0, 17.0, 1.72

def tube(name, y0, y1, r0, r1, zc0, zc1, m, lo, hi, inner=None):
    """fuselage section from y0 to y1, kept only between z lo..hi (cut lengthwise)"""
    import bmesh
    bm = bmesh.new(); segs = 96; rings = 2
    verts = []
    for j, (y, r, zc) in enumerate(((y0, r0, zc0), (y1, r1, zc1))):
        row = []
        for i in range(segs + 1):
            a = 2 * math.pi * i / segs
            z = zc + r * math.cos(a); x = r * math.sin(a)
            row.append((x, y, z))
        verts.append(row)
    vs = [[bm.verts.new(v) for v in row] for row in verts]
    for i in range(segs):
        bm.faces.new((vs[0][i], vs[0][i + 1], vs[1][i + 1], vs[1][i]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if hi is not None:
        bpy.ops.mesh.bisect(plane_co=(0, 0, hi), plane_no=(0, 0, 1), clear_outer=True, use_fill=False)
        bpy.ops.mesh.select_all(action='SELECT')
    if lo is not None:
        bpy.ops.mesh.bisect(plane_co=(0, 0, lo), plane_no=(0, 0, 1), clear_inner=True, use_fill=False)
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.08; so.offset = -1
    o.data.materials.append(m)
    if inner: o.data.materials.append(inner); so.material_offset = 1
    bpy.ops.object.shade_smooth()
    return o

def nose(lo, hi, c):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1, location=(0, Y1, ZC))
    o = bpy.context.object; o.scale = (R, 5.2, R); bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.bisect(plane_co=(0, Y1, 0), plane_no=(0, 1, 0), clear_inner=True)
    bpy.ops.mesh.select_all(action='SELECT')
    if hi is not None:
        bpy.ops.mesh.bisect(plane_co=(0, 0, hi), plane_no=(0, 0, 1), clear_outer=True); bpy.ops.mesh.select_all(action='SELECT')
    if lo is not None:
        bpy.ops.mesh.bisect(plane_co=(0, 0, lo), plane_no=(0, 0, 1), clear_inner=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.08; so.offset = -1
    o.data.materials.append(M['body']); o.data.materials.append(M['inner']); so.material_offset = 1
    bpy.ops.object.shade_smooth(); o.select_set(False); move(o, c); return o

# ---------------- fuselage: lower (base) and upper (roof) halves
move(tube('fus_lo', Y0, Y1, R, R, ZC, ZC, M['body'], None, CUT, M['inner']), BASE)
move(tube('fus_hi', Y0, Y1, R, R, ZC, ZC, M['body'], CUT, None, M['inner']), ROOF)
move(tube('tail_lo', Y0 - 11, Y0, 0.45, R, ZC + 1.2, ZC, M['body'], None, CUT, M['inner']), BASE)
move(tube('tail_hi', Y0 - 11, Y0, 0.45, R, ZC + 1.2, ZC, M['body'], CUT, None, M['inner']), BASE)
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=R, fill_type='NGON', location=(0, Y0, ZC), rotation=(math.radians(90), 0, 0)); move(bpy.context.object, BASE); bpy.context.object.data.materials.append(M['inner'])
nose(None, CUT, BASE); nose(CUT, None, ROOF)
# maroon belly band and gold pinstripe (base)
move(tube('band', Y0 - 0.2, Y1 + 0.2, R + 0.012, R + 0.012, ZC, ZC, M['maroon'], None, ZC - 1.25), BASE)
move(tube('pin', Y0, Y1, R + 0.02, R + 0.02, ZC, ZC, M['gold'], ZC - 1.22, ZC - 1.12), BASE)
# windows along both sides
y = Y0 + 1.0
while y < Y1 - 0.5:
    for sx in (-1, 1):
        move(box('w', (0.05, 0.22, 0.32), (sx * (R + 0.0), y, 1.38), M['win'], bevel=0.08), BASE)
    y += 0.82
# cockpit windows
for sx in (-1, 1):
    move(box('cw', (0.4, 0.6, 0.25), (sx * 0.75, Y1 + 3.2, ZC + 0.95), M['win'], bevel=0.08, rot=(math.radians(-28), 0, sx * math.radians(18))), ROOF)

# ---------------- cabin floor and seats (base)
move(box('floor', (3.7, Y1 - Y0 + 3, 0.06), (0, (Y0 + Y1) / 2 + 1, 0.0), M['floor']), BASE)
move(box('aisleL', (0.45, Y1 - Y0, 0.012), (0, (Y0 + Y1) / 2, 0.035), M['aisle']), BASE)

def seat(x, y, wdt, fab, hd, plush=1.0, c=BASE):
    move(box('c', (wdt - 0.05, 0.5, 0.14 * plush), (x, y, 0.42), fab, bevel=0.03), c)
    move(box('b', (wdt - 0.05, 0.13 * plush, 0.75), (x, y - 0.24, 0.8), fab, bevel=0.03, rot=(math.radians(8), 0, 0)), c)
    move(box('h', (wdt - 0.08, 0.15 * plush, 0.2), (x, y - 0.27, 1.1), hd, bevel=0.03, rot=(math.radians(8), 0, 0)), c)

ZONES = {'business': (10.0, 16.0), 'premium': (5.0, 9.4), 'economy': (Y0 + 0.6, 4.4)}
# business 1-2-1 suites with wood side tables
y = ZONES['business'][0] + 0.6
while y < ZONES['business'][1]:
    for x in (-1.35, -0.38, 0.38, 1.35):
        seat(x, y, 0.62, M['seatB'], M['head'], 1.5)
        move(box('t', (0.18, 1.0, 0.55), (x + (0.42 if x < 0 else -0.42), y + 0.1, 0.3), M['wood'], bevel=0.02), BASE)
    y += 1.5
# premium 2-2-2
y = ZONES['premium'][0] + 0.5
while y < ZONES['premium'][1]:
    for x in (-1.45, -0.95, -0.25, 0.25, 0.95, 1.45):
        seat(x, y, 0.5, M['seatP'], M['headP'], 1.2)
    y += 0.97
# economy 3-3
y = ZONES['economy'][0] + 0.4
while y < ZONES['economy'][1]:
    for x in (-1.5, -1.04, -0.58, 0.58, 1.04, 1.5):
        seat(x, y, 0.46, M['seatE'], M['head'])
    y += 0.81
# galley dividers between zones
for yy in (4.8, 9.7, 16.4):
    move(box('div', (3.4, 0.08, 1.4), (0, yy, 0.7), M['inner']), BASE)

# ---------------- wings, engines, tail (base, roof for the fin)
import bmesh
def plate(name, pts, thick, m, c):
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in pts]; bm.faces.new(vs)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = thick; so.offset = 0
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = thick * 0.4; bv.segments = 3
    o.data.materials.append(m); move(o, c); return o

for sx in (-1, 1):
    plate('wing', [(sx * 1.6, 3.0, 0.15), (sx * 17.5, -6.0, 1.3), (sx * 17.5, -7.6, 1.3), (sx * 1.6, -5.5, 0.15)], 0.4, M['wing'], BASE)
    plate('wlet', [(sx * 17.5, -6.0, 1.3), (sx * 17.5, -7.6, 1.3), (sx * 17.9, -8.4, 3.3), (sx * 17.9, -7.6, 3.3)], 0.12, M['maroon'], BASE)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.95, depth=3.6, location=(sx * 6.2, 0.2, -0.85), rotation=(math.radians(90), 0, 0))
    e = bpy.context.object; e.data.materials.append(M['eng']); bpy.ops.object.shade_smooth(); move(e, BASE)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.97, depth=0.25, location=(sx * 6.2, 1.9, -0.85), rotation=(math.radians(90), 0, 0))
    e = bpy.context.object; e.data.materials.append(M['maroon']); bpy.ops.object.shade_smooth(); move(e, BASE)
    plate('stab', [(sx * 0.4, Y0 - 7.0, ZC + 0.9), (sx * 6.5, Y0 - 10.5, ZC + 1.6), (sx * 6.5, Y0 - 11.6, ZC + 1.6), (sx * 0.4, Y0 - 10.6, ZC + 0.9)], 0.2, M['wing'], BASE)
plate('fin', [(0, Y0 - 5.0, ZC + 1.9), (0, Y0 - 10.8, ZC + 7.6), (0, Y0 - 12.6, ZC + 7.6), (0, Y0 - 11.2, ZC + 1.4)], 0.25, M['maroon'], BASE)
plate('fin_g', [(0, Y0 - 9.2, ZC + 5.6), (0, Y0 - 10.4, ZC + 7.3), (0, Y0 - 11.3, ZC + 7.3), (0, Y0 - 10.3, ZC + 5.6)], 0.27, M['gold'], BASE)

# ---------------- gold glow over each cabin zone (for highlight layers)
for k, (a, b) in ZONES.items():
    g = box('glow-' + k, (3.6, b - a, 1.5), (0, (a + b) / 2, 0.78), mat('g' + k, (1, 0.8, 0.35), 0.5, emit=(1.0, 0.74, 0.30), strength=2.2, alpha=0.35))
    move(g, GLOW)

# ---------------- cloud deck far below (bg)
bpy.ops.mesh.primitive_plane_add(size=6000, location=(0, 0, -260))
p = bpy.context.object; m = bpy.data.materials.new('clouds'); m.use_nodes = True; nt = m.node_tree
pr = nt.nodes['Principled BSDF']; pr.inputs['Roughness'].default_value = 1.0
tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.004, 0.004, 0.004)
nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 12; nz.inputs['Roughness'].default_value = 0.6
cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.40; cr.color_ramp.elements[0].color = (0.32, 0.46, 0.68, 1)
cr.color_ramp.elements[1].position = 0.62; cr.color_ramp.elements[1].color = (1, 0.97, 0.93, 1)
nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
nt.links.new(nz.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], pr.inputs['Base Color'])
p.data.materials.append(m); move(p, BG)

# ---------------- world, sun, camera
w = bpy.data.worlds.new('W'); S.world = w; w.use_nodes = True
sky = w.node_tree.nodes.new('ShaderNodeTexSky')
for k, v in (('sun_elevation', math.radians(32)), ('sun_rotation', math.radians(150)), ('altitude', 6000.0)):
    if hasattr(sky, k): setattr(sky, k, v)
w.node_tree.links.new(sky.outputs['Color'], w.node_tree.nodes['Background'].inputs['Color'])
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.3
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(45), math.radians(10), math.radians(140)))
sun = bpy.context.object; sun.data.energy = 1.7; sun.data.angle = math.radians(2); sun.data.color = (1, 0.95, 0.88)

bpy.ops.object.camera_add(location=(-50.0, 36.0, 44.0))
cam = bpy.context.object; S.camera = cam; cam.data.lens = 50; cam.data.clip_end = 20000
tgt = Vector((0.5, -1.5, 0.5))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()

# ---------------- which layer to render
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SPP; S.cycles.use_denoising = True
S.cycles.max_bounces = 5
S.render.resolution_x = W; S.render.resolution_y = H
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
S.view_settings.exposure = -0.6
try: S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass

def only(show, holdout=()):
    for c in (BASE, ROOF, GLOW, BG):
        lc = bpy.context.view_layer.layer_collection.children[c.name]
        lc.exclude = c not in show and c not in holdout
        lc.holdout = c in holdout

if LAYER == 'coords':
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    import json
    S.render.resolution_x = W; S.render.resolution_y = H
    out = {}
    for k, (a, b) in ZONES.items():
        for nm, y in (('', (a + b) / 2), ('_a', a), ('_b', b)):
            v = world_to_camera_view(S, cam, Vector((0, y, 0.8)))
            out[k + nm] = [round(v.x * 100, 2), round((1 - v.y) * 100, 2)]
    print('COORDS', json.dumps(out)); sys.exit(0)
if LAYER == 'bg':
    only([BG]); S.render.film_transparent = False
else:
    S.render.film_transparent = True
    if LAYER == 'base': only([BASE])
    elif LAYER == 'roof': only([ROOF])
    elif LAYER == 'full': only([BASE, ROOF])
    elif LAYER.startswith('glow-'):
        only([GLOW], holdout=[])
        for o in GLOW.objects: o.hide_render = o.name != LAYER
S.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('rendered', OUT)
