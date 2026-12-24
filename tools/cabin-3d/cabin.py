"""Procedural aircraft cabin for the Cabin Walk template (T74).
Usage: python3 cabin.py <scene> <width> <samples> <out.png>
scenes: economy, premium, business, window, sky
"""
import bpy, bmesh, math, sys
from mathutils import Vector

SCENE, W, SPP, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
import os
THEME = os.environ.get('THEME', '')
TH = {'economy': ((0.17, 0.02, 0.035), (0.86, 0.80, 0.66), (0.10, 0.02, 0.03)), 'premium': ((0.10, 0.015, 0.025), (0.62, 0.48, 0.22), (0.07, 0.015, 0.02)), 'business': ((0.24, 0.03, 0.05), (0.88, 0.83, 0.70), (0.33, 0.20, 0.11)), 'acc': (0.30, 0.03, 0.06)}
H = int(W * 9 / 16)

# ---------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, col, rough=0.5, metal=0.0, emit=None, strength=1.0, sheen=0.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if sheen: p.inputs['Sheen Weight'].default_value = sheen
    if coat: p.inputs['Coat Weight'].default_value = coat
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
    return m

def box(name, size, loc, m, bevel=0.0, rot=(0, 0, 0), segs=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new('bv', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'
    o.data.materials.append(m)
    return o

def join(objs, name):
    for o in objs:
        for md in list(o.modifiers):
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return o

def inst(src, loc, rot=(0, 0, 0)):
    o = src.copy(); o.location = loc; o.rotation_euler = rot
    bpy.context.collection.objects.link(o); return o

# ---------------------------------------------------------------- world and render
ALT = 9000.0
def world(elev, rot, strength=1.0, dust=1.0):
    w = bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    sky = nt.nodes.new('ShaderNodeTexSky')
    try: sky.sky_type = 'NISHITA'
    except Exception: pass
    for k, v in (('sun_elevation', math.radians(elev)), ('sun_rotation', math.radians(rot)), ('altitude', ALT), ('aerosol_density', dust), ('air_density', 1.0)):
        if hasattr(sky, k): setattr(sky, k, v)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = strength

def render_setup(exposure=0.0):
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'; s.cycles.samples = SPP; s.cycles.use_denoising = True
    try: s.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 3; s.cycles.glossy_bounces = 3; s.cycles.transparent_max_bounces = 4
    s.cycles.light_sampling_threshold = 0.01
    s.render.resolution_x = W; s.render.resolution_y = H; s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'PNG'
    try: s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    s.view_settings.exposure = exposure
    s.render.threads_mode = 'AUTO'

def camera(loc, rot_deg, lens):
    bpy.ops.object.camera_add(location=loc, rotation=[math.radians(a) for a in rot_deg])
    c = bpy.context.object; c.data.lens = lens; c.data.clip_start = 0.05; c.data.clip_end = 30000
    bpy.context.scene.camera = c; return c

# ---------------------------------------------------------------- cabin shell
R, ZC, L0, L1 = 1.95, 1.05, -3.0, 26.0
M = {}
def materials(fabric, head, accent):
    if THEME == 'maroon':
        if SCENE in TH: fabric, head, accent = TH[SCENE]
        else: accent = TH['acc']
    M['wall'] = mat('wall', (0.82, 0.82, 0.80), 0.45)
    M['ceil'] = mat('ceil', (0.88, 0.88, 0.87), 0.55)
    M['bin'] = mat('bin', (0.86, 0.86, 0.84), 0.35, coat=0.2)
    M['floor'] = mat('floor', (0.10, 0.11, 0.14), 0.95)
    M['aisle'] = mat('aisle', (0.07, 0.08, 0.11), 1.0)
    M['fabric'] = mat('fabric', fabric, 0.85, sheen=0.4)
    M['head'] = mat('head', head, 0.8, sheen=0.2)
    M['plastic'] = mat('plastic', (0.62, 0.63, 0.64), 0.35)
    M['dark'] = mat('dark', (0.02, 0.02, 0.025), 0.15, coat=0.6)
    M['metal'] = mat('metal', (0.6, 0.6, 0.62), 0.3, metal=1.0)
    M['wood'] = mat('wood', (0.33, 0.20, 0.11), 0.35, coat=0.3)
    M['accent'] = mat('accent', accent, 0.6)
    M['led'] = mat('led', (1, 1, 1), 0.5, emit=(1.0, 0.86, 0.68), strength=6.0)
    M['sky'] = mat('skywin', (0.6, 0.8, 1.0), 0.5, emit=(0.72, 0.86, 1.0), strength=4.0)
    M['frame'] = mat('frame', (0.78, 0.78, 0.76), 0.4)

def shell(windows=True, pitch=0.81):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=R, depth=L1 - L0, location=(0, (L0 + L1) / 2, ZC), rotation=(math.radians(90), 0, 0))
    o = bpy.context.object; o.name = 'fuselage'; o.data.materials.append(M['wall'])
    bpy.ops.object.shade_smooth()
    box('floor', (4.2, L1 - L0, 0.05), (0, (L0 + L1) / 2, -0.02), M['floor'])
    box('aisle', (0.52, L1 - L0, 0.01), (0, (L0 + L1) / 2, 0.012), M['aisle'])
    box('ceiling', (1.9, L1 - L0, 0.04), (0, (L0 + L1) / 2, 2.36), M['ceil'])
    # overhead bins in segments with seams, a warm LED under each bin lip, and a cove light above
    seg = 1.6; y = L0 + 0.5
    while y < L1 - 1:
        for sx in (-1, 1):
            box('bin', (0.62, seg - 0.025, 0.48), (sx * 1.33, y + seg / 2, 2.02), M['bin'], bevel=0.04, rot=(0, math.radians(-sx * 14), 0))
            box('psu', (0.36, seg - 0.03, 0.03), (sx * 1.08, y + seg / 2, 1.74), M['plastic'], bevel=0.008)
        y += seg
    for sx in (-1, 1):
        box('led', (0.03, L1 - L0, 0.02), (sx * 1.0, (L0 + L1) / 2, 1.77), M['led'])
        box('cove', (0.04, L1 - L0, 0.02), (sx * 0.98, (L0 + L1) / 2, 2.33), M['led'])
    if windows:
        y = L0 + 2.4
        while y < L1 - 0.6:
            for sx in (-1, 1):
                x = sx * 1.905
                f = box('wframe', (0.03, 0.30, 0.40), (x - sx * 0.005, y, 1.36), M['frame'], bevel=0.11, segs=6)
                g = box('wsky', (0.02, 0.22, 0.31), (x - sx * 0.02, y, 1.36), M['sky'], bevel=0.08, segs=6)
            y += pitch
    box('bulkhead', (3.9, 0.08, 2.4), (0, L1 - 0.6, 1.2), M['wall'])
    box('door', (0.8, 0.1, 1.9), (0, L1 - 0.64, 0.95), M['plastic'], bevel=0.05)
    box('exit', (0.34, 0.02, 0.12), (0, L1 - 0.7, 2.1), mat('exit', (0.1, 0.6, 0.2), 0.5, emit=(0.1, 1, 0.3), strength=3))

# ---------------------------------------------------------------- seats
def seat(width=0.46, back_h=0.72, plush=1.0, screen=True, shell_h=0.0):
    parts = []
    parts.append(box('cush', (width - 0.04, 0.48, 0.13 * plush), (0, 0.02, 0.44), M['fabric'], bevel=0.035))
    parts.append(box('back', (width - 0.04, 0.12 * plush, back_h), (0, -0.21, 0.47 + back_h / 2), M['fabric'], bevel=0.04, rot=(math.radians(10), 0, 0)))
    parts.append(box('backshell', (width - 0.02, 0.03, back_h * 0.92), (0, -0.285, 0.47 + back_h * 0.46), M['plastic'], bevel=0.02, rot=(math.radians(10), 0, 0)))
    parts.append(box('head', (width - 0.07, 0.135 * plush, 0.2), (0, -0.20 - 0.11 * math.sin(math.radians(10)) * 2, 0.47 + back_h - 0.08), M['head'], bevel=0.03, rot=(math.radians(10), 0, 0)))
    if screen:
        parts.append(box('screen', (width * 0.5, 0.012, width * 0.32), (0, -0.335, 0.47 + back_h * 0.62), M['dark'], bevel=0.008, rot=(math.radians(10), 0, 0)))
        parts.append(box('pocket', (width * 0.7, 0.03, 0.2), (0, -0.325, 0.60), M['accent'], bevel=0.01, rot=(math.radians(6), 0, 0)))
    for sx in (-1, 1):
        parts.append(box('arm', (0.05, 0.42, 0.05), (sx * width / 2, 0.0, 0.64), M['plastic'], bevel=0.02))
        parts.append(box('leg', (0.04, 0.05, 0.38), (sx * (width / 2 - 0.05), 0.05, 0.19), M['metal']))
    if shell_h:
        parts.append(box('shell', (0.05, 1.3, shell_h), (width / 2 + 0.1, -0.1, shell_h / 2), M['plastic'], bevel=0.02))
        parts.append(box('table', (0.28, 0.9, 0.05), (width / 2 + 0.26, 0.05, 0.66), M['wood'], bevel=0.015))
        parts.append(box('tshell', (0.28, 0.9, 0.62), (width / 2 + 0.26, 0.05, 0.32), M['plastic'], bevel=0.02))
    return join(parts, 'seat')

def cabin_rows(src, xs, y0, y1, pitch):
    y = y0
    while y < y1:
        for x in xs: inst(src, (x, y, 0))
        y += pitch

def light_fill():
    for y in (2, 8, 14, 20):
        bpy.ops.object.light_add(type='AREA', location=(0, y, 2.25))
        l = bpy.context.object; l.data.energy = 120; l.data.size = 1.2; l.data.color = (1.0, 0.93, 0.84)

# ---------------------------------------------------------------- exterior (wing, cloud deck)
def exterior(sun_elev, sun_rot, cloud_col=(1, 1, 1)):
    world(sun_elev, sun_rot, 0.35)
    # cloud deck: a huge plane with layered noise, white tops and soft blue gaps
    bpy.ops.mesh.primitive_plane_add(size=60000, location=(0, 0, -1800))
    p = bpy.context.object; m = bpy.data.materials.new('clouds'); m.use_nodes = True; nt = m.node_tree
    pr = nt.nodes['Principled BSDF']; pr.inputs['Roughness'].default_value = 1.0
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.0006, 0.0011, 0.0006)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.5; nz.inputs['Detail'].default_value = 12; nz.inputs['Roughness'].default_value = 0.62
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.42; cr.color_ramp.elements[0].color = (0.30, 0.45, 0.70, 1)
    cr.color_ramp.elements[1].position = 0.62; cr.color_ramp.elements[1].color = (*cloud_col, 1)
    nt.links.new(tc.outputs['Generated'] if False else tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], pr.inputs['Base Color'])
    bm = nt.nodes.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = 0.6; nt.links.new(nz.outputs['Fac'], bm.inputs['Height']); nt.links.new(bm.outputs['Normal'], pr.inputs['Normal'])
    p.data.materials.append(m)
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(90 - sun_elev), 0, math.radians(sun_rot + 90)))
    s = bpy.context.object; s.data.energy = 1.2 if sun_elev > 10 else 0.9; s.data.angle = math.radians(0.6)
    s.data.color = (1.0, 0.95, 0.88) if sun_elev > 10 else (1.0, 0.72, 0.45)
    # wing: tapered, swept, with dihedral and a winglet
    bm_ = bmesh.new()
    root, tip = [(2.0, 1.0, -2.6), (2.0, -6.5, -2.6)], [(18.0, -11.0, -1.2), (18.0, -12.8, -1.2)]
    vs = [bm_.verts.new(v) for v in (root[0], tip[0], tip[1], root[1])]
    bm_.faces.new(vs); me = bpy.data.meshes.new('wing'); bm_.to_mesh(me); bm_.free()
    wing = bpy.data.objects.new('wing', me); bpy.context.collection.objects.link(wing)
    so = wing.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.35; so.offset = 0
    bv = wing.modifiers.new('b', 'BEVEL'); bv.width = 0.09; bv.segments = 4
    wing.data.materials.append(mat('wingm', (0.80, 0.81, 0.83), 0.28, metal=0.3, coat=0.4))
    bpy.ops.object.shade_smooth()
    bm_ = bmesh.new()
    vs = [bm_.verts.new(v) for v in ((18.0, -11.0, -1.2), (18.0, -12.8, -1.2), (18.4, -13.6, 1.0), (18.4, -12.8, 1.0))]
    bm_.faces.new(vs); me = bpy.data.meshes.new('wl'); bm_.to_mesh(me); bm_.free()
    wl = bpy.data.objects.new('winglet', me); bpy.context.collection.objects.link(wl)
    so = wl.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.12; wl.data.materials.append(M.get('accent') or mat('acc', (0.9, 0.3, 0.2), 0.4))
    # engine nacelle under the wing
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.9, depth=3.2, location=(6.5, -3.2, -3.6), rotation=(math.radians(90), 0, 0))
    e = bpy.context.object; e.data.materials.append(mat('eng', (0.78, 0.79, 0.81), 0.3, metal=0.4)); bpy.ops.object.shade_smooth()
    # outer fuselage skin around the window
    return wing

def window_wall(cx, cz, w=0.30, h=0.42):
    """a cabin wall panel with a rounded window hole, seen from inside"""
    wall = box('panel', (0.12, 3.0, 2.2), (1.9, 0, 1.1), M['wall'])
    cut = box('cut', (0.6, w, h), (1.9, cx, cz), M['wall'], bevel=min(w, h) * 0.42, segs=24)
    bpy.context.view_layer.objects.active = cut; bpy.ops.object.modifier_apply(modifier='bv')
    b = wall.modifiers.new('bool', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = cut; b.solver = 'EXACT'
    bpy.context.view_layer.objects.active = wall; bpy.ops.object.modifier_apply(modifier='bool')
    cut.hide_render = True; cut.hide_viewport = True
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    for nm, sz, lc in (('fl', (4, 4, 0.1), (0, 0, -0.05)), ('ce', (4, 4, 0.1), (0, 0, 2.25)), ('bk', (0.1, 4, 2.4), (-1.6, 0, 1.1)),
                       ('s1', (4, 0.1, 2.4), (0, 1.55, 1.1)), ('s2', (4, 0.1, 2.4), (0, -1.55, 1.1))):
        box(nm, sz, lc, M['wall'])
    return wall

# ---------------------------------------------------------------- scenes
reset()
if SCENE in ('economy', 'premium', 'business'):
    if SCENE == 'economy':
        materials((0.035, 0.07, 0.20), (0.82, 0.82, 0.80), (0.05, 0.10, 0.25))
        shell(pitch=0.81)
        s = seat(0.46)
        cabin_rows(s, (-1.42, -0.96, -0.50, 0.50, 0.96, 1.42), 0.6, 23.5, 0.81)
        s.location = (99, 99, 99)
        world(35, 120, 0.6); light_fill(); render_setup(-0.25)
        camera((0.02, -1.6, 1.58), (86, 0, 0), 21)
    elif SCENE == 'premium':
        materials((0.10, 0.11, 0.12), (0.62, 0.62, 0.60), (0.35, 0.18, 0.12))
        shell(pitch=0.97)
        s = seat(0.53, back_h=0.78, plush=1.25)
        cabin_rows(s, (-1.36, -0.80, 0.80, 1.36), 0.6, 23.5, 0.97)
        mid = seat(0.53, back_h=0.78, plush=1.25)
        s.location = (99, 99, 99); mid.location = (99, 99, 99)
        world(35, 120, 0.6); light_fill(); render_setup(-0.25)
        camera((-0.36, -1.7, 1.6), (86, 0, -4), 21)
        # premium has 2-2 seating with a wide aisle; centre seats removed for an open feel
    else:
        materials((0.05, 0.22, 0.26), (0.85, 0.83, 0.78), (0.33, 0.20, 0.11))
        shell(pitch=1.55)
        s = seat(0.62, back_h=0.86, plush=1.5, screen=False, shell_h=1.15)
        y = 0.6
        while y < 23:
            inst(s, (-1.30, y, 0)); inst(s, (1.30, y, 0), (0, 0, 0))
            inst(s, (-0.36, y, 0)); inst(s, (0.36, y, 0))
            y += 1.55
        s.location = (99, 99, 99)
        world(35, 120, 0.6); light_fill(); render_setup(-0.25)
        camera((-0.86, -1.7, 1.62), (85, 0, 0), 20)
elif SCENE in ('window', 'sky'):
    materials((0.035, 0.07, 0.20), (0.82, 0.82, 0.80), (0.95, 0.35, 0.2))
    ALT = 9000.0 if SCENE == 'window' else 1500.0
    exterior(28 if SCENE == 'window' else 0.8, float(sys.argv[5]) if len(sys.argv) > 5 else (200 if SCENE == 'window' else 105), cloud_col=(1, 1, 1) if SCENE == 'window' else (1.0, 0.78, 0.60))
    window_wall(0, 1.35, 0.36 if SCENE == 'window' else 0.42, 0.52 if SCENE == 'window' else 0.6)
    bpy.ops.object.light_add(type='AREA', location=(0.9, 0, 1.4), rotation=(0, math.radians(-90), 0))
    l = bpy.context.object; l.data.energy = (14 if SCENE == 'window' else 4); l.data.size = 1.5; l.data.color = (1, 0.92, 0.82)
    M['wall'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.55,0.55,0.53,1)
    render_setup(-1.0 if SCENE == 'window' else -0.4)
    if SCENE == 'window': camera((1.20, 0.44, 1.37), (88, 0, -122), 22)
    else:
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.name.split('.')[0] in ('panel', 'fl', 'ce', 'bk', 's1', 's2'): o.hide_render = True
        camera((1.9, 0.4, 1.3), (74, 0, -122), 22)

bpy.context.scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('rendered', OUT)
