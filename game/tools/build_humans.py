# Builds the game's people in Blender and exports assets/humans.glb.
#
#   blender -b --factory-startup --python tools/build_humans.py              -> writes assets/humans.glb
#   blender -b --factory-startup --python tools/build_humans.py -- preview D  -> also renders checks into folder D
#
# What it makes (Blender: Z up, characters face -Y, their left is +X; three.js gets Y up, faces +Z):
#   * two anatomical base bodies (man, woman) sculpted from metaballs, with a real face (eyes, lids, nose,
#     lips, ears), hands with fingers, and shoes, in an A pose; two levels of detail each
#   * one armature per body (21 bones) and smooth skin weights
#   * shape keys (morph targets): body build (heavy, slim), face shape (nose, jaw, cheeks) and
#     expressions (blink, smile, frown, open mouth, brows up, angry brows) and a fist
#   * clothing made from the body surface (t-shirt, tank top, long sleeves, jacket, hoodie, uniform shirt,
#     dress, long trousers, shorts, skirt), hairstyles, hats and glasses
#   * looping animations (walk, run, idle, sitting, turning on the spot, talking) on the armature
#
# Colours are not baked in: every vertex carries a region number (_RGN: skin, lips, eye white, iris, brows,
# beard, top, trim, bottom, shoes, sole, hair...) that the game colours per person, and a body zone (_ZONE)
# so the game can hide skin that a garment covers. COLOR_0 holds baked ambient occlusion and skin tint.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets")
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGV[1] if len(ARGV) > 1 and ARGV[0] == 'preview' else None

# ------------------------------------------------------------------ regions and zones (shared with js/humans.js)
RGN = dict(skin=0, lips=1, eyew=2, iris=3, brow=4, beard=5, top=6, trim=7, bottom=8, shoes=9, sole=10, hair=11, nail=12, mouth=13,
           scalp=14, hat=15, band=16, lens=17, frame=18, badge=19)
# zones of the body a garment can cover (bit numbers of the game's hide mask); 0 = never hidden
ZONE = dict(none=0, chest=1, belly=2, hips=3, uarmA=4, uarmB=5, farm=6, thighA=7, thighB=8, knee=9, shin=10, neck=11)

def V(*a): return Vector(a)
def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)

# ------------------------------------------------------------------ the skeleton (A pose)
ARM_A = 35   # degrees the arms hang out from the body in the bind pose (the game reads it back from the skeleton)

def joints(sex):
    """Joint positions in metres for one body. Arms hang ARM_A degrees out (A pose)."""
    f = sex == 'f'
    s = 0.935 if f else 1.0                      # overall height: 1.66 m / 1.78 m
    sh = 0.165 if f else 0.185                   # shoulder joint half width
    hip = 0.092 if f else 0.092
    J = {}
    J['Hips'] = V(0, 0.0, 0.97) * s
    J['Spine'] = V(0, 0.005, 1.06) * s
    J['Chest'] = V(0, 0.0, 1.25) * s
    J['Neck'] = V(0, 0.022, 1.475) * s
    J['Head'] = V(0, 0.02, 1.565) * s
    J['HeadEnd'] = V(0, 0.02, 1.78) * s
    a = math.radians(ARM_A)
    d = V(math.sin(a), 0, -math.cos(a))
    for side, sx in (('L', 1), ('R', -1)):
        S = V(sh * sx, 0.02 * s, 1.435 * s)
        dd = V(d.x * sx, 0, d.z)
        J['Clav.' + side] = V(0.025 * sx, -0.005, 1.445 * s)
        J['UpperArm.' + side] = S
        J['LowerArm.' + side] = S + dd * (0.29 * s)
        J['Hand.' + side] = S + dd * (0.545 * s)
        J['HandEnd.' + side] = S + dd * (0.73 * s)
        H = V(hip * sx, 0.0, 0.925 * s)
        J['Thigh.' + side] = H
        J['Shin.' + side] = V((hip + 0.008) * sx, -0.012 * s, 0.50 * s)
        J['Foot.' + side] = V((hip + 0.014) * sx, 0.028 * s, 0.085 * s)
        J['Toe.' + side] = V((hip + 0.02) * sx, -0.095 * s, 0.022 * s)
        J['ToeEnd.' + side] = V((hip + 0.022) * sx, -0.165 * s, 0.022 * s)
    return J

BONES = [  # name, parent, tail joint
    ('Hips', None, 'Spine'), ('Spine', 'Hips', 'Chest'), ('Chest', 'Spine', 'Neck'), ('Neck', 'Chest', 'Head'),
    ('Head', 'Neck', 'HeadEnd'),
]
for _s in ('L', 'R'):
    BONES += [('Clav.' + _s, 'Chest', 'UpperArm.' + _s), ('UpperArm.' + _s, 'Clav.' + _s, 'LowerArm.' + _s),
              ('LowerArm.' + _s, 'UpperArm.' + _s, 'Hand.' + _s), ('Hand.' + _s, 'LowerArm.' + _s, 'HandEnd.' + _s),
              ('Thigh.' + _s, 'Hips', 'Shin.' + _s), ('Shin.' + _s, 'Thigh.' + _s, 'Foot.' + _s),
              ('Foot.' + _s, 'Shin.' + _s, 'Toe.' + _s), ('Toe.' + _s, 'Foot.' + _s, 'ToeEnd.' + _s)]

# ------------------------------------------------------------------ scene helpers
def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.metaballs, bpy.data.armatures, bpy.data.actions):
        for d in list(coll): coll.remove(d)

def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob

K = 0.57   # a lone metaball's surface sits at 0.57 x its radius (stiffness 2, threshold 0.6)
def Ks(stiff):   # Blender's field is s * (1 - d^2/r^2)^3, so a lone element's surface sits at this fraction of r
    return math.sqrt(1 - (0.6 / stiff) ** (1 / 3))

class Sculpt:
    """Metaball elements given in surface sizes (metres)."""
    def __init__(self, name, res):
        self.mb = bpy.data.metaballs.new(name)
        self.mb.resolution = res; self.mb.render_resolution = res; self.mb.threshold = 0.6
        self.ob = link(bpy.data.objects.new(name, self.mb))
    def _el(self, kind, co, r, neg=False, stiff=2.0):
        e = self.mb.elements.new(type=kind)
        e.co = co; e.radius = r / Ks(stiff); e.stiffness = stiff; e.use_negative = neg
        return e
    def ball(self, c, r, neg=False, stiff=2.0):
        return self._el('BALL', c, r, neg, stiff)
    def ell(self, c, size, axis=None, roll=0.0, neg=False, stiff=2.0):
        """Ellipsoid with half extents size=(x, y, z); axis turns its local Z onto that direction."""
        r = 0.1
        e = self._el('ELLIPSOID', c, r, neg, stiff)
        e.size_x, e.size_y, e.size_z = size[0] / r, size[1] / r, size[2] / r
        self.last = e
        if axis is not None:
            q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
            if roll: q = q @ Quaternion(Vector((0, 0, 1)), roll)
            e.rotation = q
        return e
    def cap(self, a, b, r, neg=False, stiff=2.0):
        a, b = Vector(a), Vector(b)
        e = self._el('CAPSULE', (a + b) / 2, r, neg, stiff)
        e.size_x = (b - a).length / 2           # a capsule's half length is absolute (its ends add the radius)
        e.rotation = Vector((1, 0, 0)).rotation_difference((b - a).normalized())
        return e
    def mesh(self):
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(self.ob.evaluated_get(dg))
        bpy.data.objects.remove(self.ob)
        return me

def mirror(fn):
    for sx in (1, -1): fn(sx)

# ------------------------------------------------------------------ anatomy
def sculpt_body(S, sex, J):
    """Torso, neck, limbs and feet (shoes) of one body."""
    f = sex == 'f'
    s = 0.935 if f else 1.0
    def P(x, y, z): return V(x, y, z * s) if True else None
    # pelvis, hips and seat
    S.ell(P(0, 0.012, 0.965), (0.132 if f else 0.125, 0.088, 0.085))
    mirror(lambda sx: S.ell(P(0.066 * sx, 0.05, 0.925), (0.07 if f else 0.066, 0.062, 0.082), stiff=2.0))       # glutes
    mirror(lambda sx: S.ell(P(0.112 * sx if f else 0.106 * sx, 0.01, 0.95), (0.04, 0.062, 0.065)))               # hip flank
    # belly, waist, ribs, back
    S.ell(P(0, -0.01, 1.03), (0.125 if f else 0.125, 0.08, 0.075))
    S.ell(P(0, 0.002, 1.11), (0.1 if f else 0.12, 0.078, 0.085))
    S.ell(P(0, 0.0, 1.245), (0.135 if f else 0.152, 0.095, 0.135))
    S.ell(P(0, 0.035, 1.30), (0.14 if f else 0.16, 0.07, 0.12))                                                   # lats / upper back
    S.ell(P(0, 0.03, 1.415), (0.11 if f else 0.13, 0.06, 0.045))                                                  # trapezius
    if f:
        mirror(lambda sx: S.ell(P(0.058 * sx, -0.062, 1.272), (0.054, 0.04, 0.05), axis=(0.25 * sx, -1, -0.35), stiff=2.0))  # breasts
    else:
        mirror(lambda sx: S.ell(P(0.058 * sx, -0.045, 1.32), (0.07, 0.022, 0.045), stiff=1.3))                      # pecs
    S.ell(P(0, 0.012, 1.405), (0.152 if f else 0.172, 0.068, 0.05))                                              # shoulder girdle
    mirror(lambda sx: S.cap(P(0.03 * sx, 0.03, 1.46), P(0.14 * sx, 0.025, 1.425), 0.03 if f else 0.036, stiff=1.6))  # trapezius
    # neck
    S.cap(P(0, 0.028, 1.42), P(0, 0.024, 1.535), 0.039 if f else 0.046)
    S.ell(P(0, -0.004, 1.47), (0.028, 0.024, 0.045), stiff=1.6)                                                     # throat
    # arms
    def arm(sx):
        A = J['UpperArm.' + ('L' if sx > 0 else 'R')]
        E = J['LowerArm.' + ('L' if sx > 0 else 'R')]
        W = J['Hand.' + ('L' if sx > 0 else 'R')]
        d = (E - A).normalized()
        fw = V(0, -1, 0)
        k = 0.86 if f else 1.0
        S.ell(A + d * 0.025 + V(0, 0.004, 0.0), (0.045 * k, 0.05 * k, 0.065 * k), axis=d, stiff=1.8)               # deltoid
        S.cap(A + d * 0.03, E - d * 0.01, 0.039 * k)                                                               # upper arm
        S.ell(A + d * 0.16 + fw * 0.012, (0.03 * k, 0.03 * k, 0.075 * k), axis=d)                                  # biceps
        S.ell(A + d * 0.13 - fw * 0.014, (0.033 * k, 0.03 * k, 0.08 * k), axis=d)                                  # triceps
        S.ball(E, 0.031 * k, stiff=1.8)                                                                            # elbow
        S.ell(E + d * 0.075, (0.041 * k, 0.036 * k, 0.085 * k), axis=d)                                            # forearm muscles
        S.cap(E + d * 0.05, W - d * 0.01, 0.028 * k)
        S.ell(W - d * 0.01, (0.026 * k, 0.017 * k, 0.022 * k), axis=d, stiff=1.8)                                  # wrist
    mirror(arm)
    # legs
    def leg(sx):
        sd = 'L' if sx > 0 else 'R'
        H, Kn, A, T = J['Thigh.' + sd], J['Shin.' + sd], J['Foot.' + sd], J['Toe.' + sd]
        d = (Kn - H).normalized(); d2 = (A - Kn).normalized()
        k = 0.88 if f else 0.96
        S.ell(H + (Kn - H) * 0.4 + V(0.006 * sx, -0.01, 0), (0.072 * k, 0.076 * k, 0.21), axis=d)                  # thigh
        S.ell(H + (Kn - H) * 0.45 + V(-0.024 * sx, 0.0, 0), (0.045 * k, 0.06 * k, 0.15), axis=d)                   # inner thigh
        S.cap(H + d * 0.05, Kn, 0.06 * k)
        S.ball(Kn + V(0, -0.012, 0.005), 0.047 * k)                                                                # knee
        S.ell(Kn + V(0, -0.035, 0.02), (0.03, 0.02, 0.035))                                                        # kneecap
        S.ell(Kn + (A - Kn) * 0.27 + V(0, 0.028, 0), (0.052 * k, 0.055 * k, 0.12), axis=d2)                        # calf
        S.cap(Kn, A + V(0, 0, 0.02), 0.037 * k)                                                                    # shin
        S.ball(A + V(0, 0, 0.01), 0.033 * k)                                                                       # ankle
        # foot inside a shoe: heel, arch, toe box
        S.ell(A + V(0, 0.022, -0.04), (0.042 * k, 0.05, 0.045))
        S.ell((A + T) / 2 + V(0, 0, -0.02), (0.046 * k, 0.085, 0.04), axis=(T - A))
        S.ell(T + V(0, -0.02, 0.004), (0.048 * k, 0.06, 0.028))
    mirror(leg)

def G(t): return math.exp(-t * t)
def G2(x, c, w): return G((x - c) / w) + G((x + c) / w)   # a pair of bumps at +-c, smooth through x = 0

def head_frame(sex, J):
    """Centre and half sizes of the head (chin to crown 23 cm on a man)."""
    f = sex == 'f'
    s = 0.935 if f else 1.0
    C = J['Head'] + V(0, -0.012, 0.098) * s
    R = V(0.0715 if f else 0.0735, 0.093 if f else 0.097, 0.108 if f else 0.115) * (1.0 if not f else 0.985)
    return C, R

def head_shape(u, sex):
    """Unit-sphere point (x right/left, y back, z up) -> sculpted head point in the same unit space."""
    f = sex == 'f'
    x, y, z = u
    ax = abs(x)
    front = max(0.0, -y)
    # lower face narrows into the jaw; the back of the lower skull tucks in to meet the neck
    if z < 0:
        x *= 1 - (0.27 if f else 0.2) * smooth(0, -1, z)
        if y > 0: y *= 1 - 0.5 * smooth(-0.05, -0.95, z)
    # flatter face, receding sides
    if y < -0.55: y = -0.55 - (-y - 0.55) * 0.6
    y += front * x * x * 0.22
    # chin and jaw line
    y -= (0.10 if f else 0.13) * G(x / 0.3) * G((z + 0.86) / 0.16)
    x += (0.0 if f else 0.04) * (G((x - 0.62) / 0.2) - G((x + 0.62) / 0.2)) * G((z + 0.6) / 0.2)
    # eye sockets, brow ridge, cheekbones
    y += 0.10 * G2(x, 0.40, 0.16) * G((z - 0.11) / 0.11) * front
    y -= (0.03 if f else 0.055) * (G2(x, 0.34, 0.22) * 0.8) * G((z - 0.27) / 0.07) * front
    x += 0.05 * (G((x - 0.68) / 0.16) - G((x + 0.68) / 0.16)) * G((z + 0.03) / 0.15) * front
    y -= 0.035 * G2(x, 0.55, 0.18) * G((z + 0.06) / 0.12) * front
    # nose: bridge to tip, wings
    t = smooth(0.17, -0.22, z)
    tip_cut = 1 - smooth(-0.22, -0.31, z)
    wn = (0.085 if f else 0.095) + 0.09 * t
    y -= (0.025 + (0.2 if f else 0.24) * t ** 1.5) * tip_cut * G(x / wn) * front
    y -= 0.075 * G2(x, 0.15, 0.065) * G((z + 0.245) / 0.055) * front
    # lips, the line between them, mouth corners, philtrum
    full = 1.25 if f else 1.0
    y -= 0.085 * full * G(x / 0.31) * G((z + 0.425) / 0.05) * front
    y -= 0.085 * full * G(x / 0.27) * G((z + 0.535) / 0.06) * front
    y += 0.045 * G(x / 0.34) * G((z + 0.48) / 0.022) * front
    y += 0.03 * G2(x, 0.34, 0.06) * G((z + 0.48) / 0.05) * front
    y += 0.015 * G2(x, 0.05, 0.03) * G((z + 0.35) / 0.04) * front
    return V(x, y, z)

def add_sphere(bm, c, r, segs=24, rings=16, scale=(1, 1, 1), rot=None):
    m = Matrix.Translation(c)
    if rot is not None: m = m @ rot.to_matrix().to_4x4()
    m = m @ Matrix.Diagonal((r * scale[0], r * scale[1], r * scale[2], 1))
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1, matrix=m)
    return res['verts']

def build_head(sex, J, lod):
    """The head as one smooth surface, plus eyeballs, eyelids, ears, teeth and the inside of the mouth.
    Returns ({part: mesh}, info); info has the head frame, eye centres and mouth point."""
    C, R = head_frame(sex, J)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=96 if lod == 0 else 40, v_segments=80 if lod == 0 else 30, radius=1)
    for v in bm.verts:
        p = head_shape(v.co.copy(), sex)
        v.co = C + V(p.x * R.x, p.y * R.y, p.z * R.z)
    for f_ in bm.faces: f_.smooth = True
    tree = BVHTree.FromBMesh(bm)
    info = {'C': C, 'R': R, 'eyes': []}
    parts = {}
    def new_bm(): return bmesh.new()
    eyes, lidu, lidl, ears = new_bm(), new_bm(), new_bm(), new_bm()
    ex, ez = 0.40 * R.x, 0.11 * R.z + 0.002
    er = 0.0118 if sex == 'm' else 0.0114
    info['er'] = er
    seg = (18, 12) if lod == 0 else (8, 6)
    for sx in (1, -1):
        hit = tree.ray_cast(C + V(sx * ex, -0.3, ez), V(0, 1, 0))
        ys = hit[0].y if hit[0] else C.y - R.y * 0.8
        ec = V(C.x + sx * ex, ys + er - 0.0022, C.z + ez)
        info['eyes'].append(ec)
        add_sphere(eyes, ec, er, *seg)
        for bmL, a0, a1 in ((lidu, 0.0, 1.0), (lidl, 2.3, math.pi)):
            res = bmesh.ops.create_uvsphere(bmL, u_segments=seg[0], v_segments=seg[1] + 2, radius=1)
            vs = res['verts']
            kill = set()
            for vv in vs:
                pol = math.acos(max(-1, min(1, vv.co.z)))
                if pol < a0 - 0.02 or pol > a1 + 0.02 or vv.co.y > 0.4: kill.add(vv)
                vv.co = ec + vv.co * er * 1.09
            bmesh.ops.delete(bmL, geom=list(kill), context='VERTS')
        ec2 = C + V(sx * R.x * 0.985, 0.012, -0.004)
        q = Euler((0.12, sx * -0.25, sx * 0.08)).to_quaternion()
        vs = add_sphere(ears, ec2, 1.0, 14 if lod == 0 else 8, 10 if lod == 0 else 6, (0.009, 0.022, 0.031), q)
        for vv in vs:
            lo = q.inverted() @ (vv.co - ec2)
            if lo.x * sx > 0.003:
                lo.x -= sx * 0.004 * G(lo.y / 0.014) * G(lo.z / 0.02)
                vv.co = ec2 + q @ lo
    mz = C.z - 0.48 * R.z
    hit = tree.ray_cast(C + V(0, -0.3, -0.48 * R.z), V(0, 1, 0))
    my = hit[0].y if hit[0] else C.y - R.y
    info['mouth'] = V(C.x, my, mz)
    teeth, cav = new_bm(), new_bm()
    add_sphere(cav, V(C.x, my + 0.022, mz + 0.002), 1.0, 12, 8, (0.026, 0.018, 0.016))
    add_sphere(teeth, V(C.x, my + 0.0095, mz + 0.0045), 1.0, 12, 6, (0.021, 0.008, 0.005))
    for name, b_ in (('head', bm), ('eyes', eyes), ('lidup', lidu), ('lidlo', lidl), ('ears', ears), ('teeth', teeth), ('cavity', cav)):
        for f_ in b_.faces: f_.smooth = True
        me = bpy.data.meshes.new(name + '_' + sex)
        b_.to_mesh(me); b_.free()
        parts[name] = me
    return parts, info

def sculpt_hand(S, sex, J, side):
    f = sex == 'f'
    sx = 1 if side == 'L' else -1
    W, E = J['Hand.' + side], J['LowerArm.' + side]
    d = (W - E).normalized()                          # along the arm
    fw = V(0, -1, 0)                                  # thumb side
    n = d.cross(V(0, 1, 0)).normalized()
    if n.z < 0: n = -n                                # back of the hand (the palm faces -n: down and in)
    k = 0.9 if f else 1.0
    st = 3.6
    e = S.ell(W + d * 0.05 * k - n * 0.002, (1, 1, 1), stiff=2.4)
    e.rotation = Matrix((fw, n, d)).transposed().to_quaternion()
    e.size_x, e.size_y, e.size_z = 0.043 * k / 0.1, 0.0145 * k / 0.1, 0.052 * k / 0.1
    S.ell(W + d * 0.012, (0.028 * k, 0.019 * k, 0.022 * k), axis=d, stiff=2.4)                     # heel of the hand
    # index (next to the thumb) .. little finger: offset across the hand, length, radius, fan-out
    fingers = [(0.026, 0.075, 0.0082, 0.16), (0.0085, 0.083, 0.0085, 0.05), (-0.0088, 0.079, 0.0081, -0.06), (-0.025, 0.064, 0.0072, -0.17)]
    for off, ln, r, spread in fingers:
        base = W + d * 0.094 * k + fw * off * k
        p = base
        dirn = (d + fw * spread).normalized()
        for seg, frac in enumerate((0.44, 0.31, 0.25)):
            dirn = (dirn - n * 0.13).normalized()      # relaxed curl toward the palm
            q2 = p + dirn * ln * frac * k
            S.cap(p, q2, r * k * (1 - seg * 0.09), stiff=4.0)
            p = q2
    tb = W + d * 0.025 * k + fw * 0.026 * k - n * 0.008
    tdir = (d * 0.6 + fw * 0.62 - n * 0.35).normalized()
    p = tb
    for seg, frac in enumerate((0.42, 0.32, 0.26)):
        q2 = p + tdir * 0.07 * frac * k
        S.cap(p, q2, (0.0118 - seg * 0.0013) * k, stiff=st)
        p = q2
        tdir = (tdir + d * 0.22 - n * 0.12).normalized()

def smooth_mesh(me, factor, reps):
    ob = mesh_object('tmp_s', me)
    m = ob.modifiers.new('s', 'SMOOTH'); m.factor = factor; m.iterations = reps
    dg = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    return out

def build_raw_body(sex):
    J = joints(sex)
    bodyS = Sculpt('Body_' + sex, 0.0045)
    sculpt_body(bodyS, sex, J)
    handS = Sculpt('Hand_' + sex, 0.0022)
    for sd in ('L', 'R'): sculpt_hand(handS, sex, J, sd)
    body = smooth_mesh(bodyS.mesh(), 0.5, 6)
    hands = handS.mesh()
    hp, info = build_head(sex, J, 0)
    return J, [body, hands] + list(hp.values()), info

def mesh_object(name, me):
    ob = link(bpy.data.objects.new(name, me))
    return ob

def join_meshes(name, meshes):
    bm = bmesh.new()
    for me in meshes:
        bm.from_mesh(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    return me

def decimate(me, ratio):
    ob = mesh_object('tmp_dec', me)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    return out

# ------------------------------------------------------------------ preview renders
def preview_setup():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'OBJECT'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 900
    sc.render.film_transparent = False
    cam = bpy.data.objects.get('PrevCam')
    if not cam:
        cam = link(bpy.data.objects.new('PrevCam', bpy.data.cameras.new('PrevCam')))
    sc.camera = cam
    return cam

def render_view(path, loc, target, ortho=None, lens=50):
    cam = preview_setup()
    cam.location = loc
    d = Vector(target) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.data.type = 'ORTHO'; cam.data.ortho_scale = ortho
    else:
        cam.data.type = 'PERSP'; cam.data.lens = lens
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

# ================================================================== pipeline
PART = dict(body=0, hands=1, head=2, eyes=3, lidup=4, lidlo=5, ears=6, teeth=7, cavity=8)
BONE_NAMES = [b[0] for b in BONES]
LOD_TRIS = {0: dict(body=5200, hands=1500, head=3400), 1: dict(body=1300, hands=180, head=520)}

def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)

def decimate_to(me, tris):
    n = tri_count(me)
    return decimate(me, min(1.0, tris / max(1, n))) if n > tris else me

def seg_param(p, a, b):
    ab = b - a
    t = (p - a).dot(ab) / ab.length_squared
    tc = min(1.0, max(0.0, t))
    return t, (p - (a + ab * tc)).length

class Body:
    """Everything known about one sex: joints, head frame, raw sculpt."""
    def __init__(self, sex):
        self.sex = sex
        self.s = 0.935 if sex == 'f' else 1.0
        self.J = joints(sex)
        J = self.J
        bodyS = Sculpt('Body_' + sex, 0.0045)
        sculpt_body(bodyS, sex, J)
        handS = Sculpt('Hand_' + sex, 0.0022)
        for sd in ('L', 'R'): sculpt_hand(handS, sex, J, sd)
        self.raw_body = smooth_mesh(bodyS.mesh(), 0.5, 6)
        self.raw_hands = handS.mesh()
        self.C, self.R = head_frame(sex, J)

    # ---------------------------------------------------------- the body chain a point belongs to
    def arm_info(self, p):
        """(membership, side, distance along the arm from the shoulder) for the nearer arm."""
        best = (0.0, None, 0.0)
        J, s = self.J, self.s
        for sd, sx in (('L', 1), ('R', -1)):
            S_, E_, W_ = J['UpperArm.' + sd], J['LowerArm.' + sd], J['Hand.' + sd]
            L1, L2 = (E_ - S_).length, (W_ - E_).length
            t1, d1 = seg_param(p, S_, E_)
            t2, d2 = seg_param(p, E_, W_)
            if t1 <= 1.0: along, dist = t1 * L1, d1
            else: along, dist = L1 + max(0.0, t2) * L2, d2
            m = (1 - smooth(0.072 * s, 0.092 * s, dist)) * smooth(abs(S_.x) - 0.075 * s, abs(S_.x) - 0.035 * s, p.x * sx)
            m *= smooth(-0.07, -0.03, along)
            if m > best[0]: best = (m, sd, along)
        return best

    def leg_info(self, p):
        J = self.J
        Hz = J['Thigh.L'].z
        m = smooth(Hz + 0.035, Hz - 0.085, p.z)
        # the seat and the sides of the hip stay with the pelvis a little longer
        m *= 1 - 0.35 * smooth(0.02, 0.06, p.y) * smooth(Hz - 0.12, Hz - 0.02, p.z)
        return m, ('L' if p.x >= 0 else 'R')

    def torso_w(self, p):
        J = self.J
        z = p.z
        b1 = (J['Hips'].z + J['Spine'].z) / 2 + 0.01
        b2 = J['Chest'].z - 0.02
        b3 = J['Neck'].z
        b4 = J['Head'].z + 0.01
        w = {}
        a = smooth(b1 - 0.05, b1 + 0.05, z)
        b = smooth(b2 - 0.06, b2 + 0.06, z)
        c = smooth(b3 - 0.03, b3 + 0.025, z)
        d = smooth(b4 - 0.02, b4 + 0.02, z)
        w['Hips'] = 1 - a
        w['Spine'] = a * (1 - b)
        w['Chest'] = b * (1 - c)
        w['Neck'] = c * (1 - d)
        w['Head'] = d
        return w

    def weights(self, p, part):
        J, s = self.J, self.s
        W = {}
        def add(b, v):
            if v > 1e-4: W[b] = W.get(b, 0) + v
        if part in (PART['head'], PART['eyes'], PART['lidup'], PART['lidlo'], PART['ears'], PART['teeth'], PART['cavity']):
            C, R = self.C, self.R
            # the underside at the back of the skull rides the neck
            k = (1 - smooth(J['Head'].z - 0.005, J['Head'].z + 0.04, p.z)) * smooth(C.y - 0.05, C.y, p.y) if part == PART['head'] else 0
            add('Neck', k); add('Head', 1 - k)
            return W
        if part == PART['hands']:
            sd = 'L' if p.x > 0 else 'R'
            S_, E_, W_ = J['UpperArm.' + sd], J['LowerArm.' + sd], J['Hand.' + sd]
            along = (p - E_).dot((W_ - E_).normalized())
            L2 = (W_ - E_).length
            h = smooth(L2 - 0.03, L2 + 0.005, along)
            add('Hand.' + sd, h); add('LowerArm.' + sd, 1 - h)
            return W
        ma, sd, along = self.arm_info(p)
        ml, ls = self.leg_info(p)
        if ma > 0 and ml > 0:   # never both
            if ma > ml: ml = 0
            else: ma = 0
        if ma > 0:
            S_, E_, W_ = J['UpperArm.' + sd], J['LowerArm.' + sd], J['Hand.' + sd]
            L1, L2 = (E_ - S_).length, (W_ - E_).length
            dA = (E_ - S_).normalized()
            n_up = V(-dA.z if sd == 'L' else dA.z, 0, abs(dA.x))             # across the arm, towards the top of the shoulder
            perp = p - (S_ + dA * along)
            upness = max(0.0, perp.dot(n_up.normalized()) / (0.05 * s))
            cl = 1 - smooth(-0.07 * s, (0.05 + 0.07 * min(1.0, upness)) * s, along)
            hd = smooth(L1 + L2 - 0.025, L1 + L2 + 0.01, along)
            lo = smooth(L1 - 0.03, L1 + 0.03, along) * (1 - hd)
            up = (1 - cl) * (1 - smooth(L1 - 0.03, L1 + 0.03, along))
            add('Clav.' + sd, ma * cl * 0.6); add('Chest', ma * cl * 0.4)
            add('UpperArm.' + sd, ma * up); add('LowerArm.' + sd, ma * lo); add('Hand.' + sd, ma * hd)
        if ml > 0:
            Kz, Az = J['Shin.' + ls].z, J['Foot.' + ls].z
            sh = smooth(Kz + 0.045, Kz - 0.045, p.z)
            ft = smooth(Az + 0.035, Az - 0.01, p.z)
            toe = ft * smooth(J['Toe.' + ls].y + 0.02, J['Toe.' + ls].y - 0.012, p.y)
            add('Thigh.' + ls, ml * (1 - sh)); add('Shin.' + ls, ml * sh * (1 - ft)); add('Foot.' + ls, ml * (ft - toe)); add('Toe.' + ls, ml * toe)
        rest = 1 - ma - ml
        if rest > 1e-4:
            for b, v in self.torso_w(p).items(): add(b, rest * v)
        return W

    def zone(self, p, part):
        if part != PART['body']: return 0
        J, s = self.J, self.s
        ma, sd, along = self.arm_info(p)
        ml, ls = self.leg_info(p)
        if ma >= 0.5 and ma >= ml:
            L1 = (J['LowerArm.' + sd] - J['UpperArm.' + sd]).length
            return ZONE['uarmA'] if along < 0.13 * s else ZONE['uarmB'] if along < L1 + 0.012 else ZONE['farm']
        if ml >= 0.5:
            Hz, Kz, Az = J['Thigh.' + ls].z, J['Shin.' + ls].z, J['Foot.' + ls].z
            if p.z < Az + 0.045: return ZONE['none']        # shoes are never hidden
            if p.z > (Hz + Kz) / 2: return ZONE['thighA']
            if p.z > Kz + 0.07: return ZONE['thighB']
            if p.z > Kz - 0.06: return ZONE['knee']
            return ZONE['shin']
        if p.z < J['Hips'].z + 0.02: return ZONE['hips']
        if p.z < 1.17 * s: return ZONE['belly']
        if p.z < J['Neck'].z - 0.035: return ZONE['chest']
        return ZONE['neck']

    # ---------------------------------------------------------- head-local unit coordinates
    def hu(self, p):
        d = p - self.C
        return V(d.x / self.R.x, d.y / self.R.y, d.z / self.R.z)

    def region(self, p, part, info):
        J, s = self.J, self.s
        if part == PART['eyes']:
            ec = min(info['eyes'], key=lambda e: (e - p).length)
            d = (p - ec).normalized()
            a = math.acos(max(-1, min(1, -d.y)))
            return RGN['mouth'] if a < 0.2 else RGN['iris'] if a < 0.5 else RGN['eyew']
        if part in (PART['lidup'], PART['lidlo']):
            ec = min(info['eyes'], key=lambda e: (e - p).length)
            d = (p - ec).normalized()
            rim = abs(math.acos(max(-1, min(1, d.z))) - (1.0 if part == PART['lidup'] else 2.3)) < 0.14
            return RGN['brow'] if rim else RGN['skin']
        if part == PART['teeth']: return RGN['eyew']
        if part == PART['cavity']: return RGN['mouth']
        if part == PART['ears']: return RGN['skin']
        if part == PART['hands']:
            sd = 'L' if p.x > 0 else 'R'
            W_, E_ = J['Hand.' + sd], J['LowerArm.' + sd]
            d = (W_ - E_).normalized()
            n = d.cross(V(0, 1, 0)).normalized()
            if n.z < 0: n = -n
            along = (p - W_).dot(d)
            # fingertips, back of the hand side
            return RGN['nail'] if along > 0.15 * s and (p - W_).dot(n) > -0.002 else RGN['skin']
        if part == PART['head']:
            u = self.hu(p)
            x, y, z = u
            front = y < -0.55
            if front and abs(x) < 0.33 and -0.6 < z < -0.39 and y < -0.85: return RGN['lips']
            if y < -0.55 and 0.19 < z < 0.31 and 0.12 < abs(x) < 0.62: return RGN['brow']
            # beard / moustache area
            if (z < -0.22 and y < 0.05 and not (abs(x) < 0.33 and -0.6 < z < -0.39 and y < -0.85)) or \
               (-0.42 < z < -0.3 and abs(x) < 0.36 and y < -0.6):
                if z > -0.95 or y < -0.2: return RGN['beard']
            # scalp (coloured for buzz cuts and stubble)
            if z > self.hairline(u): return RGN['scalp']
            return RGN['skin']
        # body
        z = p.z
        if z < 0.022 * s: return RGN['sole']
        ml, ls = self.leg_info(p)
        if ml > 0.5 and z < J['Foot.' + ls].z + 0.045: return RGN['shoes']
        return RGN['skin']

    def hairline(self, u):
        """Height (head units) above which the scalp is, by direction around the head."""
        phi = abs(math.atan2(u.x, -u.y))      # 0 = forehead, pi = back
        if phi < 0.55: return 0.42
        if phi < 1.3: return 0.42 + (0.2 - 0.42) * smooth(0.55, 1.3, phi)
        if phi < 1.9: return 0.2
        return 0.2 + (-0.5 - 0.2) * smooth(1.9, 2.6, phi)

# ------------------------------------------------------------------ shape keys (morph targets) as fields
KEYS_LOD0 = ['heavy', 'slim', 'muscle', 'noseW', 'noseL', 'jawW', 'cheek', 'chin', 'blink', 'smile', 'frown', 'open', 'browUp', 'browAngry', 'fist']
KEYS_LOD1 = ['heavy', 'slim', 'muscle']
BUILD_KEYS = ['heavy', 'slim', 'muscle']

def rot_about(p, origin, axis, ang):
    return origin + Matrix.Rotation(ang, 3, axis) @ (p - origin)

def bone_axis_point(B, p, W):
    """Nearest point on the axis of the bone with the largest weight (the 'core' to push away from)."""
    J = B.J
    b = max(W.items(), key=lambda kv: kv[1])[0]
    tail = dict((n, t) for n, _, t in BONES)[b]
    a, c = J[b], J[tail]
    t, _ = seg_param(p, a, c)
    t = min(1.0, max(0.0, t))
    return a + (c - a) * t, b

def key_offsets(B, p, part, W, info, names, n=None):
    """Displacement of point p for each shape key name."""
    J, s, C, R = B.J, B.s, B.C, B.R
    out = {k: V(0, 0, 0) for k in names}
    x, y, z = p
    if part in (PART['body'], PART['hands']) or part == PART['head']:
        core, bone = bone_axis_point(B, p, W)
        out_dir = (p - core)
        out_dir = out_dir.normalized() if out_dir.length > 1e-6 else V(0, -1, 0)
        zz = z / s
        if part == PART['body']:
            torso = bone in ('Hips', 'Spine', 'Chest')
            arm = bone.startswith(('UpperArm', 'LowerArm', 'Clav'))
            leg = bone.startswith(('Thigh', 'Shin', 'Foot', 'Toe'))
            h = sl = mu = 0.0
            if torso or bone == 'Neck':
                belly = G((zz - 1.07) / 0.1) * G(x / 0.16) * (1.0 if y < 0 else 0.25)
                hand = G((zz - 1.06) / 0.08) * G2(x, 0.13, 0.05)
                chest = G((zz - 1.27) / 0.1)
                glute = smooth(0.02, 0.06, y) * G((zz - 0.92) / 0.08)
                h = 0.05 * belly + 0.022 * hand + 0.016 * chest + 0.02 * glute + 0.006
                sl = -(0.018 * belly + 0.012 * hand + 0.006 * chest + 0.006)
                pec = G2(x, 0.06, 0.05) * G((zz - 1.31) / 0.05) * (1.0 if y < 0 else 0)
                trap = G((zz - 1.45) / 0.05) * G2(x, 0.09, 0.05) * smooth(-0.01, 0.03, y)
                mu = 0.012 * pec + 0.012 * trap - 0.008 * belly
                if bone == 'Neck': h, sl, mu = 0.012, -0.004, 0.006
            elif arm:
                up = bone.startswith(('UpperArm', 'Clav'))
                h, sl, mu = (0.014, -0.006, 0.01) if up else (0.006, -0.003, 0.004)
            elif leg:
                th = bone.startswith('Thigh'); shn = bone.startswith('Shin')
                inner = G((x - math.copysign(0.03, x)) / 0.05) if th else 0
                if th: h, sl, mu = 0.022 + 0.008 * inner, -0.012, 0.01
                elif shn: h, sl, mu = 0.01 * smooth(J['Foot.L'].z + 0.06, J['Foot.L'].z + 0.2, z), -0.005, 0.008 * smooth(0.15, 0.3, z / s)
            for k, m in (('heavy', h), ('slim', sl), ('muscle', mu)):
                if k in out: out[k] = out_dir * m
        if part == PART['head']:
            u = B.hu(p)
            ux, uy, uz = u
            front = smooth(-0.45, -0.75, uy)
            dchin = smooth(-0.55, -0.85, uz) * (1 - smooth(-0.1, 0.3, uy))
            if 'heavy' in out: out['heavy'] = out_dir * (0.012 * dchin + 0.005 * G2(ux, 0.6, 0.25) * G((uz + 0.25) / 0.3) * front)
            if 'slim' in out: out['slim'] = out_dir * (-0.004 * G2(ux, 0.6, 0.25) * G((uz + 0.25) / 0.3) * front)
            sx = 1 if ux >= 0 else -1
            if 'noseW' in out: out['noseW'] = V(ux / 0.2 * 0.06 * R.x * G(ux / 0.2) * G((uz + 0.2) / 0.12) * front, 0, 0)
            if 'noseL' in out: out['noseL'] = V(0, -0.07 * R.y, -0.02 * R.z) * (G(ux / 0.12) * G((uz + 0.15) / 0.15) * front)
            if 'jawW' in out: out['jawW'] = V(0.07 * R.x * (G((ux - 0.65) / 0.25) - G((ux + 0.65) / 0.25)) * G((uz + 0.6) / 0.25), 0, 0)
            if 'cheek' in out: out['cheek'] = V(0.05 * R.x * (G((ux - 0.6) / 0.2) - G((ux + 0.6) / 0.2)), -0.03 * R.y * G2(ux, 0.5, 0.2), 0) * (G((uz + 0.15) / 0.2) * front)
            if 'chin' in out: out['chin'] = V(0, -0.06 * R.y, -0.03 * R.z) * (G(ux / 0.3) * G((uz + 0.88) / 0.15))
            corner = G2(ux, 0.34, 0.12) * G((uz + 0.48) / 0.1) * front
            cheekup = G2(ux, 0.45, 0.15) * G((uz + 0.15) / 0.15) * front
            if 'smile' in out: out['smile'] = V(sx * 0.003 * corner, 0.004 * corner - 0.002 * cheekup, 0.005 * corner + 0.0025 * cheekup)
            if 'frown' in out:
                brow_in = G2(ux, 0.15, 0.1) * G((uz - 0.24) / 0.08) * front
                out['frown'] = V(0, 0.001 * corner, -0.004 * corner - 0.0015 * brow_in)
            if 'open' in out:
                w = smooth(-0.44, -0.56, uz) * (1 - smooth(-0.1, 0.25, uy))
                hinge = C + V(0, 0.15 * R.y, -0.25 * R.z)
                out['open'] = (rot_about(p, hinge, V(1, 0, 0), 0.2 * w) - p)
            brow = G((uz - 0.25) / 0.12) * front * (1 - smooth(0.4, 0.75, abs(ux)))
            if 'browUp' in out: out['browUp'] = V(0, 0, 0.005 * brow)
            if 'browAngry' in out:
                inner = G2(ux, 0.15, 0.1) * G((uz - 0.24) / 0.08) * front
                outer = G2(ux, 0.5, 0.1) * G((uz - 0.26) / 0.08) * front
                out['browAngry'] = V(0, -0.002 * inner, -0.0045 * inner + 0.0015 * outer)
        if part == PART['hands'] and 'fist' in out:
            sd = 'L' if x > 0 else 'R'
            W_, E_ = J['Hand.' + sd], J['LowerArm.' + sd]
            d = (W_ - E_).normalized()
            nn = d.cross(V(0, 1, 0)).normalized()
            if nn.z < 0: nn = -nn
            along = (p - W_).dot(d)
            k = 0.9 if B.sex == 'f' else 1.0
            ax = d.cross(-nn).normalized()
            across = (p - W_).dot(V(0, -1, 0))
            thumb = smooth(0.012, 0.022, across) * (1 - smooth(0.07 * k, 0.09 * k, along))
            if along > 0.085 * k and thumb < 0.5:
                kn = W_ + d * 0.09 * k
                ang1 = 1.45 * smooth(0.09 * k, 0.12 * k, along)
                q = rot_about(p, kn, ax, ang1)
                kn2 = kn + (rot_about(W_ + d * 0.125 * k, kn, ax, ang1) - kn)
                ang2 = 1.4 * smooth(0.125 * k, 0.15 * k, along)
                q = rot_about(q, kn2, ax, ang2)
                out['fist'] = q - p
            elif thumb > 0.5:
                out['fist'] = rot_about(p, W_ + d * 0.03 * k, d, 0.8 * (1 if sd == 'L' else -1)) - p
    if part == PART['lidup']:
        ec = min(info['eyes'], key=lambda e: (e - p).length)
        if 'blink' in out: out['blink'] = rot_about(p, ec, V(1, 0, 0), 1.12) - p
        if 'smile' in out: out['smile'] = rot_about(p, ec, V(1, 0, 0), 0.12) - p
        if 'browAngry' in out: out['browAngry'] = rot_about(p, ec, V(1, 0, 0), 0.18) - p
        if 'browUp' in out: out['browUp'] = rot_about(p, ec, V(1, 0, 0), -0.12) - p
    if part == PART['lidlo']:
        ec = min(info['eyes'], key=lambda e: (e - p).length)
        if 'blink' in out: out['blink'] = rot_about(p, ec, V(1, 0, 0), -0.22) - p
        if 'smile' in out: out['smile'] = rot_about(p, ec, V(1, 0, 0), -0.25) - p
    if part == PART['cavity'] and 'open' in out:
        hinge = C + V(0, 0.15 * R.y, -0.25 * R.z)
        w = smooth(info['mouth'].z + 0.002, info['mouth'].z - 0.008, z)
        out['open'] = rot_about(p, hinge, V(1, 0, 0), 0.2 * w) - p
    return out

# ------------------------------------------------------------------ mesh data containers
class MeshData:
    def __init__(self):
        self.v = []; self.f = []; self.part = []; self.rgn = []; self.zone = []; self.w = []; self.keys = {}; self.src = []
    def add_mesh(self, me, part):
        o = len(self.v)
        for vv in me.vertices: self.v.append(vv.co.copy()); self.part.append(part)
        for p in me.polygons: self.f.append([o + i for i in p.vertices])

def to_object(name, md, keys, ao=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in md.v], [], md.f)
    for p in me.polygons: p.use_smooth = True
    me.update()
    ob = link(bpy.data.objects.new(name, me))
    a = me.attributes.new('_RGN', 'FLOAT', 'POINT'); a.data.foreach_set('value', [float(r) for r in md.rgn])
    a = me.attributes.new('_ZONE', 'FLOAT', 'POINT'); a.data.foreach_set('value', [float(z) for z in md.zone])
    cov = getattr(md, 'cov', None) or [0] * len(md.v)
    a = me.attributes.new('_COV', 'FLOAT', 'POINT'); a.data.foreach_set('value', [float(c) for c in cov])
    if ao is not None:
        ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
        flat = []
        for c in ao: flat += [c[0], c[1], c[2], 1.0]
        ca.data.foreach_set('color', flat)
        me.color_attributes.active_color = ca
    groups = {}
    for i, W in enumerate(md.w):
        tot = sum(W.values()) or 1
        top = sorted(W.items(), key=lambda kv: -kv[1])[:4]
        t2 = sum(v for _, v in top) or 1
        for b, v in top:
            if b not in groups: groups[b] = ob.vertex_groups.new(name=b)
            groups[b].add([i], v / t2, 'REPLACE')
    if keys:
        ob.shape_key_add(name='Basis', from_mix=False)
        for k in keys:
            sk = ob.shape_key_add(name=k, from_mix=False)
            offs = md.keys.get(k)
            if offs is None: continue
            co = []
            for i, v in enumerate(md.v):
                d = offs[i]
                co += [v.x + d.x, v.y + d.y, v.z + d.z]
            sk.data.foreach_set('co', co)
    return ob

def vertex_normals(md):
    me = bpy.data.meshes.new('tmpn')
    me.from_pydata([tuple(v) for v in md.v], [], md.f)
    me.update()
    ns = [vv.normal.copy() for vv in me.vertices]
    bpy.data.meshes.remove(me)
    return ns

AO_DIRS = []
def _ao_dirs(n=28):
    if AO_DIRS: return AO_DIRS
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        zz = 1 - (i + 0.5) / n          # upper hemisphere, cosine-ish
        r = math.sqrt(1 - zz * zz)
        AO_DIRS.append(V(math.cos(ga * i) * r, math.sin(ga * i) * r, zz))
    return AO_DIRS

def bake_ao(md, normals, occluders, strength=0.85, maxd=0.22):
    """Ambient occlusion per vertex by ray casting against `occluders` (list of MeshData)."""
    bm = bmesh.new()
    for o in occluders:
        off = len(bm.verts)
        vs = [bm.verts.new(v) for v in o.v]
        for f in o.f:
            try: bm.faces.new([vs[i] for i in f])
            except ValueError: pass
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    dirs = _ao_dirs()
    out = []
    for i, p in enumerate(md.v):
        n = normals[i]
        if n.length < 0.5: out.append(1.0); continue
        q = n.to_track_quat('Z', 'Y')
        hit = 0
        for d in dirs:
            dd = q @ d
            h = tree.ray_cast(p + n * 0.0015, dd, maxd)
            if h[0] is not None: hit += 1
        out.append(1 - strength * hit / len(dirs))
    return out

# ------------------------------------------------------------------ clothing
# Each top/bottom: which body vertices it covers, how far it stands off the skin, which zones of skin it hides.
GARMENT_BITS = ['tshirt', 'tank', 'longsleeve', 'jacket', 'hoodie', 'uniform', 'dress', 'pants', 'shorts', 'skirt']   # js/humans.js

def garment_specs(B):
    J, s = B.J, B.s
    Hz = J['Hips'].z
    neckz = J['Neck'].z
    def torso_top(p, zone, neck_drop=0.035, hem=-0.02):
        if zone in (ZONE['chest'], ZONE['belly']):
            # neckline: lower at the front
            return p.z < neckz - 0.03 - neck_drop * G(p.x / 0.07) * smooth(0.0, -0.05, p.y)
        if zone == ZONE['hips']: return p.z > Hz + hem
        return False
    def sleeve(p, zone, upto):
        return zone in upto
    specs = {
        'tshirt': dict(cover=lambda p, z: torso_top(p, z) or sleeve(p, z, (ZONE['uarmA'],)), off=0.009, hide=['chest', 'belly', 'uarmA'], kind='top'),
        'tank': dict(cover=lambda p, z: torso_top(p, z, 0.07) and not (abs(p.x) > 0.118 * s and p.z > 1.29 * s) and not (abs(p.x) > 0.075 * s and p.z > 1.41 * s), off=0.007, hide=['belly'], kind='top'),
        'longsleeve': dict(cover=lambda p, z: torso_top(p, z) or sleeve(p, z, (ZONE['uarmA'], ZONE['uarmB'], ZONE['farm'])), off=0.01, hide=['chest', 'belly', 'uarmA', 'uarmB', 'farm'], kind='top', cuffs=True),
        'jacket': dict(cover=lambda p, z: torso_top(p, z, 0.05, -0.055) or sleeve(p, z, (ZONE['uarmA'], ZONE['uarmB'], ZONE['farm'])), off=0.017, hide=['chest', 'belly', 'uarmA', 'uarmB', 'farm'], kind='top', cuffs=True, zip=True, collar=True),
        'hoodie': dict(cover=lambda p, z: torso_top(p, z, 0.02, -0.05) or sleeve(p, z, (ZONE['uarmA'], ZONE['uarmB'], ZONE['farm'])), off=0.015, hide=['chest', 'belly', 'uarmA', 'uarmB', 'farm'], kind='top', cuffs=True, hood=True),
        'uniform': dict(cover=lambda p, z: torso_top(p, z, 0.02) or sleeve(p, z, (ZONE['uarmA'],)), off=0.01, hide=['chest', 'belly', 'uarmA'], kind='top', collar=True, placket=True),
        'dress': dict(cover=lambda p, z: torso_top(p, z, 0.06, 0.05) and not (abs(p.x) > 0.12 * s and p.z > 1.3 * s), off=0.007, hide=['belly'], kind='top', skirt=(J['Shin.L'].z + 0.01, 1.45)),
        'pants': dict(cover=lambda p, z: z in (ZONE['hips'], ZONE['thighA'], ZONE['thighB'], ZONE['knee'], ZONE['shin']) and p.z > J['Foot.L'].z + 0.05 and p.z < Hz + 0.075, off=0.01, hide=['hips', 'thighA', 'thighB', 'knee', 'shin'], kind='bottom', waist=True, flare=0.006),
        'shorts': dict(cover=lambda p, z: (z in (ZONE['hips'], ZONE['thighA']) or (z == ZONE['thighB'] and p.z > J['Shin.L'].z + 0.13)) and p.z < Hz + 0.075, off=0.011, hide=['hips', 'thighA'], kind='bottom', waist=True),
        'skirt': dict(cover=lambda p, z: z == ZONE['hips'] and p.z > Hz - 0.03 and p.z < Hz + 0.075, off=0.009, hide=['hips', 'thighA'], kind='bottom', skirt=(J['Shin.L'].z + 0.12, 1.3), waist=True),
    }
    return specs

def shell(B, body, normals, cover, off, extra_off=None):
    """New MeshData: the body faces whose corners are all covered, pushed out along the normal, with a hem."""
    n = len(body.v)
    cov = [body.part[i] == PART['body'] and cover(body.v[i], body.zone[i]) for i in range(n)]
    faces = [f for f in body.f if all(cov[i] for i in f)]
    used = sorted({i for f in faces for i in f})
    idx = {o: k for k, o in enumerate(used)}
    md = MeshData()
    for o in used:
        t = off + (extra_off(body.v[o]) if extra_off else 0)
        md.v.append(body.v[o] + normals[o] * t); md.src.append(o); md.part.append(PART['body'])
    md.f = [[idx[i] for i in f] for f in faces]
    # Edge vertices sit somewhere between the last covered and first uncovered body vertex: slide each one
    # along its edge to where coverage actually ends, so hems and sleeves are clean lines, not zigzags.
    nbr = {}
    for f in body.f:
        for a, b in zip(f, f[1:] + f[:1]):
            nbr.setdefault(a, set()).add(b); nbr.setdefault(b, set()).add(a)
    snapped = {}
    for o in used:
        outs = [q for q in nbr.get(o, ()) if not cov[q] and body.part[q] == PART['body']]
        if not outs: continue
        pts = []
        for q in outs:
            a_, b_ = body.v[o], body.v[q]
            lo, hi = 0.0, 1.0
            for _ in range(7):
                mid = (lo + hi) / 2
                pm = a_.lerp(b_, mid)
                if cover(pm, B.zone(pm, PART['body'])): lo = mid
                else: hi = mid
            pts.append(a_.lerp(b_, lo))
        q = sum(pts, V(0, 0, 0)) / len(pts)
        snapped[o] = q
        t = off + (extra_off(q) if extra_off else 0)
        md.v[idx[o]] = q + normals[o] * t
    md.snapped = snapped
    # hem: boundary edges get a strip back down to the skin, so the cloth has an edge instead of a gap
    ecount = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            k = (min(a, b), max(a, b)); ecount[k] = ecount.get(k, 0) + 1
    inner = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            if ecount[(min(a, b), max(a, b))] != 1: continue
            for o in (a, b):
                if o not in inner:
                    inner[o] = len(md.v)
                    md.v.append(snapped.get(o, body.v[o]) + normals[o] * 0.001); md.src.append(o); md.part.append(PART['body'])
            md.f.append([idx[b], idx[a], inner[a], inner[b]])
    md.boundary = set(inner.keys())
    return md

def skirt_mesh(B, body, z0, z1, flare, segs=36, rings=9):
    """A cone from the waist to the hem; it follows the hips at the top and partly the thighs below."""
    J, s = B.J, B.s
    # cross-section of the body just below the waist
    pts = [v for i, v in enumerate(body.v) if body.part[i] == PART['body'] and abs(v.z - z0) < 0.012 and abs(v.x) < 0.22 * B.s
           and B.arm_info(v)[0] < 0.2]
    rx = max(abs(v.x) for v in pts) + 0.012
    ry_f = max(-v.y for v in pts) + 0.012
    ry_b = max(v.y for v in pts) + 0.012
    md = MeshData()
    md.w = []
    for r in range(rings + 1):
        t = r / rings
        z = z0 + (z1 - z0) * t
        # widen to clear the seat and thighs, then flare
        k = 1 + 0.32 * smooth(0, 0.35, t) + (flare - 1) * t
        for i in range(segs):
            a = 2 * math.pi * i / segs
            cx, cy = math.sin(a), -math.cos(a)
            ry = ry_f if cy < 0 else ry_b
            p = V(cx * rx * k, cy * ry * k, z)
            md.v.append(p); md.part.append(PART['body'])
            side = 'L' if p.x >= 0 else 'R'
            leg = 0.55 * smooth(0.15, 1.0, t)
            sidek = smooth(0.0, 0.35, abs(cx))
            W = {'Hips': 1 - leg * (0.5 + 0.5 * sidek)}
            W['Thigh.' + side] = leg * (0.5 + 0.5 * sidek) * (0.5 + 0.5 * sidek)
            other = 'R' if side == 'L' else 'L'
            W['Thigh.' + other] = leg * (0.5 + 0.5 * sidek) * (0.5 - 0.5 * sidek)
            md.w.append(W)
    for r in range(rings):
        for i in range(segs):
            a = r * segs + i; b = r * segs + (i + 1) % segs
            md.f.append([a, a + segs, b + segs, b])     # facing out
    return md

def build_garment(B, body, normals, name, spec, lod):
    J, s = B.J, B.s
    flare = spec.get('flare', 0)
    def extra(p):   # trousers stand off the shin a little more (they hang)
        return flare * smooth(J['Shin.L'].z + 0.05, J['Foot.L'].z + 0.1, p.z) if flare else 0
    md = shell(B, body, normals, spec['cover'], spec['off'], extra)
    md.w = [body.w[o] for o in md.src]
    kind = spec['kind']
    base_r = RGN['top'] if kind == 'top' else RGN['bottom']
    md.rgn, md.zone = [], []
    for k, o in enumerate(md.src):
        p = body.v[o]
        r = base_r
        if spec.get('waist') and p.z > J['Hips'].z + 0.045: r = RGN['trim']                         # waistband / belt
        if spec.get('cuffs') and B.zone(p, PART['body']) == ZONE['farm']:
            ma, sd, along = B.arm_info(p)
            if along > (J['Hand.L'] - J['UpperArm.L']).length - 0.035: r = RGN['trim']
        if spec.get('collar') and p.z > J['Neck'].z - 0.045 and math.hypot(p.x, p.y - J['Neck'].y) < 0.085 * s: r = RGN['trim']
        md.rgn.append(r); md.zone.append(0)
    md.keys = {k: [body.keys[k][o] for o in md.src] for k in BUILD_KEYS if k in body.keys}
    parts = [md]
    if spec.get('skirt'):
        z1, fl = spec['skirt']
        z0 = J['Hips'].z + (0.05 if kind == 'top' else 0.02)
        sk = skirt_mesh(B, body, z0, z1, fl, 36 if lod == 0 else 16, 9 if lod == 0 else 4)
        sk.rgn = [base_r if kind == 'bottom' else RGN['top']] * len(sk.v); sk.zone = [0] * len(sk.v)
        sk.keys = {k: [V(0, 0, 0)] * len(sk.v) for k in md.keys}
        hv = {}
        for i, p in enumerate(sk.v):   # heavier people: the skirt moves out with the hips
            d = V(p.x, p.y, 0).normalized() if (p.x or p.y) else V(0, -1, 0)
            sk.keys['heavy'][i] = d * 0.02; sk.keys['slim'][i] = d * -0.008; sk.keys['muscle'][i] = V(0, 0, 0)
        parts.append(sk)
    if spec.get('hood'):
        hood = shell(B, body, normals, lambda p, z: z == ZONE['neck'] and p.y > -0.01 or (z == ZONE['chest'] and p.y > 0.02 and p.z > J['Neck'].z - 0.09), 0.03,
                     lambda p: 0.012 * G((p.z - J['Neck'].z + 0.04) / 0.04))
        hood.w = [body.w[o] for o in hood.src]
        hood.rgn = [RGN['top']] * len(hood.v); hood.zone = [0] * len(hood.v)
        hood.keys = {k: [body.keys[k][o] for o in hood.src] for k in md.keys}
        parts.append(hood)
    if spec.get('collar'):
        col = shell(B, body, normals, lambda p, z: z == ZONE['neck'] and p.z < J['Neck'].z + 0.035 and (p.y > -0.03 or abs(p.x) > 0.025), spec['off'] + 0.009)
        col.w = [body.w[o] for o in col.src]
        col.rgn = [RGN['trim']] * len(col.v); col.zone = [0] * len(col.v)
        col.keys = {k: [body.keys[k][o] for o in col.src] for k in md.keys}
        parts.append(col)
    return merge_md(parts)

def merge_md(parts):
    out = MeshData(); out.w = []; out.rgn = []; out.zone = []; out.keys = {}
    for md in parts:
        o = len(out.v)
        out.v += md.v; out.part += md.part; out.w += md.w; out.rgn += md.rgn; out.zone += md.zone
        out.f += [[o + i for i in f] for f in md.f]
        for k, lst in md.keys.items(): out.keys.setdefault(k, []).extend(lst)
    n = len(out.v)
    for k in list(out.keys):
        if len(out.keys[k]) != n: out.keys[k] = (out.keys[k] + [V(0, 0, 0)] * n)[:n]
    return out

# ------------------------------------------------------------------ hair
HAIR_STYLES = ['short', 'crop', 'side', 'curly', 'afro', 'long', 'bob', 'ponytail', 'bun', 'mohawk']

def hair_volume(B, style, lod):
    """Extra hair mass (metaballs) for the bigger styles, in body space."""
    C, R = B.C, B.R
    S = Sculpt('HairV_' + B.sex + style, 0.004 if lod == 0 else 0.009)
    any_ = False
    face_cut = lambda: S.ell(C + V(0, -R.y * 1.12, -0.25 * R.z), (R.x * 0.84, R.y * 0.62, R.z * 1.05), neg=True, stiff=4.0)
    if style == 'afro':
        S.ell(C + V(0, 0.012, 0.05), (R.x * 1.42, R.y * 1.3, R.z * 1.05)); face_cut(); any_ = True
    if style == 'curly':
        for i in range(26):
            a = 2 * math.pi * i / 26
            for zz in (0.25, 0.55, 0.8):
                if zz < 0.4 and abs(math.sin(a)) < 0.5 and math.cos(a) > 0: continue    # not over the face
                r = math.sqrt(max(0.0, 1 - zz * zz))
                S.ball(C + V(math.sin(a) * R.x * r * 1.06, -math.cos(a) * R.y * r * 1.04, zz * R.z * 1.02), 0.018)
        any_ = True
    if style in ('long', 'bob'):
        S.ell(C + V(0, 0.01, 0.06 * R.z), (R.x * 1.13, R.y * 1.1, R.z * 1.0))                       # crown
        if style == 'bob':
            S.ell(C + V(0, 0.016, -0.42 * R.z), (R.x * 1.1, R.y * 0.98, R.z * 0.6))
        else:
            S.ell(C + V(0, 0.02, -0.35 * R.z), (R.x * 1.08, R.y * 0.95, R.z * 0.7))
            S.ell(C + V(0, R.y * 0.62, -1.25 * R.z), (R.x * 1.02, R.y * 0.42, R.z * 1.05))       # falls down the back
        face_cut()
        S.ell(C + V(0, -R.y * 0.25, -1.25 * R.z), (R.x * 0.75, R.y * 0.75, R.z * 0.5), neg=True, stiff=4.0)   # clear of the throat
        any_ = True
    if style == 'ponytail':
        base = C + V(0, R.y * 0.95, 0.25 * R.z)
        pts = [base, base + V(0, 0.03, -0.05), base + V(0, 0.035, -0.12), base + V(0, 0.03, -0.2)]
        for a, b_ in zip(pts, pts[1:]): S.cap(a, b_, 0.022)
        S.ball(base, 0.026); any_ = True
    if style == 'bun':
        S.ball(C + V(0, R.y * 0.75, 0.75 * R.z), 0.04); any_ = True
    if style == 'mohawk':
        for i in range(9):
            t = i / 8
            a = -0.5 + t * 2.6
            S.ell(C + V(0, -math.cos(a) * R.y * 1.02, math.sin(a) * R.z * 1.05 + 0.01), (0.012, 0.025, 0.035), axis=(0, -math.cos(a), math.sin(a))); any_ = True
    if not any_:
        bpy.data.objects.remove(S.ob); return None
    me = S.mesh()
    return decimate_to(me, 1800 if lod == 0 else 300)

def build_hair(B, body, normals, style, lod):
    """Scalp shell (thickness by style) + volume; all on the head bone. Grooves give a strand texture."""
    from mathutils import noise
    C, R = B.C, B.R
    th = dict(short=0.009, crop=0.005, side=0.014, curly=0.012, afro=0.014, long=0.01, bob=0.011, ponytail=0.006, bun=0.006, mohawk=0.003)[style]
    def cover(p, z):
        return False
    n = len(body.v)
    cov = []
    for i in range(n):
        if body.part[i] != PART['head']: cov.append(False); continue
        u = B.hu(body.v[i])
        hl = B.hairline(u) - (0.03 if style != 'crop' else -0.02)
        if style == 'mohawk': ok = u.z > hl and abs(u.x) < 0.22
        else: ok = u.z > hl
        cov.append(ok)
    faces = [f for f in body.f if all(cov[i] for i in f)]
    used = sorted({i for f in faces for i in f})
    idx = {o: k for k, o in enumerate(used)}
    md = MeshData(); md.w = []; md.rgn = []; md.zone = []
    for o in used:
        p = body.v[o]; u = B.hu(p)
        t = th
        if style == 'side': t += 0.01 * G((u.x + 0.3) / 0.5) * smooth(0.2, 0.7, u.z) + 0.006 * smooth(-0.3, -0.8, u.y) * smooth(0.3, 0.6, u.z)
        if style in ('short', 'curly'): t += 0.004 * smooth(0.3, 0.9, u.z)
        if lod == 0:
            phi = math.atan2(u.x, -u.y)
            t += (0.0018 if style not in ('crop', 'mohawk') else 0.0006) * math.sin(phi * 70 + 6 * noise.noise(p * 60))
            if style == 'curly': t += 0.004 * noise.noise(p * 140)
        md.v.append(p + normals[o] * t); md.part.append(PART['head'])
    md.f = [[idx[i] for i in f] for f in faces]
    # hem down to the scalp
    ecount = {}
    for f in faces:
        for a, b_ in zip(f, f[1:] + f[:1]):
            k = (min(a, b_), max(a, b_)); ecount[k] = ecount.get(k, 0) + 1
    inner = {}
    for f in faces:
        for a, b_ in zip(f, f[1:] + f[:1]):
            if ecount[(min(a, b_), max(a, b_))] != 1: continue
            for o in (a, b_):
                if o not in inner:
                    inner[o] = len(md.v); md.v.append(body.v[o] + normals[o] * 0.0005); md.part.append(PART['head'])
            md.f.append([idx[b_], idx[a], inner[a], inner[b_]])
    vol = hair_volume(B, style, lod)
    if vol is not None:
        o = len(md.v)
        for vv in vol.vertices:
            p = vv.co.copy()
            if lod == 0:
                phi = math.atan2(p.x - C.x, -(p.y - C.y))
                p = p + vv.normal * (0.0022 * math.sin(phi * 60 + 5 * noise.noise(p * 50)))
            md.v.append(p); md.part.append(PART['head'])
        md.f += [[o + i for i in pl.vertices] for pl in vol.polygons]
    for i, p in enumerate(md.v):
        z = p.z
        neckish = smooth(B.J['Head'].z + 0.02, B.J['Head'].z - 0.06, z)
        md.w.append({'Head': 1 - neckish * 0.7, 'Neck': neckish * 0.5, 'Chest': neckish * 0.2} if neckish > 0.01 else {'Head': 1.0})
        md.rgn.append(RGN['hair']); md.zone.append(0)
    md.keys = {}
    return md

# ------------------------------------------------------------------ hats, glasses, badge (rigid, ride the head / chest)
def build_accessories(B):
    """Returns {name: MeshData} in body space (A pose). The game hangs them on the head (chest for the badge)."""
    C, R = B.C, B.R
    out = {}
    def md_from_bm(bm, rgn_fn):
        md = MeshData(); md.w = []; md.rgn = []; md.zone = []
        bm.verts.ensure_lookup_table()
        for v in bm.verts: md.v.append(v.co.copy()); md.part.append(-1); md.rgn.append(rgn_fn(v.co)); md.zone.append(0); md.w.append({'Head': 1.0})
        md.f = [[v.index for v in f.verts] for f in bm.faces]
        bm.free(); md.keys = {}
        return md
    top = C.z + R.z * 0.98
    crown = C + V(0, 0.004, R.z * 0.55)
    def dome(bm, c, rx, ry, rz, cut=0.0, segs=24, rings=10):
        res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings * 2, radius=1)
        kill = [v for v in res['verts'] if v.co.z < cut - 1e-4]
        for v in res['verts']: v.co = c + V(v.co.x * rx, v.co.y * ry, v.co.z * rz)
        bmesh.ops.delete(bm, geom=kill, context='VERTS')
    def disc(bm, c, rx, ry, h, segs=28):
        m = Matrix.Translation(c) @ Matrix.Diagonal((rx, ry, h, 1))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=1, radius2=1, depth=1, matrix=m)
    hc = C + V(0, 0.006, R.z * 0.32)
    # baseball cap
    bm = bmesh.new(); dome(bm, hc, R.x * 1.1, R.y * 1.04, R.z * 0.72)
    m = Matrix.Translation(hc + V(0, -R.y * 1.15, 0.004)) @ Matrix.Diagonal((R.x * 0.95, R.y * 0.62, 0.004, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=1, radius2=1, depth=1, matrix=m)
    out['cap'] = md_from_bm(bm, lambda p: RGN['hat'])
    # police cap: flat crown, band, peak
    bm = bmesh.new(); disc(bm, hc + V(0, 0, 0.022), R.x * 1.08, R.y * 1.06, 0.045); disc(bm, hc + V(0, -0.01, 0.062), R.x * 1.25, R.y * 1.2, 0.03)
    m = Matrix.Translation(hc + V(0, -R.y * 1.02, 0.0)) @ Matrix.Rotation(0.25, 4, 'X') @ Matrix.Diagonal((R.x * 0.85, R.y * 0.45, 0.004, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=1, radius2=1, depth=1, matrix=m)
    out['police'] = md_from_bm(bm, lambda p: RGN['band'] if p.z < hc.z + 0.04 and p.y > hc.y - R.y * 1.15 else RGN['hat'])
    # beanie: dome with a rolled band
    bm = bmesh.new(); dome(bm, hc + V(0, 0, -0.008), R.x * 1.12, R.y * 1.08, R.z * 0.86)
    out['beanie'] = md_from_bm(bm, lambda p: RGN['band'] if p.z < hc.z + 0.012 else RGN['hat'])
    # cowboy hat: wide brim, pinched crown
    bm = bmesh.new(); disc(bm, hc + V(0, 0, 0.004), R.x * 3.6, R.y * 2.9, 0.006)
    disc(bm, hc + V(0, 0, 0.06), R.x * 1.05, R.y * 1.0, 0.11)
    out['cowboy'] = md_from_bm(bm, lambda p: RGN['band'] if hc.z + 0.01 < p.z < hc.z + 0.03 else RGN['hat'])
    # fedora
    bm = bmesh.new(); disc(bm, hc + V(0, 0, 0.004), R.x * 2.5, R.y * 2.1, 0.006)
    disc(bm, hc + V(0, 0, 0.055), R.x * 1.03, R.y * 1.0, 0.1)
    out['fedora'] = md_from_bm(bm, lambda p: RGN['band'] if hc.z + 0.01 < p.z < hc.z + 0.03 else RGN['hat'])
    # glasses: two lenses on a frame, in front of the eyes
    eyes = [C + V(sx * 0.40 * R.x, -R.y * 0.0, 0.11 * R.z + 0.002) for sx in (1, -1)]
    for kind in ('shades', 'nerd', 'aviator'):
        bm = bmesh.new()
        for e in eyes:
            front = C.y - R.y * 1.02
            c = V(e.x, front, e.z - (0.004 if kind == 'aviator' else 0))
            m = Matrix.Translation(c) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((0.024 if kind != 'nerd' else 0.022, 0.019 if kind == 'aviator' else 0.016, 0.003, 1))
            bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=1, radius2=1, depth=1, matrix=m)
        bridge = Matrix.Translation(V(C.x, C.y - R.y * 1.02, eyes[0].z + 0.006)) @ Matrix.Diagonal((0.02, 0.003, 0.003, 1))
        bmesh.ops.create_cube(bm, size=1, matrix=bridge)
        for sx in (1, -1):   # temples back to the ears
            a = V(sx * (0.4 * R.x + 0.024), C.y - R.y * 1.0, eyes[0].z + 0.004); b = V(sx * R.x * 1.02, C.y + 0.01, eyes[0].z + 0.002)
            m = Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('X', 'Z').to_matrix().to_4x4() @ Matrix.Diagonal(((b - a).length, 0.003, 0.003, 1))
            bmesh.ops.create_cube(bm, size=1, matrix=m)
        out['glasses_' + kind] = md_from_bm(bm, lambda p, k=kind: RGN['lens'] if abs(p.y - (C.y - R.y * 1.02)) < 0.0032 and abs(abs(p.x) - 0.4 * R.x) < 0.02 else RGN['frame'])
    # police badge on the chest
    bm = bmesh.new()
    m = Matrix.Translation(V(0.075 * B.s, -0.112 * B.s, 1.33 * B.s)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((0.024, 0.028, 0.004, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=1, radius2=1, depth=1, matrix=m)
    md = md_from_bm(bm, lambda p: RGN['badge'])
    md.w = [{'Chest': 1.0}] * len(md.v)
    out['badge'] = md
    return out

# ------------------------------------------------------------------ armature
def build_armature(B, name):
    J = B.J
    arm = bpy.data.armatures.new(name)
    ob = link(bpy.data.objects.new(name, arm))
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for bn, parent, tail in BONES:
        b = arm.edit_bones.new(bn)
        b.head = J[bn]; b.tail = J[tail]
        if (b.tail - b.head).length < 0.01: b.tail = b.head + V(0, 0, 0.05)
        if parent: b.parent = eb[parent]; b.use_connect = False
        eb[bn] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.select_set(False)
    return ob

def attach(ob, arm_ob):
    ob.parent = arm_ob
    m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm_ob

# ------------------------------------------------------------------ animation clips
# Keys are written the way the game poses people (js/people.js): angles in radians about three.js axes
# (x to the character's left, y up, z forward). A limb hanging down that turns +x swings BACK; knees bend
# with +x on the shin, elbows with -x on the forearm, toes point down with +x on the foot; +y turns left.
# Each channel is a list of (time 0..1, value) around a loop. 'mirror': the right side copies the left,
# shifted by that much of the cycle, with y and z flipped.
CLIPS = {
    'walk': dict(secs=1.0, mirror=0.5, keys={
        'Thigh.L': {'x': [(0, -0.42), (0.1, -0.36), (0.25, -0.1), (0.4, 0.13), (0.5, 0.21), (0.6, 0.15), (0.7, -0.08), (0.8, -0.36), (0.9, -0.46)],
                    'z': [(0, 0.0), (0.25, -0.025), (0.5, 0.0), (0.75, 0.02)]},
        'Shin.L': {'x': [(0, 0.04), (0.1, 0.24), (0.2, 0.17), (0.35, 0.06), (0.45, 0.1), (0.55, 0.42), (0.65, 0.95), (0.72, 1.05), (0.82, 0.7), (0.92, 0.2)]},
        'Foot.L': {'x': [(0, -0.2), (0.08, 0.0), (0.3, -0.08), (0.45, -0.17), (0.55, 0.06), (0.62, 0.38), (0.7, 0.24), (0.8, -0.05), (0.9, -0.18)]},
        'Toe.L': {'x': [(0, 0.0), (0.45, -0.06), (0.56, -0.42), (0.64, -0.15), (0.72, 0.0)]},
        'UpperArm.L': {'x': [(0, 0.3), (0.25, 0.02), (0.5, -0.3), (0.75, 0.0)], 'z': [(0, 0.11)]},
        'LowerArm.L': {'x': [(0, -0.2), (0.25, -0.3), (0.5, -0.46), (0.75, -0.3)]},
        'Hand.L': {'x': [(0, 0.05), (0.5, -0.05)], 'z': [(0, -0.05)]},
        'Clav.L': {'y': [(0, -0.03), (0.5, 0.03)]},
        'Hips': {'y': [(0, -0.07), (0.5, 0.07)], 'z': [(0, 0.0), (0.25, 0.045), (0.5, 0.0), (0.75, -0.045)],
                 'py': [(0, -0.011), (0.25, 0.012), (0.5, -0.011), (0.75, 0.012)], 'px': [(0, 0.0), (0.25, 0.016), (0.5, 0.0), (0.75, -0.016)]},
        'Spine': {'x': [(0, 0.035)], 'y': [(0, 0.045), (0.5, -0.045)], 'z': [(0.25, -0.025), (0.75, 0.025)]},
        'Chest': {'y': [(0, 0.035), (0.5, -0.035)], 'x': [(0, 0.0)]},
        'Neck': {'y': [(0, -0.015), (0.5, 0.015)], 'x': [(0, 0.0), (0.25, 0.015), (0.5, 0.0), (0.75, 0.015)]},
        'Head': {'y': [(0, -0.01), (0.5, 0.01)], 'x': [(0, -0.02)]},
    }),
    'run': dict(secs=0.68, mirror=0.5, keys={
        'Thigh.L': {'x': [(0, -0.55), (0.15, -0.18), (0.3, 0.27), (0.4, 0.42), (0.5, 0.28), (0.65, -0.3), (0.8, -0.92), (0.9, -0.8)]},
        'Shin.L': {'x': [(0, 0.35), (0.12, 0.65), (0.28, 0.5), (0.4, 0.6), (0.5, 1.25), (0.6, 1.9), (0.7, 2.0), (0.8, 1.4), (0.92, 0.6)]},
        'Foot.L': {'x': [(0, -0.05), (0.12, -0.2), (0.3, 0.25), (0.42, 0.55), (0.55, 0.3), (0.7, 0.0), (0.9, -0.15)]},
        'Toe.L': {'x': [(0, 0.0), (0.28, -0.1), (0.36, -0.4), (0.46, -0.1), (0.55, 0.0)]},
        'UpperArm.L': {'x': [(0, 0.58), (0.25, 0.0), (0.5, -0.62), (0.75, 0.0)], 'z': [(0, 0.14)]},
        'LowerArm.L': {'x': [(0, -1.15), (0.5, -1.6)]},
        'Hand.L': {'x': [(0, 0.1)], 'z': [(0, -0.1)]},
        'Clav.L': {'y': [(0, -0.06), (0.5, 0.06)]},
        'Hips': {'y': [(0, -0.1), (0.5, 0.1)], 'z': [(0.12, 0.04), (0.62, -0.04)],
                 'py': [(0, -0.01), (0.12, -0.032), (0.35, 0.03), (0.5, -0.01), (0.62, -0.032), (0.85, 0.03)], 'px': [(0.12, 0.012), (0.62, -0.012)]},
        'Spine': {'x': [(0, 0.17)], 'y': [(0, 0.08), (0.5, -0.08)]},
        'Chest': {'x': [(0, 0.05)], 'y': [(0, 0.06), (0.5, -0.06)]},
        'Neck': {'x': [(0, -0.12)], 'y': [(0, -0.03), (0.5, 0.03)]},
        'Head': {'x': [(0, -0.08)], 'y': [(0, -0.02), (0.5, 0.02)]},
    }),
    'idle': dict(secs=8.0, mirror=None, keys={
        'Hips': {'px': [(0, 0.012), (0.45, -0.01), (0.55, -0.01)], 'z': [(0, -0.022), (0.5, 0.02)], 'y': [(0, 0.02), (0.5, -0.02)]},
        'Thigh.L': {'x': [(0, 0.0), (0.5, -0.06)], 'z': [(0, 0.01), (0.5, 0.035)]},
        'Thigh.R': {'x': [(0, -0.06), (0.5, 0.0)], 'z': [(0, -0.035), (0.5, -0.01)]},
        'Shin.L': {'x': [(0, 0.03), (0.5, 0.14)]},
        'Shin.R': {'x': [(0, 0.14), (0.5, 0.03)]},
        'Foot.L': {'x': [(0, -0.03), (0.5, -0.08)]},
        'Foot.R': {'x': [(0, -0.08), (0.5, -0.03)]},
        'Spine': {'x': [(0, 0.02)], 'z': [(0, 0.015), (0.5, -0.015)]},
        'Chest': {'x': [(0, 0.0), (0.125, -0.016), (0.25, 0.0), (0.375, -0.016), (0.5, 0.0), (0.625, -0.016), (0.75, 0.0), (0.875, -0.016)]},
        'Clav.L': {'z': [(0, 0.0), (0.125, 0.018), (0.25, 0.0), (0.375, 0.018), (0.5, 0.0), (0.625, 0.018), (0.75, 0.0), (0.875, 0.018)]},
        'Clav.R': {'z': [(0, 0.0), (0.125, -0.018), (0.25, 0.0), (0.375, -0.018), (0.5, 0.0), (0.625, -0.018), (0.75, 0.0), (0.875, -0.018)]},
        'UpperArm.L': {'x': [(0, 0.03), (0.5, -0.02)], 'z': [(0, 0.12), (0.5, 0.105)]},
        'UpperArm.R': {'x': [(0, -0.02), (0.5, 0.03)], 'z': [(0, -0.105), (0.5, -0.12)]},
        'LowerArm.L': {'x': [(0, -0.18), (0.5, -0.24)]},
        'LowerArm.R': {'x': [(0, -0.24), (0.5, -0.17)]},
        'Hand.L': {'x': [(0, -0.05)], 'z': [(0, -0.08)]},
        'Hand.R': {'x': [(0, -0.05)], 'z': [(0, 0.08)]},
        'Neck': {'y': [(0, 0.0), (0.2, 0.0), (0.3, 0.22), (0.45, 0.22), (0.55, -0.15), (0.75, -0.15), (0.85, 0.0)], 'x': [(0, 0.02), (0.5, -0.01)]},
        'Head': {'x': [(0, 0.0), (0.35, 0.05), (0.6, -0.03), (0.85, 0.02)], 'z': [(0, 0.0), (0.4, -0.04), (0.7, 0.03)]},
    }),
    'sit': dict(secs=8.0, mirror=None, keys={
        'Thigh.L': {'x': [(0, -1.52)], 'z': [(0, 0.07)]}, 'Thigh.R': {'x': [(0, -1.52)], 'z': [(0, -0.07)]},
        'Shin.L': {'x': [(0, 1.5)]}, 'Shin.R': {'x': [(0, 1.5)]},
        'Foot.L': {'x': [(0, 0.02)]}, 'Foot.R': {'x': [(0, 0.02)]},
        'Spine': {'x': [(0, 0.1)]},
        'Chest': {'x': [(0, 0.05), (0.125, 0.03), (0.25, 0.05), (0.375, 0.03), (0.5, 0.05), (0.625, 0.03), (0.75, 0.05), (0.875, 0.03)]},
        'Neck': {'x': [(0, -0.08)], 'y': [(0, 0.0), (0.3, 0.18), (0.45, 0.18), (0.6, -0.12), (0.8, -0.12)]},
        'Head': {'x': [(0, -0.02), (0.5, 0.04)]},
        'UpperArm.L': {'x': [(0, -0.42)], 'z': [(0, 0.12)]}, 'UpperArm.R': {'x': [(0, -0.42)], 'z': [(0, -0.12)]},
        'LowerArm.L': {'x': [(0, -0.85)]}, 'LowerArm.R': {'x': [(0, -0.85)]},
        'Hand.L': {'x': [(0, 0.3)]}, 'Hand.R': {'x': [(0, 0.3)]},
    }),
    'turn': dict(secs=0.8, mirror=0.5, keys={
        'Thigh.L': {'x': [(0, 0.0), (0.2, -0.22), (0.45, 0.0)]},
        'Shin.L': {'x': [(0, 0.04), (0.2, 0.48), (0.45, 0.04)]},
        'Foot.L': {'x': [(0, -0.02), (0.2, 0.18), (0.45, -0.02)]},
        'Hips': {'py': [(0, 0.0), (0.2, 0.006), (0.45, 0.0)], 'z': [(0, 0.0), (0.2, -0.03), (0.45, 0.0)]},
        'UpperArm.L': {'x': [(0, 0.05), (0.5, -0.05)], 'z': [(0, 0.12)]},
        'LowerArm.L': {'x': [(0, -0.22)]},
        'Hand.L': {'z': [(0, -0.06)]},
    }),
    'talk': dict(secs=4.0, mirror=None, keys={
        'UpperArm.L': {'x': [(0, -0.2), (0.2, -0.38), (0.4, -0.25), (0.65, -0.42), (0.85, -0.22)], 'z': [(0, 0.16), (0.4, 0.24), (0.7, 0.14)], 'y': [(0, -0.2)]},
        'UpperArm.R': {'x': [(0, -0.1), (0.3, -0.05), (0.55, -0.3), (0.75, -0.12)], 'z': [(0, -0.13), (0.55, -0.2)], 'y': [(0, 0.15)]},
        'LowerArm.L': {'x': [(0, -1.0), (0.2, -1.25), (0.4, -1.05), (0.65, -1.35), (0.85, -1.0)]},
        'LowerArm.R': {'x': [(0, -0.35), (0.3, -0.3), (0.55, -1.1), (0.75, -0.45)]},
        'Hand.L': {'y': [(0, 0.5), (0.4, 0.9), (0.65, 0.4)], 'x': [(0, -0.1)]},
        'Hand.R': {'y': [(0, -0.3), (0.55, -0.8)], 'x': [(0, -0.1)]},
        'Spine': {'x': [(0, 0.02)], 'y': [(0, 0.03), (0.5, -0.03)]},
        'Neck': {'x': [(0, 0.0), (0.15, 0.05), (0.3, -0.02), (0.55, 0.06), (0.7, 0.0)], 'y': [(0, 0.05), (0.45, -0.08), (0.8, 0.06)]},
        'Head': {'x': [(0, 0.0), (0.2, 0.04), (0.35, -0.03), (0.6, 0.05), (0.75, -0.02)], 'z': [(0, 0.03), (0.5, -0.04)]},
        'Hips': {'px': [(0, 0.008), (0.5, -0.008)], 'z': [(0, -0.015), (0.5, 0.015)]},
        'Shin.L': {'x': [(0, 0.03), (0.5, 0.1)]}, 'Shin.R': {'x': [(0, 0.1), (0.5, 0.03)]},
    }),
}
# The A pose the meshes are bound in, as game rotations: arms out 45 degrees (three.js z), everything else straight.
BIND = {'UpperArm.L': (0, 0, math.radians(ARM_A)), 'UpperArm.R': (0, 0, -math.radians(ARM_A))}

def sample_keys(keys, t):
    """Cyclic Catmull-Rom through (time, value) pairs."""
    if len(keys) == 1: return keys[0][1]
    ks = sorted(keys)
    n = len(ks)
    t = t % 1.0
    for i in range(n):
        t0, v0 = ks[i]
        t1, v1 = ks[(i + 1) % n]
        span = (t1 - t0) % 1.0 or 1.0
        if (t - t0) % 1.0 <= span:
            u = ((t - t0) % 1.0) / span
            vm, vp = ks[(i - 1) % n][1], ks[(i + 2) % n][1]
            m0 = (v1 - vm) / 2; m1 = (vp - v0) / 2
            u2, u3 = u * u, u * u * u
            return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1
    return ks[0][1]

M3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))   # three.js axes -> Blender axes
def game_euler_to_blender(x, y, z):
    """three.js Euler XYZ (R = Rx Ry Rz) to a Blender rotation matrix."""
    R3 = Matrix.Rotation(x, 3, 'X') @ Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(z, 3, 'Z')
    return M3 @ R3 @ M3.inverted()

def clip_pose(clip, t):
    """{bone: (x, y, z)} and hips offset (three.js axes) at time t of a clip."""
    keys = clip['keys']
    rot, pos = {}, [0.0, 0.0, 0.0]
    for bn in BONE_NAMES:
        e = [0.0, 0.0, 0.0]
        src, flip, shift = bn, 1, 0.0
        if bn not in keys and bn.endswith('.R') and clip['mirror'] is not None and bn[:-2] + '.L' in keys:
            src, flip, shift = bn[:-2] + '.L', -1, clip['mirror']
        ch = keys.get(src, {})
        for i, a in enumerate('xyz'):
            if a in ch: e[i] = sample_keys(ch[a], t + shift) * (flip if a in 'yz' else 1)
        rot[bn] = e
    h = keys.get('Hips', {})
    for i, a in enumerate(('px', 'py', 'pz')):
        if a in h: pos[i] = sample_keys(h[a], t)
    return rot, pos

def bake_clips(arm_ob, B):
    """Turn the game-space keys into Blender pose keyframes on the armature, one action per clip."""
    arm = arm_ob.data
    O = {b.name: b.matrix_local.to_3x3().normalized() for b in arm.bones}
    parent = {bn: p for bn, p, _ in BONES}
    def fk(local):
        A = {}
        for bn, p, _ in BONES:
            A[bn] = (A[p] @ local[bn]) if p else local[bn]
        return A
    Lb = {bn: game_euler_to_blender(*BIND.get(bn, (0, 0, 0))) for bn in BONE_NAMES}
    Ab = fk(Lb)
    Koff = {bn: Ab[bn].inverted() @ O[bn] for bn in BONE_NAMES}
    arm_ob.animation_data_create()
    for pb in arm_ob.pose.bones: pb.rotation_mode = 'QUATERNION'
    fps = 30
    bpy.context.scene.render.fps = fps
    made = []
    for name, clip in CLIPS.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_ob.animation_data.action = act
        nfr = max(2, round(clip['secs'] * fps))
        for fr in range(nfr + 1):
            t = fr / nfr
            rot, pos = clip_pose(clip, t)
            local = {}
            for bn in BONE_NAMES:
                local[bn] = game_euler_to_blender(*rot[bn])     # game angles are absolute (identity = arms hanging down)
            A = fk(local)
            Wb = {bn: A[bn] @ Koff[bn] for bn in BONE_NAMES}
            for bn in BONE_NAMES:
                p = parent[bn]
                if p:
                    rest_local = O[p].inverted() @ O[bn]
                    q = (rest_local.inverted() @ Wb[p].inverted() @ Wb[bn]).to_quaternion()
                else:
                    q = (O[bn].inverted() @ Wb[bn]).to_quaternion()
                pb = arm_ob.pose.bones[bn]
                pb.rotation_quaternion = q
                pb.keyframe_insert('rotation_quaternion', frame=fr + 1)
            d = M3 @ V(*pos)
            pb = arm_ob.pose.bones['Hips']
            pb.location = O['Hips'].inverted() @ d
            pb.keyframe_insert('location', frame=fr + 1)
        tr = arm_ob.animation_data.nla_tracks.new(); tr.name = name
        tr.strips.new(name, 1, act)
        arm_ob.animation_data.action = None
        made.append(name)
    for pb in arm_ob.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    return made

# ------------------------------------------------------------------ the whole build
def finish(B, md, lod, keys, occl=None):
    normals = vertex_normals(md)
    ao = bake_ao(md, normals, occl or [md])
    tint = []
    for i, p in enumerate(md.v):
        a = ao[i]
        r = md.rgn[i]
        warm = 0.0
        if md.part[i] == PART['head'] and r in (RGN['skin'], RGN['beard']):
            u = B.hu(p)
            warm = 0.5 * G2(u.x, 0.5, 0.2) * G((u.z + 0.15) / 0.2) * smooth(-0.4, -0.7, u.y) + 0.5 * G(u.x / 0.12) * G((u.z + 0.2) / 0.12) * smooth(-0.7, -0.95, u.y)
        if md.part[i] == PART['ears']: warm = 0.4
        tint.append((a, a * (1 - 0.07 * warm), a * (1 - 0.1 * warm)))
    return normals, tint

def build_sex(B):
    S = B.sex.upper()
    objs = []
    for lod in (0, 1):
        tgt = LOD_TRIS[lod]
        body = MeshData()
        body.add_mesh(decimate_to(B.raw_body, tgt['body']), PART['body'])
        body.add_mesh(decimate_to(B.raw_hands, tgt['hands']), PART['hands'])
        hp, info = build_head(B.sex, B.J, lod)
        body.add_mesh(decimate_to(hp['head'], tgt['head']), PART['head'])
        for k in ('eyes', 'lidup', 'lidlo', 'ears', 'teeth', 'cavity'): body.add_mesh(hp[k], PART[k])
        B.info = info
        body.w = [B.weights(p, body.part[i]) for i, p in enumerate(body.v)]
        body.zone = [B.zone(p, body.part[i]) for i, p in enumerate(body.v)]
        body.rgn = [B.region(p, body.part[i], info) for i, p in enumerate(body.v)]
        keys = KEYS_LOD0 if lod == 0 else KEYS_LOD1
        offs = [key_offsets(B, p, body.part[i], body.w[i], info, keys) for i, p in enumerate(body.v)]
        body.keys = {k: [o[k] for o in offs] for k in keys}
        normals, tint = finish(B, body, lod, keys)
        # which garments cover each body vertex well inside their edge (bit per garment): the game hides that skin
        nbr = {}
        for f in body.f:
            for a_, b_ in zip(f, f[1:] + f[:1]):
                nbr.setdefault(a_, set()).add(b_); nbr.setdefault(b_, set()).add(a_)
        body.cov = [0] * len(body.v)
        for gi, (gname, spec) in enumerate(garment_specs(B).items()):
            inside = set(i for i in range(len(body.v)) if body.part[i] == PART['body'] and spec['cover'](body.v[i], body.zone[i]))
            for i in inside:
                if all(q in inside for q in nbr.get(i, ())): body.cov[i] |= 1 << GARMENT_BITS.index(gname)
        objs.append(to_object(f'{S}_body{lod}', body, keys, tint))
        print('  body', S, lod, len(body.v), 'verts', len(body.f), 'faces', flush=True)
        for gname, spec in garment_specs(B).items():
            if B.sex == 'm' and gname in ('dress', 'skirt'): continue
            g = build_garment(B, body, normals, gname, spec, lod)
            gn = vertex_normals(g)
            _, gt = finish(B, g, lod, BUILD_KEYS, [g, body])
            objs.append(to_object(f'{S}_{gname}{lod}', g, BUILD_KEYS, gt))
        for style in HAIR_STYLES:
            h = build_hair(B, body, normals, style, lod)
            _, ht = finish(B, h, lod, [], [h, body])
            objs.append(to_object(f'{S}_hair_{style}{lod}', h, [], ht))
        print('  garments and hair', S, lod, flush=True)
    for name, md in build_accessories(B).items():
        n_ = vertex_normals(md)
        objs.append(to_object(f'{S}_acc_{name}', md, [], [(1, 1, 1)] * len(md.v)))
    return objs

def export_clips(path, fps=30):
    """The same clips, sampled for the game: per bone three.js Euler XYZ angles per frame, plus the hips offset."""
    import json
    out = {'fps': fps, 'armA': ARM_A, 'clips': {}}
    for name, clip in CLIPS.items():
        n = max(2, round(clip['secs'] * fps))
        bones = {bn: [] for bn in BONE_NAMES}
        hips = []
        for fr in range(n):
            rot, pos = clip_pose(clip, fr / n)
            for bn in BONE_NAMES: bones[bn] += [round(v, 4) for v in rot[bn]]
            hips += [round(v, 4) for v in pos]
        bones = {k: v for k, v in bones.items() if any(abs(x) > 1e-5 for x in v)}
        out['clips'][name] = {'secs': clip['secs'], 'n': n, 'bones': bones, 'hips': hips}
    with open(path, 'w') as f: json.dump(out, f, separators=(',', ':'))

def export_glb(path):
    kw = dict(filepath=path, export_format='GLB', use_selection=False, export_yup=True, export_apply=False,
              export_skins=True, export_morph=True, export_morph_normal=True, export_attributes=True,
              export_animations=False,
              export_texcoords=False, export_normals=True, export_materials='NONE', export_def_bones=False,
              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError as e:
        print('export option problem:', e)
        for k in ('export_vertex_color', 'export_all_vertex_colors', 'export_def_bones'):
            kw.pop(k, None)
        bpy.ops.export_scene.gltf(**kw)

def build():
    import time
    t0 = time.time()
    reset()
    rigs = []
    for sex in ('m', 'f'):
        B = Body(sex)
        print('sculpted', sex, round(time.time() - t0, 1), flush=True)
        objs = build_sex(B)
        arm_ob = build_armature(B, 'Rig_' + sex.upper())
        for ob in objs:
            if '_acc_' in ob.name:
                ob.parent = arm_ob      # rigid: the game hangs these on a bone
                ob.vertex_groups.clear()
            else:
                attach(ob, arm_ob)
        if sex == 'm':
            print('clips', bake_clips(arm_ob, B), flush=True)
        rigs.append((B, arm_ob))
        print('built', sex, round(time.time() - t0, 1), flush=True)
    export_clips(os.path.join(OUT, 'humans_clips.json'))
    path = os.path.join(OUT, 'humans.glb')
    export_glb(path)
    print('EXPORTED', path, os.path.getsize(path), 'bytes', round(time.time() - t0, 1), 's', flush=True)
    return rigs


if __name__ == '__main__' and ARGV and ARGV[0] == 'proto':
    out = ARGV[1]
    reset()
    import time
    for i, sex in enumerate(('m', 'f')):
        t0 = time.time()
        J, ms, info = build_raw_body(sex)
        me = join_meshes('raw_' + sex, ms)
        n0 = len(me.polygons)
        me2 = decimate(me, 9000 / max(1, n0))
        for p in me2.polygons: p.use_smooth = True
        ob = mesh_object('Body_' + sex, me2)
        ob.location.x = (i - 0.5) * 0.9
        ob.color = (0.85, 0.66, 0.55, 1)
        print('BODY', sex, 'raw faces', n0, 'decimated', len(me2.polygons), 'secs', round(time.time() - t0, 1))
    render_view(os.path.join(out, 'front.png'), (0, -6, 1.0), (0, 0, 0.92), ortho=2.0)
    render_view(os.path.join(out, 'side.png'), (6, 0, 1.0), (0, 0, 0.92), ortho=2.0)
    render_view(os.path.join(out, 'face.png'), (-0.45 + 0.25, -0.75, 1.68), (-0.45, 0, 1.64), lens=85)
    render_view(os.path.join(out, 'face_f.png'), (0.45 + 0.25, -0.72, 1.58), (0.45, 0, 1.54), lens=85)
    hc = V(-0.45, 0, 0) + joints('m')['Hand.L'] + V(0.05, 0, -0.05)
    render_view(os.path.join(out, 'hand.png'), hc + V(0.3, -0.1, 0.3), hc, lens=85)

if __name__ == '__main__' and (not ARGV or ARGV[0] == 'preview'):
    build()

# ------------------------------------------------------------------ preview: dressed, coloured, posed checks
PREVIEW_PAL = {RGN['skin']: (0.78, 0.55, 0.42), RGN['lips']: (0.62, 0.32, 0.3), RGN['eyew']: (0.95, 0.95, 0.93), RGN['iris']: (0.25, 0.4, 0.55),
               RGN['brow']: (0.12, 0.08, 0.05), RGN['beard']: (0.78, 0.55, 0.42), RGN['top']: (0.2, 0.35, 0.65), RGN['trim']: (0.9, 0.9, 0.9),
               RGN['bottom']: (0.15, 0.17, 0.22), RGN['shoes']: (0.3, 0.2, 0.12), RGN['sole']: (0.9, 0.9, 0.88), RGN['hair']: (0.15, 0.09, 0.05),
               RGN['nail']: (0.85, 0.65, 0.6), RGN['mouth']: (0.05, 0.02, 0.02), RGN['scalp']: (0.78, 0.55, 0.42), RGN['hat']: (0.7, 0.1, 0.1),
               RGN['band']: (0.1, 0.1, 0.1), RGN['lens']: (0.05, 0.05, 0.06), RGN['frame']: (0.1, 0.1, 0.1), RGN['badge']: (0.9, 0.75, 0.2)}
def preview_colour(ob, pal=None):
    pal = {**PREVIEW_PAL, **(pal or {})}
    me = ob.data
    rg = [0.0] * len(me.vertices); me.attributes['_RGN'].data.foreach_get('value', rg)
    ao = me.color_attributes.get('AO')
    aov = [1.0] * (len(me.vertices) * 4)
    if ao: ao.data.foreach_get('color', aov)
    ca = me.color_attributes.new('PREV', 'FLOAT_COLOR', 'POINT')
    flat = []
    for i, r in enumerate(rg):
        c = pal.get(int(r + 0.5), (1, 0, 1))
        flat += [c[0] * aov[i * 4], c[1] * aov[i * 4 + 1], c[2] * aov[i * 4 + 2], 1]
    ca.data.foreach_set('color', flat)
    me.color_attributes.active_color = ca
    try: me.color_attributes.render_color_index = list(me.color_attributes).index(ca)
    except Exception: pass

def preview(out):
    sc = bpy.context.scene
    show = {'M': ['body0', 'tshirt0', 'pants0', 'hair_short0'], 'F': ['body0', 'dress0', 'hair_long0']}
    if os.environ.get('HUM_SHOW'):
        m_, f_ = os.environ['HUM_SHOW'].split('|'); show = {'M': m_.split(','), 'F': f_.split(',')}
    for ob in bpy.data.objects:
        if ob.type != 'MESH': continue
        S, rest = ob.name.split('_', 1)
        ob.hide_render = rest not in show.get(S, [])
        if not ob.hide_render:
            preview_colour(ob, {RGN['top']: (0.75, 0.25, 0.3)} if S == 'F' else None)
    for S, dx in (('M', -0.45), ('F', 0.45)):
        bpy.data.objects['Rig_' + S].location.x = dx
    preview_setup()
    sc.display.shading.color_type = 'VERTEX'
    sc.render.resolution_x, sc.render.resolution_y = 1000, 1000
    rig = bpy.data.objects['Rig_M']
    def pose(clip, frame):
        rig.animation_data.action = bpy.data.actions[clip]
        sc.frame_set(frame)
    rig.animation_data_create()
    for tr in rig.animation_data.nla_tracks: tr.mute = True
    pose('idle', 1)
    render_view(os.path.join(out, 'p_front.png'), (0, -6, 1.0), (0, 0, 0.92), ortho=2.1)
    render_view(os.path.join(out, 'p_torso.png'), (-0.45, -6, 1.25), (-0.45, 0, 1.25), ortho=0.9)
    render_view(os.path.join(out, 'p_side.png'), (-6, 0, 1.0), (0, 0, 0.92), ortho=2.1)
    render_view(os.path.join(out, 'p_face_m.png'), (-0.45 + 0.22, -0.7, 1.68), (-0.45, 0, 1.64), lens=85)
    render_view(os.path.join(out, 'p_face_f.png'), (0.45 + 0.2, -0.68, 1.56), (0.45, 0, 1.54), lens=85)
    for clip, fr, nm in (('walk', 8, 'p_walk'), ('run', 6, 'p_run'), ('sit', 1, 'p_sit'), ('talk', 30, 'p_talk')):
        pose(clip, fr)
        render_view(os.path.join(out, nm + '.png'), (-0.45 + 3.2, -3.2, 1.2), (-0.45, 0, 0.85), lens=60)

if __name__ == '__main__' and PREVIEW:
    preview(PREVIEW)
