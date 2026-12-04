# Kyvern Sentinel SN-01, built in Blender from the locked design portrait.
# Run:  blender -b --factory-startup -P build_sentinel.py -- [--samples 200] [--scale 100] [--device GPU|CPU] [--name hero] [--norender]
# Writes kyvern_sentinel.blend and renders\<name>.png next to this file.
# Blender axes: X = his left/right, Z = up, he faces -Y (toward the camera).
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

R = math.radians
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default):
    return type(default)(ARGV[ARGV.index(name) + 1]) if name in ARGV else default


HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLES = arg('--samples', 200)
SCALE = arg('--scale', 100)
DEVICE = arg('--device', 'CPU')
NAME = arg('--name', 'sentinel_hero')
CAM = arg('--cam', 'hero')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
ROOT = scene.collection


# ------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------
def metal(name, base, rough, edge=(0.35, 0.36, 0.38), wear=0.5, scratch=0.25, metallic=1.0, coat=0.0, grime=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    b = N['Principled BSDF']
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.25
    tc = N.new('ShaderNodeTexCoord')
    # large soft variation: roughness and a little value shift
    n1 = N.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 5.0
    n1.inputs['Detail'].default_value = 9.0
    n1.inputs['Roughness'].default_value = 0.65
    L.new(tc.outputs['Object'], n1.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.3
    mr.inputs['From Max'].default_value = 0.7
    mr.inputs['To Min'].default_value = max(0.05, rough - 0.1)
    mr.inputs['To Max'].default_value = min(1.0, rough + 0.14)
    L.new(n1.outputs['Fac'], mr.inputs['Value'])
    L.new(mr.outputs['Result'], b.inputs['Roughness'])
    # fine brushed scratches as bump
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (3.0, 3.0, 90.0)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    n2 = N.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 40.0
    n2.inputs['Detail'].default_value = 4.0
    L.new(mp.outputs['Vector'], n2.inputs['Vector'])
    n3 = N.new('ShaderNodeTexNoise')
    n3.inputs['Scale'].default_value = 220.0
    n3.inputs['Detail'].default_value = 2.0
    L.new(tc.outputs['Object'], n3.inputs['Vector'])
    addn = N.new('ShaderNodeMath')
    addn.operation = 'ADD'
    L.new(n2.outputs['Fac'], addn.inputs[0])
    L.new(n3.outputs['Fac'], addn.inputs[1])
    bev = N.new('ShaderNodeBevel')
    bev.samples = 4
    bev.inputs['Radius'].default_value = 0.006
    bump = N.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = scratch
    bump.inputs['Distance'].default_value = 0.006
    L.new(addn.outputs[0], bump.inputs['Height'])
    L.new(bev.outputs['Normal'], bump.inputs['Normal'])
    L.new(bump.outputs['Normal'], b.inputs['Normal'])
    # edge wear: convex edges catch a brighter bare-metal colour
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.inside = True
    ao.only_local = True
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.016
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.5
    ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
    L.new(ao.outputs['AO'], ramp.inputs['Fac'])
    n4 = N.new('ShaderNodeTexNoise')
    n4.inputs['Scale'].default_value = 28.0
    n4.inputs['Detail'].default_value = 6.0
    L.new(tc.outputs['Object'], n4.inputs['Vector'])
    r4 = N.new('ShaderNodeMapRange')
    r4.inputs['From Min'].default_value = 0.3
    r4.inputs['From Max'].default_value = 0.55
    L.new(n4.outputs['Fac'], r4.inputs['Value'])
    mul = N.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    L.new(ramp.outputs['Color'], mul.inputs[0])
    L.new(r4.outputs['Result'], mul.inputs[1])
    mul2 = N.new('ShaderNodeMath')
    mul2.operation = 'MULTIPLY'
    mul2.inputs[1].default_value = wear
    L.new(mul.outputs[0], mul2.inputs[0])
    # base colour with slight value variation, and grime in the cavities
    var = N.new('ShaderNodeMixRGB')
    var.blend_type = 'MULTIPLY'
    var.inputs['Color1'].default_value = (*base, 1)
    var.inputs['Color2'].default_value = (0.55, 0.55, 0.55, 1)
    L.new(n1.outputs['Fac'], var.inputs['Fac'])
    mix = N.new('ShaderNodeMixRGB')
    mix.inputs['Color2'].default_value = (*edge, 1)
    L.new(var.outputs['Color'], mix.inputs['Color1'])
    L.new(mul2.outputs[0], mix.inputs['Fac'])
    out_col = mix.outputs['Color']
    if grime > 0:
        ao2 = N.new('ShaderNodeAmbientOcclusion')
        ao2.samples = 6
        ao2.inputs['Distance'].default_value = 0.12
        g = N.new('ShaderNodeMixRGB')
        g.blend_type = 'MULTIPLY'
        g.inputs['Fac'].default_value = grime
        L.new(out_col, g.inputs['Color1'])
        L.new(ao2.outputs['Color'], g.inputs['Color2'])
        out_col = g.outputs['Color']
    L.new(out_col, b.inputs['Base Color'])
    return m


def emit(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Roughness'].default_value = 0.3
    b.inputs['Emission Color'].default_value = (*color, 1)
    b.inputs['Emission Strength'].default_value = strength
    return m


A = metal('Armour black', (0.014, 0.015, 0.018), 0.22, wear=0.8, scratch=0.4, coat=0.3, metallic=1.0, grime=0.3)
A2 = metal('Armour gunmetal', (0.06, 0.064, 0.072), 0.33, wear=0.85, scratch=0.6, grime=0.5)
F = metal('Frame steel', (0.03, 0.031, 0.034), 0.5, wear=0.4, scratch=0.3, grime=0.7)
T = metal('Bronze', (0.62, 0.36, 0.13), 0.3, edge=(0.95, 0.72, 0.4), wear=0.6, scratch=0.35, grime=0.6)
BL = metal('Wing blade', (0.05, 0.054, 0.062), 0.38, wear=0.7, scratch=0.6, grime=0.3)
G = emit('Seam cyan', (0.02, 0.72, 1.0), 9.0)
RD = emit('Marker red', (1.0, 0.02, 0.015), 3.0)
CORE = emit('Core', (0.45, 0.9, 1.0), 30.0)
VIS = metal('Visor glass', (0.004, 0.006, 0.008), 0.08, wear=0.0, scratch=0.0, metallic=0.3, coat=1.0)


# ------------------------------------------------------------------------------------------
# geometry helpers
# ------------------------------------------------------------------------------------------
def empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), mirror=False):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.08
    ROOT.objects.link(e)
    e.parent = parent
    e.location = loc
    e.rotation_euler = [R(a) for a in rot]
    if mirror:
        e.scale.x = -1
    return e


def finish(name, bm, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.012, segs=2, matrix=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=R(34))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ROOT.objects.link(ob)
    ob.parent = parent
    if matrix is not None:
        ob.matrix_local = matrix
    else:
        ob.location = loc
        ob.rotation_euler = [R(a) for a in rot]
    if bevel > 0:
        m = ob.modifiers.new('Bevel', 'BEVEL')
        # wide, rounded edges: every plate edge catches a soft highlight instead of a hard line
        m.width = bevel * 1.8
        m.segments = max(segs, 3)
        m.profile = 0.6
        m.limit_method = 'ANGLE'
        m.angle_limit = R(34)
    w = ob.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    w.keep_sharp = True
    return ob


def corners(pts):
    """Which points of a polygon are real corners (not on a straight run)."""
    n = len(pts)
    out = []
    for i in range(n):
        da, db = Vector(pts[i - 1]) - Vector(pts[i]), Vector(pts[(i + 1) % n]) - Vector(pts[i])
        out.append(da.length > 1e-6 and db.length > 1e-6 and abs(da.normalized().dot(db.normalized())) <= 0.985)
    return out


def fillet(pts, r, seg=3, mask=None):
    """Round every corner of a polygon (convex or concave) with a small curve."""
    out = []
    n = len(pts)
    mask = mask or corners(pts)
    for i in range(n):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[(i + 1) % n])
        da, db = a - p, b - p
        la, lb = max(da.length, 1e-9), max(db.length, 1e-9)
        if not mask[i]:
            out.append(tuple(p))
            continue
        t = min(r, 0.42 * la, 0.42 * lb)
        s, e = p + da / la * t, p + db / lb * t
        for k in range(seg + 1):
            u = k / seg
            q = s * (1 - u) ** 2 + p * 2 * u * (1 - u) + e * u ** 2
            out.append((q.x, q.y))
    return out


def inradius(pts):
    """Distance from the middle of a polygon to its nearest edge (0 if the middle falls outside)."""
    c = Vector((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))
    best, inside = 1e9, False
    n = len(pts)
    for i in range(n):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % n])
        ab = b - a
        u = max(0.0, min(1.0, (c - a).dot(ab) / max(ab.length_squared, 1e-12)))
        best = min(best, (a + ab * u - c).length)
        if (a.y > c.y) != (b.y > c.y) and c.x < a.x + (c.y - a.y) / (b.y - a.y) * (b.x - a.x):
            inside = not inside
    return best if inside else 0.0


def offset(pts, dist):
    """Move every edge of a polygon inward by `dist` (mitred corners)."""
    n = len(pts)
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
    sg = 1.0 if area > 0 else -1.0
    out = []
    for i in range(n):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[(i + 1) % n])
        d1, d2 = (p - a).normalized(), (b - p).normalized()
        n1, n2 = Vector((-d1.y, d1.x)) * sg, Vector((-d2.y, d2.x)) * sg
        q = p + (n1 + n2) / max(0.35, 1 + n1.dot(n2)) * dist
        out.append((q.x, q.y))
    return out


def plate(name, pts, depth, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), inset=0.0, bevel=0.012, round=0.024, detail=True):
    """Armour plate drawn in the X/Z plane, back at y=0, front face at y=-depth.
    Corners are rounded, the front edge rolls over (`inset` is the radius), a panel line is cut
    just inside the edge and the middle is crowned, so it catches light like pressed metal."""
    if len(pts) > 16:
        round = 0
    e = min(inset if inset > 0 else 0.006, depth * 0.6)
    steps = [(0.0, 0.0), (0.0, depth - e), (e * 0.13, depth - e * 0.5), (e * 0.5, depth - e * 0.13), (e, depth)]
    inr = inradius(pts) - e
    if detail and inr > 0.045:
        g = 0.0045
        m = e + max(0.012, min(0.045, inr * 0.26))
        steps += [(m, depth), (m + g, depth - g), (m + g * 1.7, depth - g), (m + g * 2.7, depth)]
        left = inr + e - m - g * 2.7
        crown = min(0.022, depth * 0.22, inr * 0.16)
        if left > 0.03:
            steps += [(m + g * 2.7 + left * 0.3, depth + crown * 0.6), (m + g * 2.7 + left * 0.62, depth + crown)]
    bm = bmesh.new()
    line = bm.verts.layers.float.new('line')  # 1 on the panel line: it lights up in the light-line form
    rings = []
    mask = corners(pts)
    for k, (d, y) in enumerate(steps):
        ring = offset(pts, d) if d > 0 else list(pts)
        if round > 0:
            ring = fillet(ring, max(0.004, round - d * 0.6), mask=mask)
        rings.append([bm.verts.new((x, -y, z)) for x, z in ring])
        if len(steps) > 5 and k in (6, 7):
            for v in rings[-1]:
                v[line] = 1.0
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, parent, loc, rot, 0)


def box(name, dims, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.01):
    """Block. A thin slab is built as an armour plate (rounded, panel line, crowned) facing outward."""
    thin = min(range(3), key=lambda i: dims[i])
    wide = [dims[i] for i in range(3) if i != thin]
    if bevel >= 0.006 and dims[thin] < 0.34 * min(wide) and min(wide) > 0.15:
        d = dims[thin]
        w, h = (dims[0], dims[2]) if thin == 1 else (dims[1], dims[2]) if thin == 0 else (dims[0], dims[1])
        ob = plate(name, [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], d, mat, parent,
                   inset=min(bevel * 1.4, d * 0.45), round=min(0.04, 0.22 * min(w, h)))
        out = loc[thin] >= 0
        if thin == 1:
            m = Matrix.Translation((0, -d / 2, 0)) @ Matrix.Rotation(R(180), 4, 'Z') if out else Matrix.Translation((0, d / 2, 0))
        elif thin == 0:
            m = Matrix.Translation((-d / 2, 0, 0)) @ Matrix.Rotation(R(90), 4, 'Z') if out else Matrix.Translation((d / 2, 0, 0)) @ Matrix.Rotation(R(-90), 4, 'Z')
        else:
            m = Matrix.Translation((0, 0, -d / 2)) @ Matrix.Rotation(R(-90), 4, 'X') if out else Matrix.Translation((0, 0, d / 2)) @ Matrix.Rotation(R(90), 4, 'X')
        ob.data.transform(m)
        ob.location = loc
        ob.rotation_euler = [R(a) for a in rot]
        return ob
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=dims, verts=bm.verts[:])
    return finish(name, bm, mat, parent, loc, rot, bevel)


AXIS = {'z': Matrix.Identity(4), 'x': Matrix.Rotation(R(90), 4, 'Y'), 'y': Matrix.Rotation(R(90), 4, 'X')}


def cyl(name, r, length, mat, parent, loc=(0, 0, 0), axis='z', rot=(0, 0, 0), seg=40, r2=None, bevel=0.008):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=length, matrix=AXIS[axis])
    if name.endswith('piston'):  # a rod gets a gland collar near each end and a clevis block at the tip
        for k in (-0.4, 0.4):
            bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r * 1.75, radius2=r * 1.75, depth=r * 1.3, matrix=AXIS[axis] @ Matrix.Translation((0, 0, length * k)))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r * 1.4, radius2=r * 1.4, depth=r * 2.2, matrix=AXIS[axis] @ Matrix.Translation((0, 0, -length * 0.49)))
    return finish(name, bm, mat, parent, loc, rot, bevel)


def sphere(name, r, mat, parent, loc=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=r)
    return finish(name, bm, mat, parent, loc, bevel=0)


def torus(name, rad, tube, mat, parent, loc=(0, 0, 0), axis='y', rot=(0, 0, 0), seg=56, tseg=12):
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(tseg):
            b = 2 * math.pi * j / tseg
            rr = rad + tube * math.cos(b)
            ring.append(bm.verts.new(AXIS[axis] @ Vector((rr * math.cos(a), rr * math.sin(a), tube * math.sin(b)))))
        rings.append(ring)
    for i in range(seg):
        for j in range(tseg):
            bm.faces.new((rings[i][j], rings[(i + 1) % seg][j], rings[(i + 1) % seg][(j + 1) % tseg], rings[i][(j + 1) % tseg]))
    return finish(name, bm, mat, parent, loc, rot, bevel=0)


def _ring(w, d, c, arc=4, crown=0.03):
    """Rounded rectangle with slightly bowed sides, counter-clockwise, 28 points."""
    hw, hd = w / 2, d / 2
    r = max(0.004, min(c * 1.7, hw * 0.92, hd * 0.92))
    out = []
    corners = ((hw - r, -hd + r, -90), (hw - r, hd - r, 0), (-hw + r, hd - r, 90), (-hw + r, -hd + r, 180))
    sides = ((1, 0, hd - r), (0, 1, hw - r), (-1, 0, hd - r), (0, -1, hw - r))  # outward normal of the side after each corner
    for (cx, cy, a0), (nx, ny, half) in zip(corners, sides):
        for k in range(arc + 1):
            a = R(a0 + 90 * k / arc)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        for u in (-0.34, 0.34):  # two points along the side, pushed out a little
            bow = crown * half * 2 * (1 - (u * 2) ** 2 * 0.6)
            px = (hw if nx > 0 else -hw if nx < 0 else -u * 2 * half * ny) + nx * bow
            py = (hd if ny > 0 else -hd if ny < 0 else u * 2 * half * nx) + ny * bow
            out.append((px, py))
    return out


def loft(name, secs, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.012, lines=None, sub=5):
    """Armour shell: a smooth curve through rounded cross sections dict(z, w, d, c, x=0, y=0).
    `lines` are panel lines cut around it, as fractions of its length (default: one, if long enough)."""
    keys = ('z', 'w', 'd', 'c', 'x', 'y')
    P = [[s.get(k, 0.04 if k == 'c' else 0.0) for k in keys] for s in secs]
    span = abs(P[-1][0] - P[0][0])
    if lines is None:
        lines = (0.34,) if span > 0.42 else ()

    def at(t):  # Catmull-Rom through the sections, t in 0..len-1
        i = min(int(t), len(P) - 2)
        u = t - i
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        return [0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3) for a, b, c, d in zip(p0, p1, p2, p3)]

    ts = [k / sub for k in range((len(P) - 1) * sub + 1)]
    samples = [at(t) for t in ts]
    for f in lines:  # a panel line is three close rings, the middle one sunk
        t = f * (len(P) - 1)
        dt = 0.006 / max(span, 1e-3) * (len(P) - 1)
        lo, mid, hi = at(t - dt), at(t), at(t + dt)
        mid[1] -= 0.011
        mid[2] -= 0.011
        mid.append('line')
        samples = [s for s, tt in zip(samples, ts) if abs(tt - t) > dt * 2.2] + [lo, mid, hi]
        ts = [tt for tt in ts if abs(tt - t) > dt * 2.2] + [t - dt, t, t + dt]
        order = sorted(range(len(ts)), key=lambda k: ts[k])
        samples, ts = [samples[k] for k in order], [ts[k] for k in order]
    # roll the two open ends over so the shell has no knife edge
    e = min(0.014, bevel) if bevel > 0 else 0.0
    if e > 0:
        dirz = 1.0 if samples[-1][0] > samples[0][0] else -1.0
        a, b = list(samples[0]), list(samples[-1])
        for s, sg in ((a, -1), (b, 1)):
            s[0] += sg * dirz * e
            s[1] = max(0.01, s[1] - 2 * e)
            s[2] = max(0.01, s[2] - 2 * e)
        samples = [a] + samples + [b]
    bm = bmesh.new()
    line = bm.verts.layers.float.new('line')
    rings = []
    for smp in samples:
        z, w, d, c, x0, y0 = smp[:6]
        rings.append([bm.verts.new((x0 + px, y0 + py, z)) for px, py in _ring(max(w, 0.01), max(d, 0.01), max(c, 0.004))])
        if len(smp) > 6:
            for v in rings[-1]:
                v[line] = 1.0
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            bm.faces.new((a[i], a[(i + 1) % m], b[(i + 1) % m], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, parent, loc, rot, 0)


def beam(name, a, b, width, depth, mat, parent, bevel=0.003):
    """Bar from a to b. `width` lies in the facing plane, `depth` points along Y (toward the viewer)."""
    a, b = Vector(a), Vector(b)
    zl = (b - a).normalized()
    yl = Vector((0, 1, 0)) - zl * zl.y
    if yl.length < 1e-4:
        yl = Vector((1, 0, 0))
    yl.normalize()
    xl = yl.cross(zl)
    mtx = Matrix((xl, yl, zl)).transposed().to_4x4()
    mtx.translation = (a + b) / 2
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(width, depth, (b - a).length), verts=bm.verts[:])
    return finish(name, bm, mat, parent, bevel=bevel, matrix=mtx)


def seam(parent, pts, width=0.016, depth=0.014, mat=None):
    """Light strip through 3D points."""
    for p, q in zip(pts, pts[1:]):
        beam('Seam', p, q, width, depth, mat or G, parent, bevel=0)


def marker(parent, loc, w=0.1, h=0.03, rot=(0, 0, 0)):
    box('Marker', (w, 0.012, h), RD, parent, loc, rot, bevel=0)


def joint(name, parent, loc, r, length, axis='x'):
    """Bronze drum, dark inner drum, hex hub."""
    cyl(name + ' drum', r, length, T, parent, loc, axis, seg=48, bevel=0.012)
    cyl(name + ' inner', r * 0.66, length * 1.12, F, parent, loc, axis, seg=40)
    cyl(name + ' hub', r * 0.36, length * 1.22, T, parent, loc, axis, seg=32)
    cyl(name + ' bolt', r * 0.16, length * 1.3, F, parent, loc, axis, seg=6, bevel=0.003)
    # two dark grooves around the drum and a ring of cap bolts on each end
    ax = 'xyz'.index(axis)
    for k in (-0.26, 0.26):
        p = list(loc)
        p[ax] += length * k
        torus(name + ' rim', r * 1.0, 0.007, F, parent, tuple(p), axis, seg=40, tseg=6)
    u, v = [i for i in range(3) if i != ax]
    for end in (-1, 1):
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8
            p = list(loc)
            p[ax] += end * length * 0.5
            p[u] += r * 0.82 * math.cos(a)
            p[v] += r * 0.82 * math.sin(a)
            cyl('Bolt', r * 0.07, 0.014, F, parent, tuple(p), axis, seg=6, bevel=0)['anchor'] = tuple(loc)


def bolts(parent, pts, y, r=0.012, mat=None):
    for x, z in pts:
        cyl('Bolt', r, 0.012, mat or F, parent, (x, y, z), 'y', seg=6, bevel=0.002)


def stretch(emp, fz, fxy=1.0, keep=('drum', 'inner', 'hub', 'bolt', 'Bolt', 'rim', 'Marker', 'light', 'Knee cap', 'Gear')):
    """Lengthen (fz) and slim (fxy) every piece hung on a joint, measured in the joint's own space.
    Joint drums, bolts and markers keep their shape and only move."""
    for ob in emp.children:
        if ob.type != 'MESH':
            continue
        if 'anchor' in ob.keys():  # rides with its joint: move the joint's centre, keep the offset from it
            a = Vector(ob['anchor'])
            off = ob.location - a
            ob.location = Vector((a.x * fxy, a.y * fxy, a.z * fz)) + off
            continue
        if any(k in ob.name for k in keep):
            ob.location.z *= fz
            ob.location.x *= fxy
            ob.location.y *= fxy
            continue
        m = ob.matrix_local.copy()
        inv = m.inverted()
        for v in ob.data.vertices:
            q = m @ v.co
            q.z *= fz
            q.x *= fxy
            q.y *= fxy
            v.co = inv @ q


def gear(name, r, teeth, depth, mat, parent, loc, axis='x'):
    """Toothed wheel. Its flat face sits at `loc` and it grows along +axis (x) or toward the viewer (y)."""
    pts = []
    for i in range(teeth * 4):
        a = 2 * math.pi * i / (teeth * 4)
        rr = r if i % 4 < 2 else r * 0.82
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    return plate(name, pts, depth, mat, parent, loc, (0, 0, 90) if axis == 'x' else (0, 0, 0), bevel=0.003, round=0, detail=False)


def hose(name, parent, pts, r=0.016, mat=None):
    """Cable or hydraulic line through 3D points."""
    for a, b in zip(pts, pts[1:]):
        beam(name, a, b, r * 2, r * 2, mat or F, parent, bevel=r * 0.6)


def vents(name, parent, loc, n, size, step, mat=None, rot=(0, 0, 0)):
    for k in range(n):
        box(name, size, mat or F, parent, (loc[0] + step[0] * k, loc[1] + step[1] * k, loc[2] + step[2] * k), rot, bevel=0.003)


def lettering(name, text, size, mat, parent, loc, rot=(0, 0, 0), depth=0.006):
    """Raised lettering that faces the viewer. Only for centre parts: a mirrored side would read backwards."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = text
    cu.size = size
    cu.extrude = depth
    cu.align_x = 'CENTER'
    tmp = bpy.data.objects.new(name + ' src', cu)
    ROOT.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.materials.clear()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ROOT.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = (R(90 + rot[0]), R(rot[1]), R(rot[2]))
    return ob


def mx(pts, s):
    return [(x * s, z) for x, z in pts]


# ------------------------------------------------------------------------------------------
# the Sentinel
# ------------------------------------------------------------------------------------------
rig = empty('Sentinel')

# ---- pelvis --------------------------------------------------------------------------------
pelvis = empty('pelvis', rig, (0, 0, 2.4))
box('Hip block', (0.6, 0.34, 0.26), F, pelvis, (0, 0.02, 0), bevel=0.03)
cyl('Hip axle', 0.09, 0.9, F, pelvis, (0, 0, 0), 'x')
plate('Belt plate', [(-0.3, 0.14), (0.3, 0.14), (0.35, 0.04), (0.2, -0.07), (-0.2, -0.07), (-0.35, 0.04)], 0.09, A2, pelvis, (0, -0.15, 0.12), inset=0.025)
plate('Codpiece', [(-0.13, 0.1), (0.13, 0.1), (0.17, -0.06), (0.08, -0.4), (-0.08, -0.4), (-0.17, -0.06)], 0.13, A, pelvis, (0, -0.16, -0.04), (6, 0, 0), inset=0.035)
plate('Codpiece rib', [(-0.05, 0.02), (0.05, 0.02), (0.035, -0.3), (-0.035, -0.3)], 0.03, A2, pelvis, (0, -0.285, -0.04), (6, 0, 0), inset=0.008, bevel=0.005)
plate('Tail plate', [(-0.2, 0.14), (0.2, 0.14), (0.16, -0.02), (0.07, -0.26), (-0.07, -0.26), (-0.16, -0.02)], 0.1, A2, pelvis, (0, 0.28, 0), inset=0.02)
cyl('Waist ring', 0.22, 0.06, T, pelvis, (0, 0.02, 0.17))
gear('Waist gear', 0.25, 22, 0.03, F, pelvis, (0, 0.02, 0.13), 'y').rotation_euler = (R(90), 0, 0)
for s in (1, -1):
    plate('Hip skirt', mx([(0.22, 0.16), (0.44, 0.1), (0.5, -0.1), (0.36, -0.2), (0.24, -0.06)], s), 0.09, A, pelvis, (0, -0.13, 0.02), (0, 0, 0), inset=0.02)
    plate('Hip guard', mx([(0.3, 0.1), (0.56, 0.06), (0.6, -0.2), (0.5, -0.42), (0.36, -0.34), (0.3, -0.12)], s), 0.06, A, pelvis, (0, -0.21, 0.0), (4, s * 14, 0), inset=0.02, bevel=0.01)
    plate('Hip guard panel', mx([(0.36, 0.02), (0.52, 0.0), (0.54, -0.18), (0.47, -0.3), (0.38, -0.24)], s), 0.02, A2, pelvis, (0, -0.268, 0.0), (4, s * 14, 0), inset=0.008, bevel=0.004)
    hose('Hip hose', pelvis, [(s * 0.24, 0.16, 0.14), (s * 0.34, 0.2, 0.0), (s * 0.3, 0.16, -0.12)], 0.018)
    cyl('Belt piston', 0.022, 0.2, T, pelvis, (s * 0.17, -0.1, 0.2), 'z', rot=(0, s * 14, 0), seg=16, bevel=0.003)

# ---- abdomen -------------------------------------------------------------------------------
abdomen = empty('abdomen', pelvis, (0, 0, 0.2))
cyl('Spine column', 0.13, 0.76, F, abdomen, (0, 0.03, 0.35))
for z in (0.1, 0.3, 0.5):
    torus('Spine ring', 0.135, 0.014, T, abdomen, (0, 0.03, z), 'z')
for i, (w, z, mat) in enumerate([(0.27, 0.59, A2), (0.24, 0.45, A2), (0.21, 0.31, A2), (0.18, 0.17, A2)]):
    pts = [(-w, 0.06), (w, 0.06), (w + 0.035, 0.0), (w - 0.05, -0.062), (0.0, -0.088), (-w + 0.05, -0.062), (-w - 0.035, 0.0)]
    plate('Ab plate %d' % (i + 1), pts, 0.07, mat, abdomen, (0, -0.15 - (0.012 * (3 - i)), z), (-3, 0, 0), inset=0.02)
    plate('Ab key %d' % (i + 1), [(-0.07, 0.035), (0.07, 0.035), (0.045, -0.05), (-0.045, -0.05)], 0.02, A, abdomen, (0, -0.222 - (0.012 * (3 - i)), z + 0.005), (-3, 0, 0), inset=0.008, bevel=0.004)
for s in (1, -1):
    loft('Flank', [dict(z=0.0, w=0.12, d=0.26, c=0.03), dict(z=0.7, w=0.16, d=0.34, c=0.04)], F, abdomen, (s * 0.24, 0.04, 0))
    for k, z in enumerate((0.1, 0.27, 0.44, 0.6)):
        box('Flank rib', (0.05, 0.28, 0.09), A, abdomen, (s * (0.275 + k * 0.012), 0.02, z), (0, s * -10, 0), bevel=0.015)
    cyl('Waist piston', 0.024, 0.62, T, abdomen, (s * 0.15, -0.1, 0.33), 'z', rot=(0, s * -6, 0), seg=16, bevel=0.003)
    hose('Ab hose', abdomen, [(s * 0.2, -0.13, 0.66), (s * 0.23, -0.17, 0.4), (s * 0.19, -0.14, 0.08)], 0.014)
    hose('Ab hose', abdomen, [(s * 0.24, -0.08, 0.66), (s * 0.28, -0.11, 0.36), (s * 0.23, -0.08, 0.06)], 0.012)
    cyl('Waist piston sleeve', 0.036, 0.22, F, abdomen, (s * 0.142, -0.1, 0.16), 'z', rot=(0, s * -6, 0), seg=16, bevel=0.004)

# ---- chest ---------------------------------------------------------------------------------
chest = empty('chest', abdomen, (0, 0, 0.7))  # world z 3.15
CZ = 0.27  # core height on the chest
loft('Rib cage', [dict(z=-0.02, w=0.5, d=0.34, c=0.07), dict(z=0.3, w=1.12, d=0.5, c=0.1), dict(z=0.62, w=1.04, d=0.44, c=0.1)], F, chest)
arc = [(0.21 * math.cos(R(a)), CZ + 0.21 * math.sin(R(a))) for a in (-38, -10, 20, 50, 80)]
pec = [(0.036, 0.66), (0.4, 0.72), (0.56, 0.61), (0.55, 0.26), (0.37, 0.0), (0.17, -0.05)] + arc
lower = [(0.03, -0.01), (0.19, -0.03), (0.37, 0.03), (0.34, -0.1), (0.14, -0.15), (0.03, -0.1)]
for s in (1, -1):
    plate('Pectoral', mx(pec, s * 1.22), 0.17, A, chest, (0, -0.16, 0), (-6, s * 9, 0), inset=0.04, bevel=0.014)
    plate('Pectoral panel', mx([(0.26, 0.6), (0.4, 0.62), (0.49, 0.54), (0.48, 0.34), (0.3, 0.34)], s * 1.22), 0.02, A2, chest, (s * 0.012, -0.323, 0.0), (-6, s * 9, 0), inset=0.008, bevel=0.004)
    plate('Pectoral armour', mx([(0.08, 0.6), (0.3, 0.64), (0.26, 0.42), (0.1, 0.36)], s * 1.22), 0.03, A, chest, (s * 0.01, -0.325, 0.0), (-6, s * 9, 0), inset=0.01, bevel=0.005)
    for k in range(3):
        beam('Rib strut', (s * (0.12 + k * 0.09), -0.2, 0.0), (s * (0.2 + k * 0.1), -0.24, -0.12), 0.035, 0.03, F, chest, bevel=0.006)
    vents('Intake', chest, (s * 0.6, -0.12, 0.42), 4, (0.03, 0.2, 0.03), (0, 0, -0.055), F, (0, s * 12, 0))
    cyl('Thruster', 0.1, 0.16, F, chest, (s * 0.2, 0.5, 0.36), 'y', seg=32, r2=0.07)
    cyl('Thruster ring', 0.11, 0.03, T, chest, (s * 0.2, 0.57, 0.36), 'y', seg=32)
    marker(chest, (s * 0.45, -0.325, 0.565), 0.09, 0.026, (-6, s * 9, s * -38))
    plate('Lower rib plate', mx(lower, s), 0.1, A2, chest, (0, -0.17, 0), (-4, s * 6, 0), inset=0.02)
    marker(chest, (s * 0.17, -0.275, -0.035), 0.085, 0.026, (-4, s * 6, s * 6))
    plate('Collar', mx([(0.1, 0.64), (0.5, 0.56), (0.52, 0.63), (0.3, 0.72), (0.13, 0.78)], s), 0.3, A2, chest, (0, 0.16, 0), inset=0.03)
    for k in range(3):
        box('Side vent', (0.08, 0.3, 0.05), A2, chest, (s * (0.47 - k * 0.04), 0.0, 0.2 - k * 0.075), (0, s * 18, 0), bevel=0.01)
    cyl('Neck cable', 0.03, 0.34, F, chest, (s * 0.15, -0.02, 0.76), 'z', rot=(0, s * 22, 0), seg=14, bevel=0.004)
plate('Sternum', [(-0.07, 0.68), (0.07, 0.68), (0.045, 0.5), (0.0, 0.47), (-0.045, 0.5)], 0.13, A2, chest, (0, -0.2, 0), (-6, 0, 0), inset=0.015)
box('Sternum light', (0.03, 0.012, 0.1), G, chest, (0, -0.338, 0.6), (-6, 0, 0), bevel=0)
lettering('Unit mark', 'SN-01', 0.07, G, chest, (0.37, -0.36, 0.44), (-6, 0, 9))
lettering('Name mark', 'KYVERN', 0.075, T, chest, (0, 0.425, 0.5), (0, 0, 180))
for k in range(3):
    box('Hazard stripe', (0.03, 0.012, 0.09), T, chest, (-0.3 - k * 0.05, -0.345, 0.46), (-6, -9, 24), bevel=0.002)
cyl('Shoulder yoke', 0.09, 1.54, F, chest, (0, 0.02, 0.47), 'x')
plate('Back plate', [(-0.42, 0.66), (0.42, 0.66), (0.3, 0.02), (-0.3, 0.02)], 0.1, A, chest, (0, 0.32, 0), inset=0.03)
loft('Back pack', [dict(z=0.05, w=0.44, d=0.18, c=0.05), dict(z=0.38, w=0.6, d=0.24, c=0.06), dict(z=0.6, w=0.46, d=0.18, c=0.05)], A2, chest, (0, 0.36, 0))

# ---- core ----------------------------------------------------------------------------------
core = empty('core', chest, (0, -0.2, CZ), (-6, 0, 0))
cyl('Reactor seat', 0.235, 0.1, F, core, (0, 0.0, 0), 'y', seg=56)
cyl('Reactor well', 0.15, 0.02, VIS, core, (0, -0.045, 0), 'y', seg=48, bevel=0)
torus('Emitter seam', 0.2, 0.007, G, core, (0, -0.06, 0))
torus('Housing ring', 0.16, 0.026, T, core, (0, -0.07, 0))
for i in range(8):
    a = i * math.pi / 4
    box('Housing lug', (0.03, 0.03, 0.05), F, core, (0.16 * math.sin(a), -0.085, 0.16 * math.cos(a)), (0, -math.degrees(a), 0), bevel=0.004)
sphere('Reactor', 0.062, CORE, core, (0, -0.09, 0))
torus('Orbit ring 1', 0.105, 0.005, T, core, (0, -0.09, 0), rot=(24, 30, 0))
torus('Orbit ring 2', 0.118, 0.005, T, core, (0, -0.09, 0), rot=(-30, -40, 0))
torus('Orbit ring 3', 0.09, 0.004, T, core, (0, -0.09, 0), rot=(70, 10, 0))

# ---- helm ----------------------------------------------------------------------------------
helm = empty('helm', chest, (0, 0, 0.66))  # world z 3.81
cyl('Neck', 0.1, 0.26, F, helm, (0, 0.02, 0.02))
for z in (-0.04, 0.03, 0.1):
    torus('Neck ring', 0.105, 0.013, T if z == 0.03 else F, helm, (0, 0.02, z), 'z')
# The face is Kyvern's own: two angled eyes under a V brow, a nose ridge, cheek plates, a mouth and
# chin, a three-blade crown (the Kyvern mark) and swept-back wing fins at the temples.
loft('Skull', [dict(z=0.1, w=0.25, d=0.3, c=0.07, y=0.02), dict(z=0.24, w=0.33, d=0.38, c=0.1, y=0.02), dict(z=0.42, w=0.335, d=0.41, c=0.13, y=0.035), dict(z=0.53, w=0.25, d=0.34, c=0.11, y=0.06), dict(z=0.575, w=0.12, d=0.2, c=0.05, y=0.08)], A, helm, bevel=0.02, lines=())
# ---- face -------------------------------------------------------------------------------
# One design, followed through: a knight's face of small layered plates that wrap around the
# head. Round lens eyes sit deep under a heavy two-layer brow, cheekbone plates step back to
# the jaw hinge, and the mouth is a closed, stern line between two lip plates over a split chin.
FACE_R = 0.165  # the face wraps a cylinder of this radius


def fplate(name, pts, depth, mat, y, tilt=-3, **kw):
    kw.setdefault('detail', False)
    kw.setdefault('round', 0.006)
    ob = plate(name, pts, depth, mat, helm, (0, y, 0), (0, 0, 0), **kw)
    for v in ob.data.vertices:
        v.co.y += FACE_R - math.sqrt(max(FACE_R * FACE_R - v.co.x * v.co.x, 0.0006))
    ob.rotation_euler.x = R(tilt)
    return ob


def wrap(x):  # how far back the face surface sits at this x
    return FACE_R - math.sqrt(max(FACE_R * FACE_R - x * x, 0.0006))


FACE = arg('--face', os.environ.get('SENTINEL_FACE', 'knight'))


def face_knight():
    """PR #6 face: layered knight plates (retired, kept to compare)."""
    fplate('Face core', [(-0.132, 0.345), (0.132, 0.345), (0.132, 0.2), (0.092, 0.09), (0.04, 0.038), (-0.04, 0.038), (-0.092, 0.09), (-0.132, 0.2)], 0.03, F, -0.148, inset=0.008)
    fplate('Forehead plate', [(-0.03, 0.352), (0.03, 0.352), (0.022, 0.302), (0.0, 0.286), (-0.022, 0.302)], 0.056, A2, -0.186, inset=0.012)
    fplate('Nose bridge', [(-0.013, 0.294), (0.013, 0.294), (0.021, 0.216), (0.012, 0.198), (-0.012, 0.198), (-0.021, 0.216)], 0.058, A2, -0.19, inset=0.012)
    for s in (1, -1):
        fplate('Brow ridge', mx([(0.012, 0.302), (0.036, 0.336), (0.132, 0.346), (0.138, 0.314), (0.062, 0.296), (0.02, 0.284)], s), 0.064, A, -0.186, tilt=-8, inset=0.014)
        fplate('Brow crest', mx([(0.04, 0.352), (0.132, 0.362), (0.152, 0.402), (0.052, 0.378)], s), 0.044, A2, -0.182, tilt=-10, inset=0.01)
        # the lids close the round lens down to a narrow, level stare
        fplate('Eyelid', mx([(0.026, 0.292), (0.114, 0.304), (0.116, 0.281), (0.03, 0.2685)], s), 0.04, A, -0.184, inset=0.008)
        fplate('Eye rim', mx([(0.03, 0.247), (0.116, 0.255), (0.12, 0.228), (0.034, 0.218)], s), 0.038, A2, -0.18, inset=0.008)
        fplate('Upper lip', mx([(0.002, 0.192), (0.03, 0.196), (0.064, 0.176), (0.06, 0.15), (0.002, 0.157)], s), 0.048, A2, -0.19, tilt=2, inset=0.012)
        fplate('Lower lip', mx([(0.002, 0.152), (0.05, 0.145), (0.04, 0.12), (0.002, 0.117)], s), 0.042, A, -0.188, tilt=5, inset=0.01)
        fplate('Nose guard', mx([(0.02, 0.252), (0.036, 0.236), (0.04, 0.204), (0.024, 0.2)], s), 0.04, A, -0.19, inset=0.008)
        fplate('Cheek plate 1', mx([(0.044, 0.214), (0.12, 0.226), (0.126, 0.19), (0.052, 0.178)], s), 0.042, A2, -0.178, inset=0.01)
        fplate('Cheek plate 2', mx([(0.064, 0.176), (0.128, 0.188), (0.12, 0.146), (0.074, 0.132)], s), 0.038, A, -0.176, inset=0.01)
        fplate('Cheek plate 3', mx([(0.076, 0.13), (0.119, 0.142), (0.102, 0.096), (0.072, 0.082)], s), 0.034, A2, -0.174, inset=0.008)
        fplate('Chin half', mx([(0.004, 0.112), (0.046, 0.112), (0.052, 0.076), (0.03, 0.044), (0.004, 0.04)], s), 0.052, A, -0.186, tilt=5, inset=0.012)
        fplate('Jaw line', mx([(0.05, 0.11), (0.072, 0.126), (0.1, 0.092), (0.062, 0.05), (0.036, 0.042)], s), 0.032, A2, -0.172, tilt=4, inset=0.008)
        # the eye: a lit lens in a dark housing with a bronze bezel
        ex, ez = s * 0.068, 0.262
        ey = -0.17 + wrap(ex)
        cyl('Eye housing', 0.034, 0.03, F, helm, (ex, ey, ez), 'y', seg=28, bevel=0.004)
        torus('Eye bezel', 0.027, 0.0055, T, helm, (ex, ey - 0.016, ez), 'y', seg=28, tseg=8)
        sphere('Eye light', 0.021, G, helm, (ex, ey - 0.004, ez))
        plate('Skull plate', mx([(-0.11, 0.41), (0.1, 0.47), (0.2, 0.37), (0.17, 0.2), (-0.07, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.02)
        # crown: three blades rising from the brow, the outer two swept outward
        plate('Crown blade', mx([(0.04, 0.385), (0.1, 0.4), (0.19, 0.56), (0.085, 0.455)], s), 0.03, T, helm, (0, -0.2, 0.0), (-7, 0, 0), inset=0.008, round=0.006, detail=False)
        # temple fins: three stacked blades swept back like his wings
        cyl('Ear drum', 0.07, 0.05, F, helm, (s * 0.18, 0.04, 0.29), 'x', seg=32)
        cyl('Ear cap', 0.042, 0.07, T, helm, (s * 0.185, 0.04, 0.29), 'x', seg=24)
        for k in range(3):
            ln = 0.4 - k * 0.08
            fin = [(0.0, 0.03), (0.06, 0.055), (ln, 0.11 - k * 0.02), (ln * 0.55, 0.02), (0.05, -0.03)]
            plate('Temple fin %d' % (k + 1), mx(fin, s), 0.018, A2 if k % 2 else A, helm, (s * (0.2 + k * 0.012), 0.03, 0.31 - k * 0.062), (0, 0, s * 90), inset=0.006, round=0.006, detail=False)
        plate('Jaw guard', mx([(-0.11, 0.09), (0.1, 0.07), (0.12, -0.02), (0.02, -0.09), (-0.1, -0.03)], s), 0.03, A, helm, (s * 0.155, -0.05, 0.17), (0, s * -6, s * 76), inset=0.01, round=0.012, detail=False)
    plate('Crown blade', [(0.0, 0.37), (0.045, 0.44), (0.0, 0.64), (-0.045, 0.44)], 0.036, T, helm, (0, -0.205, 0.0), (-7, 0, 0), inset=0.01, round=0.006, detail=False)
    ridge = [(-0.17, 0.5), (-0.1, 0.585), (0.04, 0.625), (0.17, 0.6), (0.27, 0.5), (0.3, 0.36), (0.24, 0.36), (0.2, 0.5), (0.12, 0.56), (0.02, 0.575), (-0.1, 0.53)]
    plate('Skull ridge', ridge, 0.05, A2, helm, (-0.025, 0.03, 0.0), (0, 0, 90), inset=0.014, round=0.012, detail=False)
    plate('Crown light', [(0.0, 0.405), (0.013, 0.45), (0.0, 0.53), (-0.013, 0.45)], 0.041, G, helm, (0, -0.205, 0.0), (-7, 0, 0), round=0, detail=False)


def arc(name, rad, tube, a0, a1, mat, parent, loc=(0, 0, 0), axis='y', rot=(0, 0, 0), seg=40, tseg=10):
    """Part of a torus, from angle a0 to a1 (degrees, 0 = +X, 90 = up) with closed ends."""
    bm = bmesh.new()
    rings = []
    for i in range(seg + 1):
        a = R(a0 + (a1 - a0) * i / seg)
        ring = []
        for j in range(tseg):
            b = 2 * math.pi * j / tseg
            rr = rad + tube * math.cos(b)
            ring.append(bm.verts.new(AXIS[axis] @ Vector((rr * math.cos(a), rr * math.sin(a), tube * math.sin(b)))))
        rings.append(ring)
    for i in range(seg):
        for j in range(tseg):
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][(j + 1) % tseg], rings[i][(j + 1) % tseg]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, parent, loc, rot, bevel=0)


def face_halo():
    """Calm and clean: one smooth face shell, two big round lenses with nothing over them, a single
    light line for a mouth, the Kyvern mark inlaid flat on the forehead, round ear discs and a
    bronze halo arc behind the head."""
    fplate('Face shell', [(-0.128, 0.352), (0.128, 0.352), (0.14, 0.24), (0.118, 0.12), (0.07, 0.056), (-0.07, 0.056), (-0.118, 0.12), (-0.14, 0.24)], 0.036, A2, -0.162, round=0.045, inset=0.012)
    fplate('Brow line', [(-0.112, 0.312), (0.112, 0.312), (0.112, 0.304), (-0.112, 0.304)], 0.04, A, -0.162, round=0.003, inset=0.003)
    # the Kyvern mark: three small blades laid flat into the forehead, not standing up
    fplate('Mark blade', [(0.0, 0.318), (0.012, 0.332), (0.0, 0.35), (-0.012, 0.332)], 0.042, T, -0.162, round=0.002, inset=0.003)
    fplate('Mark light', [(0.0, 0.325), (0.005, 0.333), (0.0, 0.343), (-0.005, 0.333)], 0.044, G, -0.162, round=0, inset=0.002)
    fplate('Mouth slot', [(-0.034, 0.134), (0.034, 0.134), (0.03, 0.118), (-0.03, 0.118)], 0.04, F, -0.162, round=0.006, inset=0.004)
    fplate('Mouth light', [(-0.026, 0.128), (0.026, 0.128), (0.026, 0.124), (-0.026, 0.124)], 0.042, G, -0.162, round=0.002, inset=0.002)
    for s in (1, -1):
        fplate('Cheek pad', mx([(0.084, 0.2), (0.134, 0.214), (0.122, 0.13), (0.09, 0.112)], s), 0.044, A, -0.162, round=0.016, inset=0.01)
        ex, ez = s * 0.064, 0.248
        ey = -0.2 + wrap(ex)
        cyl('Eye socket', 0.036, 0.012, F, helm, (ex, ey, ez), 'y', seg=40, bevel=0.003)
        torus('Eye bezel', 0.036, 0.005, T, helm, (ex, ey - 0.006, ez), 'y', seg=40, tseg=8)
        sphere('Eye light', 0.025, G, helm, (ex, ey + 0.008, ez))
        plate('Skull plate', mx([(-0.11, 0.41), (0.1, 0.47), (0.2, 0.37), (0.17, 0.2), (-0.07, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.03)
        cyl('Ear disc', 0.078, 0.05, A, helm, (s * 0.178, 0.03, 0.27), 'x', seg=40, bevel=0.01)
        torus('Ear ring', 0.06, 0.007, T, helm, (s * 0.205, 0.03, 0.27), 'x', seg=40, tseg=8)
        cyl('Ear light', 0.022, 0.012, G, helm, (s * 0.205, 0.03, 0.27), 'x', seg=24, bevel=0)
        box('Halo strut', (0.06, 0.03, 0.03), F, helm, (s * 0.235, 0.09, 0.27), bevel=0.006)
    # halo: an arc over and around the head, standing behind it
    arc('Halo', 0.265, 0.011, -18, 198, T, helm, (0, 0.1, 0.27), 'y')
    arc('Halo light', 0.265, 0.004, 20, 160, G, helm, (0, 0.088, 0.27), 'y')


def face_prism():
    """Geometric: a hexagonal face with a light seam down the middle, hexagonal lenses, angled
    cheek facets, a hex badge on the forehead and hex ear plates."""
    fplate('Face shell', [(-0.07, 0.362), (0.07, 0.362), (0.142, 0.27), (0.13, 0.15), (0.062, 0.058), (-0.062, 0.058), (-0.13, 0.15), (-0.142, 0.27)], 0.034, A, -0.162, round=0.008, inset=0.01)
    fplate('Centre seam', [(-0.004, 0.352), (0.004, 0.352), (0.004, 0.066), (-0.004, 0.066)], 0.04, G, -0.162, round=0, inset=0.002)
    hexa = [(0.03 * math.cos(R(a)), 0.33 + 0.03 * math.sin(R(a))) for a in range(90, 450, 60)]
    fplate('Forehead badge', hexa, 0.044, T, -0.162, round=0.003, inset=0.004)
    fplate('Badge light', [(x * 0.5, 0.33 + (z - 0.33) * 0.5) for x, z in hexa], 0.047, G, -0.162, round=0, inset=0.002)
    fplate('Mouth bar', [(-0.05, 0.128), (0.05, 0.128), (0.04, 0.112), (-0.04, 0.112)], 0.042, A2, -0.162, round=0.003, inset=0.005)
    for s in (1, -1):
        fplate('Brow facet', mx([(0.012, 0.3), (0.13, 0.31), (0.138, 0.29), (0.02, 0.288)], s), 0.04, A2, -0.162, round=0.002, inset=0.004)
        fplate('Cheek facet', mx([(0.036, 0.205), (0.132, 0.2), (0.122, 0.15), (0.066, 0.095)], s), 0.044, A2, -0.162, round=0.004, inset=0.008)
        fplate('Jaw facet', mx([(0.012, 0.1), (0.058, 0.098), (0.096, 0.13), (0.06, 0.07), (0.012, 0.066)], s), 0.04, A2, -0.162, round=0.004, inset=0.006)
        ex, ez = s * 0.07, 0.25
        ey = -0.196 + wrap(ex)
        cyl('Eye housing', 0.04, 0.014, T, helm, (ex, ey, ez), 'y', rot=(0, 30, 0), seg=6, bevel=0.003)
        cyl('Eye light', 0.03, 0.02, G, helm, (ex, ey - 0.002, ez), 'y', rot=(0, 30, 0), seg=6, bevel=0.002)
        cyl('Ear plate', 0.082, 0.05, A2, helm, (s * 0.178, 0.03, 0.27), 'x', rot=(30, 0, 0), seg=6, bevel=0.008)
        cyl('Ear hex', 0.05, 0.02, T, helm, (s * 0.205, 0.03, 0.27), 'x', rot=(30, 0, 0), seg=6, bevel=0.004)
        cyl('Ear light', 0.024, 0.026, G, helm, (s * 0.207, 0.03, 0.27), 'x', rot=(30, 0, 0), seg=6, bevel=0)
        plate('Skull facet', mx([(-0.1, 0.38), (0.08, 0.44), (0.16, 0.36), (0.12, 0.25), (-0.06, 0.25)], s), 0.02, A2, helm, (s * 0.16, 0.03, 0.0), (0, 0, s * 90), inset=0.006, round=0.006)


def face_aperture():
    """Optics: a two-piece face (smooth upper mask, rounded jaw) split by one light line, camera-
    aperture eyes with an iris ring, soft bronze brows that give him expression, and round
    wheel ears with vents. A light seam runs flat over the top of the head."""
    fplate('Upper face', [(-0.132, 0.35), (0.132, 0.35), (0.14, 0.24), (0.12, 0.152), (-0.12, 0.152), (-0.14, 0.24)], 0.034, A2, -0.162, round=0.03, inset=0.012)
    fplate('Mouth line', [(-0.1, 0.15), (0.1, 0.15), (0.096, 0.14), (-0.096, 0.14)], 0.04, G, -0.162, round=0.003, inset=0.002)
    fplate('Jaw', [(-0.112, 0.138), (0.112, 0.138), (0.092, 0.085), (0.05, 0.055), (-0.05, 0.055), (-0.092, 0.085)], 0.036, A, -0.162, tilt=1, round=0.03, inset=0.012)
    fplate('Chin light', [(-0.014, 0.072), (0.014, 0.072), (0.014, 0.066), (-0.014, 0.066)], 0.038, G, -0.162, tilt=1, round=0.002, inset=0.002)
    seam(helm, [(0, -0.2, 0.352), (0, -0.175, 0.47), (0, -0.07, 0.565), (0, 0.08, 0.588), (0, 0.22, 0.53)], width=0.012, depth=0.01, mat=G)
    for s in (1, -1):
        ex, ez = s * 0.066, 0.246
        ey = -0.198 + wrap(ex)
        cyl('Eye socket', 0.04, 0.012, F, helm, (ex, ey, ez), 'y', seg=40, bevel=0.003)
        torus('Eye bezel', 0.039, 0.0055, T, helm, (ex, ey - 0.006, ez), 'y', seg=40, tseg=8)
        torus('Eye iris', 0.022, 0.004, G, helm, (ex, ey - 0.004, ez), 'y', seg=32, tseg=8)
        for k in range(6):  # aperture blades closing toward the iris
            a = R(k * 60 + 15)
            cyl('Aperture blade', 0.012, 0.006, F, helm, (ex + 0.03 * math.cos(a), ey - 0.003, ez + 0.03 * math.sin(a)), 'y', seg=3, rot=(0, -k * 60, 0), bevel=0)
        sphere('Eye light', 0.009, G, helm, (ex, ey - 0.002, ez))
        # brow: a soft bronze arc over each eye, lifted at the outer end
        arc('Brow', 0.064, 0.008, 30 if s > 0 else 30, 150 if s > 0 else 150, T, helm, (ex, ey - 0.012, ez + 0.002), 'y', rot=(0, s * 12, 0))
        cyl('Ear wheel', 0.085, 0.05, F, helm, (s * 0.178, 0.03, 0.27), 'x', seg=48, bevel=0.01)
        torus('Ear tyre', 0.075, 0.011, A2, helm, (s * 0.2, 0.03, 0.27), 'x', seg=48, tseg=10)
        cyl('Ear hub', 0.034, 0.03, T, helm, (s * 0.205, 0.03, 0.27), 'x', seg=32, bevel=0.004)
        cyl('Ear light', 0.014, 0.034, G, helm, (s * 0.206, 0.03, 0.27), 'x', seg=24, bevel=0)
        plate('Skull plate', mx([(-0.1, 0.4), (0.08, 0.45), (0.17, 0.38), (0.15, 0.2), (-0.06, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.03)


def face_vanguard():
    """Hero: a calm humanoid face in smooth single pieces. Open almond eyes (no lids, no heavy
    brow), a soft nose ridge, full rounded cheeks, a sculpted closed mouth and a rounded chin.
    The Kyvern mark sits small on the forehead; the ears are rounded guards with a light slit."""
    fplate('Face core', [(-0.13, 0.345), (0.13, 0.345), (0.136, 0.2), (0.1, 0.09), (0.05, 0.05), (-0.05, 0.05), (-0.1, 0.09), (-0.136, 0.2)], 0.03, F, -0.162, round=0.03, inset=0.008)
    fplate('Mark blade', [(0.0, 0.3), (0.011, 0.316), (0.0, 0.338), (-0.011, 0.316)], 0.05, T, -0.162, round=0.002, inset=0.003)
    fplate('Mark light', [(0.0, 0.307), (0.0045, 0.317), (0.0, 0.33), (-0.0045, 0.317)], 0.052, G, -0.162, round=0, inset=0.002)
    fplate('Nose', [(-0.012, 0.288), (0.012, 0.288), (0.02, 0.2), (0.011, 0.186), (-0.011, 0.186), (-0.02, 0.2)], 0.054, A2, -0.162, round=0.01, inset=0.01)
    fplate('Mouth', [(-0.044, 0.152), (0.044, 0.152), (0.054, 0.137), (0.038, 0.12), (-0.038, 0.12), (-0.054, 0.137)], 0.046, A2, -0.162, tilt=2, round=0.012, inset=0.01)
    fplate('Mouth line', [(-0.046, 0.138), (0.046, 0.138), (0.044, 0.134), (-0.044, 0.134)], 0.05, F, -0.162, tilt=2, round=0.002, inset=0.002)
    fplate('Chin', [(-0.044, 0.112), (0.044, 0.112), (0.042, 0.076), (0.024, 0.058), (-0.024, 0.058), (-0.042, 0.076)], 0.048, A2, -0.162, tilt=4, round=0.016, inset=0.012)
    for s in (1, -1):
        eye = mx([(0.03, 0.254), (0.05, 0.272), (0.094, 0.274), (0.112, 0.26), (0.096, 0.238), (0.046, 0.236)], s)
        ec = s * 0.072  # flat eye pieces, turned to follow the face
        loc = (ec, -0.162 + wrap(ec) + 0.004, 0.0)
        ang = math.degrees(math.asin(ec / FACE_R))
        flat = [(x - ec, z) for x, z in eye]
        e1 = plate('Eye socket', offset(flat, -0.007), 0.036, F, helm, loc, (-3, 0, ang), inset=0.003, round=0.004, detail=False)
        e2 = plate('Eye light', flat, 0.042, G, helm, loc, (-3, 0, ang), inset=0.003, round=0.004, detail=False)
        fplate('Cheek', mx([(0.03, 0.226), (0.13, 0.228), (0.128, 0.17), (0.092, 0.1), (0.056, 0.13), (0.034, 0.186)], s), 0.044, A2, -0.162, round=0.03, inset=0.012)
        fplate('Jaw', mx([(0.06, 0.12), (0.1, 0.1), (0.07, 0.06), (0.046, 0.07), (0.05, 0.11)], s), 0.04, A, -0.162, tilt=3, round=0.012, inset=0.008)
        plate('Skull plate', mx([(-0.11, 0.41), (0.1, 0.47), (0.2, 0.37), (0.17, 0.2), (-0.07, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.03)
        plate('Ear guard', mx([(-0.09, 0.36), (0.07, 0.36), (0.09, 0.3), (0.07, 0.18), (-0.06, 0.18), (-0.09, 0.24)], s), 0.04, A2, helm, (s * 0.165, 0.03, 0.0), (0, 0, s * 90), inset=0.01, round=0.03, detail=False)
        plate('Ear rim', mx([(-0.07, 0.34), (0.05, 0.34), (0.065, 0.3), (0.05, 0.2), (-0.05, 0.2), (-0.07, 0.24)], s), 0.05, T, helm, (s * 0.165, 0.03, 0.0), (0, 0, s * 90), inset=0.006, round=0.024, detail=False)
        plate('Ear core', mx([(-0.05, 0.325), (0.035, 0.325), (0.045, 0.29), (0.035, 0.215), (-0.035, 0.215), (-0.05, 0.25)], s), 0.056, A, helm, (s * 0.165, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.02, detail=False)
        plate('Ear light', mx([(-0.006, 0.3), (0.006, 0.3), (0.006, 0.24), (-0.006, 0.24)], s), 0.06, G, helm, (s * 0.165, 0.03, 0.0), (0, 0, s * 90), round=0.003, detail=False)


def fflat(name, pts, depth, mat, cx, y=-0.162, tilt=-3, **kw):
    """A flat face piece centred at x=cx, set on the face curve and turned to follow it."""
    kw.setdefault('detail', False)
    kw.setdefault('round', 0.004)
    ang = math.degrees(math.asin(max(-0.95, min(0.95, cx / FACE_R))))
    return plate(name, [(x - cx, z) for x, z in pts], depth, mat, helm, (cx, y + wrap(cx), 0.0), (tilt, 0, ang), **kw)


def side(name, pts, depth, mat, s, x=0.165, y=0.03, **kw):
    """A plate on the side of the head; u in pts runs backward (negative u points forward)."""
    kw.setdefault('detail', False)
    return plate(name, mx(pts, s), depth, mat, helm, (s * x, y, 0.0), (0, 0, s * 90), **kw)


def keel(name, pts, width, mat, y=-0.165, **kw):
    """A blade standing on the centre line, pts are (forward, z); forward runs toward the viewer."""
    kw.setdefault('detail', False)
    kw.setdefault('round', 0.004)
    return plate(name, [(-f, z) for f, z in pts], width, mat, helm, (width / 2, y, 0.0), (0, 0, 90), **kw)


def glow_eye(pts, cx, s, core_scale=0.45, rim=0.008, y=-0.162):
    """Layered eye: dark recessed socket, bronze rim, lit lens and a white-hot core."""
    fflat('Eye socket', offset(pts, -rim - 0.006), 0.03, F, cx, y)
    fflat('Eye rim', offset(pts, -rim), 0.038, T, cx, y, inset=0.003)
    fflat('Eye light', pts, 0.042, G, cx, y, inset=0.002)
    c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    fflat('Eye core', [(c[0] + (x - c[0]) * core_scale, c[1] + (z - c[1]) * core_scale) for x, z in pts], 0.045, CORE, cx, y, round=0.002)


def face_warden():
    """Heroic knight-commander: a layered helm that comes down to a sharp peak between tall,
    determined eyes, stacked cheek guards angled forward, a broad square chin and side guards
    that sweep forward and down along the jaw."""
    fplate('Face core', [(-0.132, 0.345), (0.132, 0.345), (0.136, 0.2), (0.1, 0.07), (0.06, 0.045), (-0.06, 0.045), (-0.1, 0.07), (-0.136, 0.2)], 0.03, F, -0.162, round=0.01, inset=0.006)
    fplate('Helm peak', [(-0.142, 0.372), (0.142, 0.372), (0.138, 0.318), (0.036, 0.296), (0.0, 0.25), (-0.036, 0.296), (-0.138, 0.318)], 0.052, A, -0.162, tilt=2, round=0.006, inset=0.012)
    fplate('Helm peak trim', [(-0.11, 0.386), (0.11, 0.386), (0.1, 0.35), (0.018, 0.33), (0.0, 0.3), (-0.018, 0.33), (-0.1, 0.35)], 0.06, A2, -0.162, tilt=3, round=0.005, inset=0.01)
    fplate('Peak edge', [(-0.004, 0.33), (0.004, 0.33), (0.002, 0.27), (-0.002, 0.27)], 0.062, T, -0.162, tilt=2, round=0.001, inset=0.002)
    fplate('Mark light', [(0.0, 0.345), (0.007, 0.36), (0.0, 0.378), (-0.007, 0.36)], 0.066, G, -0.162, tilt=3, round=0, inset=0.002)
    fplate('Nose', [(-0.012, 0.255), (0.012, 0.255), (0.018, 0.2), (0.0, 0.184), (-0.018, 0.2)], 0.052, A2, -0.162, round=0.004, inset=0.008)
    fplate('Mouth', [(-0.05, 0.16), (0.05, 0.16), (0.046, 0.142), (-0.046, 0.142)], 0.04, F, -0.162, round=0.004, inset=0.004)
    fplate('Mouth light', [(-0.038, 0.153), (0.038, 0.153), (0.038, 0.149), (-0.038, 0.149)], 0.043, G, -0.162, round=0.001, inset=0.001)
    fplate('Chin', [(-0.07, 0.136), (0.07, 0.136), (0.078, 0.09), (0.05, 0.05), (-0.05, 0.05), (-0.078, 0.09)], 0.05, A2, -0.162, tilt=3, round=0.008, inset=0.012)
    fplate('Chin bar', [(-0.03, 0.1), (0.03, 0.1), (0.026, 0.088), (-0.026, 0.088)], 0.056, T, -0.162, tilt=3, round=0.002, inset=0.003)
    for s in (1, -1):
        glow_eye(mx([(0.032, 0.262), (0.112, 0.288), (0.112, 0.25), (0.04, 0.234)], s), s * 0.072, s)
        fplate('Cheek guard 1', mx([(0.03, 0.222), (0.134, 0.232), (0.138, 0.168), (0.07, 0.15)], s), 0.046, A, -0.162, round=0.004, inset=0.01)
        fplate('Cheek guard 2', mx([(0.06, 0.152), (0.138, 0.164), (0.122, 0.1), (0.082, 0.085)], s), 0.04, A2, -0.162, round=0.004, inset=0.009)
        fplate('Cheek trim', mx([(0.036, 0.222), (0.132, 0.232), (0.132, 0.226), (0.04, 0.217)], s), 0.05, T, -0.162, round=0.001, inset=0.002)
        plate('Skull plate', mx([(-0.11, 0.41), (0.1, 0.47), (0.2, 0.37), (0.17, 0.2), (-0.07, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.03)
        side('Side guard', [(-0.16, 0.36), (0.1, 0.4), (0.14, 0.3), (0.06, 0.12), (-0.08, 0.04), (-0.2, 0.1), (-0.12, 0.2)], 0.034, A, s, x=0.168, inset=0.01, round=0.012)
        side('Side guard trim', [(-0.19, 0.11), (-0.08, 0.055), (-0.07, 0.07), (-0.17, 0.12)], 0.04, T, s, x=0.168, inset=0.003, round=0.003)
        side('Side light', [(0.0, 0.32), (0.06, 0.33), (0.07, 0.29), (0.01, 0.28)], 0.042, G, s, x=0.168, round=0.003)


def face_hawk():
    """Bird of prey: a sharp bronze-edged keel runs from the crown down the nose like the
    starship's prow, big lens eyes with white-hot cores sit in angled sockets, layered cheek
    blades point forward and the side hood plates wrap the temples."""
    fplate('Face core', [(-0.132, 0.345), (0.132, 0.345), (0.136, 0.2), (0.1, 0.075), (0.05, 0.045), (-0.05, 0.045), (-0.1, 0.075), (-0.136, 0.2)], 0.03, F, -0.162, round=0.012, inset=0.006)
    fplate('Brow plate', [(-0.14, 0.37), (0.14, 0.37), (0.136, 0.31), (0.06, 0.3), (0.02, 0.286), (-0.02, 0.286), (-0.06, 0.3), (-0.136, 0.31)], 0.044, A2, -0.162, tilt=1, round=0.008, inset=0.01)
    keel('Keel', [(0.0, 0.5), (0.05, 0.42), (0.085, 0.32), (0.09, 0.26), (0.06, 0.19), (0.0, 0.17)], 0.03, A, y=-0.17, inset=0.008)
    keel('Keel edge', [(0.072, 0.36), (0.089, 0.3), (0.09, 0.26), (0.074, 0.22), (0.08, 0.27), (0.078, 0.32)], 0.034, T, y=-0.17, inset=0.003)
    keel('Keel light', [(0.03, 0.46), (0.058, 0.4), (0.05, 0.4), (0.024, 0.45)], 0.034, G, y=-0.17, round=0.001)
    fplate('Jaw', [(-0.1, 0.17), (0.1, 0.17), (0.09, 0.1), (0.05, 0.05), (-0.05, 0.05), (-0.09, 0.1)], 0.04, A2, -0.162, tilt=3, round=0.02, inset=0.012)
    for k, z in enumerate((0.14, 0.118, 0.096)):
        w = 0.05 - k * 0.01
        fplate('Jaw vent', [(-w, z + 0.006), (w, z + 0.006), (w, z - 0.004), (-w, z - 0.004)], 0.044, G if k == 0 else F, -0.162, tilt=3, round=0.003, inset=0.002)
    for s in (1, -1):
        eye = mx([(0.04, 0.27), (0.07, 0.284), (0.108, 0.278), (0.118, 0.254), (0.1, 0.232), (0.056, 0.234)], s)
        glow_eye(eye, s * 0.078, s, core_scale=0.4)
        fplate('Cheek blade 1', mx([(0.052, 0.226), (0.138, 0.236), (0.136, 0.2), (0.06, 0.196)], s), 0.048, A, -0.162, round=0.003, inset=0.008)
        fplate('Cheek blade 2', mx([(0.07, 0.19), (0.138, 0.196), (0.13, 0.158), (0.08, 0.16)], s), 0.044, A2, -0.162, round=0.003, inset=0.008)
        fplate('Cheek blade 3', mx([(0.09, 0.154), (0.13, 0.152), (0.112, 0.112), (0.092, 0.12)], s), 0.04, A, -0.162, round=0.003, inset=0.007)
        side('Hood', [(-0.17, 0.4), (0.04, 0.5), (0.2, 0.44), (0.2, 0.22), (0.02, 0.17), (-0.14, 0.24)], 0.03, A2, s, x=0.162, inset=0.01, round=0.02)
        side('Hood edge', [(-0.17, 0.4), (-0.14, 0.24), (-0.125, 0.25), (-0.152, 0.39)], 0.036, A, s, x=0.162, inset=0.003, round=0.004)
        cyl('Ear drum', 0.05, 0.04, F, helm, (s * 0.19, 0.06, 0.3), 'x', seg=6, rot=(30, 0, 0), bevel=0.005)
        cyl('Ear light', 0.018, 0.046, G, helm, (s * 0.19, 0.06, 0.3), 'x', seg=6, rot=(30, 0, 0), bevel=0)


def face_reactor():
    """Charged up: a sharp, faceted dark face with light running through it like circuits,
    triangular shard eyes with white-hot cores, a recessed glowing diamond in the forehead and
    a split chin vent that glows. Panels step in layers so the light sits deep."""
    fplate('Face shell', [(-0.13, 0.355), (0.13, 0.355), (0.142, 0.26), (0.13, 0.15), (0.07, 0.05), (-0.07, 0.05), (-0.13, 0.15), (-0.142, 0.26)], 0.034, A, -0.162, round=0.006, inset=0.01)
    fplate('Forehead socket', [(0.0, 0.3), (0.026, 0.33), (0.0, 0.365), (-0.026, 0.33)], 0.037, F, -0.162, round=0.002, inset=0.003)
    fplate('Forehead core', [(0.0, 0.31), (0.015, 0.33), (0.0, 0.352), (-0.015, 0.33)], 0.042, CORE, -0.162, round=0.001, inset=0.002)
    fplate('Chin vent', [(-0.008, 0.13), (0.008, 0.13), (0.008, 0.06), (-0.008, 0.06)], 0.038, G, -0.162, round=0.002, inset=0.002)
    for s in (1, -1):
        eye = mx([(0.03, 0.27), (0.122, 0.292), (0.1, 0.236)], s)
        glow_eye(eye, s * 0.084, s, core_scale=0.42, rim=0.007)
        fplate('Brow facet', mx([(0.034, 0.296), (0.13, 0.322), (0.134, 0.306), (0.04, 0.284)], s), 0.044, A2, -0.162, tilt=-6, round=0.002, inset=0.005)
        fplate('Cheek facet', mx([(0.03, 0.228), (0.1, 0.226), (0.138, 0.25), (0.136, 0.16), (0.07, 0.108), (0.03, 0.15)], s), 0.044, A2, -0.162, round=0.004, inset=0.009)
        fplate('Jaw facet', mx([(0.014, 0.135), (0.06, 0.12), (0.112, 0.15), (0.072, 0.06), (0.014, 0.06)], s), 0.042, A2, -0.162, tilt=3, round=0.004, inset=0.008)
        # circuit lines cut through the plates
        fplate('Circuit', mx([(0.04, 0.2), (0.1, 0.2), (0.12, 0.218), (0.116, 0.222), (0.098, 0.206), (0.04, 0.206)], s), 0.048, G, -0.162, round=0.001, inset=0.001)
        fplate('Circuit', mx([(0.02, 0.1), (0.06, 0.1), (0.09, 0.128), (0.086, 0.132), (0.058, 0.106), (0.02, 0.106)], s), 0.046, G, -0.162, tilt=3, round=0.001, inset=0.001)
        plate('Skull plate', mx([(-0.11, 0.41), (0.1, 0.47), (0.2, 0.37), (0.17, 0.2), (-0.07, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.006)
        side('Side panel', [(-0.12, 0.38), (0.12, 0.38), (0.16, 0.24), (0.08, 0.12), (-0.14, 0.16)], 0.03, A, s, x=0.168, inset=0.008, round=0.006)
        side('Side circuit', [(-0.1, 0.3), (0.08, 0.3), (0.1, 0.27), (0.096, 0.266), (0.076, 0.294), (-0.1, 0.294)], 0.036, G, s, x=0.168, round=0.001)
        side('Side core', [(0.0, 0.2), (0.03, 0.23), (0.06, 0.2), (0.03, 0.17)], 0.036, CORE, s, x=0.168, round=0.002)
    seam(helm, [(0, -0.21, 0.37), (0, -0.18, 0.47), (0, -0.08, 0.565), (0, 0.08, 0.59)], width=0.01, depth=0.01, mat=G)

{'knight': face_knight, 'vanguard': face_vanguard, 'warden': face_warden, 'hawk': face_hawk, 'reactor': face_reactor, 'halo': face_halo, 'prism': face_prism, 'aperture': face_aperture}[FACE]()

# ---- prow: the starship's nose ---------------------------------------------------------------
# Folded away inside the chest while he stands; it comes out when he turns into the starship and
# closes onto the front of his chest. Built the way it sits on the ship: nose along -Y, top up.
prow = empty('prow', chest, (0, 0, 0.3))
PR = (90, 0, 0)  # lofts run along z; this lays them nose-forward
loft('Prow hull', [dict(z=0.0, w=1.0, d=0.5, c=0.1), dict(z=0.7, w=0.98, d=0.52, c=0.11, y=0.02), dict(z=1.5, w=0.74, d=0.4, c=0.1),
                   dict(z=2.2, w=0.38, d=0.22, c=0.06, y=-0.06), dict(z=2.7, w=0.07, d=0.06, c=0.02, y=-0.1)],
     A, prow, (0, 0.05, 0), PR, bevel=0.02, lines=(0.3, 0.6))
loft('Prow keel', [dict(z=0.1, w=0.7, d=0.2, c=0.05), dict(z=1.2, w=0.5, d=0.2, c=0.05), dict(z=2.0, w=0.2, d=0.1, c=0.03)],
     A2, prow, (0, 0.0, -0.24), PR, bevel=0.012, lines=())
loft('Canopy', [dict(z=0.0, w=0.48, d=0.26, c=0.1), dict(z=0.45, w=0.46, d=0.3, c=0.12), dict(z=1.0, w=0.32, d=0.22, c=0.09), dict(z=1.35, w=0.1, d=0.06, c=0.03)],
     VIS, prow, (0, -0.3, 0.24), PR, bevel=0.01, lines=())
beam('Canopy frame', (0, -0.28, 0.4), (0, -1.6, 0.27), 0.05, 0.05, T, prow, bevel=0.01)
box('Prow collar', (1.04, 0.14, 0.5), F, prow, (0, 0.06, 0.0), bevel=0.03)
for s in (1, -1):
    beam('Prow chine', (s * 0.5, -0.05, -0.04), (s * 0.17, -2.4, -0.12), 0.05, 0.07, T, prow, bevel=0.012)
    seam(prow, [(s * 0.34, -0.25, 0.25), (s * 0.3, -1.3, 0.2), (s * 0.12, -2.25, 0.05)], width=0.02, depth=0.014)
    plate('Canard', mx([(0.42, 0.0), (0.9, -0.36), (0.92, -0.46), (0.74, -0.42), (0.4, -0.3)], s), 0.04, A2, prow, (0, -1.15, -0.04), PR, inset=0.012, bevel=0.006)
    plate('Canard edge', mx([(0.86, -0.36), (0.92, -0.46), (0.74, -0.42)], s), 0.045, T, prow, (0, -1.15, -0.04), PR, inset=0.006, round=0.006, detail=False)
    box('Prow light', (0.14, 0.02, 0.03), G, prow, (s * 0.11, -2.28, 0.0), (0, 0, s * -24), bevel=0)
    vents('Prow vent', prow, (s * 0.47, -0.45, 0.02), 4, (0.03, 0.1, 0.16), (0, -0.07, 0), F, (0, 0, s * -4))
    marker(prow, (s * 0.38, -0.9, -0.1), 0.08, 0.024, (0, 0, s * 12))
    bolts(prow, [(s * 0.32, -0.05), (s * 0.32, 0.1)], 0.13, 0.012, T)


# ---- one side: arm, leg, wing. Built once; the right side is the same build under a mirror. --
def build_side(tag, mirror):
    side_c = empty('chest_side_' + tag, chest, mirror=mirror)
    side_p = empty('pelvis_side_' + tag, pelvis, mirror=mirror)

    # shoulder
    sh = empty('shoulder_' + tag, side_c, (0.78, 0.0, 0.47))
    sphere('Shoulder ball', 0.15, F, sh)
    cyl('Shoulder collar', 0.16, 0.07, T, sh, (-0.1, 0, 0), 'x', seg=40)
    gear('Shoulder Gear', 0.19, 18, 0.03, F, sh, (-0.17, 0, 0), 'x')
    # pauldron: three overlapping lames that arch over the shoulder, instead of one block
    pa = empty('pauldron_' + tag, sh, (0.0, 0, 0.0), (-6, 0, 0))
    for k, (ang, wid, dep, mat) in enumerate(((8, 0.5, 0.6, A), (44, 0.46, 0.55, A2), (80, 0.42, 0.5, A))):
        rr = 0.3 - k * 0.012
        cx, cz = rr * math.sin(R(ang)), rr * math.cos(R(ang))
        loft('Pauldron lame %d' % (k + 1), [dict(z=-0.035, w=wid, d=dep, c=0.1), dict(z=0.035, w=wid - 0.07, d=dep - 0.08, c=0.09)], mat, pa, (cx, 0, cz), (0, ang, 0), bevel=0.012)
        box('Pauldron stripe', (wid * 0.5, 0.02, 0.012), T, pa, (cx + 0.04 * math.sin(R(ang)), -dep / 2 + 0.045, cz + 0.04 * math.cos(R(ang))), (0, ang, 0), bevel=0.003)
    loft('Pauldron crest', [dict(z=0.0, w=0.1, d=0.4, c=0.03), dict(z=0.05, w=0.05, d=0.3, c=0.02)], T, pa, (0.34 * math.sin(R(8)), 0, 0.34 * math.cos(R(8))), (0, 8, 0), bevel=0.008)
    seam(pa, [(0.345, -0.22, 0.06), (0.345, 0.22, 0.06)], width=0.012)
    # front and back faces, so the shoulder reads as a shell from the front instead of an edge
    for fy, rx in ((-0.27, 90), (0.25, -90)):
        loft('Pauldron face', [dict(z=0.0, w=0.46, d=0.36, c=0.13), dict(z=0.035, w=0.4, d=0.3, c=0.11)], A, pa, (0.13, fy, 0.13), (rx, 0, 0), bevel=0.012)
        loft('Pauldron inlay', [dict(z=0.0, w=0.3, d=0.2, c=0.08), dict(z=0.02, w=0.26, d=0.16, c=0.07)], A2, pa, (0.13, fy + (-0.035 if fy < 0 else 0.035), 0.13), (rx, 0, 0), bevel=0.006)
    cyl('Pauldron boss', 0.055, 0.03, T, pa, (0.13, -0.33, 0.13), 'y', seg=24)
    seam(pa, [(0.0, -0.33, 0.02), (0.26, -0.33, 0.02)], width=0.012)
    marker(pa, (0.2, -0.285, 0.24), 0.08, 0.024, (0, 44, 0))
    bolts(pa, [(0.08, 0.3), (0.26, 0.2)], -0.25, 0.011, T)

    # upper arm
    ua = empty('upperarm_' + tag, sh, (0.1, 0, -0.1), (0, -13, 0))
    cyl('Humerus', 0.075, 0.56, F, ua, (0, 0, -0.3))
    loft('Bicep shell', [dict(z=-0.08, w=0.25, d=0.29, c=0.06), dict(z=-0.3, w=0.3, d=0.34, c=0.07), dict(z=-0.5, w=0.23, d=0.27, c=0.06)], A, ua)
    plate('Bicep plate', [(-0.08, -0.1), (0.12, -0.1), (0.15, -0.3), (0.09, -0.46), (-0.07, -0.46), (-0.11, -0.3)], 0.04, A2, ua, (0, -0.15, 0), inset=0.012, bevel=0.006)
    marker(ua, (0.03, -0.196, -0.2), 0.07, 0.022)
    box('Bicep side plate', (0.035, 0.22, 0.3), A2, ua, (0.165, 0.0, -0.3), (0, 0, 0), bevel=0.01)
    hose('Arm hose', ua, [(-0.13, 0.08, -0.06), (-0.17, 0.1, -0.3), (-0.12, 0.08, -0.56)], 0.014)
    hose('Arm hose', ua, [(-0.1, 0.14, -0.06), (-0.14, 0.17, -0.3), (-0.09, 0.14, -0.56)], 0.012)
    cyl('Arm piston', 0.022, 0.42, T, ua, (0, 0.17, -0.3), seg=14, bevel=0.003)
    cyl('Arm piston sleeve', 0.034, 0.2, F, ua, (0, 0.17, -0.2), seg=14, bevel=0.004)

    seam(ua, [(0.155, -0.1, -0.12), (0.19, -0.12, -0.3), (0.15, -0.1, -0.48)], width=0.01)
    stretch(ua, 1.2, 1.08)

    # forearm
    fa = empty('forearm_' + tag, ua, (0, 0, -0.72), (-14, 8, 0))
    joint('Elbow', fa, (0, 0, 0), 0.125, 0.3)
    cyl('Radius', 0.06, 0.5, F, fa, (0, 0, -0.33))
    loft('Gauntlet', [dict(z=-0.11, w=0.25, d=0.27, c=0.06), dict(z=-0.34, w=0.35, d=0.37, c=0.08), dict(z=-0.6, w=0.27, d=0.3, c=0.06)], A, fa)
    plate('Gauntlet plate', [(-0.09, -0.13), (0.09, -0.13), (0.13, -0.33), (0.09, -0.56), (-0.09, -0.56), (-0.13, -0.33)], 0.045, A, fa, (0, -0.165, 0), inset=0.014, bevel=0.006)
    seam(fa, [(0.115, -0.16, -0.14), (0.165, -0.2, -0.34), (0.125, -0.165, -0.57)], width=0.01)
    seam(fa, [(-0.115, -0.16, -0.14), (-0.165, -0.2, -0.34), (-0.125, -0.165, -0.57)], width=0.01)
    gear('Elbow Gear', 0.15, 14, 0.025, F, fa, (-0.19, 0, 0), 'x')
    box('Gauntlet side plate', (0.03, 0.24, 0.34), A2, fa, (-0.185, 0.0, -0.34), bevel=0.01)
    vents('Gauntlet vent', fa, (0.0, 0.19, -0.24), 4, (0.16, 0.02, 0.025), (0, 0, -0.05), F)
    for sx in (-0.07, 0.0, 0.07):
        cyl('Wrist piston', 0.014, 0.16, T, fa, (sx, -0.12, -0.6), seg=10, bevel=0.002)
    marker(fa, (0.02, -0.213, -0.4), 0.03, 0.06)
    plate('Gauntlet fin', [(0.0, 0.16), (0.11, 0.05), (0.09, -0.2), (0.0, -0.18)], 0.05, A2, fa, (0.2, 0.025, -0.34), inset=0.008, bevel=0.006)

    stretch(fa, 1.18, 1.24)

    # hand, closed fist
    hd = empty('hand_' + tag, fa, (0, 0, -0.78))
    hd.scale = (1.3, 1.3, 1.3)
    cyl('Wrist', 0.075, 0.07, T, hd, (0, 0, 0.02), seg=32)
    box('Palm', (0.21, 0.15, 0.17), A2, hd, (0, 0, -0.11), bevel=0.02)
    box('Knuckle guard', (0.23, 0.07, 0.07), A, hd, (0, -0.085, -0.05), (20, 0, 0), bevel=0.014)
    for i, x in enumerate((-0.078, -0.026, 0.026, 0.078)):
        box('Finger a', (0.046, 0.06, 0.12), F, hd, (x, -0.1, -0.135), bevel=0.01)
        box('Finger b', (0.046, 0.1, 0.05), F, hd, (x, -0.06, -0.215), bevel=0.01)
        cyl('Knuckle', 0.02, 0.05, T, hd, (x, -0.11, -0.075), 'x', seg=12, bevel=0.003)
    box('Thumb', (0.055, 0.13, 0.06), F, hd, (-0.11, -0.085, -0.12), (0, 0, -18), bevel=0.012)

    # thigh
    th = empty('thigh_' + tag, side_p, (0.4, 0, 0), (0, -10.5, 0))
    joint('Hip', th, (0.05, 0, 0), 0.16, 0.2)
    torus('Hip rim', 0.16, 0.018, T, th, (0.16, 0, 0), 'x')
    cyl('Femur', 0.085, 0.8, F, th, (0, 0, -0.48))
    loft('Thigh shell', [dict(z=-0.14, w=0.33, d=0.36, c=0.08), dict(z=-0.46, w=0.39, d=0.42, c=0.09), dict(z=-0.84, w=0.28, d=0.31, c=0.07)], A2, th)
    plate('Thigh plate', [(-0.16, -0.1), (0.1, -0.05), (0.2, -0.16), (0.21, -0.5), (0.13, -0.86), (-0.11, -0.86), (-0.17, -0.5)], 0.11, A, th, (0, -0.15, 0), inset=0.035, bevel=0.014)
    plate('Thigh panel', [(-0.08, -0.26), (0.11, -0.26), (0.13, -0.5), (0.07, -0.74), (-0.06, -0.74), (-0.1, -0.5)], 0.02, A2, th, (0, -0.258, 0), inset=0.008, bevel=0.004)
    plate('Thigh guard', [(-0.17, -0.52), (0.2, -0.47), (0.22, -0.76), (0.12, -0.9), (-0.11, -0.9), (-0.18, -0.74)], 0.05, A, th, (0, -0.25, 0), inset=0.018, bevel=0.01)
    seam(th, [(0.2, -0.28, -0.5), (0.215, -0.28, -0.74)], width=0.012)
    for k in range(3):
        box('Thigh stripe', (0.16, 0.012, 0.018), T, th, (0.02, -0.3, -0.58 - k * 0.04), bevel=0.002)
    marker(th, (0.03, -0.268, -0.18), 0.1, 0.03, (0, 0, 0))
    bolts(th, [(-0.1, -0.16), (0.12, -0.2), (0.15, -0.52), (-0.12, -0.52), (0.08, -0.8), (-0.07, -0.8)], -0.262, 0.012, T)
    gear('Hip Gear', 0.22, 20, 0.03, F, th, (-0.09, 0, 0), 'x')
    box('Thigh side plate', (0.04, 0.3, 0.46), A, th, (0.2, 0.0, -0.42), (0, 3, 0), bevel=0.012)
    box('Thigh side panel', (0.02, 0.2, 0.28), A2, th, (0.225, 0.0, -0.42), (0, 3, 0), bevel=0.006)
    vents('Thigh vent', th, (-0.19, 0.0, -0.3), 4, (0.02, 0.2, 0.03), (0.004, 0, -0.06), F)
    hose('Thigh hose', th, [(-0.1, 0.17, -0.12), (-0.14, 0.2, -0.45), (-0.08, 0.16, -0.82)], 0.016)
    cyl('Thigh piston sleeve', 0.036, 0.2, F, th, (0.0, 0.2, -0.32), seg=14, bevel=0.004)
    cyl('Thigh piston', 0.024, 0.46, T, th, (0.0, 0.2, -0.45), seg=14, bevel=0.003)

    stretch(th, 1.26, 1.14)

    # knee and shin
    kn = empty('knee_' + tag, th, (0, 0, -1.2), (0, 3, 0))
    joint('Knee', kn, (0, 0.02, 0), 0.125, 0.42)
    plate('Knee cap', [(-0.12, 0.12), (0.12, 0.12), (0.14, -0.02), (0.0, -0.18), (-0.14, -0.02)], 0.07, A, kn, (0, -0.16, 0), (-6, 0, 0), inset=0.02)
    gear('Knee Gear', 0.16, 16, 0.025, F, kn, (0.21, 0.02, 0), 'x')
    box('Shin side plate', (0.035, 0.26, 0.5), A, kn, (0.2, 0.02, -0.5), (0, -4, 0), bevel=0.012)
    box('Shin side plate', (0.035, 0.26, 0.5), A, kn, (-0.2, 0.02, -0.5), (0, 4, 0), bevel=0.012)
    vents('Shin vent', kn, (0.0, 0.2, -0.36), 4, (0.18, 0.02, 0.03), (0, 0.004, -0.06), F)
    hose('Shin hose', kn, [(0.08, 0.17, -0.1), (0.1, 0.22, -0.5), (0.07, 0.16, -1.0)], 0.014)
    hose('Shin hose', kn, [(-0.08, 0.17, -0.1), (-0.1, 0.22, -0.5), (-0.07, 0.16, -1.0)], 0.014)
    cyl('Tibia', 0.075, 0.9, F, kn, (0, 0, -0.55))
    loft('Shin shell', [dict(z=-0.14, w=0.3, d=0.3, c=0.07), dict(z=-0.46, w=0.42, d=0.44, c=0.1, y=0.03), dict(z=-0.9, w=0.3, d=0.32, c=0.07), dict(z=-1.08, w=0.32, d=0.34, c=0.07)], A, kn)
    plate('Shin plate', [(-0.12, -0.2), (0.12, -0.2), (0.18, -0.5), (0.12, -0.98), (-0.12, -0.98), (-0.18, -0.5)], 0.08, A, kn, (0, -0.17, 0), inset=0.03, bevel=0.012)
    plate('Shin guard', [(-0.17, -0.12), (0.17, -0.12), (0.22, -0.3), (0.12, -0.4), (0.0, -0.46), (-0.12, -0.4), (-0.22, -0.3)], 0.07, A, kn, (0, -0.23, 0), (-3, 0, 0), inset=0.022, bevel=0.012)
    beam('Shin V', (0.19, -0.265, -0.4), (0.0, -0.275, -0.68), 0.05, 0.035, T, kn, bevel=0.006)
    beam('Shin V', (-0.19, -0.265, -0.4), (0.0, -0.275, -0.68), 0.05, 0.035, T, kn, bevel=0.006)
    box('Shin stripe', (0.2, 0.012, 0.02), G, kn, (0, -0.262, -0.3), bevel=0)
    box('Shin light', (0.07, 0.012, 0.022), G, kn, (0, -0.262, -0.78), bevel=0)
    marker(kn, (0, -0.258, -0.86), 0.03, 0.055)
    cyl('Calf drum', 0.06, 0.38, T, kn, (0, 0.08, -0.3), 'x', seg=32)
    for sx in (1, -1):
        cyl('Shin piston', 0.02, 0.5, T, kn, (sx * 0.2, 0.0, -0.72), seg=12, bevel=0.003)
        cyl('Shin piston sleeve', 0.032, 0.22, F, kn, (sx * 0.2, 0.0, -0.62), seg=12, bevel=0.004)
    bolts(kn, [(-0.09, -0.26), (0.09, -0.26), (-0.09, -0.93), (0.09, -0.93)], -0.252, 0.011, T)

    stretch(kn, 1.17, 1.1)

    # boot
    bt = empty('boot_' + tag, kn, (0, 0, -1.35), (0, 7.5, 0))
    joint('Ankle', bt, (0, 0.02, 0), 0.105, 0.42)
    loft('Foot', [dict(z=-0.29, w=0.36, d=0.74, c=0.07, y=-0.11), dict(z=-0.14, w=0.33, d=0.62, c=0.08, y=-0.08), dict(z=0.0, w=0.26, d=0.36, c=0.07, y=0.02)], A, bt, bevel=0.016)
    plate('Toe cap', [(-0.13, -0.05), (0.13, -0.05), (0.16, -0.27), (-0.16, -0.27)], 0.12, A2, bt, (0, -0.37, 0), (-28, 0, 0), inset=0.03)
    box('Heel block', (0.26, 0.2, 0.26), A2, bt, (0, 0.24, -0.16), bevel=0.03)
    box('Ankle guard', (0.3, 0.05, 0.16), A, bt, (0, -0.2, -0.02), (-18, 0, 0), bevel=0.012)
    for sx in (-0.11, 0.11):
        cyl('Heel piston', 0.016, 0.22, T, bt, (sx, 0.2, -0.05), seg=10, rot=(20, 0, 0), bevel=0.002)
    box('Sole', (0.38, 0.78, 0.035), F, bt, (0, -0.11, -0.29), bevel=0.01)
    marker(bt, (0, -0.405, -0.1), 0.05, 0.022, (-28, 0, 0))

    # engine pod: folded away at the hip while he stands; in the starship it closes over the leg
    # as an engine nacelle with an intake ring in front and a tail fin on top
    nc = empty('nacelle_' + tag, side_p, (0.4, 0, -0.6))
    loft('Nacelle shell', [dict(z=0.0, w=0.66, d=0.62, c=0.26), dict(z=0.35, w=0.74, d=0.7, c=0.3), dict(z=1.8, w=0.76, d=0.7, c=0.3),
                           dict(z=2.45, w=0.72, d=0.66, c=0.28), dict(z=2.62, w=0.64, d=0.58, c=0.25)],
         A, nc, (0, 1.3, 0), (90, 0, 0), bevel=0.02, lines=(0.22, 0.55))
    torus('Intake ring', 0.3, 0.045, T, nc, (0, -1.33, 0), 'y', seg=48)
    cyl('Intake fan', 0.27, 0.05, F, nc, (0, -1.3, 0), 'y', seg=40, bevel=0)
    cyl('Intake hub', 0.09, 0.12, T, nc, (0, -1.32, 0), 'y', seg=24)
    torus('Nacelle band', 0.37, 0.022, T, nc, (0, 0.3, 0), 'y', seg=48)
    torus('Nacelle band', 0.37, 0.022, T, nc, (0, 0.42, 0), 'y', seg=48)
    seam(nc, [(0.385, 1.0, 0.02), (0.39, -1.05, 0.02)], width=0.022, depth=0.016)
    plate('Tail fin', [(0.1, 0.0), (0.75, 0.0), (1.2, 0.62), (1.02, 0.66), (0.5, 0.18)], 0.04, A2, nc, (0.06, -0.2, 0.3), (0, -14, 90), inset=0.012, bevel=0.006)
    plate('Tail fin edge', [(0.95, 0.5), (1.2, 0.62), (1.02, 0.66)], 0.045, T, nc, (0.06, -0.2, 0.3), (0, -14, 90), inset=0.006, round=0.006, detail=False)
    marker(nc, (0.37, -0.6, -0.12), 0.08, 0.024, (0, 0, 90))
    vents('Nacelle vent', nc, (0.0, 0.7, -0.34), 4, (0.3, 0.05, 0.03), (0, -0.09, 0), F)

    # wing drive
    WR = Vector((1.02, 0.44, 1.16))
    wd = empty('wingdrive_' + tag, side_c)
    box('Wing mount', (0.2, 0.18, 0.2), F, wd, (0.26, 0.42, 0.42), bevel=0.03)
    beam('Wing arm', (0.26, 0.44, 0.42), tuple(WR), 0.13, 0.11, A, wd, bevel=0.02)
    spar = [(-0.5, -0.56), (-0.33, -0.22), (-0.06, 0.1), (0.42, 0.44), (0.8, 0.7), (1.28, 0.92), (1.36, 0.8), (0.95, 0.56), (0.9, 0.44), (0.6, 0.3), (0.5, 0.14), (0.24, 0.02), (0.14, -0.22), (-0.2, -0.56)]
    plate('Wing spar', spar, 0.07, T, wd, (WR.x, WR.y - 0.07, WR.z), inset=0.02, bevel=0.01)
    plate('Spar cover', [(0.3, 0.28), (0.78, 0.6), (1.2, 0.8), (1.22, 0.74), (0.9, 0.5), (0.5, 0.26)], 0.03, A, wd, (WR.x, WR.y - 0.14, WR.z), inset=0.008, bevel=0.005)
    gear('Wing Gear', 0.21, 20, 0.03, F, wd, (WR.x - 0.04, WR.y - 0.02, WR.z), 'x')
    cyl('Wing piston', 0.022, 0.6, T, wd, (0.6, 0.5, 0.72), 'z', rot=(0, 50, 0), seg=12, bevel=0.003)
    cyl('Wing piston sleeve', 0.034, 0.3, F, wd, (0.5, 0.5, 0.64), 'z', rot=(0, 50, 0), seg=12, bevel=0.004)
    for (dx, dz, r) in ((0.0, 0.0, 0.17), (-0.21, -0.15, 0.1), (0.03, -0.28, 0.09), (-0.2, -0.36, 0.06)):
        # the wheels face sideways (axle along x), stepped back along the wing arm
        p = (WR.x + 0.06, WR.y - 0.02 - dx * 1.2, WR.z + dz)
        cyl('Rotor', r, 0.1, T, wd, p, 'x', seg=48, bevel=0.01)
        cyl('Rotor inner', r * 0.68, 0.13, F, wd, p, 'x', seg=40)
        cyl('Rotor hub', r * 0.4, 0.16, T, wd, p, 'x', seg=32)
        cyl('Rotor pin', r * 0.16, 0.19, F, wd, p, 'x', seg=6, bevel=0.003)

    # nine blades fanned from the rotor
    n = 9
    for i in range(n):
        k = i / (n - 1)
        ang = 6 - k * 86  # degrees above the outward horizontal
        ln = 2.6 + 0.4 * math.sin(k * math.pi) + 0.5 * k
        w = 0.25 + 0.04 * k
        bl = empty('blade_%s_%d' % (tag, i + 1), wd, (WR.x, WR.y - 0.02 + i * 0.03, WR.z), (0, -ang, 0))
        plate('Blade', [(0.0, -w * 0.5), (ln * 0.26, -w), (ln, -w * 1.35), (ln * 0.985, -w * 0.9), (ln * 0.9, w * 0.3), (0.0, w * 0.5)], 0.026, BL if i % 2 else A2, bl, inset=0.012, bevel=0.005)
        beam('Blade spine', (ln * 0.06, -0.03, -w * 0.25), (ln * 0.9, -0.03, -w * 0.5), w * 0.34, 0.03, A, bl, bevel=0.012)
        beam('Blade spine', (ln * 0.06, 0.012, -w * 0.25), (ln * 0.9, 0.012, -w * 0.5), w * 0.34, 0.03, A, bl, bevel=0.012)
        plate('Blade root', [(0.05, -w * 0.72), (ln * 0.27, -w * 1.12), (ln * 0.34, -w * 0.3), (0.07, w * 0.62)], 0.018, A, bl, (0, -0.026, 0), inset=0.008, bevel=0.004)
        seam(bl, [(ln * 0.3, -0.03, -w * 1.0), (ln * 0.975, -0.03, -w * 1.31)], width=0.026, depth=0.012)
        bolts(bl, [(ln * 0.1, 0.0), (ln * 0.2, -w * 0.3)], -0.046, 0.01, T)


for s in (1, -1):
    bolts(chest, [(s * 0.1, 0.56), (s * 0.44, 0.3), (s * 0.3, 0.12)], -0.31, 0.012, T)
    for k in range(4):
        box('Pec vent', (0.1, 0.02, 0.014), F, chest, (s * 0.37, -0.318 + 0.0, 0.3 - k * 0.032), (-6, s * 9, 0), bevel=0.002)
    cyl('Hip cable', 0.02, 0.36, F, pelvis, (s * 0.2, -0.05, 0.02), 'z', rot=(0, s * 40, 0), seg=12, bevel=0.003)
build_side('L', False)
build_side('R', True)
bpy.context.view_layer.update()
_low = min((ob.matrix_world @ Vector(c)).z for ob in ROOT.objects if ob.type == 'MESH' for c in ob.bound_box)
pelvis.location.z -= _low

# ------------------------------------------------------------------------------------------
# stage: floor, haze, lights, camera
# ------------------------------------------------------------------------------------------
def floor():
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=120)
    m = bpy.data.materials.new('Floor')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.012, 0.013, 0.016, 1)
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 1.4
    n.inputs['Detail'].default_value = 10
    n.inputs['Roughness'].default_value = 0.7
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.35
    mr.inputs['From Max'].default_value = 0.7
    mr.inputs['To Min'].default_value = 0.22
    mr.inputs['To Max'].default_value = 0.75
    nt.links.new(n.outputs['Fac'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.4
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 30
    n2.inputs['Detail'].default_value = 8
    nt.links.new(n2.outputs['Fac'], bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return finish('Floor', bm, m, None, bevel=0)


floor()

# thin haze so the lights and the seams have air to glow in
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bmesh.ops.scale(bm, vec=(60, 36, 14), verts=bm.verts[:])
hz = bpy.data.materials.new('Haze')
hz.use_nodes = True
nt = hz.node_tree
nt.nodes.remove(nt.nodes['Principled BSDF'])
vol = nt.nodes.new('ShaderNodeVolumeScatter')
vol.inputs['Color'].default_value = (0.75, 0.85, 1.0, 1)
vol.inputs['Density'].default_value = 0.0006
vol.inputs['Anisotropy'].default_value = 0.35
nt.links.new(vol.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
haze = finish('Haze', bm, hz, None, (0, 4, 7), bevel=0)
haze.visible_shadow = False

world = bpy.data.worlds.new('World')
world.use_nodes = True
# Blender's own studio environment gives the metal something to reflect; the camera sees black instead
wn, wl = world.node_tree.nodes, world.node_tree.links
bg = wn['Background']
hdr = os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'studiolights', 'world', 'city.exr')
if os.path.exists(hdr):
    env = wn.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(hdr)
    hsv = wn.new('ShaderNodeHueSaturation')
    hsv.inputs['Saturation'].default_value = 0.35
    wl.new(env.outputs['Color'], hsv.inputs['Color'])
    lp = wn.new('ShaderNodeLightPath')
    mixw = wn.new('ShaderNodeMixRGB')
    mixw.inputs['Color2'].default_value = (0.002, 0.003, 0.006, 1)
    wl.new(lp.outputs['Is Camera Ray'], mixw.inputs['Fac'])
    wl.new(hsv.outputs['Color'], mixw.inputs['Color1'])
    wl.new(mixw.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.5
else:
    bg.inputs['Color'].default_value = (0.004, 0.006, 0.01, 1)
scene.world = world


def area(name, loc, target, size, power, color=(1, 1, 1), size_y=None):
    d = bpy.data.lights.new(name, 'AREA')
    d.energy = power
    d.color = color
    d.size = size
    if size_y:
        d.shape = 'RECTANGLE'
        d.size_y = size_y
    o = bpy.data.objects.new(name, d)
    ROOT.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


area('Key', (-4.5, -7.5, 7.0), (0, 0, 2.6), 5.0, 650, (1.0, 0.97, 0.94))
area('Fill', (5.5, -7.0, 2.2), (0, 0, 2.2), 6.0, 160, (0.75, 0.86, 1.0))
area('Rim left', (-5.5, 4.5, 5.0), (0, 0, 2.6), 1.2, 6000, (0.55, 0.8, 1.0), size_y=6.0)
area('Rim right', (5.5, 4.5, 5.0), (0, 0, 2.6), 1.2, 6000, (0.55, 0.8, 1.0), size_y=6.0)
area('Top', (0, 0.5, 8.5), (0, -0.2, 3.0), 3.0, 650, (0.9, 0.95, 1.0))
area('Low kicker', (0, -5.5, 0.4), (0, 0, 1.6), 3.0, 90, (1.0, 0.9, 0.8))
area('Back glow', (0, 6.5, 2.4), (0, 0, 2.6), 3.5, 900, (0.2, 0.55, 1.0))

# soft cards the armour can mirror: one broad, two tall strips
area('Front soft', (0, -12, 6.5), (0, 0, 2.6), 9.0, 220, (0.9, 0.95, 1.0))
area('Strip left', (-3.6, -6.0, 3.0), (0, 0, 2.6), 0.5, 380, (0.8, 0.9, 1.0), size_y=7.0)
area('Strip right', (3.6, -6.0, 3.0), (0, 0, 2.6), 0.5, 380, (1.0, 0.92, 0.85), size_y=7.0)

# back wall and low smoke on the floor
wall_m = bpy.data.materials.new('Wall')
wall_m.use_nodes = True
wall_m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.006, 0.008, 0.012, 1)
wall_m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bmesh.ops.scale(bm, vec=(160, 0.2, 60), verts=bm.verts[:])
finish('Wall', bm, wall_m, None, (0, 22, 28), bevel=0)

bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bmesh.ops.scale(bm, vec=(60, 34, 1.0), verts=bm.verts[:])
sm = bpy.data.materials.new('Floor smoke')
sm.use_nodes = True
snt = sm.node_tree
snt.nodes.remove(snt.nodes['Principled BSDF'])
sv = snt.nodes.new('ShaderNodeVolumeScatter')
sv.inputs['Color'].default_value = (0.7, 0.8, 1.0, 1)
sv.inputs['Anisotropy'].default_value = 0.2
stc = snt.nodes.new('ShaderNodeTexCoord')
sn = snt.nodes.new('ShaderNodeTexNoise')
sn.inputs['Scale'].default_value = 0.35
sn.inputs['Detail'].default_value = 6.0
sn.inputs['Roughness'].default_value = 0.6
snt.links.new(stc.outputs['Object'], sn.inputs['Vector'])
grad = snt.nodes.new('ShaderNodeSeparateXYZ')
snt.links.new(stc.outputs['Generated'], grad.inputs['Vector'])
fall = snt.nodes.new('ShaderNodeMapRange')  # thick at the floor, gone at the top of the box
fall.inputs['From Min'].default_value = 0.0
fall.inputs['From Max'].default_value = 1.0
fall.inputs['To Min'].default_value = 1.0
fall.inputs['To Max'].default_value = 0.0
snt.links.new(grad.outputs['Z'], fall.inputs['Value'])
dens = snt.nodes.new('ShaderNodeMapRange')
dens.inputs['From Min'].default_value = 0.42
dens.inputs['From Max'].default_value = 0.75
dens.inputs['To Min'].default_value = 0.0
dens.inputs['To Max'].default_value = 0.03
snt.links.new(sn.outputs['Fac'], dens.inputs['Value'])
sm_mul = snt.nodes.new('ShaderNodeMath')
sm_mul.operation = 'MULTIPLY'
snt.links.new(dens.outputs['Result'], sm_mul.inputs[0])
snt.links.new(fall.outputs['Result'], sm_mul.inputs[1])
snt.links.new(sm_mul.outputs[0], sv.inputs['Density'])
snt.links.new(sv.outputs['Volume'], snt.nodes['Material Output'].inputs['Volume'])
smoke = finish('Floor smoke', bm, sm, None, (0, 5, 0.51), bevel=0)
smoke.visible_shadow = False

cl = bpy.data.lights.new('Core light', 'POINT')
cl.energy = 9
cl.color = (0.3, 0.85, 1.0)
cl.shadow_soft_size = 0.06
co = bpy.data.objects.new('Core light', cl)
ROOT.objects.link(co)
co.parent = core
co.location = (0, -0.22, 0)

cam_d = bpy.data.cameras.new('Camera')
cam = bpy.data.objects.new('Camera', cam_d)
ROOT.objects.link(cam)
VIEWS = {
    'hero': ((0, -11.5, 0.95), (0, 0, 2.33), 72),
    'three': ((6.5, -11.5, 2.3), (0, 0, 2.3), 85),
    'bust': ((1.6, -6.5, 3.0), (0, 0, 3.45), 85),
    'face': ((0, -2.0, 4.68), (0, 0, 4.6), 85),
    'face34': ((1.25, -1.6, 4.76), (0, 0, 4.6), 85),
    'eyes': ((0, -1.2, 4.66), (0, 0, 4.62), 135),
}
loc, tgt, lens = VIEWS[CAM]
cam.location = loc
cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cam_d.lens = lens
cam_d.clip_end = 200
scene.camera = cam

# ------------------------------------------------------------------------------------------
# render
# ------------------------------------------------------------------------------------------
scene.render.engine = 'CYCLES'
scene.render.resolution_x = 1216
scene.render.resolution_y = 1600
if CAM.startswith('face') or CAM == 'eyes':
    scene.render.resolution_x = scene.render.resolution_y = 1100
scene.render.resolution_percentage = SCALE
scene.render.image_settings.file_format = 'PNG'
cy = scene.cycles
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.02
cy.use_denoising = True
cy.max_bounces = 8
cy.volume_bounces = 0
cy.sample_clamp_indirect = 8.0
if DEVICE == 'GPU':
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    cy.device = 'GPU'
else:
    cy.device = 'CPU'
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e:
    print('look not set:', e)
scene.view_settings.exposure = -0.25

# bloom on the lights, done in Blender's compositor
try:
    ng = bpy.data.node_groups.new('Sentinel comp', 'CompositorNodeTree')
    scene.compositing_node_group = ng
    rl = ng.nodes.new('CompositorNodeRLayers')
    gl = ng.nodes.new('CompositorNodeGlare')
    gl.inputs['Type'].default_value = 'Bloom'
    gl.inputs['Threshold'].default_value = 2.0
    gl.inputs['Strength'].default_value = 0.35
    gl.inputs['Size'].default_value = 0.55
    ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    out = ng.nodes.new('NodeGroupOutput')
    ng.links.new(rl.outputs['Image'], gl.inputs['Image'])
    ng.links.new(gl.outputs['Image'], out.inputs['Image'])
    scene.render.use_compositing = True
except Exception as e:
    print('compositor not set:', e)

os.makedirs(os.path.join(HERE, 'renders'), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'kyvern_sentinel.blend'))
print('SAVED blend; objects:', len(bpy.data.objects))
if '--norender' not in ARGV:
    scene.render.filepath = os.path.join(HERE, 'renders', NAME + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scene.render.filepath)
