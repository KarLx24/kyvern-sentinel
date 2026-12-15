# Kyv's Drake parts (Karl's pick, design A "Sentinel Drake", 2026-12-14): the spine section that
# lengthens his body, a neck in two joints, the crest head with a hinged jaw, and a tail in three
# joints with a bronze blade. Run by build_sentinel.py once the robot is built (it uses that
# script's helpers and materials), so they go into the same model file as stowed joints the page
# brings out in the Drake form:
#   drake_spine (abdomen)  drake_neck1 (chest) > drake_neck2 > drake_head > drake_jaw
#   drake_tail1 (pelvis) > drake_tail2 > drake_tail3
# How: the robot is posed as the Drake, each part is modelled where it belongs in that pose, and
# the pose is undone. The parts ride their joints back to the robot's rest pose, so the page gets
# exactly this Drake by turning the same joints (see FORMS.drake in src/sentinel/config.js):
# every drake_ joint keeps its parent's axes and takes no turn of its own.
import bpy
from mathutils import Vector, Matrix, Euler

UP = Vector((0, 0, 1))
# The Drake's pose. Limb angles are in the world, degrees from pointing straight down: negative
# swings the far end forward. `pitch` lays the body forward about the hips (90 = level); it is
# solved so his front paws stand on the floor with his hind feet. `stretch` is how far his chest
# slides forward along the spine section (Blender units), so the body is long, not stubby.
DRAKE = dict(abdomen=-6, chest=-8, arm=-6, fore=2, hand=60, thigh=-48, shin=52, foot=0, stretch=0.95,
             neck=[(0, 0, 0), (0, -0.22, 0.46), (0, -0.46, 1.06), (0, -0.86, 1.44)], necksplit=3, neckn=5,
             neckw=((0.52, 0.48), (0.36, 0.34)), headpitch=6, headsize=1.28,
             tail=[(0, 0, 0), (0, 0.6, -0.12), (0.12, 1.3, -0.2), (0.45, 2.0, -0.12), (0.8, 2.6, 0.08), (1.0, 3.1, 0.36)],
             tailn=8, tailsplit=(3, 6), tailw=((0.54, 0.48), (0.14, 0.13)))


def _ob(name):
    return bpy.data.objects[name]


def _update():
    bpy.context.view_layer.update()


def _world(ob, p=(0, 0, 0)):
    _update()
    return ob.matrix_world @ Vector(p)


def _frame(origin, fwd, up=UP):
    """Matrix whose z runs along `fwd`, y toward `up` and x across."""
    z = Vector(fwd).normalized()
    y = Vector(up) - z * z.dot(Vector(up))
    if y.length < 1e-4:
        y = Vector((0, -1, 0))
    y.normalize()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = origin
    return m


def _holder(name, m, parent=None):
    e = empty(name, None)
    e.matrix_world = m
    if parent is not None:
        e.parent = parent
        e.matrix_parent_inverse = parent.matrix_world.inverted()
    return e


def _spline(pts, n):
    P = [Vector(p) for p in pts]
    out = []
    for k in range(n + 1):
        t = k / n * (len(P) - 1)
        i = min(int(t), len(P) - 2)
        u = t - i
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return out


def _fin(name, yz, thick, mat, parent, bevel=0.008):
    """Flat blade from an outline in the parent's y/z plane, `thick` across x."""
    bm = bmesh.new()
    a = [bm.verts.new((-thick / 2, y, z)) for y, z in yz]
    b = [bm.verts.new((thick / 2, y, z)) for y, z in yz]
    n = len(yz)
    for i in range(n):
        bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    return finish(name, bm, mat, parent, bevel=bevel)


def _collar(prefix, P, i, n, w0, w1, mats, fins, flare=1.12, ridge=None, belly=False):
    """One armoured collar of a neck, spine or tail along curve P (4 samples per collar): a shell
    with a flared front lip lapping the next, a frame core and a bronze joint drum, a fin on top,
    a light line down each side and a red marker on every other one."""
    a, b = P[i * 4], P[i * 4 + 4]
    L = (b - a).length
    f = i / max(n - 1, 1)
    w = w0[0] + (w1[0] - w0[0]) * f
    d = w0[1] + (w1[1] - w0[1]) * f
    tip = (w1[0] / w0[0]) ** (1 / max(n, 1))
    h = _holder('%s %d' % (prefix, i + 1), _frame(a, b - a, UP if ridge is None else ridge))
    mat = mats[i % len(mats)]
    rc = min(w, d) * 0.36  # round, not boxy: the corners take most of each side
    loft('%s collar' % prefix, [dict(z=-0.04 * L, w=w * 0.92, d=d * 0.92, c=rc * 0.92),
                                dict(z=0.1 * L, w=w * flare, d=d * flare, c=rc * flare),
                                dict(z=0.55 * L, w=w * 0.98, d=d * 0.96, c=rc),
                                dict(z=1.02 * L, w=w * tip * 0.88, d=d * tip * 0.86, c=rc * tip * 0.86)], mat, h, bevel=0.014, lines=(0.62,), sub=5)
    # a dark recess round the front of each collar, under the lip of the one before: the gap
    # between the plates reads as depth, not as a seam drawn on a tube
    loft('%s recess' % prefix, [dict(z=-0.1 * L, w=w * 0.84, d=d * 0.84, c=rc * 0.84), dict(z=0.06 * L, w=w * 0.86, d=d * 0.86, c=rc * 0.86)], F, h, bevel=0.006, lines=(), sub=3)
    # lapped scale plates down each flank, flared at the back edge so they stand off the collar
    for a0, a1 in ((-62, 48), (132, 242)):
        _wrap('%s scale' % prefix, [dict(z=0.14 * L, rx=w * 0.5 * 1.01, ry=d * 0.5 * 1.0), dict(z=0.5 * L, rx=w * 0.5 * 1.05, ry=d * 0.5 * 1.04),
                                     dict(z=0.9 * L, rx=w * 0.5 * 1.1 * (0.5 + 0.5 * tip), ry=d * 0.5 * 1.08 * (0.5 + 0.5 * tip))],
              a0, a1, max(0.018, w * 0.04), mats[(i + 1) % len(mats)], h, n=9, sub=3, bevel=0.004)
    # a second, smaller plate lapped over the top of each collar: armour in layers, not one tube
    loft('%s plate' % prefix, [dict(z=0.16 * L, w=w * 0.62, d=0.05, c=0.02, y=d * 0.5), dict(z=0.5 * L, w=w * 0.66, d=0.06, c=0.02, y=d * 0.53),
                               dict(z=0.86 * L, w=w * 0.5, d=0.045, c=0.016, y=d * 0.47)], mats[(i + 1) % len(mats)], h, bevel=0.008, lines=(), sub=4)
    cyl('%s core' % prefix, w * 0.3, L * 0.6, F, h, (0, 0, L * 0.98), 'z', seg=20)
    cyl('%s drum' % prefix, d * 0.26, w * 1.08, T, h, (0, -d * 0.04, L * 1.0), 'x', seg=28)
    cyl('%s hub' % prefix, d * 0.13, w * 1.14, F, h, (0, -d * 0.04, L * 1.0), 'x', seg=18)
    if fins:
        fh = fins * (1 - 0.45 * f)
        _fin('%s fin' % prefix, [(d * 0.52, 0.14 * L), (d * 0.52 + fh, 0.52 * L), (d * 0.52 + fh * 0.92, 0.82 * L), (d * 0.52, 0.9 * L)], 0.035, T, h)
    if belly:  # ribbed plates under a long section
        loft('%s belly' % prefix, [dict(z=0.14 * L, w=w * 0.5, d=0.05, c=0.02, y=-d * 0.5), dict(z=0.84 * L, w=w * 0.42, d=0.05, c=0.02, y=-d * 0.49)], F, h, bevel=0.006, lines=(), sub=3)
    for s in (1, -1):
        beam('Seam', (s * w * 0.535, -d * 0.12, 0.24 * L), (s * w * 0.56 * (0.5 + 0.5 * tip), -d * 0.12, 0.8 * L), 0.014, 0.02, G, h, bevel=0)
    if i % 2 == 0:
        for s in (1, -1):
            box('Marker', (0.012, 0.05, 0.025), RD, h, (s * w * 0.54, d * 0.1, 0.4 * L), bevel=0)
    return h


# ---- the head -------------------------------------------------------------------------------
# Built in its own space: it looks along -Y, top up, the neck hinge at the origin. Its face is
# built in layers so it has real depth: eyes sunk in dark sockets under a brow that overhangs
# them, a cheekbone ledge under each eye, stepped plates down the muzzle, an upper lip that
# overhangs the jaw, nostrils cut into the snout and a chin guard.
HP = (90, 0, 0)  # lofts run along z; this turns them to look along -Y


def _horn(name, h, root, back, up, out, length, r0, curl, mat=None, tipmat=None):
    d = Vector((out, back, up)).normalized()
    hm = _holder(name, h.matrix_world @ _frame(Vector(root), d, Vector((0, 0, 1))), h)
    secs = []
    for k in range(6):
        f = k / 5
        secs.append(dict(z=f * length, w=r0 * (1 - 0.82 * f), d=r0 * (1 - 0.82 * f) * 1.35, c=r0 * 0.3 * (1 - 0.7 * f), y=curl * f * f))
    loft(name, secs[:5], mat or A2, hm, bevel=0.01, lines=(), sub=6)
    loft(name + ' tip', [dict(secs[4], z=secs[4]['z'] - 0.02), dict(secs[5], w=0.012, d=0.016, c=0.004)], tipmat or T, hm, bevel=0.004, lines=(), sub=6)
    return hm


def _child(name, h, m):
    e = _holder(name, h.matrix_world @ m, h)
    return e


_slab = slab


def drake_head(m, size, jaw_parent=None):
    """Returns (head holder, jaw holder, jaw hinge in head space)."""
    h = _holder('Drake head', m)
    h.scale = (size, size, size)
    _update()
    L, W, Hh = 0.8, 1.0, 1.0
    slab = lambda *a, **k: _slab(*a, **{'round': 0.045, 'inset': 0.03, **k})  # every face plate rolled and rounded
    sx = lambda s: dict(s, z=s['z'] * L, w=s['w'] * W, d=s['d'] * Hh, y=s.get('y', 0) * Hh)
    # skull: deep over the hinge, then a long flat wedge of a muzzle, wider than it is tall
    loft('Skull', [sx(dict(z=-0.14, w=0.4, d=0.4, c=0.07, y=0.08)), sx(dict(z=0.1, w=0.48, d=0.46, c=0.08, y=0.1)),
                   sx(dict(z=0.36, w=0.4, d=0.32, c=0.06, y=0.05)), sx(dict(z=0.62, w=0.31, d=0.2, c=0.04, y=0.0)),
                   sx(dict(z=0.88, w=0.25, d=0.15, c=0.05, y=-0.02)), sx(dict(z=1.0, w=0.19, d=0.11, c=0.045, y=-0.03)),
                   sx(dict(z=1.07, w=0.12, d=0.07, c=0.03, y=-0.035))],
         A2, h, (0, 0, 0), HP, bevel=0.016, lines=(0.28,), sub=8)
    # stepped armour down the top of the muzzle: a wide plate, a narrower one on it, a bronze ridge
    loft('Muzzle plate', [sx(dict(z=0.3, w=0.35, d=0.05, c=0.02, y=0.215)), sx(dict(z=0.62, w=0.31, d=0.05, c=0.018, y=0.115)),
                          sx(dict(z=0.9, w=0.25, d=0.045, c=0.018, y=0.065)), sx(dict(z=1.04, w=0.17, d=0.038, c=0.016, y=0.038)),
                          sx(dict(z=1.1, w=0.09, d=0.026, c=0.01, y=0.02))],
         A, h, (0, 0, 0), HP, bevel=0.008, lines=(), sub=6)
    loft('Muzzle top', [sx(dict(z=0.38, w=0.2, d=0.04, c=0.015, y=0.245)), sx(dict(z=0.66, w=0.17, d=0.04, c=0.014, y=0.145)),
                        sx(dict(z=0.92, w=0.12, d=0.035, c=0.012, y=0.092))], A2, h, (0, 0, 0), HP, bevel=0.006, lines=(), sub=6)
    loft('Snout ridge', [sx(dict(z=0.22, w=0.04, d=0.07, c=0.012, y=0.29)), sx(dict(z=0.62, w=0.035, d=0.05, c=0.01, y=0.175)),
                         sx(dict(z=0.88, w=0.025, d=0.035, c=0.008, y=0.115))], T, h, (0, 0, 0), HP, bevel=0.006, lines=(), sub=6)
    for s in (1, -1):
        X = s * W
        # nostrils: two dark vents cut into the front of the snout, a cyan glow deep inside
        nm = Matrix.Translation((X * 0.06, -0.97 * L, 0.03)) @ Matrix.Rotation(R(s * 12), 4, 'Z') @ Matrix.Rotation(R(-28), 4, 'X')
        nh = _child('Nostril', h, nm)
        loft('Nostril', [dict(z=-0.05, w=0.07, d=0.04, c=0.018), dict(z=0.05, w=0.05, d=0.03, c=0.014)], F, nh, bevel=0.006, lines=(), sub=3)
        loft('Nostril light', [dict(z=-0.035, w=0.036, d=0.012, c=0.006, y=0.012), dict(z=0.03, w=0.026, d=0.01, c=0.005, y=0.01)], G, nh, bevel=0, lines=(), sub=2)
        # the upper lip: a black plate that runs from the snout back to the cheek and overhangs the
        # jaw, so the mouth line sits in its shadow
        slab('Lip', [(-1.0 * L, -0.02), (-0.5 * L, -0.03), (-0.08 * L, -0.04), (-0.06 * L, -0.1), (-0.5 * L, -0.085), (-0.96 * L, -0.07)], 0.05, A, h, (X * 0.145, 0, 0))
        seam(h, [(X * 0.168, -0.08 * L, -0.105), (X * 0.158, -0.5 * L, -0.092), (X * 0.118, -0.93 * L, -0.08)], width=0.012, depth=0.014)
        for k, zz in enumerate((0.92, 0.76, 0.6, 0.45)):
            cyl('Fang', 0.022 - k * 0.003, (0.12 - k * 0.022) * Hh, T, h, (X * (0.075 + k * 0.026), -zz * L, -0.11 * Hh), 'z', seg=12, r2=0.003, bevel=0.002)
        # eye: a deep dark socket, the glass set back inside it and the light slit set back again
        e = _child('Eye', h, Matrix.Translation((X * 0.19, -0.4 * L, 0.14 * Hh)) @ Matrix.Rotation(R(s * 58), 4, 'Z') @ Matrix.Rotation(R(s * 16), 4, 'Y'))
        box('Eye socket', (0.2, 0.06, 0.1), F, e, (0, 0.016, 0), bevel=0.016)
        box('Eye well', (0.165, 0.04, 0.068), VIS, e, (0, -0.006, 0.002), bevel=0.012)
        box('Eye light', (0.13, 0.02, 0.024), G, e, (0, -0.02, 0.006), bevel=0.004)
        # brow: a heavy black plate standing proud of the skull and overhanging the eye, edged
        # with a bronze spike, running back into the horns
        slab('Brow', [(-0.66 * L, 0.18), (-0.42 * L, 0.29), (-0.1, 0.37), (0.12, 0.39), (0.04, 0.29), (-0.38 * L, 0.2), (-0.62 * L, 0.15)], 0.11, A, h, (X * 0.2, 0, 0))
        slab('Brow spike', [(-0.12, 0.35), (0.1, 0.45), (0.3, 0.52), (0.1, 0.37)], 0.05, T, h, (X * 0.22, 0, 0))
        # cheekbone: a ledge under the eye that stands out from the muzzle, with a light seam under it
        slab('Cheekbone', [(-0.66 * L, 0.06), (-0.4 * L, 0.08), (-0.14 * L, 0.06), (-0.1 * L, 0.0), (-0.4 * L, 0.02), (-0.68 * L, 0.03)], 0.07, A, h, (X * 0.2, 0, 0))
        seam(h, [(X * 0.236, -0.66 * L, 0.024), (X * 0.24, -0.4 * L, 0.03), (X * 0.235, -0.16 * L, 0.024)], width=0.01, depth=0.012)
        # muzzle side plate: a second skin down the side of the snout, set out from the skull
        slab('Muzzle side', [(-0.98 * L, 0.0), (-0.72 * L, 0.03), (-0.5 * L, 0.035), (-0.5 * L, -0.03), (-0.76 * L, -0.03), (-0.98 * L, -0.04)], 0.04, A2, h, (X * 0.14, 0, 0))
        # cheek plate over the jaw hinge, flaring back into a short blade, a temple plate above it
        slab('Cheek', [(-0.04 * L, 0.06 * Hh), (-0.32 * L, 0.02 * Hh), (-0.36 * L, -0.1 * Hh), (-0.06 * L, -0.16 * Hh), (0.18, -0.12), (0.12, -0.02)], 0.05, A2, h, (X * 0.235, 0, 0))
        slab('Cheek guard', [(-0.02 * L, 0.03), (-0.22 * L, 0.0), (-0.24 * L, -0.08), (-0.04 * L, -0.11), (0.12, -0.08), (0.08, 0.0)], 0.03, A, h, (X * 0.27, 0, 0))
        box('Marker', (0.012, 0.07, 0.022), RD, h, (X * 0.287, -0.1 * L, -0.05 * Hh), bevel=0)
        slab('Temple', [(-0.06, 0.12), (0.14, 0.18), (0.2, 0.06), (0.0, 0.02)], 0.05, A2, h, (X * 0.22, 0, 0))
        for k in range(3):
            box('Temple vent', (0.012, 0.11, 0.014), F, h, (X * 0.248, 0.06, 0.06 + k * 0.03), (0, 0, 0), bevel=0.002)
        # two pairs of swept horns: a long upper pair and a short lower pair
        _horn('Horn', h, (X * 0.15, 0.06, 0.28), 1.0, 0.42, s * 0.26, 0.8, 0.12, 0.14)
        _horn('Horn low', h, (X * 0.2, 0.06, 0.12), 1.0, -0.02, s * 0.45, 0.34, 0.07, 0.04, A)
    _fin('Crest', [(0.08, 0.27), (-0.12, 0.31), (-0.3, 0.28), (0.18, 0.47), (0.42, 0.45)], 0.04, T, h)
    cyl('Head hinge', 0.11, 0.42 * W, T, h, (0, 0.02, -0.02), 'x', seg=32)
    cyl('Head hinge hub', 0.06, 0.48 * W, F, h, (0, 0.02, -0.02), 'x', seg=20)
    # the lower jaw, on its own hinge so it can open: heavy at the back, a chin guard at the front,
    # bronze teeth along its top edge and a layered guard down each side
    hinge = Vector((0, 0.05, -0.06))
    j = _child('Jaw', h, Matrix.Translation(hinge))
    jaw_parts = []
    jaw_parts.append(loft('Jaw', [sx(dict(z=-0.06, w=0.34, d=0.2, c=0.05, y=-0.15)), sx(dict(z=0.36, w=0.32, d=0.15, c=0.04, y=-0.15)),
                                  sx(dict(z=0.78, w=0.25, d=0.11, c=0.03, y=-0.12)), sx(dict(z=0.98, w=0.17, d=0.08, c=0.02, y=-0.1))],
                         A, h, (0, 0, 0), HP, bevel=0.012, lines=(), sub=6))
    jaw_parts.append(loft('Chin', [sx(dict(z=0.74, w=0.2, d=0.05, c=0.015, y=-0.19)), sx(dict(z=0.96, w=0.15, d=0.045, c=0.012, y=-0.15)),
                                   sx(dict(z=1.04, w=0.08, d=0.03, c=0.01, y=-0.12))], T, h, (0, 0, 0), HP, bevel=0.006, lines=(), sub=4))
    for s in (1, -1):
        X = s * W
        jaw_parts += [slab('Jaw guard', [(-0.12 * L, -0.12), (-0.5 * L, -0.13), (-0.86 * L, -0.11), (-0.84 * L, -0.17), (-0.5 * L, -0.2), (0.0, -0.21)], 0.035, A2, h, (X * 0.16, 0, 0))]
        for k, zz in enumerate((0.84, 0.68, 0.52)):
            jaw_parts.append(cyl('Tooth', 0.016, 0.06, T, h, (X * (0.085 + k * 0.022), -zz * L, -0.06), 'z', seg=10, r2=0.003, bevel=0.002))
    # the mouth gun, folded back inside the skull: a vented shroud, a barrel, a bronze muzzle
    # ring and a cyan bore. The page slides it forward out of the open jaws in Onslaught.
    gn = _child('Gun', h, Matrix.Translation(GUN_AT))
    cyl('Gun shroud', 0.062, 0.16, F, gn, (0, -0.09, 0), 'y', seg=28)
    for k in range(3):
        cyl('Gun fin', 0.074, 0.014, A2, gn, (0, -0.04 - k * 0.045, 0), 'y', seg=28)
    cyl('Gun barrel', 0.038, 0.31, A2, gn, (0, -0.32, 0), 'y', seg=28)
    cyl('Gun muzzle', 0.052, 0.05, T, gn, (0, -GUN_LEN + 0.025, 0), 'y', seg=28)
    cyl('Gun bore', 0.024, 0.01, G, gn, (0, -GUN_LEN - 0.002, 0), 'y', seg=20)
    _update()
    for o in [o for o in bpy.data.objects if o.parent == h and o.type == 'MESH' and o.name.split('.')[0] in ('Jaw', 'Chin', 'Jaw guard', 'Tooth')]:
        mw = o.matrix_world.copy()
        o.parent = j
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_world = mw
    return h, j, gn


GUN_AT = Vector((0, -0.02, -0.03))  # head space: the back of the mouth, on the centre line
GUN_LEN = 0.485  # head units from the joint to the muzzle face


# ---- shells, sleeves and talons ---------------------------------------------------------------
# Curved armour that wraps part of the way round a limb or a collar: lapped bands with a flared
# lip and an open back, so the parts under them still show through the gap. Built from sections
# along z in a holder's space; each section is an ellipse (rx, ry about x, y) or a list of radii
# `rs` sampled at the wrap's angles, from a0 to a1 degrees (90 = the holder's +y, its front).
def _cr(P, t):
    i = min(int(t), len(P) - 2)
    u = t - i
    p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
    return [0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3)
            for a, b, c, d in zip(p0, p1, p2, p3)]


def _wrap(name, secs, a0, a1, thick, mat, parent, n=22, sub=4, bevel=0.012):
    angs = [R(a0 + (a1 - a0) * k / (n - 1)) for k in range(n)]
    rows = []
    for s in secs:
        rs = s.get('rs') or [None] * n
        row = [s['z'], s.get('x', 0.0), s.get('y', 0.0)]
        for k, a in enumerate(angs):
            if rs[k] is not None:
                row.append(rs[k])
            else:  # ellipse radius along this angle
                rx, ry = s['rx'], s['ry']
                row.append(rx * ry / math.sqrt((ry * math.cos(a)) ** 2 + (rx * math.sin(a)) ** 2))
        rows.append(row)
    ts = [k / sub for k in range((len(rows) - 1) * sub + 1)]
    smp = [_cr(rows, t) for t in ts]
    bm = bmesh.new()
    outer, inner = [], []
    for r in smp:
        z, cx, cy = r[0], r[1], r[2]
        outer.append([bm.verts.new((cx + r[3 + k] * math.cos(a), cy + r[3 + k] * math.sin(a), z)) for k, a in enumerate(angs)])
        inner.append([bm.verts.new((cx + (r[3 + k] - thick) * math.cos(a), cy + (r[3 + k] - thick) * math.sin(a), z)) for k, a in enumerate(angs)])
    m = len(smp)
    for i in range(m - 1):
        for k in range(n - 1):
            bm.faces.new((outer[i][k], outer[i + 1][k], outer[i + 1][k + 1], outer[i][k + 1]))
            bm.faces.new((inner[i][k], inner[i][k + 1], inner[i + 1][k + 1], inner[i + 1][k]))
        for k in (0, n - 1):  # the two long edges of the open back
            bm.faces.new((outer[i][k], inner[i][k], inner[i + 1][k], outer[i + 1][k]))
    for i in (0, m - 1):  # the two ends
        for k in range(n - 1):
            bm.faces.new((outer[i][k], outer[i][k + 1], inner[i][k + 1], inner[i][k]))
    ob = finish(name, bm, mat, parent, bevel=bevel, segs=3)
    if bevel > 0:
        ob.modifiers['Bevel'].segments = 2  # thin shells: two rounds catch the light as well as three
    return ob


def _hull(pts):
    pts = sorted(set((round(x, 4), round(y, 4)) for x, y in pts))
    if len(pts) < 3:
        return pts
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def _ray(hull, c, a):
    """Distance from c along angle a to the edge of a convex polygon (c inside it)."""
    dx, dy = math.cos(a), math.sin(a)
    best = 0.0
    for (x1, y1), (x2, y2) in zip(hull, hull[1:] + hull[:1]):
        ex, ey = x2 - x1, y2 - y1
        den = dx * ey - dy * ex
        if abs(den) < 1e-9:
            continue
        t = ((x1 - c[0]) * ey - (y1 - c[1]) * ex) / den
        u = ((x1 - c[0]) * dy - (y1 - c[1]) * dx) / den
        if t > 0 and -1e-6 <= u <= 1 + 1e-6:
            best = max(best, t)
    return best


SKIP = ('Bolt', 'Marker', 'Seam', 'Hose', 'hose', 'Gear', 'light', 'piston', 'Piston', 'stripe', 'bolt', 'vent', 'Vent')


def _sleeve(prefix, part, frame, z0, z1, bands, a0, a1, mats, margin=0.03, thick=0.035, keep=None, flare=1.07, n=15, ridge=True, light=True):
    """Lapped bands of armour that hug a limb: each section's shape is the outline of the limb
    itself there (its convex hull), let out by `margin`, so the shell follows the part instead of
    boxing it in. `frame` is a world matrix: z down the limb, y toward its front."""
    inv = frame.inverted()
    pts = []
    for o in part.children:
        if o.type != 'MESH' or (keep is None and any(k in o.name for k in SKIP)) or (keep is not None and not any(k in o.name for k in keep)):
            continue
        mw = inv @ o.matrix_world
        pts += [mw @ v.co for v in o.data.vertices]
    h = _holder(prefix, frame)
    N = 9
    zs = [z0 + (z1 - z0) * k / (N - 1) for k in range(N)]
    dz = abs(z1 - z0) / (N - 1) * 0.9
    hulls = []
    for z in zs:
        sl = [(p.x, p.y) for p in pts if abs(p.z - z) < dz]
        hulls.append(_hull(sl) if len(sl) >= 3 else None)
    good = [hh for hh in hulls if hh and len(hh) >= 3]
    if not good:
        print('SLEEVE %s: nothing to wrap' % prefix)
        return h
    hulls = [hh if hh and len(hh) >= 3 else good[0] for hh in hulls]
    # one centre line for the whole sleeve, so the bands stay coaxial
    cxs = [sum(x for x, _ in hh) / len(hh) for hh in hulls]
    cys = [sum(y for _, y in hh) / len(hh) for hh in hulls]
    angs = [R(a0 + (a1 - a0) * k / (n - 1)) for k in range(n)]
    radii = []
    for hh, cx, cy in zip(hulls, cxs, cys):
        radii.append([_ray(hh, (cx, cy), a) + margin for a in angs])
    # smooth: each radius at least its neighbours' (no dents), then soften round the wrap
    for _ in range(2):
        radii = [[max(r[k], 0.92 * r[max(k - 1, 0)], 0.92 * r[min(k + 1, n - 1)]) for k in range(n)] for r in radii]
    radii = [[max(radii[i][k], *(radii[j][k] * 0.95 for j in (i - 1, i + 1) if 0 <= j < N)) for k in range(n)] for i in range(N)]
    out = []
    for b in range(bands):
        f0, f1 = b / bands, (b + 1) / bands
        f1 = min(1.0, f1 + 0.08)  # each band laps over the top of the next
        secs = []
        for q in range(5):
            f = f0 + (f1 - f0) * q / 4
            t = f * (N - 1)
            i = min(int(t), N - 2)
            u = t - i
            rr = [radii[i][k] * (1 - u) + radii[i + 1][k] * u for k in range(n)]
            cx = cxs[i] * (1 - u) + cxs[i + 1] * u
            cy = cys[i] * (1 - u) + cys[i + 1] * u
            grow = (0.985 + (flare - 0.985) * (q / 4) ** 2) * (1 + 0.035 * b)  # tucked at the top, flared at the lip
            secs.append(dict(z=z0 + (z1 - z0) * f, x=cx, y=cy, rs=[r * grow for r in rr]))
        ob = _wrap('%s band' % prefix, secs, a0, a1, thick, mats[b % len(mats)], h, n=n, sub=3)
        out.append(ob)
        mid = secs[2]
        kf = n // 2
        if ridge:  # a raised rib down the front of each band
            a = angs[kf]
            lift = 0.016
            loft('%s rib' % prefix, [dict(z=s_['z'], w=0.045, d=0.04, c=0.012, x=s_['x'] + (s_['rs'][kf] + lift) * math.cos(a), y=s_['y'] + (s_['rs'][kf] + lift) * math.sin(a))
                                     for s_ in (secs[0], secs[2], secs[4])], mats[(b + 1) % len(mats)], h, bevel=0.006, lines=(), sub=4)
        if light:  # a light line set into each flank
            for kk in (max(2, n // 5), min(n - 3, n - 1 - n // 5)):
                a = angs[kk]
                p0 = Vector((secs[1]['x'] + (secs[1]['rs'][kk] + 0.004) * math.cos(a), secs[1]['y'] + (secs[1]['rs'][kk] + 0.004) * math.sin(a), secs[1]['z']))
                p1 = Vector((secs[3]['x'] + (secs[3]['rs'][kk] + 0.004) * math.cos(a), secs[3]['y'] + (secs[3]['rs'][kk] + 0.004) * math.sin(a), secs[3]['z']))
                beam('Seam', h.matrix_world @ p0, h.matrix_world @ p1, 0.014, 0.012, G, None, bevel=0)
    return h


def _talon(name, root, d, up, length, r0, curl, mat=None, tipmat=None, flat=1.5):
    """A curved, tapered claw from `root` along `d`, bending toward -up by `curl` at the tip."""
    hm = _holder(name, _frame(Vector(root), Vector(d), Vector(up)))
    secs = []
    for k in range(7):
        f = k / 6
        secs.append(dict(z=f * length, w=r0 * (1 - 0.86 * f), d=r0 * flat * (1 - 0.8 * f), c=r0 * 0.34 * (1 - 0.6 * f), y=-curl * f * f))
    loft(name, secs[:5], mat or A2, hm, bevel=0.008, lines=(), sub=3)
    loft(name + ' tip', [dict(secs[4], z=secs[4]['z'] - 0.015), secs[5], dict(secs[6], w=0.008, d=0.012, c=0.003)], tipmat or T, hm, bevel=0.004, lines=(), sub=3)
    # a dark ring where the claw leaves the paw
    cyl(name + ' socket', r0 * 0.78, r0 * 0.5, F, hm, (0, 0, 0.01), 'z', seg=14)
    return hm


# ---- pose -------------------------------------------------------------------------------------
_REST = {}


def pose_drake(S=DRAKE, pitch=None):
    """Pose the robot as the Drake (solving the pitch if none is given). Returns the pitch."""
    J = {o.name: o for o in bpy.data.objects if o.type == 'EMPTY'}
    if not _REST:
        _REST.update({n: (o.rotation_euler.copy(), o.location.copy()) for n, o in J.items() if not n.startswith('drake_')})

    def turn(name, rx):
        ob = J[name]
        ob.rotation_euler = (ob.rotation_euler.to_matrix() @ Euler((R(rx), 0, 0)).to_matrix()).to_euler()

    def both(name, rx):
        turn(name + '_L', rx)
        turn(name + '_R', rx)

    meshes = lambda root: [o for o in J[root].children_recursive if o.type == 'MESH']
    low = lambda obs: min((o.matrix_world @ Vector(c)).z for o in obs for c in o.bound_box)

    def apply(p):
        unpose_drake()
        J['chest'].location.z += S['stretch']
        turn('pelvis', p)
        turn('abdomen', S['abdomen'])
        turn('chest', S['chest'])
        body = p + S['abdomen'] + S['chest']
        both('shoulder', S['arm'] - body)
        both('forearm', S['fore'] - S['arm'] + 14)
        both('hand', S['hand'] - S['fore'])
        both('thigh', S['thigh'] - p)
        both('knee', S['shin'] - S['thigh'])
        both('boot', S['foot'] - S['shin'])
        _update()
        J['Sentinel'].location.z -= low(meshes('boot_L') + meshes('boot_R'))
        _update()
        return low(meshes('hand_L'))

    if pitch is None:
        lo_p, hi_p = 40.0, 130.0  # more pitch lowers his shoulders
        for _ in range(26):
            pitch = (lo_p + hi_p) / 2
            if apply(pitch) > 0.0:
                lo_p = pitch
            else:
                hi_p = pitch
    apply(pitch)
    S['pitch'] = pitch
    S['drop'] = _REST['Sentinel'][1].z - J['Sentinel'].location.z
    return pitch


def unpose_drake():
    for n, (r, l) in _REST.items():
        ob = bpy.data.objects[n]
        ob.rotation_euler = r
        ob.location = l
    _update()


# ---- build ------------------------------------------------------------------------------------
gl = lambda v: Vector((v.x, v.z, -v.y))  # Blender axes to glTF / page axes
fmt = lambda v: '(%.3f, %.3f, %.3f)' % tuple(v)


def report(tag, joint_ob, world_pt, what, space):
    local = space.matrix_world.inverted() @ Vector(world_pt)
    print('DRAKE_REPORT %s %s: node-local glTF %s' % (tag, what, fmt(gl(local))))


def build_limbs(J, joint, adopt, names):
    """Armour sleeves on his legs and claws on his paws, each on its own folded-away joint that
    sits exactly on its limb joint (same place, same axes), so the page can trim them with the
    limb (see BUILD in blender.js):  drake_shoulder_L/R (pauldron)  drake_arm_L/R (upperarm)
    drake_greave_L/R (forearm)  drake_claw_L/R (hand)  drake_haunch_L/R (thigh)
    drake_shin_L/R (knee)  drake_toe_L/R (boot)."""
    down = Vector((0, 0, -1))
    fwd = Vector((0, -1, 0))
    for side in ('L', 'R'):
        sx = 1.0 if side == 'L' else -1.0
        fa, hand, th, kn, bt, ua = (J['%s_%s' % (k, side)] for k in ('forearm', 'hand', 'thigh', 'knee', 'boot', 'upperarm'))
        at = lambda ob: ob.matrix_world.translation.copy()
        front = lambda ob: -(ob.matrix_world.to_3x3().col[1].normalized())

        def sleeve(jname, label, part, nxt, z0, z1, bands, a0, a1, mats, **kw):
            jj = joint(jname, part, at(part))
            before = names()
            a, b = at(part), at(nxt)
            _sleeve(label, part, _frame(a, b - a, front(part)), (b - a).length * z0, (b - a).length * z1, bands, a0, a1, mats, **kw)
            adopt(jj, before)

        sleeve('drake_arm_' + side, 'Arm sleeve', ua, fa, 0.12, 0.92, 1, -45, 225, [A], margin=0.02, thick=0.03)
        # a domed guard over the shoulder block, so the top of each front leg is round, not a box
        pd = J['pauldron_' + side]
        jj = joint('drake_shoulder_' + side, pd, at(pd))
        before = names()
        a, b = at(J['shoulder_' + side]), at(fa)
        _sleeve('Shoulder dome', pd, _frame(a, b - a, front(ua)), -0.34, 0.26, 2, -60, 240, [A2, A], margin=0.022, thick=0.032, flare=1.05)
        adopt(jj, before)
        sleeve('drake_greave_' + side, 'Greave', fa, hand, 0.2, 0.9, 2, -38, 218, [A2, A], margin=0.022, thick=0.03)
        sleeve('drake_haunch_' + side, 'Haunch', th, kn, 0.18, 0.86, 2, -50, 230, [A, A2], margin=0.02, thick=0.034)
        sleeve('drake_shin_' + side, 'Shin sleeve', kn, bt, 0.22, 0.88, 2, -38, 218, [A2, A], margin=0.02, thick=0.03)

        # the front paw: a domed knuckle cap over the fist, three curved talons that reach the
        # floor and a dew claw on the inside
        jj = joint('drake_claw_' + side, hand, at(hand))
        before = names()
        pts = [o.matrix_world @ Vector(c) for o in hand.children if o.type == 'MESH' for c in o.bound_box]
        lo = Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        cx = (lo.x + hi.x) / 2
        wd, ht = hi.x - lo.x, hi.z
        ph = _holder('paw', _frame(Vector((cx, hi.y, 0.0)), fwd, Vector((0, 0, 1))))
        ln = hi.y - lo.y
        # a solid paw: deep and round over the knuckles, sloping down to the toes
        loft('Paw', [dict(z=-0.05, w=wd * 1.06, d=ht * 0.96, c=ht * 0.3, y=ht * 0.5), dict(z=ln * 0.4, w=wd * 1.14, d=ht * 1.04, c=ht * 0.34, y=ht * 0.52),
                     dict(z=ln * 0.82, w=wd * 1.1, d=ht * 0.82, c=ht * 0.3, y=ht * 0.42), dict(z=ln + 0.06, w=wd * 0.92, d=ht * 0.5, c=ht * 0.2, y=ht * 0.27)],
             A, ph, bevel=0.012, lines=(0.5,), sub=5)
        loft('Paw sole', [dict(z=-0.03, w=wd * 0.96, d=0.05, c=0.02, y=0.03), dict(z=ln + 0.04, w=wd * 0.84, d=0.05, c=0.02, y=0.03)], F, ph, bevel=0.006, lines=(), sub=3)
        for k, u in enumerate((-0.62, 0.0, 0.62)):
            # a raised tendon plate over the knuckles toward each talon
            loft('Paw ridge', [dict(z=ln * 0.18, w=0.055, d=0.04, c=0.014, x=u * wd * 0.4, y=ht * 1.04), dict(z=ln * 0.6, w=0.06, d=0.045, c=0.015, x=u * wd * 0.42, y=ht * 0.94),
                               dict(z=ln + 0.05, w=0.05, d=0.04, c=0.012, x=u * wd * 0.38, y=ht * 0.54)], T if k == 1 else A2, ph, bevel=0.006, lines=(), sub=4)
            root = ph.matrix_world @ Vector((u * wd * 0.36, ht * 0.3, ln + 0.05))
            _talon('Talon', root, Vector((u * 0.34, -1.0, -0.3)), Vector((0, 0, 1)), 0.25 if k == 1 else 0.22, 0.05, 0.1)
        seam(ph, [(-wd * 0.56, ht * 0.5, ln * 0.1), (-wd * 0.55, ht * 0.44, ln * 0.7)], width=0.012, depth=0.012)
        seam(ph, [(wd * 0.56, ht * 0.5, ln * 0.1), (wd * 0.55, ht * 0.44, ln * 0.7)], width=0.012, depth=0.012)
        inner = -sx  # toward his middle
        root = ph.matrix_world @ Vector((inner * wd * 0.5, ht * 0.42, ln * 0.15))
        _talon('Dew claw', root, Vector((inner * 0.5, 0.4, -0.75)), Vector((0, 0, 1)), 0.14, 0.04, 0.05)
        adopt(jj, before)

        # the hind foot: a cap over the toe and three talons out of the front, a spur behind
        jj = joint('drake_toe_' + side, bt, at(bt))
        before = names()
        pts = [o.matrix_world @ Vector(c) for o in bt.children if o.type == 'MESH' for c in o.bound_box]
        lo = Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        cx = (lo.x + hi.x) / 2
        wd = hi.x - lo.x
        th_ = 0.2
        ph = _holder('toe', _frame(Vector((cx, lo.y + 0.34, 0.0)), fwd, Vector((0, 0, 1))))
        loft('Toe cap', [dict(z=-0.02, w=wd * 0.92, d=th_ * 0.9, c=th_ * 0.3, y=th_ * 0.45), dict(z=0.16, w=wd * 1.0, d=th_ * 0.86, c=th_ * 0.3, y=th_ * 0.43),
                         dict(z=0.36, w=wd * 0.86, d=th_ * 0.5, c=th_ * 0.2, y=th_ * 0.27)], A2, ph, bevel=0.012, lines=(0.45,), sub=5)
        for u in (-0.6, 0.0, 0.6):
            loft('Toe ridge', [dict(z=0.02, w=0.05, d=0.04, c=0.012, x=u * wd * 0.36, y=th_ * 0.95), dict(z=0.2, w=0.05, d=0.04, c=0.012, x=u * wd * 0.37, y=th_ * 0.9), dict(z=0.37, w=0.045, d=0.035, c=0.012, x=u * wd * 0.33, y=th_ * 0.55)],
                 T if u == 0 else A, ph, bevel=0.006, lines=(), sub=3)
        for k, u in enumerate((-0.62, 0.0, 0.62)):
            root = ph.matrix_world @ Vector((u * wd * 0.34, th_ * 0.26, 0.36))
            _talon('Toe talon', root, Vector((u * 0.34, -1.0, -0.36)), Vector((0, 0, 1)), 0.27 if k == 1 else 0.24, 0.056, 0.09)
        adopt(jj, before)


def build_drake(S=DRAKE):
    J = {o.name: o for o in bpy.data.objects if o.type == 'EMPTY'}
    pitch = pose_drake(S)
    print('DRAKE pitch %.2f  hips drop %.3f  stretch %.2f' % (pitch, S['drop'], S['stretch']))
    print('DRAKE joints  tilt %.1f  abdomen %.1f  chest %.1f  shoulder %.1f  forearm %.1f  hand %.1f  thigh %.1f  knee %.1f  boot %.1f' % (
        pitch, S['abdomen'], S['chest'], S['arm'] - (pitch + S['abdomen'] + S['chest']), S['fore'] - S['arm'] + 14, S['hand'] - S['fore'],
        S['thigh'] - pitch, S['shin'] - S['thigh'], S['foot'] - S['shin']))

    def joint(name, parent, at):
        """A Drake joint: its parent's axes, its hinge at `at` (world, in the Drake pose)."""
        e = empty(name, parent)
        _update()
        m = parent.matrix_world.normalized().copy()
        m.translation = at
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.matrix_world = m
        _update()
        return e

    def adopt(part, before):
        """Hang every mesh made since `before` straight off `part` (the page reads a joint's own
        meshes) and drop the helper empties they were built on."""
        _update()
        new = [o for o in bpy.data.objects if o.name not in before]
        for o in new:
            if o.type == 'MESH' and not (o.parent and o.parent.name.startswith('drake_')):
                mw = o.matrix_world.copy()
                o.parent = part
                o.matrix_parent_inverse = Matrix.Identity(4)
                o.matrix_world = mw
        _update()
        for o in new:
            if o.type == 'EMPTY' and o is not part:
                bpy.data.objects.remove(o, do_unlink=True)

    names = lambda: {o.name for o in bpy.data.objects}
    abdomen, chest, pelvis = J['abdomen'], J['chest'], J['pelvis']

    # spine section: collars from the top of his waist to under his chest, filling the stretch
    a0, a1 = _world(abdomen, (0, 0.02, 0.44)), _world(abdomen, (0, 0.02, 0.7 + S['stretch'] + 0.12))
    sp = joint('drake_spine', abdomen, a0)
    before = names()
    ridge = (abdomen.matrix_world.to_3x3() @ Vector((0, 1, 0))).normalized()  # his back
    P = _spline([a0, a1], 12)
    for i in range(3):
        _collar('Spine', P, i, 3, (0.78, 0.6), (0.82, 0.62), [A2, A], 0.12, flare=1.06, ridge=ridge, belly=True)
    adopt(sp, before)

    # neck from the collar, in two joints
    base = _world(chest, (0, 0.06, 0.5))
    pts = [base + Vector(p) for p in S['neck']]
    n = S['neckn']
    NP = _spline(pts, n * 4)
    k = S['necksplit']
    n1 = joint('drake_neck1', chest, base)
    before = names()
    for i in range(k):
        _collar('Neck', NP, i, n, *S['neckw'], [A, A2], 0.13)
    back = (chest.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
    loft('Neck collar', [dict(z=-0.05, w=0.66, d=0.52, c=0.12), dict(z=0.12, w=0.58, d=0.48, c=0.12), dict(z=0.22, w=0.46, d=0.38, c=0.1)], A2,
         _holder('collar', _frame(base - (pts[1] - base).normalized() * 0.12, pts[1] - base)), bevel=0.016)
    adopt(n1, before)
    n2 = joint('drake_neck2', n1, NP[k * 4])
    before = names()
    for i in range(k, n):
        _collar('Neck', NP, i, n, *S['neckw'], [A, A2], 0.13)
    adopt(n2, before)

    tipdir = (NP[-1] - NP[-3]).normalized()
    hm = Matrix.Translation(NP[-1] + tipdir * 0.06) @ Matrix.Rotation(R(S['headpitch']), 4, 'X')
    hd = joint('drake_head', n2, NP[-1] + tipdir * 0.02)
    before = names()
    h, j, gn = drake_head(hm, S['headsize'])
    _update()
    for holder, jname in ((j, 'drake_jaw'), (gn, 'drake_gun')):
        meshes = [o for o in holder.children]
        jj = joint(jname, hd, holder.matrix_world.translation.copy())
        for o in meshes:
            mw = o.matrix_world.copy()
            o.parent = jj
            o.matrix_parent_inverse = Matrix.Identity(4)
            o.matrix_world = mw
        before.add(jj.name)
    gun_dir = (h.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    adopt(hd, before)
    report('drake_gun', bpy.data.objects['drake_gun'], bpy.data.objects['drake_gun'].matrix_world.translation, 'joint (barrel rear)', hd)
    report('drake_gun', bpy.data.objects['drake_gun'], bpy.data.objects['drake_gun'].matrix_world.translation + gun_dir * GUN_LEN * S['headsize'], 'muzzle face', hd)

    # tail from the back of his hips, in three joints, ending in a crossed bronze blade
    tb = _world(pelvis, (0, 0.06, -0.3))
    pts = [tb + Vector(p) for p in S['tail']]
    n = S['tailn']
    TP = _spline(pts, n * 4)
    cuts = [0, S['tailsplit'][0], S['tailsplit'][1], n]
    parent = pelvis
    for g in range(3):
        t = joint('drake_tail%d' % (g + 1), parent, TP[cuts[g] * 4])
        before = names()
        for i in range(cuts[g], cuts[g + 1]):
            _collar('Tail', TP, i, n, *S['tailw'], [A, A2], 0.2)
        if g == 0:
            loft('Tail root', [dict(z=-0.15, w=0.6, d=0.44, c=0.12), dict(z=0.1, w=0.52, d=0.42, c=0.12), dict(z=0.25, w=0.42, d=0.36, c=0.1)], A2,
                 _holder('tr', _frame(tb, pts[1] - tb)), bevel=0.016)
        if g == 2:
            # the tip is a burner: a bronze collar, a flared bell open at the end and a lit throat
            # deep inside it. The page lights a flame in it (in the flame colour picked).
            end = TP[-1]
            tdir = (TP[-1] - TP[-3]).normalized()
            nz = _holder('nz', _frame(end, tdir))
            cyl('Burner collar', 0.082, 0.1, T, nz, (0, 0, 0.02), 'z', seg=32)
            cyl('Burner ring', 0.094, 0.03, F, nz, (0, 0, 0.075), 'z', seg=32)
            _wrap('Burner bell', [dict(z=0.07, rx=0.074, ry=0.074), dict(z=0.14, rx=0.088, ry=0.088), dict(z=0.2, rx=0.106, ry=0.106)], 0, 360, 0.014, A, nz, n=33, sub=3, bevel=0.004)
            cyl('Burner throat', 0.064, 0.02, F, nz, (0, 0, 0.09), 'z', seg=28)
            cyl('Burner light', 0.046, 0.012, G, nz, (0, 0, 0.104), 'z', seg=24)
            nozzle = end + tdir * 0.2
        adopt(t, before)
        if g == 2:
            report('drake_tail3', t, nozzle, 'burner exit (axis %s)' % fmt(gl(t.matrix_world.inverted().to_3x3() @ tdir)), t)
        parent = t

    build_limbs(J, joint, adopt, names)
    # undo the pose: the Drake parts ride their joints back to where they fold away on the robot
    unpose_drake()
    return S
