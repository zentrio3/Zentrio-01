"""
Build Zentrio 3D Name Wordmark ('ZENTRIO') master model matching the Obsidian + Molten Ember logo.

Reads exact clean contour polygons extracted from Blender/references/Screenshot 2026-12-07 150426.png,
extrudes chamfered/beveled 3D solids in Blender Curves -> Mesh, renders Cycles front and 3/4 previews,
saves Blender/Zentrio_Name_Master.blend, and exports a worker-free glTF (.glb) to
Blender/exports/Zentrio_Name_Viewer.glb and apps/web/public/models/Zentrio_Name_Viewer.glb.
"""

import math
import os
import shutil
import sys

import bpy
from mathutils import Euler, Vector

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from zentrio_lib import (  # noqa: E402
    BLENDER_DIR,
    EXPORTS_DIR,
    RENDERS_DIR,
    ensure_collections,
    hex_to_linear,
    link_to_collection,
    reset_scene,
)

REPO_ROOT = os.path.abspath(os.path.join(SCRIPTS_DIR, "..", ".."))
WEB_MODELS_DIR = os.path.join(REPO_ROOT, "apps", "web", "public", "models")

# Exact razor-clean geometric contours from Blender/references/Screenshot 2026-12-07 150426.png (664x133)
NAME_CONTOURS = {
    "width": 664,
    "height": 133,
    "white": [
        # I stem
        [[528, 39], [505, 51], [487, 107], [507, 106]],
        # O main frame
        [[637, 40], [624, 25], [558, 25], [538, 41], [523, 92], [535, 107], [575, 107], [594, 91], [544, 91], [541, 87], [554, 47], [561, 41], [615, 41], [618, 48], [608, 79], [633, 58], [638, 44]],
        # T + R ligature
        [[308, 40], [371, 42], [347, 114], [371, 96], [390, 41], [475, 41], [478, 43], [478, 51], [473, 57], [403, 57], [455, 107], [482, 107], [447, 74], [474, 73], [483, 70], [492, 61], [497, 48], [495, 34], [489, 28], [480, 25], [324, 25], [319, 27]],
        # E bottom + N ligature
        [[347, 50], [329, 50], [316, 83], [262, 25], [247, 42], [225, 91], [118, 91], [99, 107], [237, 107], [262, 54], [318, 112], [324, 115]],
        # E top bar
        [[165, 39], [240, 39], [251, 27], [249, 25], [186, 25], [178, 28]],
        # Z main
        [[19, 127], [73, 107], [166, 27], [164, 25], [38, 25], [55, 39], [118, 39], [120, 41]],
    ],
    "orange": [
        # O bottom-right accent slash
        [[631, 67], [582, 107], [604, 107], [622, 93]],
        # E middle bar
        [[130, 72], [210, 72], [225, 56], [149, 56]],
        # I top accent dot
        [[535, 16], [513, 27], [507, 44], [528, 34]],
    ],
}

OBSIDIAN_NAMES = ["Name_I_Stem", "Name_O_Frame", "Name_TR", "Name_EN", "Name_E_Top", "Name_Z"]
EMBER_NAMES = ["Name_O_Accent", "Name_E_Accent", "Name_I_Dot"]


def create_materials():
    """Create Obsidian dark metallic and Molten Ember orange accent materials matching Zentrio logo."""
    mats = {}

    obs = bpy.data.materials.new("Zentrio_Name_Obsidian")
    obs.use_nodes = True
    nt = obs.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_to_linear("#141922")
    bsdf.inputs["Metallic"].default_value = 0.56
    bsdf.inputs["Roughness"].default_value = 0.34
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.18
        bsdf.inputs["Coat Roughness"].default_value = 0.2
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mats["obsidian"] = obs

    ember = bpy.data.materials.new("Zentrio_Name_Ember")
    ember.use_nodes = True
    nt = ember.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_to_linear("#ff6800")
    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Roughness"].default_value = 0.28
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear("#ff5500")
        bsdf.inputs["Emission Strength"].default_value = 1.05
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mats["ember"] = ember

    return mats


def compute_bounds(contours):
    all_pts = [pt for group in ("white", "orange") for poly in contours[group] for pt in poly]
    xs = [p[0] for p in all_pts]
    ys = [p[1] for p in all_pts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    return min_x, max_x, min_y, max_y


def build_letter_piece(name, pts, cx, cy, scale, material, col_name, extrude_half, bevel_depth):
    """Build an extruded beveled 2D curve converted cleanly to mesh with sharp-edge split."""
    curve_data = bpy.data.curves.new(f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "2D"
    curve_data.fill_mode = "BOTH"
    curve_data.extrude = extrude_half
    curve_data.bevel_depth = bevel_depth
    curve_data.bevel_resolution = 2
    curve_data.resolution_u = 2

    spline = curve_data.splines.new("POLY")
    spline.use_cyclic_u = True
    spline.points.add(len(pts) - 1)
    for idx, (px, py) in enumerate(pts):
        wx = (px - cx) * scale
        wy = (cy - py) * scale
        spline.points[idx].co = (wx, wy, 0.0, 1.0)

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")

    mesh_obj = bpy.context.active_object
    mesh_obj.data.materials.append(material)

    for poly in mesh_obj.data.polygons:
        poly.use_smooth = True

    # Recalculate outward normals consistently
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # EdgeSplit preserves crisp flat letter faces while shading bevel chamfers smoothly
    edge_split = mesh_obj.modifiers.new("SharpFaces", "EDGE_SPLIT")
    edge_split.split_angle = math.radians(34.0)
    edge_split.use_edge_angle = True
    bpy.ops.object.modifier_apply(modifier=edge_split.name)

    link_to_collection(mesh_obj, col_name)
    return mesh_obj


def setup_studio_and_render(targets):
    """Setup bright studio backdrop & lighting, render front + 3/4 views for verification."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 420
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = bpy.data.worlds.new("Zentrio_Name_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear("#f8fafc")
        bg.inputs["Strength"].default_value = 1.25

    def add_area(name, loc, rot_deg, energy, size, color_hex="#ffffff"):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = hex_to_linear(color_hex)[:3]
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        link_to_collection(lobj, "Lighting")
        return lobj

    add_area("Key_TopRight", (0.7, -0.45, 0.9), (28, 36, 0), 32.0, 1.4, "#ffffff")
    add_area("Fill_Left", (-0.8, -0.5, 0.65), (38, -42, 0), 18.0, 1.6, "#eef4ff")
    add_area("Rim_Top", (0.0, 0.45, 0.8), (-42, 0, 0), 22.0, 1.6, "#fff2e6")

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    link_to_collection(cam_obj, "Cameras")
    scene.camera = cam_obj

    # Front shot looking straight along -Z onto the XY wordmark
    cam_obj.location = (0.0, 0.0, 1.45)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.render.filepath = os.path.join(RENDERS_DIR, "name_master_front.png")
    bpy.ops.render.render(write_still=True)

    # 3/4 angled depth shot
    cam_obj.location = (0.38, -0.52, 1.15)
    direction = Vector((0.0, 0.0, 0.0)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS_DIR, "name_master_34.png")
    bpy.ops.render.render(write_still=True)


def export_glb(objs):
    """Rotate upright (+90 X -> glTF Y-up +Z-front), normalize center, and export worker-free GLB."""
    os.makedirs(EXPORTS_DIR, exist_ok=True)
    os.makedirs(WEB_MODELS_DIR, exist_ok=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
        obj.rotation_euler = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ")
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    out_glb = os.path.join(EXPORTS_DIR, "Zentrio_Name_Viewer.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )

    web_glb = os.path.join(WEB_MODELS_DIR, "Zentrio_Name_Viewer.glb")
    shutil.copy2(out_glb, web_glb)
    print(f"Exported GLB: {out_glb} ({os.path.getsize(out_glb)} bytes)")
    print(f"Copied GLB:   {web_glb} ({os.path.getsize(web_glb)} bytes)")


def main():
    reset_scene()
    ensure_collections()
    for cname in ("Name_Obsidian", "Name_Ember", "Lighting", "Cameras"):
        if cname not in bpy.data.collections:
            col = bpy.data.collections.new(cname)
            bpy.context.scene.collection.children.link(col)
    mats = create_materials()

    min_x, max_x, min_y, max_y = compute_bounds(NAME_CONTOURS)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    span_x = max_x - min_x
    scale = 1.0 / span_x  # Normalized total width = 1.0m

    extrude_half = 0.022
    bevel_depth = 0.0036

    built = []
    for name, poly in zip(OBSIDIAN_NAMES, NAME_CONTOURS["white"]):
        built.append(
            build_letter_piece(
                name, poly, cx, cy, scale, mats["obsidian"], "Name_Obsidian", extrude_half, bevel_depth
            )
        )
    for name, poly in zip(EMBER_NAMES, NAME_CONTOURS["orange"]):
        built.append(
            build_letter_piece(
                name, poly, cx, cy, scale, mats["ember"], "Name_Ember", extrude_half + 0.002, bevel_depth
            )
        )

    blend_path = os.path.join(BLENDER_DIR, "Zentrio_Name_Master.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved Blend:  {blend_path}")

    setup_studio_and_render(built)
    export_glb(built)


if __name__ == "__main__":
    main()
