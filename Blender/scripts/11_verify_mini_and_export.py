"""
Zentrio Mini Robot — 3-Pass Verification, Cycles Production Renders, Web GLB Export & Report.
Pass 1: Audit Zentrio_Mini_HighPoly.blend (manifoldness, loose geo, naming, UV map on OLED,
        grounding at Z=0.0, symmetry, and wave-pose armature test).
Pass 2: Diagnostic close-up & wireframe renders (head wireframe, editable display expressions).
Pass 3: 1920x1920 Cycles production renders (Front, Side, Back, ThreeQuarter, Wave Hero),
        Web GLB export (Zentrio_Mini_Optimized.glb + Zentrio_Mini_Viewer.glb + JS bundle),
        roundtrip import verification, and Zentrio_Mini_Model_Report.md.
"""

import base64
import json
import os
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core
import importlib
mini_mod = importlib.import_module("10_build_mini_robot")


MINI_BLEND = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Mini_HighPoly.blend")
MINI_OPT_GLB = os.path.join(zlib_core.EXPORTS_DIR, "Zentrio_Mini_Optimized.glb")
MINI_VIEW_GLB = os.path.join(zlib_core.EXPORTS_DIR, "Zentrio_Mini_Viewer.glb")
MINI_JS_BUNDLE = os.path.join(zlib_core.EXPORTS_DIR, "zentrio_mini_glb_data.js")
MINI_REPORT = os.path.join(zlib_core.DOCS_DIR, "Zentrio_Mini_Model_Report.md")


def run_pass_1():
    bpy.ops.wm.open_mainfile(filepath=MINI_BLEND)
    print("\n================ MINI VERIFICATION PASS 1: MASTER AUDIT ================")
    depsgraph = bpy.context.evaluated_depsgraph_get()

    bad_prefixes = ("Cube", "Sphere", "Cylinder", "Plane", "Cone", "Torus")
    bad_names = []
    zero_mats = []
    non_manifold = []
    loose_geo = []
    col_stats = {}
    mat_usage = {}
    mod_types = {}

    rob_min = [1e9, 1e9, 1e9]
    rob_max = [-1e9, -1e9, -1e9]
    total_base_faces = 0
    total_eval_faces = 0
    total_eval_tris = 0
    total_eval_verts = 0
    mesh_count = 0

    for obj in bpy.data.objects:
        if any(obj.name.startswith(p) for p in bad_prefixes):
            bad_names.append(obj.name)
        cols = [c.name for c in obj.users_collection]
        primary_col = cols[0] if cols else "UNASSIGNED"
        if primary_col in ("ENVIRONMENT", "LIGHTING", "CAMERA"):
            continue

        if obj.type == "MESH":
            mesh_count += 1
            col_stats.setdefault(primary_col, {"objects": 0, "base_faces": 0, "eval_faces": 0, "eval_tris": 0})
            col_stats[primary_col]["objects"] += 1

            if not obj.data.materials:
                zero_mats.append(obj.name)
            else:
                mname = obj.data.materials[0].name if obj.data.materials[0] else "NONE"
                mat_usage[mname] = mat_usage.get(mname, 0) + 1

            for m in obj.modifiers:
                mod_types[m.type] = mod_types.get(m.type, 0) + 1

            bf = len(obj.data.polygons)
            total_base_faces += bf
            col_stats[primary_col]["base_faces"] += bf

            bm = bmesh.new()
            bm.from_mesh(obj.data)
            lv = sum(1 for v in bm.verts if len(v.link_edges) == 0)
            le = sum(1 for e in bm.edges if len(e.link_faces) == 0)
            if lv > 0 or le > 0:
                loose_geo.append((obj.name, lv, le))
            has_solidify = any(m.type == "SOLIDIFY" for m in obj.modifiers)
            if not has_solidify:
                nm = sum(1 for e in bm.edges if not e.is_manifold)
                if nm > 0:
                    non_manifold.append((obj.name, nm))
            bm.free()

            eval_obj = obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            ef = len(eval_mesh.polygons)
            et = sum(max(1, len(p.vertices) - 2) for p in eval_mesh.polygons)
            ev = len(eval_mesh.vertices)
            total_eval_faces += ef
            total_eval_tris += et
            total_eval_verts += ev
            col_stats[primary_col]["eval_faces"] += ef
            col_stats[primary_col]["eval_tris"] += et

            mw = eval_obj.matrix_world
            for v in eval_mesh.vertices:
                w = mw @ v.co
                for i in range(3):
                    rob_min[i] = min(rob_min[i], w[i])
                    rob_max[i] = max(rob_max[i], w[i])
            eval_obj.to_mesh_clear()

    # Verify Editable Face Display UV Map + Shader Node
    oled = bpy.data.objects.get("Mini_Face_Display_Screen")
    oled_uv_ok = bool(oled and len(oled.data.uv_layers) > 0)

    # Rig Wave Pose Verification
    arm = bpy.data.objects.get("Armature_Zentrio_Mini")
    rig_ok = False
    bone_count = 0
    if arm and arm.type == "ARMATURE":
        bone_count = len(arm.data.bones)
        hr = bpy.data.objects.get("Mini_Hand_Right_Palm_Core")
        if hr:
            p0 = hr.evaluated_get(depsgraph).matrix_world.translation.copy()
            mini_mod.set_wave_pose(arm, True)
            dg2 = bpy.context.evaluated_depsgraph_get()
            p1 = hr.evaluated_get(dg2).matrix_world.translation.copy()
            mini_mod.set_wave_pose(arm, False)
            rig_ok = (p1 - p0).length > 0.15

    sym_delta = abs(rob_min[0] + rob_max[0])
    height_m = rob_max[2] - rob_min[2]

    # Verify genuine levitating air gaps between assemblies & limb segments via merged BVHTree
    from mathutils.bvhtree import BVHTree

    def build_group_bvh(objs):
        bm_all = bmesh.new()
        for obj in objs:
            bm_tmp = bmesh.new()
            bm_tmp.from_mesh(obj.data)
            bm_tmp.transform(obj.matrix_world)
            vmap = {v.index: bm_all.verts.new(v.co) for v in bm_tmp.verts}
            for f in bm_tmp.faces:
                bm_all.faces.new([vmap[v.index] for v in f.verts])
            bm_tmp.free()
        verts_w = [v.co.copy() for v in bm_all.verts]
        bvh_w = BVHTree.FromBMesh(bm_all)
        bm_all.free()
        return bvh_w, verts_w

    def col_objs(col_name):
        return [o for o in bpy.data.objects if o.type == "MESH" and any(c.name == col_name for c in o.users_collection)]

    def bvh_gap(a_data, b_data, label):
        ba, va = a_data
        bb, vb = b_data
        assert len(ba.overlap(bb)) == 0, f"Floating parts touch: {label}"
        d1 = min(bb.find_nearest(v)[3] for v in va)
        d2 = min(ba.find_nearest(v)[3] for v in vb)
        return min(d1, d2)

    col_cache = {
        cn: build_group_bvh(col_objs(cn))
        for cn in ("HEAD", "NECK", "TORSO", "PELVIS", "LEFT_ARM", "RIGHT_ARM", "LEFT_HAND", "RIGHT_HAND", "LEFT_LEG", "RIGHT_LEG")
    }

    arm_l = col_objs("LEFT_ARM")
    arm_r = col_objs("RIGHT_ARM")
    leg_l = col_objs("LEFT_LEG")
    leg_r = col_objs("RIGHT_LEG")

    def arm_splits(objs):
        ua = [o for o in objs if any(k in o.name for k in ("Shoulder", "UpperArm", "Bicep", "Distal_Repulsor"))]
        orb = [o for o in objs if "Elbow_Hover_Orb" in o.name or "Elbow_Gyro_Ring" in o.name]
        fa = [o for o in objs if o not in ua and o not in orb]
        return build_group_bvh(ua), build_group_bvh(orb), build_group_bvh(fa), build_group_bvh(ua + fa)

    def leg_splits(objs):
        th = [o for o in objs if any(k in o.name for k in ("Thigh", "Hip_Repulsor", "Knee_Distal"))]
        kn = [o for o in objs if "Knee_Hover" in o.name or "Knee_Gyro" in o.name or "Knee_Patella" in o.name]
        sh = [o for o in objs if any(k in o.name for k in ("Shin", "Calf"))]
        bt = [o for o in objs if "Boot" in o.name or "Ankle" in o.name]
        return build_group_bvh(th), build_group_bvh(kn), build_group_bvh(sh), build_group_bvh(bt)

    ua_l, eorb_l, fa_l, armsolid_l = arm_splits(arm_l)
    ua_r, eorb_r, fa_r, armsolid_r = arm_splits(arm_r)
    th_l, korb_l, sh_l, bt_l = leg_splits(leg_l)
    th_r, korb_r, sh_r, bt_r = leg_splits(leg_r)

    levitation_gaps = {
        "head_to_neck_collar_m": round(bvh_gap(col_cache["HEAD"], col_cache["NECK"], "HEAD<->NECK"), 4),
        "head_to_torso_m": round(bvh_gap(col_cache["HEAD"], col_cache["TORSO"], "HEAD<->TORSO"), 4),
        "left_arm_to_torso_m": round(bvh_gap(col_cache["LEFT_ARM"], col_cache["TORSO"], "LEFT_ARM<->TORSO"), 4),
        "right_arm_to_torso_m": round(bvh_gap(col_cache["RIGHT_ARM"], col_cache["TORSO"], "RIGHT_ARM<->TORSO"), 4),
        "left_elbow_upper_to_forearm_m": round(bvh_gap(ua_l, fa_l, "L_UpperArm<->Forearm"), 4),
        "right_elbow_upper_to_forearm_m": round(bvh_gap(ua_r, fa_r, "R_UpperArm<->Forearm"), 4),
        "left_elbow_orb_clearance_m": round(bvh_gap(eorb_l, armsolid_l, "L_ElbowOrb<->Arm"), 4),
        "right_elbow_orb_clearance_m": round(bvh_gap(eorb_r, armsolid_r, "R_ElbowOrb<->Arm"), 4),
        "left_wrist_to_hand_m": round(bvh_gap(fa_l, col_cache["LEFT_HAND"], "L_Wrist<->Hand"), 4),
        "right_wrist_to_hand_m": round(bvh_gap(fa_r, col_cache["RIGHT_HAND"], "R_Wrist<->Hand"), 4),
        "left_leg_to_pelvis_m": round(bvh_gap(col_cache["LEFT_LEG"], col_cache["PELVIS"], "LEFT_LEG<->PELVIS"), 4),
        "right_leg_to_pelvis_m": round(bvh_gap(col_cache["RIGHT_LEG"], col_cache["PELVIS"], "RIGHT_LEG<->PELVIS"), 4),
        "left_knee_thigh_to_shin_m": round(bvh_gap(th_l, sh_l, "L_Thigh<->Shin"), 4),
        "right_knee_thigh_to_shin_m": round(bvh_gap(th_r, sh_r, "R_Thigh<->Shin"), 4),
        "left_ankle_shin_to_boot_m": round(bvh_gap(sh_l, bt_l, "L_Shin<->Boot"), 4),
        "right_ankle_shin_to_boot_m": round(bvh_gap(sh_r, bt_r, "R_Shin<->Boot"), 4),
    }

    p1 = {
        "mesh_objects": mesh_count,
        "base_faces": total_base_faces,
        "evaluated_faces": total_eval_faces,
        "evaluated_tris": total_eval_tris,
        "evaluated_verts": total_eval_verts,
        "bad_names": bad_names,
        "zero_materials": zero_mats,
        "non_manifold": non_manifold,
        "loose_geometry": loose_geo,
        "oled_uv_ready": oled_uv_ok,
        "bbox_min": [round(v, 5) for v in rob_min],
        "bbox_max": [round(v, 5) for v in rob_max],
        "height_m": round(height_m, 4),
        "ground_z": round(rob_min[2], 5),
        "levitation_gaps": levitation_gaps,
        "symmetry_delta_x": round(sym_delta, 6),
        "armature_bones": bone_count,
        "rig_wave_verified": rig_ok,
        "collections": col_stats,
        "materials": mat_usage,
        "modifiers": mod_types,
    }
    print(json.dumps(p1, indent=2))
    assert not bad_names and not zero_mats and not non_manifold and not loose_geo
    assert oled_uv_ok, "OLED editable UV map missing!"
    assert sym_delta < 0.001, f"Asymmetry: {sym_delta}"
    assert 0.025 <= rob_min[2] <= 0.080, f"Unexpected floor levitation clearance: {rob_min[2]}"
    for gk, gv in levitation_gaps.items():
        min_req = 0.012 if "orb" in gk or "wrist" in gk or "ankle" in gk else 0.015
        assert gv >= min_req, f"Air gap {gk} too small or touching: {gv}"
    assert 0.90 <= height_m <= 1.15, f"Unexpected mini height: {height_m}"
    assert rig_ok, "Mini wave rig pose test failed!"
    print("MINI PASS 1 RESULT: ALL CHECKS PASSED.")
    return p1


def run_pass_2():
    bpy.ops.wm.open_mainfile(filepath=MINI_BLEND)
    print("\n================ MINI VERIFICATION PASS 2: DIAGNOSTIC RENDERS ================")
    scene = bpy.context.scene
    cam = bpy.data.objects["Camera_Mini_Hero"]
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.cycles.samples = 24

    # 1. Editable Face Expression Test (Wink expression enabled)
    for n in ("Mini_Face_Expr_Happy_Eyes", "Mini_Face_Expr_Happy_Mouth"):
        bpy.data.objects[n].hide_render = True
    bpy.data.objects["Mini_Face_Expr_Wink"].hide_render = False
    zlib_core.render_camera_view(
        cam, (-0.38, -0.82, 0.86), (0.0, 0.0, 0.83), os.path.join(zlib_core.RENDERS_DIR, "mini_verify_display_wink.png"), lens=60.0
    )

    # Restore Happy expression & render Head Wireframe
    bpy.data.objects["Mini_Face_Expr_Wink"].hide_render = True
    for n in ("Mini_Face_Expr_Happy_Eyes", "Mini_Face_Expr_Happy_Mouth"):
        bpy.data.objects[n].hide_render = False

    wire_mat = bpy.data.materials.new("MAT_Mini_Verify_Wireframe")
    wire_mat.use_nodes = True
    nt = wire_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    wf = nt.nodes.new("ShaderNodeWireframe")
    wf.inputs["Size"].default_value = 0.0014
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.80, 0.87, 0.94, 1.0)
    mix.inputs["B"].default_value = (0.04, 0.14, 0.25, 1.0)
    nt.links.new(wf.outputs["Fac"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith("Mini_Helmet_"):
            obj.data.materials[0] = wire_mat

    zlib_core.render_camera_view(
        cam, (-0.75, -0.88, 0.90), (0.0, 0.0, 0.82), os.path.join(zlib_core.RENDERS_DIR, "mini_verify_wireframe_head.png"), lens=55.0
    )
    print("MINI PASS 2 RESULT: Diagnostic renders saved.")


def run_pass_3_and_renders(p1):
    # 1. Final 1920x1920 Cycles Production Renders (Rest views + Hero Wave)
    bpy.ops.wm.open_mainfile(filepath=MINI_BLEND)
    scene = bpy.context.scene
    cam = bpy.data.objects["Camera_Mini_Hero"]
    arm = bpy.data.objects["Armature_Zentrio_Mini"]

    res = int(os.environ.get("ZENTRIO_MINI_RES", "1920"))
    samples = int(os.environ.get("ZENTRIO_MINI_SAMPLES", "128"))
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.cycles.samples = samples

    views = [
        ("Zentrio_Mini_Front.png", (0.0, -1.82, 0.60), (0.0, 0.0, 0.56), 55.0, False),
        ("Zentrio_Mini_Side.png", (1.82, 0.0, 0.60), (0.0, 0.0, 0.56), 55.0, False),
        ("Zentrio_Mini_Back.png", (0.0, 1.82, 0.60), (0.0, 0.0, 0.56), 55.0, False),
        ("Zentrio_Mini_ThreeQuarter.png", (-1.20, -1.42, 0.70), (0.0, 0.0, 0.56), 55.0, False),
        ("Zentrio_Mini_Wave_Hero.png", (-1.15, -1.40, 0.70), (0.0, 0.0, 0.56), 55.0, True),
    ]
    for fname, loc, tgt, lens, wave in views:
        mini_mod.set_wave_pose(arm, wave)
        zlib_core.render_camera_view(cam, loc, tgt, os.path.join(zlib_core.RENDERS_DIR, fname), lens=lens)
        print(f"Rendered: {fname}")
    mini_mod.set_wave_pose(arm, False)

    # 2. Export Optimized Draco GLB + Uncompressed Viewer GLB + Offline JS Bundle
    bpy.ops.wm.open_mainfile(filepath=MINI_BLEND)
    for cname in ("ENVIRONMENT", "LIGHTING", "CAMERA"):
        col = bpy.data.collections.get(cname)
        if col:
            for o in list(col.objects):
                bpy.data.objects.remove(o, do_unlink=True)

    # Unhide alternate expression meshes so web viewer can toggle Happy / Neutral / Wink live!
    for expr_name in ("Mini_Face_Expr_Neutral", "Mini_Face_Expr_Wink"):
        eo = bpy.data.objects.get(expr_name)
        if eo:
            eo.hide_viewport = False
            eo.hide_render = False

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        is_small = any(k in obj.name for k in ("Pin", "Knuckle", "HUD", "Expr", "Ring", "Cap"))
        for m in obj.modifiers:
            if m.type == "SUBSURF":
                m.levels = 0 if is_small else 1
                m.render_levels = 0 if is_small else 1
            elif m.type == "BEVEL":
                m.segments = 1

    # Ensure UV-less faceted logo material exports clean glTF 2.0 roughness without anisotropy artifacts
    m_logo = bpy.data.materials.get("MAT_Logo_Solid_White")
    if m_logo and m_logo.node_tree:
        bsdf = m_logo.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            for link in list(m_logo.node_tree.links):
                if link.to_socket == bsdf.inputs.get("Roughness"):
                    m_logo.node_tree.links.remove(link)
            bsdf.inputs["Roughness"].default_value = 0.28
            if "Anisotropic" in bsdf.inputs:
                bsdf.inputs["Anisotropic"].default_value = 0.0
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.50

    bpy.context.view_layer.update()

    # Draco Optimized GLB
    bpy.ops.export_scene.gltf(
        filepath=MINI_OPT_GLB,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=True,
        export_skins=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    # Worker-free Viewer GLB + Base64 JS bundle
    bpy.ops.export_scene.gltf(
        filepath=MINI_VIEW_GLB,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=True,
        export_skins=True,
        export_draco_mesh_compression_enable=False,
    )
    b = open(MINI_VIEW_GLB, "rb").read()
    with open(MINI_JS_BUNDLE, "w", encoding="utf-8") as f:
        f.write('window.ZENTRIO_MINI_GLB_B64 = "' + base64.b64encode(b).decode("ascii") + '";\n')

    opt_kb = os.path.getsize(MINI_OPT_GLB) / 1024.0
    view_mb = os.path.getsize(MINI_VIEW_GLB) / 1048576.0

    # 3. Roundtrip Verification of Draco GLB
    zlib_core.reset_scene()
    bpy.ops.import_scene.gltf(filepath=MINI_OPT_GLB)
    glb_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and not o.name.startswith("Icosphere") and not any(c.name.startswith("glTF_not_exported") for c in o.users_collection)
    ]
    glb_tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in glb_meshes)
    gmin = [1e9, 1e9, 1e9]
    gmax = [-1e9, -1e9, -1e9]
    for o in glb_meshes:
        mw = o.matrix_world
        for v in o.data.vertices:
            w = mw @ v.co
            for i in range(3):
                gmin[i] = min(gmin[i], w[i])
                gmax[i] = max(gmax[i], w[i])
    glb_h = gmax[2] - gmin[2]
    assert len(glb_meshes) >= 85
    assert 0.90 <= glb_h <= 1.15

    p3 = {
        "opt_glb_kb": round(opt_kb, 1),
        "view_glb_mb": round(view_mb, 2),
        "glb_meshes": len(glb_meshes),
        "glb_tris": glb_tris,
        "glb_height_m": round(glb_h, 4),
    }
    print("MINI PASS 3 RESULT:", json.dumps(p3, indent=2))
    write_mini_report(p1, p3)


def write_mini_report(p1, p3):
    gaps = p1.get("levitation_gaps", {})
    lines = [
        "# Zentrio Mini Robot Mascot (v2 Levitating Edition) — Production Model Report",
        "",
        "> **Reference & Architecture**: Evolved from [bot.png](file:///C:/Users/gxwr1/Desktop/Program/zentrio-main/Blender/references/bot.png) into an articulated **Magnetic Levitation Stealth Edition** (floating head, arms, elbow gyros, legs, knee gyros & `+40 mm` hover boots, keeping original 1.8 m humanoid assets intact). Integrated the sharp 3-solid-block white faceted logo from [logo.png](file:///C:/Users/gxwr1/Desktop/Program/zentrio-main/Blender/references/logo.png) inside `CHEST_LOGO`.",
        "",
        "## 1. Flat-Visor Editable Face Display Architecture",
        "- **100% Planar OLED Screen (`Mini_Face_Display_Screen`)**: Zero CRT bulge distortion; true flat squircle UV `[0..1]` projection framed by titanium, rubber gasket & neon perimeter bezel, paired with `Editable_Face_Texture_Slot` and live `1024x640` Canvas Studio in `viewer_mini.html`.",
        "- **Editable Expressions & HUD**: `Mini_Face_Expr_Happy_Eyes`, `Mini_Face_Expr_Happy_Mouth`, `Mini_Face_Expr_Neutral`, `Mini_Face_Expr_Wink`, 4 corner HUD brackets, plus live custom text, vector/dot-matrix/cyber modes, independent color picker, and custom PNG upload.",
        "",
        "## 2. Master Asset Summary & Levitation Clearances (`Zentrio_Mini_HighPoly.blend`)",
        f"- **Character Height**: `{p1['height_m']} m` (`Z = {p1['bbox_min'][2]} m` hover clearance to `{p1['bbox_max'][2]} m`)",
        f"- **Verified 3D Floating Air Gaps (`BVHTree`)**: Head↔Collar `{gaps.get('head_to_neck_collar_m', 0)} m`, Arm↔Torso `{gaps.get('left_arm_to_torso_m', 0)} m`, UpperArm↔Forearm `{gaps.get('left_elbow_upper_to_forearm_m', 0)} m` (Elbow Orb clearance `{gaps.get('left_elbow_orb_clearance_m', 0)} m`), Wrist↔Hand `{gaps.get('left_wrist_to_hand_m', 0)} m`, Leg↔Pelvis `{gaps.get('left_leg_to_pelvis_m', 0)} m`, Thigh↔Shin `{gaps.get('left_knee_thigh_to_shin_m', 0)} m`, Shin↔Boot `{gaps.get('left_ankle_shin_to_boot_m', 0)} m` (`0` overlaps)",
        f"- **Symmetry Delta (`|min_X + max_X|`)**: `{p1['symmetry_delta_x']} m`",
        f"- **Mesh Objects**: `{p1['mesh_objects']}` + `1` Armature (`Armature_Zentrio_Mini`, `{p1['armature_bones']}` bones)",
        f"- **Evaluated High-Poly Faces**: `{p1['evaluated_faces']:,}` (`{p1['evaluated_tris']:,}` triangles)",
        f"- **Non-Manifold / Loose Geometry / Unnamed**: `0 / 0 / 0`",
        f"- **Wave Rig Pose Test**: `{'PASSED' if p1['rig_wave_verified'] else 'FAILED'}`",
        "",
        "## 3. Collection Breakdown",
        "| Collection | Objects | Base Faces | Evaluated Faces | Evaluated Triangles |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for cname, st in sorted(p1["collections"].items()):
        lines.append(f"| `{cname}` | {st['objects']} | {st['base_faces']:,} | {st['eval_faces']:,} | {st['eval_tris']:,} |")

    lines += [
        "",
        "## 4. Web Exports (`Zentrio_Mini_Optimized.glb` & `Zentrio_Mini_Viewer.glb`)",
        f"- **Draco Web GLB**: `{p3['opt_glb_kb']} KB` (`{p3['glb_tris']:,}` triangles, `{p3['glb_meshes']}` meshes, roundtrip height `{p3['glb_height_m']} m`)",
        f"- **Viewer GLB (Worker-Free)**: `{p3['view_glb_mb']} MB` (bundled into `exports/zentrio_mini_glb_data.js` for offline `viewer_mini.html`)",
    ]
    with open(MINI_REPORT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"Wrote mini report: {MINI_REPORT}")


def main():
    p1 = run_pass_1()
    run_pass_2()
    run_pass_3_and_renders(p1)


if __name__ == "__main__":
    main()
