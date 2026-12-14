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


FONTS = ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/arialbd.ttf')
_font = []


def font():
    """A bold face for the lettering, so it reads from across the room (Blender's own if none is found)."""
    if not _font:
        path = next((f for f in FONTS if os.path.exists(f)), None)
        _font.append(bpy.data.fonts.load(path) if path else None)
    return _font[0]


def seat(surface, own_pt, toward, roll=0.0, lift=0.0):
    """Where a mark sits on a plate: looks along `toward` from `own_pt` (both in the plate's own
    space, as it was drawn, before its tilt), finds the plate's surface and returns a matrix lying flat on it, X to the reader's
    right and Y up, `lift` off the metal. So lettering and badges follow the plate's tilt and
    crown instead of floating in front of it."""
    bpy.context.view_layer.update()  # the plate's own placement has to be current
    d = Vector(toward).normalized()
    # a hair off-centre: a line dead on the centre seam can slip between two faces
    ok, pos, n, _ = surface.ray_cast(Vector(own_pt) + Vector((1e-4, 0, 1e-4)), d)
    assert ok, 'no surface under the mark on ' + surface.name
    pos = surface.matrix_local @ pos
    n = (surface.matrix_local.to_3x3() @ n).normalized()
    if n.dot(surface.matrix_local.to_3x3() @ d) > 0:
        n = -n
    right = Vector((0, 0, 1)).cross(n).normalized()
    up = n.cross(right)
    m = Matrix((right, up, n)).transposed().to_4x4()
    m.translation = pos + n * lift
    return m @ Matrix.Rotation(R(roll), 4, 'Z')


def lettering(name, text, size, mat, parent, at, depth=0.012, spacing=1.08, face=None):
    """A raised badge seated on a plate: `at` is a matrix from seat(). Each letter is a solid block
    of metal (`face`, bronze unless told otherwise) with a chamfered edge that catches the light,
    standing on a slightly wider lit bed of `mat`, so the light shows as a rim round every letter
    and it reads as cut metal, not print. Only for centre parts: a mirrored side would read backwards."""
    def layer(nm, m, extrude, bevel, offset, z):
        cu = bpy.data.curves.new(nm, 'FONT')
        cu.body = text
        cu.size = size
        cu.extrude = extrude
        cu.bevel_depth = bevel
        cu.bevel_resolution = 1
        cu.offset = offset
        cu.space_character = spacing
        cu.align_x = 'CENTER'
        cu.align_y = 'CENTER'
        cu.resolution_u = 6
        if font():
            cu.font = font()
        tmp = bpy.data.objects.new(nm + ' src', cu)
        ROOT.objects.link(tmp)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(tmp)
        me.materials.clear()
        me.materials.append(m)
        ob = bpy.data.objects.new(nm, me)
        ROOT.objects.link(ob)
        ob.parent = parent
        ob.matrix_local = at @ Matrix.Translation((0, 0, z))
        return ob

    rim = size * 0.055
    layer(name + ' light', mat, 0.0012, 0.0, rim, 0.0012)  # the lit bed, a rim wider than the letter
    cut = size * 0.035
    # the curve is extruded both ways from its middle, and the chamfer adds to that
    return layer(name, face or T, depth / 2 - cut, cut, -cut * 0.5, depth / 2 + 0.0012)


def prism(name, pts, size, mat, parent, at, z0, z1):
    """A flat-topped block for a badge: the outline `pts` (clockwise, in units of `size`) standing
    from z0 to z1 off the seat `at`."""
    bm = bmesh.new()
    lo = [bm.verts.new((x * size, y * size, z0)) for x, y in pts]
    hi = [bm.verts.new((x * size, y * size, z1)) for x, y in pts]
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    return finish(name, bm, mat, parent, bevel=0, matrix=at)


def crest(name, size, parent, at):
    """The Kyvern crest (from Karl's logo): a tall six-sided frame with a tab on each side, and a
    four-point star inside it: a tall blade crossed by a thin one. `size` is half its height.
    The frame is bronze and the star is light, so it takes the paint line's colour."""
    hexa = [(0, 1), (0.7, 0.4), (0.7, -0.4), (0, -1), (-0.7, -0.4), (-0.7, 0.4)]
    inner = [(x * 0.84, y * 0.87) for x, y in hexa]
    for i in range(6):  # the frame, one bar per side
        j = (i + 1) % 6
        prism(name + ' frame', [hexa[i], hexa[j], inner[j], inner[i]], size, T, parent, at, 0.0, 0.007)
    prism(name + ' bed', inner, size, F, parent, at, 0.0, 0.002)
    for sx in (1, -1):
        prism(name + ' tab', [(sx * 0.6, -0.075), (sx * 0.78, -0.075), (sx * 0.78, 0.075), (sx * 0.6, 0.075)][::sx], size, G, parent, at, 0.0, 0.009)
    prism(name + ' cross blade', [(-0.56, 0), (0, -0.075), (0.56, 0), (0, 0.075)], size, G, parent, at, 0.0, 0.006)
    prism(name + ' blade', [(0, 0.74), (-0.2, 0), (0, -0.74), (0.2, 0)], size, G, parent, at, 0.0, 0.009)
    prism(name + ' blade heart', [(0, 0.56), (-0.085, 0), (0, -0.56), (0.085, 0)], size, CORE, parent, at, 0.0, 0.012)


def kyv_mark(name, size, parent, at):
    """His own mark, for his short name Kyv (the same drawing as kyv.svg): a K inside a six-sided
    armour plate. The upright and the upper arm are light, so they take the paint line's colour and
    echo his visor chevron; the lower arm is bronze, and the joint is a small core diamond.
    `size` is half its height. Only for centre parts: under a mirror the K would read backwards."""
    hexa = [(0, 1), (0.866, 0.5), (0.866, -0.5), (0, -1), (-0.866, -0.5), (-0.866, 0.5)]
    inner = [(x * 0.87, y * 0.87) for x, y in hexa]
    for i in range(6):
        j = (i + 1) % 6
        prism(name + ' frame', [hexa[i], hexa[j], inner[j], inner[i]], size, T, parent, at, 0.0, 0.007)
    prism(name + ' bed', inner, size, F, parent, at, 0.0, 0.002)
    prism(name + ' upright', [(-0.397, 0.53), (-0.176, 0.53), (-0.176, -0.53), (-0.397, -0.53)], size, G, parent, at, 0.0, 0.009)
    prism(name + ' upper arm', [(-0.088, 0), (0.368, 0.53), (0.632, 0.53), (0.176, 0)], size, G, parent, at, 0.0, 0.009)
    prism(name + ' lower arm', [(-0.088, 0), (0.176, 0), (0.632, -0.53), (0.368, -0.53)], size, T, parent, at, 0.0, 0.009)
    prism(name + ' joint', [(0.088, 0.1), (0.188, 0), (0.088, -0.1), (-0.012, 0)], size, CORE, parent, at, 0.0, 0.012)


def makers_mark(name, size, parent, at):
    """Karl's maker's mark, a quiet signature: his initials K and S, cut square like a hallmark,
    inside a bronze ring, lit like his seams. It is seated on the chest wall under the reactor, so it is hidden while he
    is whole and found only when the core is taken out. `size` is the ring's radius."""
    def bar(x0, y0, x1, y1):
        return [(x0, y1), (x1, y1), (x1, y0), (x0, y0)]

    n = 28
    ring = [(math.sin(2 * math.pi * k / n), math.cos(2 * math.pi * k / n)) for k in range(n)]
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        prism(name + ' ring', [a, b, (b[0] * 0.91, b[1] * 0.91), (a[0] * 0.91, a[1] * 0.91)], size, T, parent, at, 0.0, 0.004)
    k_parts = [bar(-0.62, -0.45, -0.46, 0.45), [(-0.42, 0), (-0.14, 0.45), (0.04, 0.45), (-0.24, 0)], [(-0.42, 0), (-0.24, 0), (0.04, -0.45), (-0.14, -0.45)]]
    s_parts = [bar(0.16, 0.33, 0.62, 0.45), bar(0.16, 0.06, 0.28, 0.33), bar(0.16, -0.06, 0.62, 0.06), bar(0.5, -0.33, 0.62, -0.06), bar(0.16, -0.45, 0.62, -0.33)]
    for pts in k_parts:
        prism(name + ' K', pts, size, G, parent, at, 0.0, 0.004)
    for pts in s_parts:
        prism(name + ' S', pts, size, G, parent, at, 0.0, 0.004)


def mx(pts, s):
    return [(x * s, z) for x, z in pts]


def rear(name, pts, depth, mat, parent, y, z=0.0, tilt=0.0, **kw):
    """Armour plate that faces backward: it sits on y and its rolled, crowned face stands out to
    y + depth. A plain plate() faces forward, which leaves his back a flat sheet."""
    return plate(name, pts, depth, mat, parent, (0, y, z), (tilt, 0, 180), **kw)


# ------------------------------------------------------------------------------------------
# the Sentinel
# ------------------------------------------------------------------------------------------
rig = empty('Sentinel')

# ---- pelvis --------------------------------------------------------------------------------
pelvis = empty('pelvis', rig, (0, 0, 2.4))
box('Hip block', (0.6, 0.34, 0.26), F, pelvis, (0, 0.02, 0), bevel=0.03)
cyl('Hip axle', 0.09, 0.9, F, pelvis, (0, 0, 0), 'x')
belt = plate('Belt plate', [(-0.3, 0.14), (0.3, 0.14), (0.35, 0.04), (0.2, -0.07), (-0.2, -0.07), (-0.35, 0.04)], 0.09, A2, pelvis, (0, -0.15, 0.12), inset=0.025)
# his own mark, the Kyv K, worn as the belt badge
kyv_mark('Kyv mark', 0.068, pelvis, seat(belt, (0, -2, 0.04), (0, 1, 0), lift=0.001))
plate('Codpiece', [(-0.13, 0.1), (0.13, 0.1), (0.17, -0.06), (0.08, -0.4), (-0.08, -0.4), (-0.17, -0.06)], 0.13, A, pelvis, (0, -0.16, -0.04), (6, 0, 0), inset=0.035)
plate('Codpiece rib', [(-0.05, 0.02), (0.05, 0.02), (0.035, -0.3), (-0.035, -0.3)], 0.03, A2, pelvis, (0, -0.285, -0.04), (6, 0, 0), inset=0.008, bevel=0.005)
rear('Tail plate', [(-0.2, 0.14), (0.2, 0.14), (0.16, -0.02), (0.07, -0.26), (-0.07, -0.26), (-0.16, -0.02)], 0.1, A2, pelvis, 0.18, inset=0.02)
rear('Tail rib', [(-0.055, 0.07), (0.055, 0.07), (0.035, -0.2), (-0.035, -0.2)], 0.03, A, pelvis, 0.275, inset=0.008, bevel=0.005)
for k in range(3):
    box('Tail stripe', (0.11 - k * 0.02, 0.012, 0.016), T, pelvis, (0, 0.31, 0.02 - k * 0.045), bevel=0.002)
cyl('Waist ring', 0.22, 0.06, T, pelvis, (0, 0.02, 0.17))
gear('Waist gear', 0.25, 22, 0.03, F, pelvis, (0, 0.02, 0.13), 'y').rotation_euler = (R(90), 0, 0)
for s in (1, -1):
    # the same skirts behind, so his hips are armoured all the way round
    rear('Rear skirt', mx([(0.2, 0.15), (0.42, 0.1), (0.47, -0.1), (0.34, -0.22), (0.22, -0.08)], s), 0.08, A, pelvis, 0.13, 0.02, inset=0.02)
    rear('Rear skirt panel', mx([(0.25, 0.09), (0.39, 0.06), (0.42, -0.08), (0.34, -0.15), (0.26, -0.05)], s), 0.02, A2, pelvis, 0.208, 0.02, inset=0.008, bevel=0.004)
    cyl('Tail piston', 0.02, 0.2, T, pelvis, (s * 0.17, 0.2, 0.2), 'z', rot=(0, s * 14, 0), seg=16, bevel=0.003)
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

# his lower back: three plates lapped over the spine like scales, a light seam showing between them
box('Spine light', (0.035, 0.012, 0.6), G, abdomen, (0, 0.165, 0.36), bevel=0)
for i, (w, z) in enumerate([(0.17, 0.57), (0.155, 0.37), (0.14, 0.17)]):
    pts = [(-w, 0.075), (w, 0.075), (w + 0.03, 0.01), (w - 0.05, -0.075), (0.0, -0.115), (-w + 0.05, -0.075), (-w - 0.03, 0.01)]
    rear('Lumbar plate %d' % (i + 1), pts, 0.06, A, abdomen, 0.15 + 0.012 * i, z, tilt=-7, inset=0.02)
    rear('Lumbar key %d' % (i + 1), [(-0.06, 0.03), (0.06, 0.03), (0.04, -0.045), (-0.04, -0.045)], 0.018, A2, abdomen, 0.212 + 0.012 * i, z + 0.012, tilt=-7, inset=0.007, bevel=0.004)
for s in (1, -1):
    cyl('Lumbar piston', 0.022, 0.6, T, abdomen, (s * 0.215, 0.185, 0.34), 'z', rot=(0, s * -5, 0), seg=16, bevel=0.003)
    cyl('Lumbar piston sleeve', 0.034, 0.22, F, abdomen, (s * 0.205, 0.185, 0.16), 'z', rot=(0, s * -5, 0), seg=16, bevel=0.004)
    hose('Back hose', abdomen, [(s * 0.3, 0.19, 0.68), (s * 0.34, 0.23, 0.4), (s * 0.29, 0.19, 0.06)], 0.014)

# ---- chest ---------------------------------------------------------------------------------
chest = empty('chest', abdomen, (0, 0, 0.7))  # world z 3.15
CZ = 0.27  # core height on the chest
rib_cage = loft('Rib cage', [dict(z=-0.02, w=0.5, d=0.34, c=0.07), dict(z=0.3, w=1.12, d=0.5, c=0.1), dict(z=0.62, w=1.04, d=0.44, c=0.1)], F, chest)
arc = [(0.21 * math.cos(R(a)), CZ + 0.21 * math.sin(R(a))) for a in (-38, -10, 20, 50, 80)]
pec = [(0.036, 0.66), (0.4, 0.72), (0.56, 0.61), (0.55, 0.26), (0.37, 0.0), (0.17, -0.05)] + arc
lower = [(0.03, -0.01), (0.19, -0.03), (0.37, 0.03), (0.34, -0.1), (0.14, -0.15), (0.03, -0.1)]
pec_pts, pec = pec, {}
for s in (1, -1):
    plate('Pectoral', mx(pec_pts, s * 1.22), 0.17, A, chest, (0, -0.16, 0), (-6, s * 9, 0), inset=0.04, bevel=0.014)
    plate('Pectoral panel', mx([(0.26, 0.6), (0.4, 0.62), (0.49, 0.54), (0.48, 0.34), (0.3, 0.34)], s * 1.22), 0.02, A2, chest, (s * 0.012, -0.323, 0.0), (-6, s * 9, 0), inset=0.008, bevel=0.004)
    pec[s] = plate('Pectoral armour', mx([(0.08, 0.6), (0.3, 0.64), (0.26, 0.42), (0.1, 0.36)], s * 1.22), 0.03, A, chest, (s * 0.01, -0.325, 0.0), (-6, s * 9, 0), inset=0.01, bevel=0.005)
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
# marks: his unit number seated in the left chest panel, the Kyvern crest in the right one
lettering('Unit mark', 'SN-01', 0.058, G, chest, seat(pec[1], (0.226, -2, 0.505), (0, 1, 0), lift=0.001))
crest('Crest', 0.086, chest, seat(pec[-1], (-0.226, -2, 0.505), (0, 1, 0), lift=0.001))
cyl('Shoulder yoke', 0.09, 1.54, F, chest, (0, 0.02, 0.47), 'x')
# ---- his back: built in layers like his front, so it has the same depth ----------------------
rear('Back plate', [(-0.42, 0.66), (0.42, 0.66), (0.3, 0.02), (-0.3, 0.02)], 0.1, A, chest, 0.22, inset=0.03)
back_pack = loft('Back pack', [dict(z=0.05, w=0.44, d=0.18, c=0.05), dict(z=0.38, w=0.6, d=0.24, c=0.06), dict(z=0.6, w=0.46, d=0.18, c=0.05)], A2, chest, (0, 0.36, 0))
lettering('Name mark', 'KYVERN', 0.062, G, chest, seat(back_pack, (0, 2, 0.535), (0, -1, 0), lift=0.001), spacing=1.25)
crest('Back crest', 0.058, chest, seat(back_pack, (0, 2, 0.44), (0, -1, 0), lift=0.001))
# the dorsal keel: plates lapped down his spine over a light seam
box('Dorsal light', (0.03, 0.012, 0.36), G, chest, (0, 0.487, 0.19), bevel=0)
for i, (w, z) in enumerate([(0.085, 0.305), (0.078, 0.19), (0.07, 0.075)]):
    pts = [(-w, 0.05), (w, 0.05), (w + 0.018, 0.0), (w * 0.6, -0.05), (0.0, -0.075), (-w * 0.6, -0.05), (-w - 0.018, 0.0)]
    rear('Dorsal plate %d' % (i + 1), pts, 0.05, A, chest, 0.47 - 0.012 * i, z, tilt=-9, inset=0.016, bevel=0.008)
# a guard behind the neck, leaning in toward the helm
rear('Nape guard', [(-0.2, 0.09), (0.2, 0.09), (0.27, 0.0), (0.15, -0.1), (-0.15, -0.1), (-0.27, 0.0)], 0.07, A, chest, 0.27, 0.7, tilt=16, inset=0.022)
rear('Nape panel', [(-0.12, 0.05), (0.12, 0.05), (0.16, 0.0), (0.09, -0.055), (-0.09, -0.055), (-0.16, 0.0)], 0.02, A2, chest, 0.335, 0.7, tilt=16, inset=0.008, bevel=0.004)
for s in (1, -1):
    # each back thruster in a stepped seat, with a lit throat and a stack of cooling fins under it
    cyl('Thruster seat', 0.135, 0.07, A, chest, (s * 0.2, 0.455, 0.36), 'y', seg=32, bevel=0.012)
    cyl('Thruster bore', 0.082, 0.012, VIS, chest, (s * 0.2, 0.586, 0.36), 'y', seg=28, bevel=0)
    torus('Thruster light', 0.058, 0.009, G, chest, (s * 0.2, 0.592, 0.36), 'y')
    vents('Back fin', chest, (s * 0.2, 0.41, 0.2), 4, (0.17, 0.17, 0.018), (s * -0.008, -0.006, -0.046), F, (-14, 0, 0))
    # shoulder blades: a raised plate each side, angled out from the spine
    blade = [(0.3, 0.63), (0.5, 0.6), (0.58, 0.42), (0.5, 0.2), (0.36, 0.12), (0.31, 0.3)]
    rear('Shoulder blade', mx(blade, s), 0.06, A2, chest, 0.26, inset=0.02)
    rear('Shoulder blade panel', mx([(0.36, 0.56), (0.47, 0.54), (0.51, 0.42), (0.46, 0.27), (0.38, 0.24)], s), 0.02, A, chest, 0.318, inset=0.008, bevel=0.004)
    cyl('Back strut', 0.02, 0.36, T, chest, (s * 0.44, 0.33, 0.5), 'x', rot=(0, s * 24, 0), seg=14, bevel=0.003)
    cyl('Back strut sleeve', 0.032, 0.16, F, chest, (s * 0.36, 0.33, 0.465), 'x', rot=(0, s * 24, 0), seg=14, bevel=0.004)
    marker(chest, (s * 0.5, 0.325, 0.07 + 0.52), 0.07, 0.022, (0, 0, s * 20))

# Karl's signature, under the reactor: hidden until the core comes out
makers_mark('Maker mark', 0.085, chest, seat(rib_cage, (0, -2, CZ), (0, 1, 0), lift=0.0005))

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
loft('Skull', [dict(z=0.1, w=0.25, d=0.3, c=0.07, y=0.02), dict(z=0.24, w=0.33, d=0.38, c=0.1, y=0.02), dict(z=0.42, w=0.335, d=0.41, c=0.13, y=0.035), dict(z=0.505, w=0.295, d=0.375, c=0.13, y=0.048), dict(z=0.56, w=0.215, d=0.295, c=0.1, y=0.06), dict(z=0.592, w=0.12, d=0.17, c=0.055, y=0.068), dict(z=0.604, w=0.035, d=0.05, c=0.016, y=0.072)], A, helm, bevel=0.02, lines=(), sub=8)
# ---- face -------------------------------------------------------------------------------
# The Warden face (Kyvern's own): one unbroken V-shaped visor of light under a helmet brow, a
# smooth armoured lower face with a centre ridge, angular ear guards with a short raked blade,
# and a light seam over the domed head. Nothing under the eyes or on the cheeks: Karl found the
# earlier Aperture face (round ring eyes, cheek marks, smile line, wheel ears) cute rather than cool.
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


def skull_hit(el, az):
    """Point and outward normal on the skull, looking out from inside the head (helm space)."""
    d = Vector((math.cos(R(el)) * math.sin(R(az)), -math.cos(R(el)) * math.cos(R(az)), math.sin(R(el))))
    _, pos, n, _ = bpy.data.objects['Skull'].ray_cast(Vector((0, 0.045, 0.34)), d)
    return pos, n.normalized()


def shell(name, el0, el1, az0, az1, thick, mat, lift=0.0, nu=10, nv=10, bevel=0.004):
    """A curved armour panel that follows the dome: the patch of skull between two elevations and
    two azimuths (degrees), raised `lift` off it and `thick` deep. No flat faces on top."""
    bm = bmesh.new()
    outer, inner = [], []
    for i in range(nu + 1):
        ro, ri = [], []
        for j in range(nv + 1):
            p, n = skull_hit(el0 + (el1 - el0) * i / nu, az0 + (az1 - az0) * j / nv)
            ro.append(bm.verts.new(p + n * (lift + thick)))
            ri.append(bm.verts.new(p + n * (lift - 0.003)))
        outer.append(ro)
        inner.append(ri)
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]))
            bm.faces.new((inner[i][j], inner[i + 1][j], inner[i + 1][j + 1], inner[i][j + 1]))
    edge = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
    for k in range(len(edge)):
        a, b = edge[k], edge[(k + 1) % len(edge)]
        bm.faces.new((outer[a[0]][a[1]], outer[b[0]][b[1]], inner[b[0]][b[1]], inner[a[0]][a[1]]))
    return finish(name, bm, mat, helm, bevel=bevel)


FY = -0.18  # how far forward the face plates sit: clear of the skull


def crown(light=True, stripe=True):
    for s in (1, -1):
        shell('Crown plate', 26, 64, s * 4, s * 34, 0.012, A2)
        shell('Crown edge', 24, 27, s * 4, s * 35, 0.016, T, nu=2)
        if light:
            shell('Crown light', 34, 56, s * 28, s * 30.5, 0.016, G, nu=8, nv=2, bevel=0)
        if stripe:
            shell('Crown stripe', 30, 60, s * 8, s * 12, 0.015, RD, nu=8, nv=2)
        shell('Crown tip', 60, 64, s * 4, s * 34, 0.015, T, nu=2)
    skull = bpy.data.objects['Skull']
    _, rp, rn, _ = skull.ray_cast(Vector((0, 0.04, 0.36)), Vector((0, 1, 0)))
    cyl('Rear lens', 0.036, 0.016, F, helm, (0, rp.y + 0.002, rp.z), 'y', seg=40, bevel=0.003)
    torus('Rear lens ring', 0.04, 0.007, T, helm, (0, rp.y + 0.008, rp.z), 'y', seg=40, tseg=8)
    torus('Rear lens iris', 0.018, 0.004, G, helm, (0, rp.y + 0.008, rp.z), 'y', seg=32, tseg=8)


def top_seam(mat=None, e0=30, width=0.012):
    seam(helm, [tuple(p + n * 0.004) for p, n in (skull_hit(e, 0) for e in range(e0, 176, 12))], width=width, depth=0.01, mat=mat or G)


def ears(style='guard'):
    """Angular ear guards in place of the round wheels: a hex block with a short raked blade."""
    for s in (1, -1):
        hexa = [(0.07 * math.cos(R(a)), 0.27 + 0.085 * math.sin(R(a))) for a in (20, 90, 160, 200, 270, 340)]
        # side plates are drawn in X/Z then turned to face sideways: local x -> helm -y (forward) after rot z 90
        plate('Ear guard', mx(hexa, s), 0.034, F, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.008)
        plate('Ear plate', mx([(-0.045, 0.325), (0.045, 0.325), (0.055, 0.27), (0.03, 0.2), (-0.03, 0.2), (-0.055, 0.27)], s), 0.012, A2, helm, (s * 0.19, 0.03, 0.0), (0, 0, s * 90), inset=0.005, round=0.006)
        box('Ear light', (0.012, 0.012, 0.07), G, helm, (s * 0.204, 0.03, 0.262), bevel=0)
        cyl('Ear hub', 0.016, 0.012, T, helm, (s * 0.203, 0.03, 0.21), 'x', seg=6, bevel=0.002)
        if style == 'blade':
            # a short blade raked back along the skull, well below the top of the head
            plate('Ear blade', mx([(-0.03, 0.3), (0.02, 0.3), (-0.085, 0.43), (-0.105, 0.41)], s), 0.014, A, helm, (s * 0.186, 0.03, 0.0), (0, 0, s * 90), inset=0.005, round=0.004)
            plate('Ear blade edge', mx([(-0.085, 0.43), (-0.105, 0.41), (-0.062, 0.36), (-0.045, 0.375)], s), 0.017, T, helm, (s * 0.186, 0.03, 0.0), (0, 0, s * 90), inset=0.004, round=0.003, detail=False)
        plate('Skull plate', mx([(-0.1, 0.4), (0.08, 0.45), (0.17, 0.38), (0.15, 0.2), (-0.06, 0.21)], s), 0.022, A2, helm, (s * 0.158, 0.03, 0.0), (0, 0, s * 90), inset=0.008, round=0.03)
        for k in range(3):
            shell('Temple vent', 16 + k * 8, 20 + k * 8, s * 48, s * 66, 0.008, (T, F, F)[k], nu=2, nv=6)


def face_warden():
    """The Warden face (Karl's pick, 2026-12-12). Cold: one unbroken V-shaped visor of light across the whole face, over a smooth armoured
    lower face with a single centre ridge. No eyes to read at all."""
    fplate('Visor well', [(-0.134, 0.335), (0.0, 0.29), (0.134, 0.335), (0.136, 0.27), (0.0, 0.222), (-0.136, 0.27)], 0.03, VIS, FY, round=0.003)
    fplate('Visor light', [(-0.126, 0.316), (0.0, 0.272), (0.126, 0.316), (0.128, 0.29), (0.0, 0.244), (-0.128, 0.29)], 0.034, CORE, FY, round=0.002, inset=0.002)
    fplate('Brow', [(-0.14, 0.338), (0.0, 0.294), (0.14, 0.338), (0.132, 0.41), (0.06, 0.452), (-0.06, 0.452), (-0.132, 0.41)], 0.056, A, FY, round=0.005, inset=0.014)
    fplate('Brow trim', [(-0.14, 0.338), (0.0, 0.294), (0.14, 0.338), (0.14, 0.348), (0.0, 0.305), (-0.14, 0.348)], 0.06, T, FY, round=0.0, inset=0.003)
    fplate('Lower face', [(-0.138, 0.266), (0.0, 0.218), (0.138, 0.266), (0.13, 0.19), (0.088, 0.095), (0.04, 0.054), (-0.04, 0.054), (-0.088, 0.095), (-0.13, 0.19)], 0.046, A, FY, round=0.008, inset=0.014)
    fplate('Face ridge', [(-0.012, 0.215), (0.012, 0.215), (0.02, 0.1), (0.012, 0.056), (-0.012, 0.056), (-0.02, 0.1)], 0.056, A2, FY, round=0.004, inset=0.008)
    for s in (1, -1):
        for k in range(3):
            fplate('Jaw vent', mx([(0.05 + k * 0.004, 0.17 - k * 0.022), (0.105 - k * 0.012, 0.185 - k * 0.022), (0.103 - k * 0.012, 0.176 - k * 0.022), (0.05 + k * 0.004, 0.161 - k * 0.022)], s), 0.049, F, FY, round=0.001, inset=0.002)
    top_seam()
    crown(stripe=False)
    ears('blade')


face_warden()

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
def slab(name, yz, width, mat, parent, at=(0, 0, 0), yaw=0.0, inset=0.02, detail=True, round=0.02):
    """Block cut from a side profile: `yz` is its outline seen from the side (y = front/back, z = up),
    clockwise, `width` its size across. Built as two armour plates back to back, so both flanks get the
    rolled edge and the panel line, and the join leaves a crisp centre line. `yaw` turns it about `at`."""
    for sg in (1, -1):
        pts = [(y, z) for y, z in yz] if sg > 0 else [(-y, z) for y, z in reversed(yz)]
        ob = plate(name, pts, width / 2, mat, parent, rot=(0, 0, 90 * sg), inset=inset, detail=detail, round=round)
        ob.data.transform(Matrix.Translation(at) @ Matrix.Rotation(R(yaw), 4, 'Z') @ ob.matrix_basis)
        ob.matrix_basis = Matrix.Identity(4)


FEET = str(arg('--feet', os.environ.get('SENTINEL_FEET', 'striker')))


def boot(bt, style):
    """The foot, hung on the ankle: ankle axis at the origin, ground at z = -0.31, toes toward -y."""
    joint('Ankle', bt, (0, 0.02, 0), 0.105, 0.42)
    if style == 'classic':
        loft('Foot', [dict(z=-0.29, w=0.36, d=0.74, c=0.07, y=-0.11), dict(z=-0.14, w=0.33, d=0.62, c=0.08, y=-0.08), dict(z=0.0, w=0.26, d=0.36, c=0.07, y=0.02)], A, bt, bevel=0.016)
        plate('Toe cap', [(-0.13, -0.05), (0.13, -0.05), (0.16, -0.27), (-0.16, -0.27)], 0.12, A2, bt, (0, -0.37, 0), (-28, 0, 0), inset=0.03)
        box('Heel block', (0.26, 0.2, 0.26), A2, bt, (0, 0.24, -0.16), bevel=0.03)
        box('Ankle guard', (0.3, 0.05, 0.16), A, bt, (0, -0.2, -0.02), (-18, 0, 0), bevel=0.012)
        for sx in (-0.11, 0.11):
            cyl('Heel piston', 0.016, 0.22, T, bt, (sx, 0.2, -0.05), seg=10, rot=(20, 0, 0), bevel=0.002)
        box('Sole', (0.38, 0.78, 0.035), F, bt, (0, -0.11, -0.29), bevel=0.01)
        marker(bt, (0, -0.405, -0.1), 0.05, 0.022, (-28, 0, 0))
    elif style == 'striker':
        boot_striker(bt)
    elif style == 'talon':
        boot_talon(bt)
    elif style == 'bastion':
        boot_bastion(bt)


def boot_striker(bt):
    """Sprinter's foot: a long low wedge that splits into two bladed toes, with a raked heel spur."""
    box('Sole', (0.33, 0.62, 0.04), F, bt, (0, -0.1, -0.29), bevel=0.01)
    slab('Foot', [(-0.16, 0.05), (0.2, 0.03), (0.29, -0.13), (0.23, -0.27), (-0.5, -0.27), (-0.52, -0.13)], 0.3, A, bt, inset=0.022)
    for sx in (1, -1):
        # two toes, each a blade with a bronze edge and a dark pad under it
        slab('Toe blade', [(-0.78, -0.235), (-0.46, -0.07), (-0.4, -0.26), (-0.76, -0.28)], 0.135, A, bt, (sx * 0.088, 0, 0), yaw=-sx * 3, inset=0.016)
        slab('Toe edge', [(-0.86, -0.275), (-0.77, -0.205), (-0.73, -0.24), (-0.74, -0.305), (-0.85, -0.305)], 0.14, T, bt, (sx * 0.088, 0, 0), yaw=-sx * 3, inset=0.01, detail=False, round=0.006)
        box('Toe pad', (0.12, 0.3, 0.03), F, bt, (sx * 0.1, -0.58, -0.292), bevel=0.006)
        seam(bt, [(sx * 0.156, 0.16, -0.19), (sx * 0.156, -0.42, -0.19)], width=0.014, depth=0.01)
        plate('Ankle fin', [(-0.1, 0.13), (0.12, 0.16), (0.2, 0.02), (0.08, -0.12), (-0.12, -0.08)], 0.035, A2, bt, (sx * 0.2, 0.03, 0.0), (0, 0, sx * 90), inset=0.012, bevel=0.006)
        cyl('Heel piston', 0.014, 0.26, T, bt, (sx * 0.07, 0.25, -0.02), seg=10, rot=(-24, 0, 0), bevel=0.002)
    # chevron plate on the instep, pointing at the toes
    plate('Instep plate', [(-0.1, 0.17), (0.1, 0.17), (0.125, -0.06), (0.0, -0.2), (-0.125, -0.06)], 0.03, A2, bt, (0, -0.335, -0.04), (-64, 0, 0), inset=0.012)
    box('Instep stripe', (0.16, 0.012, 0.016), T, bt, (0, -0.215, 0.035), (-64, 0, 0), bevel=0.002)
    plate('Ankle guard', [(-0.14, 0.12), (0.14, 0.12), (0.16, -0.02), (0.0, -0.13), (-0.16, -0.02)], 0.045, A, bt, (0, -0.17, 0.05), (-20, 0, 0), inset=0.016)
    slab('Heel spur', [(0.2, -0.03), (0.5, -0.2), (0.47, -0.3), (0.26, -0.27)], 0.15, A2, bt, inset=0.016)
    slab('Heel edge', [(0.44, -0.2), (0.545, -0.255), (0.53, -0.305), (0.45, -0.305)], 0.155, T, bt, inset=0.01, detail=False, round=0.006)
    marker(bt, (0, -0.47, -0.092), 0.05, 0.02, (-64, 0, 0))


def boot_talon(bt):
    """Raptor foot: three armoured claws in front and one behind, open frame and pistons between them."""
    slab('Foot', [(-0.2, 0.03), (0.15, 0.03), (0.2, -0.17), (-0.26, -0.19)], 0.24, F, bt, inset=0.016)
    cyl('Toe axle', 0.05, 0.5, T, bt, (0, -0.25, -0.17), 'x', seg=28, bevel=0.006)
    cyl('Toe axle inner', 0.03, 0.54, F, bt, (0, -0.25, -0.17), 'x', seg=20, bevel=0.004)
    for sx, yaw, ln in ((0, 0, 1.0), (1, -17, 0.86), (-1, 17, 0.86)):
        at = (sx * 0.17, -0.25, 0)
        slab('Claw', [(-0.42 * ln, -0.19), (-0.02, -0.06), (0.03, -0.24), (-0.4 * ln, -0.29)], 0.13, A, bt, at, yaw, inset=0.016)
        slab('Claw plate', [(-0.37 * ln, -0.15), (-0.1, -0.035), (-0.08, -0.09), (-0.36 * ln, -0.19)], 0.085, A2, bt, at, yaw, inset=0.008, detail=False, round=0.008)
        slab('Claw tip', [(-0.6 * ln, -0.305), (-0.42 * ln, -0.155), (-0.38 * ln, -0.19), (-0.39 * ln, -0.305)], 0.1, T, bt, at, yaw, inset=0.012, detail=False, round=0.005)
        slab('Claw pad', [(-0.39 * ln, -0.28), (0.0, -0.25), (0.0, -0.305), (-0.39 * ln, -0.305)], 0.1, F, bt, at, yaw, inset=0.006, detail=False, round=0.006)
    for sx in (1, -1):
        cyl('Toe piston', 0.014, 0.3, T, bt, (sx * 0.075, -0.2, -0.06), seg=10, rot=(62, 0, 0), bevel=0.002)
        plate('Ankle fin', [(-0.12, 0.12), (0.1, 0.15), (0.16, 0.0), (0.02, -0.15), (-0.13, -0.06)], 0.035, A, bt, (sx * 0.2, 0.03, 0.0), (0, 0, sx * 90), inset=0.012, bevel=0.006)
        seam(bt, [(sx * 0.126, 0.1, -0.1), (sx * 0.126, -0.18, -0.11)], width=0.014, depth=0.01)
    plate('Ankle guard', [(-0.13, 0.12), (0.13, 0.12), (0.16, -0.03), (0.0, -0.15), (-0.16, -0.03)], 0.05, A, bt, (0, -0.17, 0.05), (-22, 0, 0), inset=0.016)
    # the rear claw
    slab('Heel claw', [(0.12, -0.02), (0.44, -0.17), (0.42, -0.27), (0.16, -0.2)], 0.14, A, bt, inset=0.016)
    slab('Heel claw tip', [(0.38, -0.17), (0.56, -0.305), (0.38, -0.305)], 0.105, T, bt, inset=0.012, detail=False, round=0.005)
    cyl('Heel piston', 0.014, 0.26, T, bt, (0, 0.24, -0.0), seg=10, rot=(-30, 0, 0), bevel=0.002)
    marker(bt, (0, -0.245, 0.02), 0.05, 0.02, (-22, 0, 0))


def boot_bastion(bt):
    """Armoured flight boot: layered plates over a treaded sole, a capped toe and two heel thrusters."""
    box('Sole', (0.37, 0.86, 0.05), F, bt, (0, -0.14, -0.285), bevel=0.012)
    for k in range(6):
        box('Tread', (0.41, 0.07, 0.045), F, bt, (0, -0.5 + k * 0.145, -0.288), bevel=0.004)
    slab('Foot', [(-0.2, 0.06), (0.2, 0.06), (0.27, -0.08), (0.25, -0.255), (-0.5, -0.255), (-0.5, -0.1)], 0.32, A, bt, inset=0.022)
    for sx in (1, -1):
        # the toe is a prow of two raked plates meeting on a bronze keel
        slab('Toe cap', [(-0.7, -0.2), (-0.46, -0.05), (-0.38, -0.06), (-0.38, -0.255), (-0.68, -0.255)], 0.17, A, bt, (sx * 0.092, 0, 0), yaw=sx * 5, inset=0.018)
        box('Toe vent', (0.1, 0.012, 0.014), F, bt, (sx * 0.095, -0.565, -0.108), (-58, 0, 0), bevel=0.002)
        box('Toe vent', (0.1, 0.012, 0.014), F, bt, (sx * 0.095, -0.6, -0.13), (-58, 0, 0), bevel=0.002)
    slab('Toe keel', [(-0.715, -0.2), (-0.47, -0.035), (-0.43, -0.05), (-0.69, -0.255), (-0.715, -0.255)], 0.036, T, bt, inset=0.008, detail=False, round=0.006)
    plate('Instep plate', [(-0.12, 0.14), (0.12, 0.14), (0.14, -0.1), (-0.14, -0.1)], 0.03, A2, bt, (0, -0.33, -0.035), (-62, 0, 0), inset=0.012)
    for k in range(3):
        box('Instep vent', (0.16, 0.012, 0.014), F, bt, (0, -0.3 - k * 0.035, 0.012 - k * 0.019), (-62, 0, 0), bevel=0.002)
    plate('Ankle guard', [(-0.15, 0.13), (0.15, 0.13), (0.17, -0.02), (0.1, -0.1), (-0.1, -0.1), (-0.17, -0.02)], 0.05, A, bt, (0, -0.18, 0.06), (-16, 0, 0), inset=0.016)
    for sx in (1, -1):
        plate('Side plate', [(-0.3, 0.02), (0.16, 0.06), (0.24, -0.06), (0.2, -0.19), (-0.34, -0.19)], 0.028, A2, bt, (sx * 0.16, 0, -0.03), (0, 0, sx * 90), inset=0.01, bevel=0.006)
        seam(bt, [(sx * 0.164, 0.24, -0.238), (sx * 0.164, -0.48, -0.238)], width=0.014, depth=0.012)
        # heel thrusters: bronze bell, dark throat, a lit core
        cyl('Heel thruster', 0.062, 0.2, T, bt, (sx * 0.085, 0.32, -0.15), 'y', seg=28, r2=0.05, bevel=0.006)
        cyl('Thruster throat', 0.046, 0.21, F, bt, (sx * 0.085, 0.325, -0.15), 'y', seg=24, bevel=0)
        cyl('Thruster light', 0.03, 0.012, G, bt, (sx * 0.085, 0.432, -0.15), 'y', seg=20, bevel=0)
        cyl('Heel piston', 0.014, 0.2, T, bt, (sx * 0.1, 0.23, 0.0), seg=10, rot=(-18, 0, 0), bevel=0.002)
    box('Heel block', (0.3, 0.12, 0.1), A2, bt, (0, 0.3, -0.045), bevel=0.02)
    marker(bt, (0, -0.225, 0.075), 0.06, 0.02, (-16, 0, 0))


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
    # hamstring armour: a plate down the back of the thigh beside the piston
    rear('Hamstring plate', [(-0.2, -0.16), (-0.06, -0.14), (-0.05, -0.5), (-0.08, -0.82), (-0.17, -0.82), (-0.21, -0.5)], 0.05, A, th, 0.165, inset=0.016, bevel=0.008)
    rear('Hamstring panel', [(-0.165, -0.26), (-0.095, -0.25), (-0.09, -0.5), (-0.105, -0.7), (-0.15, -0.7), (-0.17, -0.5)], 0.016, A2, th, 0.214, inset=0.006, bevel=0.003)
    for k in range(2):
        box('Hamstring stripe', (0.09, 0.012, 0.016), T, th, (0.13, 0.228, -0.74 - k * 0.035), bevel=0.002)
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
    boot(bt, FEET)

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

# the Drake form's own parts (spine section, neck, head, tail), folded away as stowed joints;
# they are left out of the robot's renders (see tools/drake_build.py)
if '--nodrake' not in ARGV:
    exec(compile(open(os.path.join(HERE, 'drake_build.py')).read(), 'drake_build.py', 'exec'))
    DRAKE_POSE = build_drake()
    for _o in bpy.data.objects:
        if _o.name.startswith('drake_'):
            for _c in _o.children_recursive:
                _c.hide_render = '--drake' not in ARGV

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
    'faceback': ((-1.3, 1.5, 5.0), (0, 0, 4.62), 85),
    'eyes': ((0, -1.2, 4.66), (0, 0, 4.62), 135),
    'feet': ((3.1, -5.3, 1.5), (0.12, -0.3, 0.3), 85),
    'feetside': ((6.0, -0.6, 0.5), (0, -0.15, 0.45), 120),
    'legs': ((2.4, -7.0, 1.3), (0, 0, 1.1), 85),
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
if CAM.startswith('face') or CAM == 'eyes' or CAM.startswith('feet'):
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
if '--noblend' not in ARGV:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'kyvern_sentinel.blend'))
print('SAVED blend; objects:', len(bpy.data.objects))
bpy.context.view_layer.update()
for _o in bpy.data.objects:
    if _o.name.startswith('boot_'):
        print('BOOT', _o.name, tuple(round(v, 3) for v in _o.matrix_world.translation), tuple(round(v, 3) for v in _o.matrix_world.to_scale()))
if '--norender' not in ARGV:
    scene.render.filepath = os.path.join(HERE, 'renders', NAME + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scene.render.filepath)
