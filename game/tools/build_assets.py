# Builds every 3D asset for the game in Blender and exports GLB files to ../assets
# Run inside Blender:  exec(open(r"<path>/build_assets.py").read())
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

HERE = globals().get("ASSET_TOOLS_DIR") or os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets")
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- helpers
def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials):
        for d in list(coll):
            coll.remove(d)

def mat(name, color, metallic=0.0, rough=0.5, emit=0.0, alpha=1.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emit > 0:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
    return m

def new_obj(name, bm, mats, parent=None, loc=(0, 0, 0), smooth_angle=None):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    if parent:
        ob.parent = parent
    if smooth_angle is not None:
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=math.radians(smooth_angle))
        except Exception:
            pass
    return ob

def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    if parent:
        e.parent = parent
    return e

def add_box(bm, center, size, mat_index=0, bevel=0.0):
    before = set(bm.verts)
    r = bmesh.ops.create_cube(bm, size=1.0)
    verts = r["verts"]
    bmesh.ops.scale(bm, vec=Vector(size), verts=verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=verts)
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_index
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', profile=0.5)
        verts = [v for v in bm.verts if v not in before]
    return verts

def add_cyl(bm, center, r1, r2, depth, axis='Z', segs=16, mat_index=0):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                                radius1=r1, radius2=r2, depth=depth)
    verts = res["verts"]
    if axis == 'X':
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, 'Y'))
    elif axis == 'Y':
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, 'X'))
    bmesh.ops.translate(bm, vec=Vector(center), verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_index
    return verts

def add_sphere(bm, center, radius, scale=(1, 1, 1), segs=16, rings=10, mat_index=0):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=Vector(scale), verts=verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_index
    return verts

def extrude_profile(bm, pts, half_width_fn, mat_index=0):
    """pts: list of (y, z) profile points. Extruded symmetric along X."""
    left = [bm.verts.new((-half_width_fn(z), y, z)) for y, z in pts]
    right = [bm.verts.new((half_width_fn(z), y, z)) for y, z in pts]
    faces = [bm.faces.new(left[::-1]), bm.faces.new(right)]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new((left[i], left[j], right[j], right[i])))
    for f in faces:
        f.material_index = mat_index
    return faces

def densify(bm, step_x=0.3, step_y=0.25, step_z=0.15, bounds=((-1, 1), (-2.4, 2.4), (0.2, 1.6))):
    """Cut the mesh with many planes so it has enough vertices to dent on impact."""
    for axis, step, (lo, hi) in zip(range(3), (step_x, step_y, step_z), bounds):
        n = Vector((0, 0, 0)); n[axis] = 1
        v = lo + step
        while v < hi:
            co = Vector((0, 0, 0)); co[axis] = v
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=n)
            v += step

def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        for c in o.children_recursive:
            c.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format='GLB',
                              use_selection=True, export_apply=True, export_yup=True)

# Blender -> glTF: forward of every asset is Blender -Y (becomes +Z in three.js)

# ---------------------------------------------------------------- materials
def materials():
    return dict(
        paint=mat("Paint", (0.55, 0.05, 0.05), 0.6, 0.25),
        dark=mat("Trim", (0.02, 0.02, 0.02), 0.2, 0.6),
        chrome=mat("Chrome", (0.9, 0.9, 0.92), 1.0, 0.12),
        glass=mat("Glass", (0.05, 0.07, 0.09), 0.1, 0.05, alpha=0.55),
        head=mat("HeadLight", (1.0, 0.95, 0.8), 0, 0.2, emit=4),
        tail=mat("TailLight", (0.9, 0.02, 0.02), 0, 0.2, emit=3),
        rubber=mat("Rubber", (0.015, 0.015, 0.015), 0, 0.85),
        rim=mat("Rim", (0.65, 0.66, 0.7), 1.0, 0.25),
        pwhite=mat("PoliceWhite", (0.92, 0.92, 0.92), 0.4, 0.3),
        lbred=mat("LightBarRed", (1, 0.02, 0.02), 0, 0.3, emit=6),
        lbblue=mat("LightBarBlue", (0.02, 0.1, 1), 0, 0.3, emit=6),
    )

# ---------------------------------------------------------------- car
# body styles: side profile (front is -Y), cabin profile and widths. Same wheelbase for all.
CAR_STYLES = {
    "sedan": dict(
        top=[(-2.28, 0.38), (-2.33, 0.62), (-2.22, 0.86), (-1.6, 0.93), (-1.0, 0.97),
             (0.0, 0.98), (1.65, 0.99), (2.2, 0.94), (2.32, 0.7), (2.28, 0.38)],
        body_w=(0.92, 0.86), cab=[(-1.05, 0.96), (-0.25, 1.46), (0.95, 1.47), (1.72, 0.99), (1.72, 0.96)],
        cab_w=(0.86, 0.72, 1.1), zmax=1.0, cabz=(0.95, 1.5), head_z=0.72, tail_z=0.78, bump_z=0.42, mirror_z=1.02),
    "sports": dict(
        top=[(-2.3, 0.36), (-2.4, 0.5), (-2.3, 0.64), (-1.6, 0.74), (-0.9, 0.8),
             (0.0, 0.84), (1.5, 0.88), (2.22, 0.86), (2.34, 0.64), (2.3, 0.36)],
        body_w=(0.96, 0.9), cab=[(-0.95, 0.8), (0.05, 1.2), (0.75, 1.22), (1.85, 0.88), (1.85, 0.84)],
        cab_w=(0.84, 0.66, 1.0), zmax=0.9, cabz=(0.8, 1.25), head_z=0.6, tail_z=0.72, bump_z=0.38, mirror_z=0.88,
        spoiler=True),
    "suv": dict(
        top=[(-2.3, 0.42), (-2.37, 0.75), (-2.3, 1.04), (-1.7, 1.12), (-1.0, 1.14),
             (0.0, 1.15), (1.7, 1.16), (2.28, 1.12), (2.36, 0.8), (2.32, 0.42)],
        body_w=(0.97, 0.9), cab=[(-1.0, 1.13), (-0.4, 1.8), (1.95, 1.82), (2.25, 1.15), (2.25, 1.13)],
        cab_w=(0.92, 0.84, 1.45), zmax=1.2, cabz=(1.1, 1.85), head_z=0.9, tail_z=0.98, bump_z=0.48, mirror_z=1.2,
        rails=True),
    "muscle": dict(
        top=[(-2.3, 0.4), (-2.38, 0.66), (-2.26, 0.9), (-1.2, 0.97), (0.0, 0.98),
             (1.6, 0.99), (2.25, 0.96), (2.36, 0.7), (2.3, 0.4)],
        body_w=(0.95, 0.9), cab=[(-0.55, 0.97), (0.1, 1.36), (0.95, 1.38), (1.95, 0.99), (1.95, 0.97)],
        cab_w=(0.86, 0.72, 1.1), zmax=1.0, cabz=(0.95, 1.4), head_z=0.74, tail_z=0.8, bump_z=0.42, mirror_z=1.02,
        scoop=True),
    "super": dict(
        top=[(-2.3, 0.34), (-2.42, 0.46), (-2.25, 0.58), (-1.4, 0.68), (-0.6, 0.74),
             (0.4, 0.8), (1.6, 0.84), (2.3, 0.82), (2.38, 0.6), (2.3, 0.34)],
        body_w=(0.99, 0.94), cab=[(-1.3, 0.74), (-0.3, 1.12), (0.5, 1.14), (1.9, 0.84), (1.9, 0.8)],
        cab_w=(0.82, 0.6, 0.95), zmax=0.86, cabz=(0.74, 1.16), head_z=0.56, tail_z=0.68, bump_z=0.36, mirror_z=0.86,
        spoiler=True),
    "van": dict(
        top=[(-2.3, 0.42), (-2.38, 0.8), (-2.3, 1.1), (-1.9, 1.14), (0.0, 1.15),
             (2.3, 1.16), (2.36, 0.8), (2.32, 0.42)],
        body_w=(0.97, 0.92), cab=[(-2.0, 1.13), (-1.35, 2.0), (2.32, 2.05), (2.36, 1.15), (2.36, 1.13)],
        cab_w=(0.95, 0.93, 1.5), zmax=1.2, cabz=(1.1, 2.1), head_z=0.9, tail_z=1.0, bump_z=0.48, mirror_z=1.3,
        van=True),
    "pickup": dict(
        top=[(-2.3, 0.44), (-2.37, 0.78), (-2.3, 1.08), (-1.7, 1.14), (-1.0, 1.15),
             (0.0, 1.15), (1.7, 1.15), (2.3, 1.12), (2.36, 0.8), (2.32, 0.44)],
        body_w=(0.97, 0.9), cab=[(-1.0, 1.13), (-0.45, 1.85), (0.62, 1.86), (0.8, 1.15), (0.8, 1.13)],
        cab_w=(0.92, 0.84, 1.5), zmax=1.2, cabz=(1.1, 1.9), head_z=0.92, tail_z=0.98, bump_z=0.5, mirror_z=1.25,
        bed=True),
}
CAR_STYLES["taxi"] = dict(CAR_STYLES["sedan"], taxi=True)

def build_car(police=False, style="sedan"):
    S = CAR_STYLES[style]
    reset()
    M = materials()
    root = empty("Car")
    # --- body (profile in y/z, front is -Y)
    bm = bmesh.new()
    pts = list(S["top"])
    # bottom with wheel arches, rear -> front
    pts += [(1.82, 0.30)]
    for i in range(9):
        t = math.pi * i / 8
        pts.append((1.38 + 0.44 * math.cos(t), 0.36 + 0.44 * math.sin(t)))
    pts += [(0.94, 0.30), (-0.94, 0.30)]
    for i in range(9):
        t = math.pi * i / 8
        pts.append((-1.38 + 0.44 * math.cos(t), 0.36 + 0.44 * math.sin(t)))
    pts += [(-1.82, 0.30)]
    # profile must be CCW-free of duplicates; arches traverse from rear side to front side
    def body_w(z):
        return S["body_w"][0] if z > 0.45 else S["body_w"][1]
    extrude_profile(bm, pts, body_w, 0)
    if S.get("bed"):   # pickup bed walls and tailgate
        for sx in (-1, 1):
            add_box(bm, (sx * 0.9, 1.58, 1.33), (0.1, 1.45, 0.38), 0, 0.02)
        add_box(bm, (0, 2.27, 1.33), (1.9, 0.1, 0.38), 0, 0.02)
    if S.get("scoop"):
        add_box(bm, (0, -1.3, 1.02), (0.55, 0.9, 0.12), 0, 0.04)
    densify(bm, bounds=((-1.0, 1.0), (-2.45, 2.45), (0.25, S["zmax"])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        if f.normal.z < -0.6:
            f.material_index = 1
        elif police and c.z < S["zmax"] - 0.06 and abs(c.y) < 1.25 and abs(f.normal.x) > 0.5:
            f.material_index = 2  # white doors
    body = new_obj("Body", bm, [M["paint"], M["dark"], M["pwhite"]], root, smooth_angle=40)

    # --- cabin (glass sides, painted roof)
    bm = bmesh.new()
    cab = S["cab"]
    lo_w, hi_w, split = S["cab_w"]
    def cab_w(z):
        return lo_w if z < split else hi_w
    extrude_profile(bm, cab, cab_w, 0)
    densify(bm, bounds=((-0.95, 0.95), (-1.1, 2.3), S["cabz"]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.z > 0.85 else 0
        if S.get("van") and abs(f.normal.x) > 0.6 and c.y > -0.7:   # cargo van: solid sides
            f.material_index = 1
    cabin = new_obj("Cabin", bm, [M["glass"], M["paint"]], root, smooth_angle=30)
    if S.get("taxi"):
        bm = bmesh.new()
        add_box(bm, (0, 0.45, 1.6), (0.7, 0.22, 0.22), 0, 0.03)
        new_obj("TaxiSign", bm, [mat("TaxiSign", (1.0, 0.85, 0.3), 0, 0.3, emit=3)], root)

    # --- trim: bumpers, grille, lights, mirrors
    bm = bmesh.new()
    bz, hz, tz, mz = S["bump_z"], S["head_z"], S["tail_z"], S["mirror_z"]
    add_box(bm, (0, -2.36, bz), (1.9, 0.14, 0.22), 0, 0.03)
    add_box(bm, (0, 2.36, bz), (1.9, 0.14, 0.22), 0, 0.03)
    add_box(bm, (0, -2.34, hz - 0.06), (0.9, 0.06, 0.16), 0, 0.01)
    add_box(bm, (-1.0, -0.95, mz), (0.12, 0.08, 0.1), 0)
    add_box(bm, (1.0, -0.95, mz), (0.12, 0.08, 0.1), 0)
    add_box(bm, (0, 0, 0.25), (1.6, 4.0, 0.08), 0)  # underbody
    if S.get("spoiler"):
        add_box(bm, (0, 2.12, 1.08), (1.78, 0.32, 0.05), 0, 0.01)
        add_box(bm, (-0.62, 2.12, 0.96), (0.06, 0.16, 0.22), 0)
        add_box(bm, (0.62, 2.12, 0.96), (0.06, 0.16, 0.22), 0)
    if S.get("rails"):
        add_box(bm, (-0.72, 0.75, 1.86), (0.05, 2.4, 0.06), 0)
        add_box(bm, (0.72, 0.75, 1.86), (0.05, 2.4, 0.06), 0)
        add_box(bm, (0, -2.42, bz + 0.12), (1.3, 0.1, 0.5), 0, 0.02)  # bull bar
    trim = new_obj("Trim", bm, [M["dark"]], root)

    bm = bmesh.new()
    add_box(bm, (-0.66, -2.33, hz), (0.38, 0.06, 0.12), 0, 0.02)
    add_box(bm, (0.66, -2.33, hz), (0.38, 0.06, 0.12), 0, 0.02)
    new_obj("HeadLights", bm, [M["head"]], root)
    bm = bmesh.new()
    add_box(bm, (-0.7, 2.34, tz), (0.36, 0.05, 0.12), 0, 0.02)
    add_box(bm, (0.7, 2.34, tz), (0.36, 0.05, 0.12), 0, 0.02)
    new_obj("TailLights", bm, [M["tail"]], root)

    if police:
        bm = bmesh.new()
        add_box(bm, (0, 0.3, 1.5), (1.3, 0.3, 0.06), 0)
        new_obj("LightBarBase", bm, [M["dark"]], root)
        bm = bmesh.new()
        add_box(bm, (-0.33, 0.3, 1.58), (0.6, 0.26, 0.12), 0, 0.02)
        new_obj("LightBarRed", bm, [M["lbred"]], root)
        bm = bmesh.new()
        add_box(bm, (0.33, 0.3, 1.58), (0.6, 0.26, 0.12), 0, 0.02)
        new_obj("LightBarBlue", bm, [M["lbblue"]], root)
        bm = bmesh.new()
        add_box(bm, (0, -2.45, 0.55), (1.2, 0.08, 0.4), 0)
        add_box(bm, (-0.45, -2.38, 0.55), (0.08, 0.2, 0.4), 0)
        add_box(bm, (0.45, -2.38, 0.55), (0.08, 0.2, 0.4), 0)
        new_obj("PushBar", bm, [M["dark"]], root)
    export("police" if police else ("car" if style == "sedan" else style), [root])

def build_wheel():
    reset()
    M = materials()
    root = empty("Wheel")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0), 0.37, 0.37, 0.26, 'X', 28, 0)
    add_cyl(bm, (0, 0, 0), 0.30, 0.30, 0.27, 'X', 28, 1)
    for k in range(5):  # spokes
        a = k * 2 * math.pi / 5
        v = add_box(bm, (0.14, 0, 0), (0.02, 0.05, 0.42), 1)
        bmesh.ops.rotate(bm, verts=v, cent=(0.14, 0, 0), matrix=Matrix.Rotation(a, 3, 'X'))
    add_cyl(bm, (0.14, 0, 0), 0.07, 0.07, 0.03, 'X', 12, 1)
    new_obj("Tire", bm, [M["rubber"], M["rim"]], root, smooth_angle=50)
    export("wheel", [root])

# ---------------------------------------------------------------- character
def build_character():
    reset()
    skin = mat("Skin", (0.72, 0.5, 0.38), 0, 0.55)
    shirt = mat("Shirt", (0.2, 0.3, 0.6), 0, 0.8)
    pants = mat("Pants", (0.12, 0.12, 0.16), 0, 0.85)
    shoes = mat("Shoes", (0.05, 0.04, 0.04), 0, 0.5)
    hair = mat("Hair", (0.06, 0.04, 0.03), 0, 0.7)
    eyes = mat("Eyes", (0.02, 0.02, 0.02), 0, 0.1)
    root = empty("Character")

    bm = bmesh.new()
    add_box(bm, (0, 0, 0.0), (0.36, 0.22, 0.16), 0, 0.05)
    new_obj("Pelvis", bm, [pants], root, (0, 0, 0.98), 40)

    bm = bmesh.new()  # torso origin at waist
    v = add_box(bm, (0, 0, 0.26), (0.42, 0.24, 0.52), 0, 0.07)
    for vv in v:  # taper waist
        if vv.co.z < 0.15:
            vv.co.x *= 0.85
    add_cyl(bm, (0, 0, 0.56), 0.055, 0.05, 0.1, 'Z', 12, 1)
    new_obj("Torso", bm, [shirt, skin], root, (0, 0, 1.03), 40)

    bm = bmesh.new()  # head origin at neck base
    add_sphere(bm, (0, 0, 0.16), 0.115, (0.9, 1.0, 1.12), 20, 14, 0)
    add_sphere(bm, (0, 0.015, 0.205), 0.12, (0.95, 1.02, 0.85), 20, 14, 1)  # hair cap
    add_sphere(bm, (-0.04, -0.1, 0.17), 0.016, (1, 1, 1), 8, 6, 2)
    add_sphere(bm, (0.04, -0.1, 0.17), 0.016, (1, 1, 1), 8, 6, 2)
    add_sphere(bm, (0, -0.11, 0.13), 0.02, (0.8, 1, 1.2), 8, 6, 0)  # nose
    new_obj("Head", bm, [skin, hair, eyes], root, (0, 0, 1.6), 50)

    for side, sx in (("L", 1), ("R", -1)):
        bm = bmesh.new()  # arm origin at shoulder
        add_sphere(bm, (0, 0, 0), 0.07, (1, 1, 1), 12, 8, 0)
        add_cyl(bm, (0, 0, -0.16), 0.062, 0.052, 0.3, 'Z', 12, 0)
        add_cyl(bm, (0, 0, -0.44), 0.048, 0.04, 0.28, 'Z', 12, 1)
        add_sphere(bm, (0, -0.01, -0.62), 0.05, (0.8, 1, 1.3), 10, 8, 1)
        new_obj("Arm" + side, bm, [shirt, skin], root, (sx * 0.27, 0, 1.5), 50)

        bm = bmesh.new()  # leg origin at hip
        add_cyl(bm, (0, 0, -0.22), 0.09, 0.07, 0.46, 'Z', 12, 0)
        add_cyl(bm, (0, 0, -0.66), 0.065, 0.05, 0.44, 'Z', 12, 0)
        add_box(bm, (0, -0.05, -0.9), (0.11, 0.26, 0.09), 1, 0.03)
        new_obj("Leg" + side, bm, [pants, shoes], root, (sx * 0.1, 0, 0.95), 50)
    export("character", [root])

# ---------------------------------------------------------------- weapons
def build_weapons():
    reset()
    metal = mat("GunMetal", (0.05, 0.05, 0.055), 0.9, 0.35)
    grip = mat("Grip", (0.08, 0.06, 0.05), 0, 0.7)
    root = empty("Pistol")
    bm = bmesh.new()
    add_box(bm, (0, -0.07, 0.04), (0.035, 0.2, 0.045), 0, 0.006)
    add_cyl(bm, (0, -0.175, 0.045), 0.009, 0.009, 0.02, 'Y', 10, 0)
    v = add_box(bm, (0, 0.0, -0.03), (0.03, 0.045, 0.11), 1, 0.006)
    bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0.0), matrix=Matrix.Rotation(math.radians(-15), 3, 'X'))
    new_obj("PistolMesh", bm, [metal, grip], root, smooth_angle=40)
    export("pistol", [root])

    reset()
    metal = mat("GunMetal", (0.05, 0.05, 0.055), 0.9, 0.35)
    grip = mat("Grip", (0.08, 0.06, 0.05), 0, 0.7)
    root = empty("Rifle")
    bm = bmesh.new()
    add_box(bm, (0, -0.1, 0.04), (0.05, 0.42, 0.08), 0, 0.008)
    add_cyl(bm, (0, -0.48, 0.05), 0.013, 0.013, 0.36, 'Y', 10, 0)
    add_box(bm, (0, -0.42, 0.03), (0.045, 0.2, 0.05), 1, 0.01)
    add_box(bm, (0, 0.24, 0.02), (0.045, 0.28, 0.1), 1, 0.01)
    add_box(bm, (0, -0.12, -0.06), (0.035, 0.05, 0.14), 0, 0.005)  # magazine
    v = add_box(bm, (0, 0.04, -0.05), (0.035, 0.045, 0.12), 1, 0.006)
    bmesh.ops.rotate(bm, verts=v, cent=(0, 0.04, 0.0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    add_box(bm, (0, -0.1, 0.1), (0.025, 0.12, 0.03), 0)
    new_obj("RifleMesh", bm, [metal, grip], root, smooth_angle=40)
    export("rifle", [root])

# ---------------------------------------------------------------- shop props
def build_props():
    # counter with register
    reset()
    wood = mat("Wood", (0.35, 0.2, 0.1), 0, 0.6)
    top = mat("CounterTop", (0.8, 0.8, 0.78), 0.1, 0.25)
    dark = mat("Trim", (0.02, 0.02, 0.02), 0.2, 0.6)
    screen = mat("Screen", (0.1, 0.6, 0.3), 0, 0.2, emit=2)
    root = empty("Counter")
    bm = bmesh.new()
    add_box(bm, (0, 0, 0.5), (3.0, 0.7, 1.0), 0, 0.02)
    add_box(bm, (0, 0, 1.02), (3.1, 0.8, 0.05), 1, 0.01)
    add_box(bm, (0.6, 0.05, 1.12), (0.4, 0.35, 0.16), 2, 0.02)
    add_box(bm, (0.6, -0.05, 1.32), (0.3, 0.04, 0.2), 2)
    add_box(bm, (0.6, -0.075, 1.32), (0.26, 0.01, 0.16), 3)
    new_obj("CounterMesh", bm, [wood, top, dark, screen], root)
    export("counter", [root])

    # shelf full of products
    reset()
    metal = mat("ShelfMetal", (0.7, 0.72, 0.75), 0.8, 0.35)
    cols = [mat("Prod%d" % i, c, 0, 0.45) for i, c in enumerate([
        (0.85, 0.1, 0.1), (0.1, 0.45, 0.85), (0.95, 0.75, 0.1), (0.15, 0.65, 0.2),
        (0.9, 0.45, 0.1), (0.6, 0.15, 0.7), (0.95, 0.95, 0.9)])]
    root = empty("Shelf")
    bm = bmesh.new()
    add_box(bm, (0, 0, 0.9), (2.4, 0.06, 1.8), 0)
    for lvl in range(5):
        add_box(bm, (0, -0.25, 0.08 + lvl * 0.42), (2.4, 0.5, 0.03), 0)
    add_box(bm, (-1.2, -0.25, 0.9), (0.04, 0.5, 1.8), 0)
    add_box(bm, (1.2, -0.25, 0.9), (0.04, 0.5, 1.8), 0)
    import random
    random.seed(4)
    for lvl in range(4):
        x = -1.1
        while x < 1.05:
            w = random.uniform(0.08, 0.18)
            h = random.uniform(0.12, 0.3)
            add_box(bm, (x + w / 2, -0.22, 0.1 + lvl * 0.42 + h / 2), (w * 0.92, random.uniform(0.15, 0.35), h),
                    1 + random.randrange(len(cols)))
            x += w
    new_obj("ShelfMesh", bm, [metal] + cols, root)
    export("shelf", [root])

    # drinks fridge
    reset()
    body = mat("FridgeBody", (0.85, 0.85, 0.87), 0.3, 0.3)
    glow = mat("FridgeGlow", (0.75, 0.9, 1.0), 0, 0.2, emit=1.5)
    glass = mat("Glass", (0.05, 0.07, 0.09), 0.1, 0.05, alpha=0.35)
    can_cols = [mat("Can%d" % i, c, 0.7, 0.3) for i, c in enumerate([(0.8, 0.05, 0.05), (0.1, 0.2, 0.8), (0.1, 0.6, 0.2)])]
    root = empty("Fridge")
    bm = bmesh.new()
    add_box(bm, (0, 0, 1.0), (1.5, 0.75, 2.0), 0)
    add_box(bm, (0, -0.33, 1.05), (1.35, 0.1, 1.75), 1)
    for lvl in range(4):
        for k in range(9):
            add_cyl(bm, (-0.6 + k * 0.15, -0.3, 0.35 + lvl * 0.42), 0.035, 0.035, 0.13, 'Z', 10, 3 + (k + lvl) % 3)
    add_box(bm, (0, -0.39, 1.05), (1.4, 0.02, 1.8), 2)
    new_obj("FridgeMesh", bm, [body, glow, glass] + can_cols, root)
    export("fridge", [root])

    # gun wall display
    reset()
    board = mat("Pegboard", (0.25, 0.22, 0.2), 0, 0.8)
    metal = mat("GunMetal", (0.05, 0.05, 0.055), 0.9, 0.35)
    wood = mat("Wood", (0.35, 0.2, 0.1), 0, 0.6)
    root = empty("GunRack")
    bm = bmesh.new()
    add_box(bm, (0, 0, 1.4), (3.0, 0.06, 2.0), 0)
    for row in range(3):
        for k in range(4):
            x = -1.05 + k * 0.7
            z = 2.0 - row * 0.55
            add_box(bm, (x, -0.06, z), (0.6, 0.04, 0.07), 1)
            add_box(bm, (x + 0.2, -0.06, z - 0.03), (0.22, 0.04, 0.09), 2)
            add_box(bm, (x - 0.08, -0.06, z - 0.08), (0.05, 0.04, 0.12), 2)
    new_obj("GunRackMesh", bm, [board, metal, wood], root)
    export("gunrack", [root])

# ---------------------------------------------------------------- street props
def build_street():
    reset()
    pole = mat("PoleMetal", (0.18, 0.19, 0.2), 0.8, 0.4)
    lamp = mat("LampGlow", (1.0, 0.85, 0.6), 0, 0.3, emit=8)
    root = empty("StreetLamp")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0.3), 0.14, 0.14, 0.6, 'Z', 12, 0)
    add_cyl(bm, (0, 0, 3.5), 0.08, 0.06, 6.4, 'Z', 12, 0)
    add_box(bm, (0, -0.75, 6.6), (0.08, 1.6, 0.08), 0)
    add_box(bm, (0, -1.45, 6.5), (0.32, 0.6, 0.12), 0, 0.03)
    new_obj("LampPole", bm, [pole], root)
    bm = bmesh.new()
    add_box(bm, (0, -1.45, 6.43), (0.26, 0.5, 0.03), 0)
    new_obj("LampHead", bm, [lamp], root)
    export("streetlamp", [root])

    reset()
    bark = mat("Bark", (0.22, 0.14, 0.08), 0, 0.9)
    leaf = mat("Leaves", (0.13, 0.3, 0.08), 0, 0.8)
    root = empty("Tree")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 1.4), 0.2, 0.12, 2.8, 'Z', 10, 0)
    new_obj("Trunk", bm, [bark], root, smooth_angle=60)
    bm = bmesh.new()
    import random
    random.seed(7)
    for i in range(7):
        c = (random.uniform(-0.9, 0.9), random.uniform(-0.9, 0.9), random.uniform(3.0, 4.6))
        r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=random.uniform(0.9, 1.4))
        for v in r["verts"]:
            v.co += Vector(c) + Vector((random.uniform(-.1, .1), random.uniform(-.1, .1), random.uniform(-.1, .1)))
    new_obj("Canopy", bm, [leaf], root, smooth_angle=80)
    export("tree", [root])

    reset()
    pole = mat("PoleMetal", (0.18, 0.19, 0.2), 0.8, 0.4)
    housing = mat("Housing", (0.08, 0.08, 0.06), 0.3, 0.5)
    red = mat("TL_Red", (1, 0.05, 0.02), 0, 0.3, emit=5)
    amb = mat("TL_Amber", (0.3, 0.2, 0.02), 0, 0.3)
    grn = mat("TL_Green", (0.02, 0.3, 0.05), 0, 0.3)
    root = empty("TrafficLight")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 2.6), 0.08, 0.08, 5.2, 'Z', 12, 0)
    add_box(bm, (0, -1.6, 5.1), (0.08, 3.2, 0.08), 0)
    add_box(bm, (0, -3.0, 4.7), (0.4, 0.3, 1.1), 1, 0.03)
    add_sphere(bm, (0, -3.16, 5.05), 0.11, (1, 0.4, 1), 12, 8, 2)
    add_sphere(bm, (0, -3.16, 4.7), 0.11, (1, 0.4, 1), 12, 8, 3)
    add_sphere(bm, (0, -3.16, 4.35), 0.11, (1, 0.4, 1), 12, 8, 4)
    new_obj("TrafficLightMesh", bm, [pole, housing, red, amb, grn], root)
    export("trafficlight", [root])

    reset()
    wood = mat("Wood", (0.35, 0.2, 0.1), 0, 0.6)
    iron = mat("PoleMetal", (0.18, 0.19, 0.2), 0.8, 0.4)
    root = empty("Bench")
    bm = bmesh.new()
    for k in range(3):
        add_box(bm, (0, -0.2 + k * 0.14, 0.45), (1.8, 0.11, 0.04), 0, 0.01)
    for k in range(2):
        add_box(bm, (0, 0.17, 0.62 + k * 0.14), (1.8, 0.04, 0.1), 0, 0.01)
    for x in (-0.8, 0.8):
        add_box(bm, (x, 0, 0.22), (0.06, 0.45, 0.44), 1)
        add_box(bm, (x, 0.18, 0.6), (0.06, 0.05, 0.4), 1)
    new_obj("BenchMesh", bm, [wood, iron], root)
    export("bench", [root])

    reset()
    red = mat("HydrantRed", (0.7, 0.05, 0.03), 0.4, 0.4)
    root = empty("Hydrant")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0.35), 0.13, 0.12, 0.7, 'Z', 14, 0)
    add_sphere(bm, (0, 0, 0.7), 0.13, (1, 1, 0.8), 14, 8, 0)
    add_cyl(bm, (0, 0, 0.5), 0.05, 0.05, 0.42, 'X', 10, 0)
    add_cyl(bm, (0, -0.1, 0.45), 0.06, 0.06, 0.15, 'Y', 10, 0)
    new_obj("HydrantMesh", bm, [red], root, smooth_angle=50)
    export("hydrant", [root])

    # bridge tower (one tower, the game places two)
    reset()
    conc = mat("Concrete", (0.55, 0.54, 0.52), 0, 0.9)
    steel = mat("BridgeSteel", (0.55, 0.1, 0.06), 0.7, 0.45)
    root = empty("BridgeTower")
    bm = bmesh.new()
    for x in (-9.5, 9.5):
        add_box(bm, (x, 0, -4), (2.6, 3.2, 12), 0)
        v = add_box(bm, (x, 0, 20), (1.6, 2.2, 36), 1, 0.08)
        for vv in v:
            if vv.co.z > 30:
                vv.co.x -= math.copysign(1.2, x)
    for z in (12, 26, 36):
        add_box(bm, (0, 0, z), (18, 1.6, 1.6), 1, 0.05)
    new_obj("TowerMesh", bm, [conc, steel], root)
    export("bridgetower", [root])

    # awning for storefronts
    reset()
    canvas = mat("Awning", (0.7, 0.1, 0.1), 0, 0.8)
    canvas2 = mat("AwningStripe", (0.92, 0.9, 0.85), 0, 0.8)
    frame = mat("PoleMetal", (0.18, 0.19, 0.2), 0.8, 0.4)
    root = empty("Awning")
    bm = bmesh.new()
    n = 10
    for i in range(n):
        x = -3 + (i + 0.5) * 6 / n
        v = add_box(bm, (x, -0.8, 0.0), (6 / n, 1.7, 0.03), i % 2)
        bmesh.ops.rotate(bm, verts=v, cent=(x, 0, 0.35), matrix=Matrix.Rotation(math.radians(-22), 3, 'X'))
    add_box(bm, (0, -1.6, -0.3), (6, 0.03, 0.3), 0)
    new_obj("AwningMesh", bm, [canvas, canvas2, frame], root)
    export("awning", [root])

# ---------------------------------------------------------------- aircraft
def build_plane():
    """Light single-prop plane. Forward is -Y; the 'Prop' node spins around Y."""
    reset()
    M = materials()
    paint = mat("Paint", (0.9, 0.9, 0.88), 0.3, 0.3)
    stripe = mat("Stripe", (0.7, 0.1, 0.05), 0.3, 0.35)
    navr = mat("NavRed", (1, 0.05, 0.05), 0, 0.3, emit=5)
    navg = mat("NavGreen", (0.05, 1, 0.2), 0, 0.3, emit=5)
    root = empty("Plane")
    bm = bmesh.new()
    pts = [(-4.3, 1.0), (-4.1, 1.35), (-3.2, 1.55), (-1.6, 1.62), (1.0, 1.58), (3.0, 1.5), (4.6, 1.6),
           (4.6, 1.38), (3.0, 1.12), (1.0, 0.78), (-1.6, 0.66), (-3.2, 0.7), (-4.1, 0.82)]
    extrude_profile(bm, pts, lambda z: 0.62, 0)
    densify(bm, step_x=0.4, step_y=0.5, step_z=0.3, bounds=((-0.7, 0.7), (-4.4, 4.7), (0.6, 1.7)))
    for v in bm.verts:  # taper the tail and the nose
        if v.co.y > 0.5:
            t = min(1, (v.co.y - 0.5) / 4.1)
            v.co.x *= 1 - 0.68 * t
            v.co.z = 1.42 + (v.co.z - 1.42) * (1 - 0.6 * t)
        elif v.co.y < -3.0:
            t = (-3.0 - v.co.y) / 1.3
            v.co.x *= 1 - 0.3 * t
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.z - 1.12) < 0.09 and abs(f.normal.x) > 0.6:
            f.material_index = 1
    new_obj("Fuselage", bm, [paint, stripe], root, smooth_angle=40)
    bm = bmesh.new()
    add_box(bm, (0, -0.9, 0.78), (11.6, 1.7, 0.14), 0, 0.04)        # wing
    add_box(bm, (0, 4.25, 1.45), (3.8, 0.9, 0.08), 0, 0.02)         # tailplane
    add_box(bm, (0, 4.3, 2.12), (0.1, 1.0, 1.35), 0, 0.02)          # fin
    add_box(bm, (5.6, -0.9, 0.79), (0.4, 1.72, 0.16), 1, 0.02)      # wing tips (stripe)
    add_box(bm, (-5.6, -0.9, 0.79), (0.4, 1.72, 0.16), 1, 0.02)
    add_box(bm, (0, 4.4, 2.6), (0.12, 0.7, 0.35), 1)
    new_obj("Wings", bm, [paint, stripe], root)
    bm = bmesh.new()
    add_box(bm, (0, -1.55, 1.82), (1.08, 1.9, 0.48), 0, 0.14)
    new_obj("Canopy", bm, [M["glass"]], root)
    bm = bmesh.new()
    for x in (-1.35, 1.35):
        add_box(bm, (x, -0.6, 0.45), (0.08, 0.1, 0.62), 0)
        add_cyl(bm, (x, -0.6, 0.3), 0.3, 0.3, 0.16, 'X', 14, 1)
    add_box(bm, (0, -3.4, 0.45), (0.08, 0.08, 0.55), 0)
    add_cyl(bm, (0, -3.4, 0.26), 0.26, 0.26, 0.14, 'X', 14, 1)
    add_cyl(bm, (0, -4.25, 1.1), 0.34, 0.12, 0.35, 'Y', 14, 0)    # spinner base
    new_obj("Gear", bm, [M["dark"], M["rubber"]], root)
    bm = bmesh.new(); add_box(bm, (-5.85, -0.9, 0.8), (0.1, 0.2, 0.1), 0); new_obj("NavL", bm, [navr], root)
    bm = bmesh.new(); add_box(bm, (5.85, -0.9, 0.8), (0.1, 0.2, 0.1), 0); new_obj("NavR", bm, [navg], root)
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0), 0.14, 0.02, 0.3, 'Y', 12, 0)
    add_box(bm, (0, -0.05, 0), (0.18, 0.05, 2.3), 1, 0.02)
    new_obj("Prop", bm, [M["chrome"], M["dark"]], root, loc=(0, -4.45, 1.1))
    export("plane", [root])

def build_heli():
    """Light helicopter. Forward is -Y; 'Rotor' spins around Z, 'TailRotor' around X."""
    reset()
    M = materials()
    paint = mat("Paint", (0.9, 0.9, 0.88), 0.35, 0.3)
    stripe = mat("Stripe", (0.08, 0.08, 0.1), 0.3, 0.4)
    root = empty("Heli")
    bm = bmesh.new()
    add_sphere(bm, (0, 0.1, 1.55), 1.0, (1.0, 1.85, 0.95), 20, 12, 0)
    add_box(bm, (0, 0.6, 2.45), (0.85, 1.7, 0.5), 0, 0.12)                 # engine cowling
    add_cyl(bm, (0, 3.7, 1.95), 0.11, 0.36, 4.6, 'Y', 12, 0)               # tail boom
    add_box(bm, (0, 5.95, 2.4), (0.08, 0.8, 1.15), 1, 0.02)                # fin
    add_box(bm, (0, 5.3, 1.95), (1.5, 0.4, 0.06), 0, 0.01)                 # stabiliser
    densify(bm, step_x=0.4, step_y=0.45, step_z=0.3, bounds=((-1.1, 1.1), (-1.9, 2.0), (0.7, 2.6)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.z - 1.25) < 0.12 and c.y > -0.8 and c.y < 1.6:
            f.material_index = 1
    new_obj("Body", bm, [paint, stripe], root, smooth_angle=45)
    bm = bmesh.new()
    add_sphere(bm, (0, -0.95, 1.78), 0.86, (0.98, 1.0, 0.8), 18, 10, 0)
    new_obj("Bubble", bm, [M["glass"]], root)
    bm = bmesh.new()
    for x in (-0.95, 0.95):
        add_cyl(bm, (x, -0.1, 0.1), 0.07, 0.07, 3.4, 'Y', 8, 0)
        for y in (-0.9, 0.7):
            add_box(bm, (x * 0.85, y, 0.5), (0.06, 0.08, 0.8), 0)
    add_cyl(bm, (0, 0.1, 2.85), 0.08, 0.08, 0.5, 'Z', 10, 0)
    new_obj("Skids", bm, [M["dark"]], root)
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0), 0.2, 0.2, 0.14, 'Z', 12, 0)
    add_box(bm, (0, 0, 0.02), (9.4, 0.3, 0.04), 1)
    add_box(bm, (0, 0, 0.02), (0.3, 9.4, 0.04), 1)
    new_obj("Rotor", bm, [M["chrome"], M["dark"]], root, loc=(0, 0.1, 3.12))
    bm = bmesh.new()
    add_box(bm, (0, 0, 0), (0.04, 1.5, 0.16), 0)
    add_box(bm, (0, 0, 0), (0.04, 0.16, 1.5), 0)
    new_obj("TailRotor", bm, [M["dark"]], root, loc=(0.18, 6.05, 2.2))
    export("heli", [root])

def preview():
    """Lay out the car and police car for a quick preview render."""
    for name in ("car", "police", "character"):
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, name + ".glb"))

# ---------------------------------------------------------------- more weapons
def build_more_weapons():
    def gun(name, parts):
        reset()
        metal = mat("GunMetal", (0.05, 0.05, 0.055), 0.9, 0.35)
        grip = mat("Grip", (0.08, 0.06, 0.05), 0, 0.7)
        wood = mat("GunWood", (0.32, 0.17, 0.08), 0, 0.55)
        steel = mat("Blade", (0.75, 0.76, 0.78), 1.0, 0.18)
        root = empty(name.capitalize())
        bm = bmesh.new()
        parts(bm)
        new_obj(name.capitalize() + "Mesh", bm, [metal, grip, wood, steel], root, smooth_angle=40)
        export(name, [root])
    def smg(bm):   # compact, forward is -Y, grip at the origin like the pistol
        add_box(bm, (0, -0.1, 0.045), (0.045, 0.3, 0.07), 0, 0.007)
        add_cyl(bm, (0, -0.29, 0.05), 0.011, 0.011, 0.1, 'Y', 10, 0)
        add_box(bm, (0, -0.05, -0.07), (0.03, 0.04, 0.17), 0, 0.004)    # long magazine
        v = add_box(bm, (0, 0.04, -0.03), (0.03, 0.04, 0.1), 1, 0.006)
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0.04, 0.0), matrix=Matrix.Rotation(math.radians(-15), 3, 'X'))
        add_box(bm, (0, 0.15, 0.04), (0.02, 0.14, 0.03), 0)            # folded stock
    def shotgun(bm):
        add_cyl(bm, (0, -0.4, 0.06), 0.017, 0.017, 0.56, 'Y', 12, 0)
        add_cyl(bm, (0, -0.36, 0.03), 0.014, 0.014, 0.46, 'Y', 12, 0)
        add_box(bm, (0, -0.32, 0.035), (0.05, 0.16, 0.05), 2, 0.012)     # pump
        add_box(bm, (0, -0.05, 0.05), (0.05, 0.22, 0.07), 0, 0.008)
        v = add_box(bm, (0, 0.24, 0.0), (0.045, 0.36, 0.11), 2, 0.015)  # stock
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0.08, 0.03), matrix=Matrix.Rotation(math.radians(8), 3, 'X'))
    def sniper(bm):
        add_cyl(bm, (0, -0.6, 0.06), 0.012, 0.015, 0.7, 'Y', 12, 0)
        add_box(bm, (0, -0.1, 0.045), (0.05, 0.42, 0.07), 0, 0.008)
        add_cyl(bm, (0, -0.1, 0.13), 0.022, 0.022, 0.32, 'Y', 14, 0)    # scope
        add_cyl(bm, (0, -0.27, 0.13), 0.028, 0.022, 0.05, 'Y', 14, 0)
        add_box(bm, (0, 0.27, 0.02), (0.045, 0.32, 0.1), 2, 0.012)
        add_box(bm, (0, -0.08, -0.05), (0.03, 0.05, 0.08), 0)
        v = add_box(bm, (0, 0.04, -0.05), (0.035, 0.045, 0.12), 1, 0.006)
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0.04, 0.0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    def knife(bm):
        v = add_box(bm, (0, -0.13, 0.0), (0.006, 0.2, 0.035), 3)
        for vv in v:
            if vv.co.y < -0.2:
                vv.co.z *= 0.2
        add_box(bm, (0, 0.03, 0.0), (0.022, 0.11, 0.03), 1, 0.008)
        add_box(bm, (0, -0.025, 0.0), (0.02, 0.012, 0.06), 0)
    def bat(bm):
        add_cyl(bm, (0, -0.32, 0.0), 0.016, 0.034, 0.62, 'Y', 14, 2)
        add_cyl(bm, (0, -0.66, 0.0), 0.034, 0.03, 0.06, 'Y', 14, 2)
        add_cyl(bm, (0, 0.02, 0.0), 0.022, 0.022, 0.03, 'Y', 12, 1)
    def grenade(bm):
        add_sphere(bm, (0, 0, 0), 0.04, (1, 1, 1.25), 12, 8, 0)
        add_cyl(bm, (0, 0, 0.055), 0.014, 0.014, 0.025, 'Z', 8, 1)
        add_box(bm, (0.018, 0, 0.04), (0.008, 0.012, 0.06), 3)
    for n, f in (("smg", smg), ("shotgun", shotgun), ("sniper", sniper), ("knife", knife), ("bat", bat), ("grenade", grenade)):
        gun(n, f)

# ---------------------------------------------------------------- wildlife
def build_animals():
    # alligator: Body + Tail (pivot at hips) + Head (pivot at neck) + 4 legs. Forward -Y.
    reset()
    hide = mat("GatorHide", (0.12, 0.16, 0.08), 0, 0.85)
    belly = mat("GatorBelly", (0.55, 0.52, 0.36), 0, 0.8)
    eye = mat("GatorEye", (0.8, 0.7, 0.1), 0, 0.3, emit=0.5)
    root = empty("Gator")
    bm = bmesh.new()
    add_sphere(bm, (0, 0, 0.28), 0.3, (1.0, 2.6, 0.62), 18, 10, 0)
    add_sphere(bm, (0, 0, 0.2), 0.27, (1.0, 2.4, 0.4), 16, 8, 1)
    for k in range(9):   # back ridges
        add_box(bm, (0, -0.6 + k * 0.15, 0.46), (0.12, 0.06, 0.06), 0)
    new_obj("Body", bm, [hide, belly], root, smooth_angle=60)
    bm = bmesh.new()
    v = add_sphere(bm, (0, 0.62, 0.0), 0.24, (1.0, 3.0, 0.55), 14, 8, 0)
    for vv in v:
        t = max(0.0, min(1.0, (vv.co.y - 0.0) / 1.35))
        vv.co.x *= 1 - 0.8 * t
        vv.co.z *= 1 - 0.6 * t
    new_obj("Tail", bm, [hide], root, loc=(0, 0.7, 0.26), smooth_angle=60)
    bm = bmesh.new()
    add_box(bm, (0, -0.32, 0.02), (0.34, 0.66, 0.15), 0, 0.05)
    add_box(bm, (0, -0.3, -0.07), (0.3, 0.6, 0.06), 1, 0.02)
    add_sphere(bm, (0.1, -0.12, 0.12), 0.045, (1, 1, 1), 8, 6, 2)
    add_sphere(bm, (-0.1, -0.12, 0.12), 0.045, (1, 1, 1), 8, 6, 2)
    new_obj("Head", bm, [hide, belly, eye], root, loc=(0, -0.72, 0.3), smooth_angle=40)
    for n, x, y in (("LegFL", 0.3, -0.45), ("LegFR", -0.3, -0.45), ("LegBL", 0.32, 0.45), ("LegBR", -0.32, 0.45)):
        bm = bmesh.new()
        add_box(bm, (0.08 if x > 0 else -0.08, 0, -0.1), (0.14, 0.12, 0.22), 0, 0.03)
        add_box(bm, (0.12 if x > 0 else -0.12, -0.05, -0.21), (0.12, 0.18, 0.04), 0)
        new_obj(n, bm, [hide], root, loc=(x, y, 0.22))
    export("gator", [root])

    # wading bird (recoloured in JS: flamingo pink / egret white): Body + Neck + WingL/WingR + legs
    reset()
    feather = mat("Feather", (0.95, 0.45, 0.55), 0, 0.8)
    beak = mat("Beak", (0.1, 0.08, 0.06), 0, 0.5)
    leg = mat("BirdLeg", (0.85, 0.4, 0.45), 0, 0.6)
    root = empty("Bird")
    bm = bmesh.new()
    add_sphere(bm, (0, 0, 0), 0.16, (0.85, 1.4, 0.8), 14, 10, 0)
    add_box(bm, (0, 0.24, 0.02), (0.1, 0.16, 0.04), 0)
    new_obj("Body", bm, [feather], root, loc=(0, 0, 0.95), smooth_angle=60)
    bm = bmesh.new()
    pts = [(0, 0, 0), (0, -0.06, 0.12), (0, -0.02, 0.26), (0, 0.04, 0.38), (0, -0.02, 0.48)]
    for a, b in zip(pts, pts[1:]):
        mid = Vector(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
        add_cyl(bm, mid, 0.028, 0.024, 0.14, 'Z', 8, 0)
    add_sphere(bm, (0, -0.04, 0.52), 0.05, (0.9, 1.2, 0.9), 10, 8, 0)
    v = add_cyl(bm, (0, -0.13, 0.5), 0.022, 0.006, 0.12, 'Y', 8, 1)
    new_obj("Neck", bm, [feather, beak], root, loc=(0, -0.18, 1.02), smooth_angle=50)
    for n, sx in (("WingL", 1), ("WingR", -1)):
        bm = bmesh.new()
        add_box(bm, (sx * 0.22, 0.02, 0), (0.44, 0.3, 0.025), 0, 0.01)
        new_obj(n, bm, [feather], root, loc=(sx * 0.1, 0, 1.0))
    bm = bmesh.new()
    for x in (0.05, -0.05):
        add_cyl(bm, (x, 0.02, 0.42), 0.01, 0.01, 0.84, 'Z', 6, 0)
        add_box(bm, (x, -0.03, 0.01), (0.05, 0.1, 0.01), 0)
    new_obj("Legs", bm, [leg], root)
    export("bird", [root])

    # deer: Body + Head (neck pivot) + 4 legs (hip pivots)
    reset()
    fur = mat("DeerFur", (0.45, 0.28, 0.14), 0, 0.9)
    pale = mat("DeerPale", (0.85, 0.8, 0.7), 0, 0.9)
    hoof = mat("Hoof", (0.05, 0.04, 0.03), 0, 0.6)
    root = empty("Deer")
    bm = bmesh.new()
    add_sphere(bm, (0, 0, 0), 0.3, (0.75, 1.7, 0.8), 16, 10, 0)
    add_sphere(bm, (0, 0.5, 0.05), 0.08, (1, 1, 1), 8, 6, 1)   # white tail
    new_obj("Body", bm, [fur, pale], root, loc=(0, 0, 0.95), smooth_angle=60)
    bm = bmesh.new()
    v = add_cyl(bm, (0, -0.06, 0.2), 0.09, 0.07, 0.45, 'Z', 10, 0)
    bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-25), 3, 'X'))
    add_sphere(bm, (0, -0.2, 0.44), 0.1, (0.8, 1.6, 0.85), 12, 8, 0)
    add_sphere(bm, (0, -0.35, 0.42), 0.04, (1, 1, 1), 8, 6, 2)
    for sx in (1, -1):
        add_box(bm, (sx * 0.08, -0.12, 0.56), (0.04, 0.03, 0.12), 0)
        add_cyl(bm, (sx * 0.06, -0.15, 0.62), 0.012, 0.008, 0.28, 'Z', 6, 1)   # antlers
        add_cyl(bm, (sx * 0.12, -0.2, 0.7), 0.01, 0.006, 0.16, 'X', 6, 1)
    new_obj("Head", bm, [fur, pale, hoof], root, loc=(0, -0.42, 1.05), smooth_angle=50)
    for n, x, y in (("LegFL", 0.13, -0.32), ("LegFR", -0.13, -0.32), ("LegBL", 0.13, 0.34), ("LegBR", -0.13, 0.34)):
        bm = bmesh.new()
        add_cyl(bm, (0, 0, -0.38), 0.045, 0.028, 0.76, 'Z', 8, 0)
        add_box(bm, (0, 0, -0.77), (0.05, 0.06, 0.05), 1)
        new_obj(n, bm, [fur, hoof], root, loc=(x, y, 0.82))
    export("deer", [root])

# ---------------------------------------------------------------- vegetation + beach props
def build_nature():
    import random
    reset()
    bark = mat("PalmBark", (0.42, 0.33, 0.22), 0, 0.9)
    frond = mat("Frond", (0.18, 0.42, 0.12), 0, 0.75)
    root = empty("Palm")
    bm = bmesh.new()
    n = 9
    for i in range(n):   # curved trunk out of tapered segments
        t0, t1 = i / n, (i + 1) / n
        p0 = Vector((0.0, 0.9 * t0 * t0, 7.5 * t0)); p1 = Vector((0.0, 0.9 * t1 * t1, 7.5 * t1))
        mid = (p0 + p1) / 2
        add_cyl(bm, mid, 0.22 - 0.1 * t0, 0.22 - 0.1 * t1, (p1 - p0).length * 1.05, 'Z', 10, 0)
    new_obj("PalmTrunk", bm, [bark], root, smooth_angle=60)
    bm = bmesh.new()
    top = Vector((0, 0.9, 7.5))
    random.seed(3)
    for k in range(9):
        a = k * 2 * math.pi / 9 + random.uniform(-0.15, 0.15)
        d = Vector((math.cos(a), math.sin(a), 0))
        prev = None
        for s in range(5):
            t = (s + 1) / 5
            c = top + d * (0.65 * s + 0.4) + Vector((0, 0, 0.5 - 1.8 * t * t))
            v = add_box(bm, c, (0.85, 0.95 * (1.25 - t), 0.03), 0)
            bmesh.ops.rotate(bm, verts=v, cent=c, matrix=Matrix.Rotation(a, 3, 'Z'))
    add_sphere(bm, top + Vector((0, 0, -0.1)), 0.3, (1, 1, 0.8), 10, 8, 0)
    new_obj("Fronds", bm, [frond], root)
    export("palm", [root])

    reset()   # mangrove / cypress for the swamp: arched roots, broad canopy
    bark = mat("SwampBark", (0.3, 0.26, 0.2), 0, 0.9)
    leaf = mat("Leaves", (0.16, 0.28, 0.1), 0, 0.8)
    moss = mat("Moss", (0.45, 0.5, 0.38), 0, 0.9)
    root = empty("Mangrove")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 2.5), 0.28, 0.16, 3.4, 'Z', 10, 0)
    for k in range(6):
        a = k * math.pi / 3
        for s in range(4):
            t = s / 3
            c = (math.cos(a) * (0.3 + 0.9 * t), math.sin(a) * (0.3 + 0.9 * t), 1.0 - 1.1 * t * t + 0.2)
            add_cyl(bm, c, 0.07, 0.06, 0.5, 'Z', 6, 0)
    for k in range(5):
        a = k * 2 * math.pi / 5
        add_box(bm, (math.cos(a) * 1.4, math.sin(a) * 1.4, 4.0), (0.05, 0.12, 1.1), 2)   # hanging moss
    new_obj("MangroveTrunk", bm, [bark, leaf, moss], root, smooth_angle=60)
    bm = bmesh.new()
    random.seed(11)
    for i in range(6):
        c = (random.uniform(-1.4, 1.4), random.uniform(-1.4, 1.4), random.uniform(4.2, 5.2))
        r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=random.uniform(1.1, 1.6))
        for v in r["verts"]:
            v.co.z *= 0.55
            v.co += Vector(c)
    new_obj("MangroveCanopy", bm, [leaf], root, smooth_angle=80)
    export("mangrove", [root])

    reset()   # beach umbrella + lounger
    pole = mat("PoleMetal", (0.8, 0.8, 0.82), 0.8, 0.3)
    cloth = mat("Awning", (0.9, 0.3, 0.15), 0, 0.8)
    cloth2 = mat("AwningStripe", (0.95, 0.93, 0.88), 0, 0.8)
    root = empty("Umbrella")
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 1.2), 0.03, 0.03, 2.4, 'Z', 8, 0)
    add_box(bm, (0.9, 0.0, 0.32), (0.65, 1.9, 0.06), 0)
    v = add_box(bm, (0.9, 0.62, 0.55), (0.65, 0.6, 0.06), 0)
    bmesh.ops.rotate(bm, verts=v, cent=(0.9, 0.35, 0.35), matrix=Matrix.Rotation(math.radians(-40), 3, 'X'))
    for x in (0.62, 1.18):
        for y in (-0.85, 0.85):
            add_cyl(bm, (x, y, 0.15), 0.02, 0.02, 0.3, 'Z', 6, 0)
    new_obj("UmbrellaPole", bm, [pole], root)
    bm = bmesh.new()
    for k in range(10):
        a0, a1 = k * 2 * math.pi / 10, (k + 1) * 2 * math.pi / 10
        vs = [bm.verts.new((0, 0, 2.55)), bm.verts.new((math.cos(a0) * 1.5, math.sin(a0) * 1.5, 2.1)),
              bm.verts.new((math.cos(a1) * 1.5, math.sin(a1) * 1.5, 2.1))]
        f = bm.faces.new(vs); f.material_index = k % 2
    new_obj("UmbrellaTop", bm, [cloth, cloth2], root)
    export("umbrella", [root])

    reset()   # surfboard: length along -Y
    board = mat("Board", (0.95, 0.95, 0.9), 0, 0.3)
    stripe = mat("BoardStripe", (0.1, 0.5, 0.85), 0, 0.3)
    root = empty("Surfboard")
    bm = bmesh.new()
    v = add_sphere(bm, (0, 0, 0.04), 0.5, (0.55, 2.0, 0.08), 20, 8, 0)
    for vv in v:
        if vv.co.y < 0:
            vv.co.x *= 1 + vv.co.y * 0.35
    add_box(bm, (0, -0.1, 0.085), (0.06, 1.6, 0.01), 1)
    add_box(bm, (0, 0.8, -0.06), (0.02, 0.18, 0.14), 1)
    new_obj("BoardMesh", bm, [board, stripe], root, smooth_angle=60)
    export("surfboard", [root])

# ---------------------------------------------------------------- boats (origin at the waterline, forward -Y)
def build_boats():
    # speedboat
    reset()
    M = materials()
    hullw = mat("Paint", (0.9, 0.9, 0.88), 0.3, 0.3)
    stripe = mat("Stripe", (0.08, 0.2, 0.55), 0.3, 0.35)
    deck = mat("Deck", (0.55, 0.38, 0.22), 0, 0.6)
    seat = mat("Seat", (0.85, 0.82, 0.75), 0, 0.7)
    root = empty("Speedboat")
    bm = bmesh.new()
    prof = [(-3.4, 0.55), (-3.0, 0.75), (2.9, 0.75), (3.0, 0.55), (3.0, -0.25), (1.0, -0.42), (-2.2, -0.3)]
    extrude_profile(bm, prof, lambda z: 1.2 if z > 0 else 0.9, 0)
    for v in bm.verts:   # pointed bow
        if v.co.y < -1.5:
            t = (-1.5 - v.co.y) / 1.9
            v.co.x *= 1 - 0.85 * t * t
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.z - 0.15) < 0.25 and abs(f.normal.x) > 0.5:
            f.material_index = 1
        if f.normal.z > 0.9:
            f.material_index = 2
    new_obj("Hull", bm, [hullw, stripe, deck], root, smooth_angle=35)
    bm = bmesh.new()
    add_box(bm, (0, 0.2, 0.95), (1.8, 0.7, 0.4), 0, 0.08)
    add_box(bm, (0, 1.7, 0.95), (2.0, 0.8, 0.4), 0, 0.08)
    add_box(bm, (0, 2.1, 1.25), (2.0, 0.2, 0.5), 0, 0.05)
    add_box(bm, (0.45, -0.5, 1.1), (0.5, 0.35, 0.6), 1, 0.05)      # console
    add_cyl(bm, (0.45, -0.6, 1.5), 0.16, 0.16, 0.04, 'Y', 14, 1)    # wheel
    add_box(bm, (0, 3.05, 0.4), (0.4, 0.3, 0.7), 1, 0.05)           # outboard motor
    new_obj("Interior", bm, [seat, M["dark"]], root)
    bm = bmesh.new()
    v = add_box(bm, (0, -0.95, 1.25), (2.0, 0.06, 0.45), 0)
    bmesh.ops.rotate(bm, verts=v, cent=(0, -0.95, 1.05), matrix=Matrix.Rotation(math.radians(-30), 3, 'X'))
    new_obj("Windshield", bm, [M["glass"]], root)
    export("speedboat", [root])

    # airboat: flat hull, raised seat, big caged fan at the back ('Fan' spins around Y)
    reset()
    M = materials()
    hullc = mat("Paint", (0.25, 0.4, 0.2), 0.3, 0.45)
    alum = mat("Alum", (0.7, 0.72, 0.74), 0.9, 0.35)
    seat = mat("Seat", (0.15, 0.15, 0.15), 0, 0.7)
    root = empty("Airboat")
    bm = bmesh.new()
    prof = [(-2.6, 0.45), (2.4, 0.45), (2.4, -0.15), (-2.0, -0.15), (-2.6, 0.2)]
    extrude_profile(bm, prof, lambda z: 1.1, 0)
    new_obj("Hull", bm, [hullc], root)
    bm = bmesh.new()
    add_box(bm, (0, 0.6, 1.2), (0.12, 0.12, 1.5), 0)
    add_box(bm, (0, 0.4, 1.95), (0.8, 0.6, 0.12), 1, 0.03)          # high seat
    add_box(bm, (0, 0.65, 2.25), (0.8, 0.1, 0.5), 1, 0.03)
    add_box(bm, (0, -0.5, 0.75), (0.7, 0.5, 0.4), 1, 0.03)          # front bench
    add_box(bm, (0, 1.6, 1.05), (0.7, 0.6, 0.8), 0, 0.05)           # engine
    for a in range(16):   # fan cage ring
        t = a * 2 * math.pi / 16
        add_box(bm, (math.cos(t) * 1.15, 2.15, 1.7 + math.sin(t) * 1.15), (0.06, 0.06, 0.48), 0)
    for x in (-0.8, 0.8):
        add_box(bm, (x, 2.0, 0.85), (0.06, 0.4, 0.06), 0)
    add_box(bm, (0, 2.45, 1.7), (0.05, 0.6, 2.2), 0)                # rudder
    new_obj("Frame", bm, [alum, seat], root)
    bm = bmesh.new()
    add_box(bm, (0, 0, 0), (2.1, 0.05, 0.18), 0, 0.02)
    add_cyl(bm, (0, 0, 0), 0.12, 0.12, 0.12, 'Y', 10, 0)
    new_obj("Fan", bm, [M["dark"]], root, loc=(0, 2.0, 1.7))
    export("airboat", [root])

    # jet ski
    reset()
    M = materials()
    body = mat("Paint", (0.9, 0.85, 0.1), 0.3, 0.3)
    dark = mat("Seat", (0.08, 0.08, 0.08), 0, 0.7)
    root = empty("JetSki")
    bm = bmesh.new()
    prof = [(-1.4, 0.3), (-0.9, 0.55), (0.2, 0.6), (1.3, 0.45), (1.3, -0.15), (-0.8, -0.2)]
    extrude_profile(bm, prof, lambda z: 0.45, 0)
    for v in bm.verts:
        if v.co.y < -0.6:
            v.co.x *= 1 - 0.7 * ((-0.6 - v.co.y) / 0.8)
    new_obj("Hull", bm, [body], root, smooth_angle=40)
    bm = bmesh.new()
    add_box(bm, (0, 0.5, 0.7), (0.4, 1.0, 0.18), 0, 0.06)
    add_cyl(bm, (0, -0.5, 0.95), 0.03, 0.03, 0.8, 'X', 8, 0)
    add_box(bm, (0, -0.6, 0.72), (0.25, 0.3, 0.3), 0, 0.05)
    new_obj("Seat", bm, [dark], root)
    export("jetski", [root])

def build_extra():
    for st in ("muscle", "super", "van", "pickup", "taxi"):
        build_car(False, st)
    build_more_weapons()
    build_animals()
    build_nature()
    build_boats()
    return sorted(os.listdir(OUT))

def build_all():
    build_car(False)
    build_car(True)
    build_car(False, "sports")
    build_car(False, "suv")
    build_plane()
    build_heli()
    build_wheel()
    build_character()
    build_weapons()
    build_props()
    build_street()
    return sorted(os.listdir(OUT))
