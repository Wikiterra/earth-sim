"""Build public/hero/hero.glb for earth-sim from AI-Creative's Character-Studio.

Runs inside Blender 4.4+ (tested on 4.4.3 and 5.3.1; any Blender; no add-on needed to import the GLB):

  blender -b --python tools/build-hero.py -- [--master master.glb] [--tex DIR] [--out hero.glb]

  --master  Character-Studio MPFB2 bake with appearance
            (out/bake/master.glb; see AI-Creative/Character-Studio: charstudio bake-base --appearance)
  --tex     directory with skin.jpg, eye.jpg, hair.png, brows.png, lashes.png
            (made by tools/prep-hero-textures.py from out/bake/assets)
  --out     destination GLB (public/hero/hero.glb by default)

What it does: applies the Character-Studio "athletic + tall + adult + defined +
inverted triangle" morph states, paints the body as the yellow suit with blue
gloves, boots and trunks and the CC0 skin map on head/neck, keeps the realistic
eyes, hair, brows and lashes, poses the rig standing with the arms at the sides,
makes that the rest pose, joins everything into one skinned mesh, normalises it
to 1.86 m with the feet at the origin, facing -Z in three.js, and writes a GLB
with its skeleton and the clips of Character-Studio/scripts/hero_clips.py.
The app blends them (world/hero-rig.ts).
"""
import argparse
import os
import pathlib
import sys

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
HERE = pathlib.Path(__file__).resolve()
WORKSPACE = HERE.parents[4]
parser = argparse.ArgumentParser()
parser.add_argument("--master", default=str(WORKSPACE / "David7ce-user/AI-Creative/Character-Studio/out/bake/master.glb"))
parser.add_argument("--tex", default=str(pathlib.Path(os.environ.get("TEMP", "/tmp")) / "earth-sim-hero-tex"))
parser.add_argument("--out", default=str(HERE.parents[1] / "public/hero/hero.glb"))
parser.add_argument("--clips", default=str(WORKSPACE / "David7ce-user/AI-Creative/Character-Studio/scripts"),
                    help="directory with Character-Studio's hero_clips.py")
args = parser.parse_args(argv)

import bpy, math, json
from mathutils import Vector, Matrix

TEX = args.tex
MASTER = args.master
OUT_GLB = args.out
TARGET_HEIGHT = 1.86
FABRIC_TILES = 14.0   # repeats of the 256 px weave over the body's UV space
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=MASTER)

arm = bpy.data.objects["Human.rig"]
body = bpy.data.objects["mpfb-body"]
eyes = bpy.data.objects["mpfb-eyes"]
brows = bpy.data.objects["mpfb-eyebrows-eyebrow001"]
lashes = bpy.data.objects["mpfb-eyelashes-eyelashes01"]
hair = bpy.data.objects["mpfb-hair-short01"]

# Drop everything not used (other hair styles, teeth, helper icosphere).
keep = {arm.name, body.name, eyes.name, brows.name, lashes.name, hair.name}
for ob in list(bpy.data.objects):
    if ob.name not in keep:
        bpy.data.objects.remove(ob, do_unlink=True)

# --- morph states (Character-Studio editor catalog: athletic, tall, adult, defined, inverted) ---
MORPHS = {
    "gender": 1.0, "weight": 0.45, "muscle": 0.82, "height": 0.60, "age": 0.72,
    "nose_width": 0.54, "nose_hump": 0.56, "mouth_width": 0.52, "lip_volume": 0.52,
    "cheekbones": 0.68, "jaw_width": 0.66,
    "shoulder_width": 0.72, "waist_width": 0.44, "hip_width": 0.40, "v_shape": 0.76, "pectoral_muscle": 0.66,
}
for ob in (body, eyes, brows, lashes, hair):
    keys = ob.data.shape_keys
    if not keys:
        continue
    for name, value in MORPHS.items():
        for suffix, weight in (("lo", max(0.0, (0.5 - value) * 2)), ("hi", max(0.0, (value - 0.5) * 2))):
            kb = keys.key_blocks.get(f"{name}_{suffix}")
            if kb is not None:
                kb.value = weight

# --- materials ---
def srgb(hex_color):
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

def plain(name, hex_color, roughness, metallic):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = srgb(hex_color)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    mat.use_backface_culling = True
    return mat

def image_mat(name, path, roughness, alpha=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = 0.0
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path, check_existing=True)
    tex.image.colorspace_settings.name = "sRGB"
    links = mat.node_tree.links
    links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    if not alpha:
        mat.use_backface_culling = True
    if alpha:
        clip = mat.node_tree.nodes.new("ShaderNodeMath")
        clip.operation = "GREATER_THAN"
        clip.inputs[1].default_value = 0.45
        links.new(tex.outputs["Alpha"], clip.inputs[0])
        links.new(clip.outputs["Value"], shader.inputs["Alpha"])
        mat.use_backface_culling = False
    return mat

def add_fabric_normal(mat, path, strength=0.35):
    """Micro-relieve de tejido (mapa normal tileable) sobre un material liso."""
    if not os.path.isfile(path):
        print("sin mapa de tejido:", path)
        return mat
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path, check_existing=True)
    tex.image.colorspace_settings.name = "Non-Color"
    uv = tree.nodes.new("ShaderNodeTexCoord")
    scale = tree.nodes.new("ShaderNodeMapping")
    scale.inputs["Scale"].default_value = (FABRIC_TILES, FABRIC_TILES, 1.0)
    tree.links.new(uv.outputs["UV"], scale.inputs["Vector"])
    tree.links.new(scale.outputs["Vector"], tex.inputs["Vector"])
    normal = tree.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = strength
    tree.links.new(tex.outputs["Color"], normal.inputs["Color"])
    tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    return mat

mat_suit = add_fabric_normal(plain("hero-suit", "#f2b705", 0.44, 0.06), os.path.join(TEX, "fabric-normal.png"), 0.4)
mat_blue = add_fabric_normal(plain("hero-blue", "#2450c8", 0.48, 0.06), os.path.join(TEX, "fabric-normal.png"), 0.42)
mat_skin = image_mat("hero-skin", os.path.join(TEX, "skin.jpg"), 0.5)
mat_eye = image_mat("hero-eye", os.path.join(TEX, "eye.jpg"), 0.12)
mat_hair = image_mat("hero-hair", os.path.join(TEX, "hair.png"), 0.55, alpha=True)
mat_brows = image_mat("hero-brows", os.path.join(TEX, "brows.png"), 0.6, alpha=True)
mat_lashes = image_mat("hero-lashes", os.path.join(TEX, "lashes.png"), 0.6, alpha=True)

def set_single_material(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for poly in ob.data.polygons:
        poly.material_index = 0

# --- classify body faces into suit / blue / skin (by rest shape + skin weights) ---
group_names = {g.index: g.name for g in body.vertex_groups}

def weight_sum(groups, prefixes):
    total = 0.0
    for gi, w in groups:
        name = group_names[gi]
        if name.startswith(prefixes):
            total += w
    return total

# Rest (shape-key evaluated, armature off) coordinates to place the trunks band.
arm_mod = next(m for m in body.modifiers if m.type == "ARMATURE")
arm_mod.show_viewport = False
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
rest_ev = body.evaluated_get(dg).to_mesh()
rest_co = [v.co.copy() for v in rest_ev.vertices]
body.evaluated_get(dg).to_mesh_clear()
arm_mod.show_viewport = True
bpy.context.view_layer.update()

zs = [c.z for c in rest_co]
zmin0, zmax0 = min(zs), max(zs)
h0 = zmax0 - zmin0
print("rest bounds z:", zmin0, zmax0, "height", h0)

def vertex_class(i):
    v = body.data.vertices[i]
    g = [(e.group, e.weight) for e in v.groups if e.weight > 0.0001]
    glove = weight_sum(g, ("wrist.", "metacarpal", "finger", "lowerarm02."))
    boot = weight_sum(g, ("foot.", "toe", "lowerleg02."))
    armw = weight_sum(g, ("clavicle", "shoulder0", "upperarm", "lowerarm", "wrist.", "metacarpal", "finger", "breast."))
    c = rest_co[i]
    zr = (c.z - zmin0) / h0
    if glove > 0.5:
        return "blue"
    if boot > 0.5:
        return "blue"
    if zr > 0.867:
        return "skin"
    if armw < 0.3 and 0.452 <= zr <= 0.605 and abs(c.x) < 0.36 * (h0 / 1.66):
        return "blue"
    return "suit"

vclass = [vertex_class(i) for i in range(len(body.data.vertices))]

def smooth_classes(labels, passes=4):
    """Majority vote over the mesh neighbours: removes one-vertex teeth at colour borders."""
    nbrs = [[] for _ in labels]
    for e in body.data.edges:
        a, b = e.vertices
        nbrs[a].append(b)
        nbrs[b].append(a)
    for _ in range(passes):
        nxt = list(labels)
        for i, ns in enumerate(nbrs):
            votes = {labels[i]: 1.5}
            for n in ns:
                votes[labels[n]] = votes.get(labels[n], 0.0) + 1.0
            nxt[i] = max(votes, key=votes.get)
        labels = nxt
    return labels

vclass = smooth_classes(vclass)
body.data.materials.clear()
body.data.materials.append(mat_suit)
body.data.materials.append(mat_blue)
body.data.materials.append(mat_skin)
slot = {"suit": 0, "blue": 1, "skin": 2}
priority = {"blue": 0, "skin": 1, "suit": 2}
for poly in body.data.polygons:
    counts = {}
    for vi in poly.vertices:
        c = vclass[vi]
        counts[c] = counts.get(c, 0) + 1
    poly.material_index = slot[max(counts, key=lambda k: (counts[k], -priority[k]))]

set_single_material(eyes, mat_eye)
set_single_material(brows, mat_brows)
set_single_material(lashes, mat_lashes)
set_single_material(hair, mat_hair)

# --- posing helpers (world-direction aim, same idea as Character-Studio motion.Rig.aim) ---
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")

def reset_pose():
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    arm.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()

def bone_pos(name):
    return arm.matrix_world @ arm.pose.bones[name].head

def aim(bone, frm, to, direction):
    cur = bone_pos(to) - bone_pos(frm)
    d = Vector(direction).normalized()
    if cur.length < 1e-9:
        return
    delta = cur.normalized().rotation_difference(d).to_matrix().to_4x4()
    pb = arm.pose.bones[bone]
    world = arm.matrix_world @ pb.matrix
    head = world.translation
    moved = Matrix.Translation(head) @ delta @ Matrix.Translation(-head) @ world
    pb.matrix = arm.matrix_world.inverted() @ moved
    bpy.context.view_layer.update()

def v(x, y, z):
    return Vector((x, y, z))

def pose_stand():
    bpy.context.view_layer.objects.active = arm
    if arm.mode != 'POSE':
        bpy.ops.object.mode_set(mode='POSE')
    reset_pose()
    for s, sx in (("L", 1.0), ("R", -1.0)):
        aim(f"upperarm01.{s}", f"upperarm01.{s}", f"lowerarm01.{s}", v(sx * 0.085, -0.04, -1.0))
        aim(f"lowerarm01.{s}", f"lowerarm01.{s}", f"wrist.{s}", v(sx * 0.04, -0.17, -0.98))
        aim(f"upperleg01.{s}", f"upperleg01.{s}", f"lowerleg01.{s}", v(sx * 0.035, 0.0, -1.0))
        aim(f"lowerleg01.{s}", f"lowerleg01.{s}", f"foot.{s}", v(sx * 0.01, 0.01, -1.0))
    bpy.context.view_layer.update()

# --- bake the standing pose as the new rest pose, keeping the skeleton and weights ---
pose_stand()
bpy.ops.object.mode_set(mode='OBJECT')
meshes = (body, eyes, brows, lashes, hair)
for ob in meshes:
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    if ob.data.shape_keys:
        mix = ob.shape_key_add(name="mix", from_mix=True)
        coords = [point.co.copy() for point in mix.data]
        for key in reversed(list(ob.data.shape_keys.key_blocks)):
            ob.shape_key_remove(key)
        for vertex, co in zip(ob.data.vertices, coords):
            vertex.co = co
    for mod in list(ob.modifiers):
        if mod.type == "ARMATURE":
            bpy.ops.object.modifier_apply(modifier=mod.name)
        else:
            ob.modifiers.remove(mod)
    # Eyes, hair... without weights follow the head.
    bones = {b.name for b in arm.data.bones}
    weighted = any(g.weight > 0 and ob.vertex_groups[g.group].name in bones for vv in ob.data.vertices for g in vv.groups)
    if not weighted:
        group = ob.vertex_groups.get("head") or ob.vertex_groups.new(name="head")
        group.add([vv.index for vv in ob.data.vertices], 1.0, "REPLACE")

bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.object.select_all(action="DESELECT")
for ob in meshes:
    world = ob.matrix_world.copy()
    ob.parent = None
    ob.matrix_world = world
    ob.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
stand = bpy.context.view_layer.objects.active
stand.name = "stand"
stand.data.name = "stand"

# --- normalise: 1.86 m tall, feet at z=0, facing +Y (Blender), applied to mesh and bones ---
def bounds(ob):
    pts = [ob.matrix_world @ vv.co for vv in ob.data.vertices]
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts),
            min(p.z for p in pts), max(p.z for p in pts))

bb = bounds(stand)
scale = TARGET_HEIGHT / (bb[5] - bb[4])
turn = Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(scale, 4) @ Matrix.Translation((0, 0, -bb[4]))
for ob in (arm, stand):
    ob.matrix_world = turn @ ob.matrix_world
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
stand.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
stand.parent = arm
stand.matrix_parent_inverse = Matrix.Identity(4)
stand.modifiers.new("Armature", "ARMATURE").object = arm
print("stand bounds:", [round(x, 4) for x in bounds(stand)])

for ob in list(bpy.data.objects):
    if ob not in (stand, arm):
        bpy.data.objects.remove(ob, do_unlink=True)
for me in list(bpy.data.meshes):
    if me.users == 0:
        bpy.data.meshes.remove(me)

# --- animation clips, authored in Character-Studio ---
sys.path.insert(0, args.clips)
import hero_clips
print("clips:", hero_clips.build(arm))

# --- export GLB ---
bpy.ops.object.select_all(action="DESELECT")
stand.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format="GLB", use_selection=True, export_apply=False,
    export_yup=True, export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=False,
    export_optimize_animation_size=True, export_skins=True, export_morph=False,
    export_cameras=False, export_lights=False, export_extras=False, export_materials="EXPORT",
    export_image_format="AUTO", export_texcoords=True, export_normals=True, export_tangents=False,
    export_vertex_color="NONE",
)
print("exported", OUT_GLB, os.path.getsize(OUT_GLB), "bytes")
