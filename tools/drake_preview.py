# Renders Kyv as the Drake straight from the model build: the robot from build_sentinel.py,
# posed the way the page poses him, with the Drake parts out (see tools/drake_build.py).
# Run:  python3 tools/drake_preview.py -- --view three|side|head|front|rear|face|paw|hind|tip [--samples 48] [--res 1400x900] [--out path.png] [--robot]
# --robot renders him standing instead (the Drake parts stay hidden), to check they fold away.
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
_ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.argv = ['blender', '--', '--norender', '--noblend', '--drake'] + _ARGS
__file__ = os.path.join(HERE, 'build_sentinel.py')
exec(compile(open(__file__).read(), 'build_sentinel.py', 'exec'))
import bpy
from mathutils import Vector

VIEW = str(arg('--view', 'three'))
RES = str(arg('--res', '1400x900'))
OUT = str(arg('--out', os.path.join(HERE, 'renders', 'drake_%s.png' % VIEW)))
ROBOT = '--robot' in ARGV
if ROBOT:
    for o in bpy.data.objects:
        if o.name.startswith('drake_'):
            for c in o.children_recursive:
                c.hide_render = True
else:
    pose_drake(DRAKE_POSE, DRAKE_POSE['pitch'])
    # what the page folds away on the Drake: the helm, the jet's nose and engine pods, the wings
    for o in bpy.data.objects:
        if o.type == 'EMPTY' and (o.name in ('helm', 'prow') or o.name.startswith(('wingdrive_', 'nacelle_', 'blade_'))):
            for c in [o] + list(o.children_recursive):
                c.hide_render = True
bpy.context.view_layer.update()
allm = [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and o.name not in ('Floor', 'Haze', 'Wall', 'Floor smoke')]
pts = [o.matrix_world @ Vector(c) for o in allm for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
C = (lo + hi) / 2
print('BOUNDS', [round(v, 2) for v in lo], [round(v, 2) for v in hi])
hpos = bpy.data.objects['drake_head'].matrix_world.translation if not ROBOT else C
ppos = bpy.data.objects['hand_L'].matrix_world.translation
fpos = bpy.data.objects['boot_L'].matrix_world.translation + Vector((0, -0.55, -0.22))
tpos = bpy.data.objects['drake_tail3'].matrix_world.translation + Vector((0.22, 0.5, 0.25)) if not ROBOT else C
far = max(hi.x - lo.x, hi.y - lo.y) / 6.2  # frame him whatever his length
VIEWS = {
    'three': (C + Vector((7.4, -8.2, 3.3)) * far, C + Vector((0, 0, -0.25)), 50),
    'side': (C + Vector((-16.5, -0.2, 1.0)) * far, C + Vector((0, 0, -0.05)), 50),
    'front': (C + Vector((-1.6, -12.5, 1.4)) * far, C + Vector((0, 0, -0.2)), 50),
    'rear': (C + Vector((5.5, 9.0, 3.2)) * far, C + Vector((0, 0, -0.3)), 50),
    'head': (hpos + Vector((2.0, -2.2, 0.7)), hpos + Vector((0, -0.35, 0.1)), 60),
    'face': (hpos + Vector((0.9, -3.0, 0.35)), hpos + Vector((0, -0.45, 0.05)), 60),
    'paw': (ppos + Vector((1.7, -1.9, 0.55)), ppos + Vector((0, 0, -0.05)), 60),
    'tip': (tpos + Vector((1.3, 0.9, 0.45)), tpos, 60),
    'hind': (fpos + Vector((1.9, -1.7, 0.7)), fpos + Vector((0, 0, 0.05)), 60),
}
fl = bpy.data.materials['Floor'].node_tree.nodes
for nd in fl:
    if nd.bl_idname == 'ShaderNodeMapRange':
        nd.inputs['To Min'].default_value, nd.inputs['To Max'].default_value = 0.45, 0.85
for ln in ('Low kicker', 'Front soft'):
    bpy.data.objects[ln].data.energy *= 0.35
for ln in ('Floor smoke', 'Haze'):
    bpy.data.objects[ln].hide_render = True
if '--dry' in ARGV:
    sys.exit(0)
loc, tgt, lens = VIEWS[VIEW]
cam.location = loc
cam.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()
cam_d.lens = lens
rx, ry = (int(v) for v in RES.split('x'))
scene.render.resolution_x, scene.render.resolution_y = rx, ry
scene.render.resolution_percentage = 100
scene.render.filepath = OUT
scene.render.use_compositing = '--bloom' in ARGV  # the compositor needs a GPU context
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.render.render(write_still=True)
print('RENDERED', OUT)
