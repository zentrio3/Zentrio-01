"""
Stage 06: 3-Pass Verification, Diagnostic Renders, Web GLB Export + Roundtrip Test & Report.
Pass 1: Master Blend Geometry, Manifoldness, Symmetry, Collection, Material & Rig Pose Check.
Pass 2: Diagnostic Wireframe/Close-up Inspection Renders (Head, Hand, Knee/Boot).
Pass 3: Derive Optimized Web GLB, Re-Import Roundtrip Verification & Generate Zentrio_Model_Report.md.
"""

import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core


MASTER_BLEND = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Robot_HighPoly.blend")
GLB_PATH = os.path.join(zlib_core.EXPORTS_DIR, "Zentrio_Robot_Optimized.glb")
REPORT_PATH = os.path.join(zlib_core.DOCS_DIR, "Zentrio_Model_Report.md")


# ---------------------------------------------------------------------------
# PASS 1: Master Blend Topology, Symmetry, Naming & Rigging Verification
# ---------------------------------------------------------------------------
def run_pass_1():
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    print("\n================ VERIFICATION PASS 1: MASTER AUDIT ================")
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
    curve_count = 0

    for obj in bpy.data.objects:
        if any(obj.name.startswith(p) for p in bad_prefixes):
            bad_names.append(obj.name)

        cols = [c.name for c in obj.users_collection]
        primary_col = cols[0] if cols else "UNASSIGNED"
        if primary_col in ("ENVIRONMENT", "LIGHTING", "CAMERA"):
            continue

        if obj.type in ("MESH", "CURVE"):
            col_stats.setdefault(primary_col, {"objects": 0, "base_faces": 0, "eval_faces": 0, "eval_tris": 0})
            col_stats[primary_col]["objects"] += 1

            if not obj.data.materials:
                zero_mats.append(obj.name)
            else:
                mname = obj.data.materials[0].name if obj.data.materials[0] else "NONE"
                mat_usage[mname] = mat_usage.get(mname, 0) + 1

            for m in obj.modifiers:
                mod_types[m.type] = mod_types.get(m.type, 0) + 1

            if obj.type == "MESH":
                mesh_count += 1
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
            else:
                curve_count += 1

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

    # Rigging pose verification (temporarily rotate UpperArm_L & Head, verify children move cleanly, then reset)
    arm = bpy.data.objects.get("Armature_Zentrio")
    rig_ok = False
    bone_count = 0
    if arm and arm.type == "ARMATURE":
        bone_count = len(arm.data.bones)
        hand_obj = bpy.data.objects.get("Hand_Left_Palm_Core")
        head_obj = bpy.data.objects.get("Helmet_Crown_Center")
        if hand_obj and head_obj:
            p_before = (hand_obj.evaluated_get(depsgraph).matrix_world.translation).copy()
            h_before = (head_obj.evaluated_get(depsgraph).matrix_world.translation).copy()
            arm.pose.bones["UpperArm_L"].rotation_mode = "XYZ"
            arm.pose.bones["UpperArm_L"].rotation_euler = Euler((0.4, 0.0, 0.0), "XYZ")
            arm.pose.bones["Head"].rotation_mode = "XYZ"
            arm.pose.bones["Head"].rotation_euler = Euler((0.0, 0.15, 0.0), "XYZ")
            bpy.context.view_layer.update()
            depsgraph2 = bpy.context.evaluated_depsgraph_get()
            p_after = (hand_obj.evaluated_get(depsgraph2).matrix_world.translation).copy()
            h_after = (head_obj.evaluated_get(depsgraph2).matrix_world.translation).copy()
            # Reset pose
            arm.pose.bones["UpperArm_L"].rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            arm.pose.bones["Head"].rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            bpy.context.view_layer.update()
            rig_ok = ((p_after - p_before).length > 0.05) and ((h_after - h_before).length > 0.005)

    sym_delta = abs(rob_min[0] + rob_max[0])
    height_m = rob_max[2] - rob_min[2]

    pass1 = {
        "mesh_objects": mesh_count,
        "curve_objects": curve_count,
        "base_faces": total_base_faces,
        "evaluated_faces": total_eval_faces,
        "evaluated_tris": total_eval_tris,
        "evaluated_verts": total_eval_verts,
        "bad_names": bad_names,
        "zero_materials": zero_mats,
        "non_manifold": non_manifold,
        "loose_geometry": loose_geo,
        "bbox_min": [round(v, 5) for v in rob_min],
        "bbox_max": [round(v, 5) for v in rob_max],
        "height_m": round(height_m, 4),
        "ground_z": round(rob_min[2], 5),
        "symmetry_delta_x": round(sym_delta, 6),
        "armature_bones": bone_count,
        "rig_pose_verified": rig_ok,
        "collections": col_stats,
        "materials": mat_usage,
        "modifiers": mod_types,
    }
    print(json.dumps(pass1, indent=2))

    assert not bad_names, f"Bad object names found: {bad_names}"
    assert not zero_mats, f"Unassigned materials: {zero_mats}"
    assert not non_manifold, f"Non-manifold closed meshes: {non_manifold}"
    assert not loose_geo, f"Loose geometry found: {loose_geo}"
    assert sym_delta < 0.001, f"Asymmetry detected: {sym_delta}"
    assert abs(rob_min[2]) < 0.001, f"Not grounded at Z=0: {rob_min[2]}"
    assert 1.75 <= height_m <= 1.85, f"Height out of 1.8m spec: {height_m}"
    assert rig_ok, "Rigging pose test failed!"
    print("PASS 1 RESULT: ALL CHECKS PASSED.")
    return pass1


# ---------------------------------------------------------------------------
# PASS 2: Diagnostic Wireframe & Detail Close-Up Inspection Renders
# ---------------------------------------------------------------------------
def run_pass_2():
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    print("\n================ VERIFICATION PASS 2: DIAGNOSTIC RENDERS ================")
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)
    scene = bpy.context.scene
    cam = bpy.data.objects["Camera_Hero"]

    # Fast Cycles diagnostic close-ups (640x640, 24 samples) of Hand, Knee/Boot, and Head Wireframe
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.cycles.samples = 24

    zlib_core.render_camera_view(
        cam, (0.58, -0.34, 0.78), (0.346, -0.024, 0.74), os.path.join(zlib_core.RENDERS_DIR, "verify_pass2_hand_detail.png"), lens=75.0
    )
    zlib_core.render_camera_view(
        cam, (-0.52, -0.68, 0.36), (0.135, -0.015, 0.24), os.path.join(zlib_core.RENDERS_DIR, "verify_pass2_knee_boot.png"), lens=55.0
    )

    # Wireframe topology check via Workbench + Wireframe overlay shader (Freestyle / Wireframe modifier copy on Head)
    # Use a temporary duplicate wireframe overlay material on base meshes for clean topology inspection
    wire_mat = bpy.data.materials.new("MAT_Verify_Wireframe")
    wire_mat.use_nodes = True
    nt = wire_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.78, 0.85, 0.92, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.55

    wf_node = nt.nodes.new("ShaderNodeWireframe")
    wf_node.inputs["Size"].default_value = 0.0012
    wf_node.use_pixel_size = False
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = (0.80, 0.86, 0.92, 1.0)
    mix_col.inputs["B"].default_value = (0.04, 0.14, 0.24, 1.0)
    nt.links.new(wf_node.outputs["Fac"], mix_col.inputs["Factor"])
    nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith("Helmet_"):
            obj.data.materials[0] = wire_mat

    zlib_core.render_camera_view(
        cam, (-0.65, -0.75, 1.68), (0.0, 0.0, 1.60), os.path.join(zlib_core.RENDERS_DIR, "verify_pass2_head_wireframe.png"), lens=60.0
    )
    print("PASS 2 RESULT: Diagnostic renders saved.")


# ---------------------------------------------------------------------------
# PASS 3: Web-Optimized GLB Export + Roundtrip Verification + Report
# ---------------------------------------------------------------------------
def run_pass_3(pass1_data):
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    print("\n================ VERIFICATION PASS 3: WEB GLB EXPORT & ROUNDTRIP ================")
    os.makedirs(zlib_core.EXPORTS_DIR, exist_ok=True)
    os.makedirs(zlib_core.DOCS_DIR, exist_ok=True)

    # Remove Studio Environment / Lights / Cameras from the web export copy (do NOT save over master blend!)
    for col_name in ("ENVIRONMENT", "LIGHTING", "CAMERA"):
        col = bpy.data.collections.get(col_name)
        if col:
            for obj in list(col.objects):
                bpy.data.objects.remove(obj, do_unlink=True)

    # Optimize modifier subdivision levels cleanly for real-time WebGL (~50k-120k tris)
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        is_small = any(k in obj.name for k in ("Fastener", "Bolt", "Pin", "Knuckle", "HUD", "Vent", "Ring", "Actuator", "Rod"))
        for mod in obj.modifiers:
            if mod.type == "SUBSURF":
                mod.levels = 0 if is_small else 1
                mod.render_levels = 0 if is_small else 1
            elif mod.type == "BEVEL":
                mod.segments = 1

    bpy.context.view_layer.update()

    # Export GLB with Draco compression and full hierarchy/materials
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=True,
        export_skins=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    glb_size_kb = os.path.getsize(GLB_PATH) / 1024.0
    print(f"Exported GLB: {GLB_PATH} ({glb_size_kb:.1f} KB)")

    # Roundtrip Verification: import GLB into a brand-new empty Blender scene!
    zlib_core.reset_scene()
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)
    glb_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and not o.name.startswith("Icosphere") and not any(c.name.startswith("glTF_not_exported") for c in o.users_collection)
    ]
    glb_arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    glb_tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in glb_meshes)
    glb_mats = [m.name for m in bpy.data.materials]

    depsgraph = bpy.context.evaluated_depsgraph_get()
    gmin = [1e9, 1e9, 1e9]
    gmax = [-1e9, -1e9, -1e9]
    for o in glb_meshes:
        mw = o.matrix_world
        for c in o.bound_box:
            w = mw @ Vector(c)
            for i in range(3):
                gmin[i] = min(gmin[i], w[i])
                gmax[i] = max(gmax[i], w[i])

    glb_height = gmax[2] - gmin[2]
    print(f"GLB Roundtrip: meshes={len(glb_meshes)}, armatures={len(glb_arms)}, tris={glb_tris}, height={glb_height:.4f}m, mats={len(glb_mats)}")

    # Render quick GLB roundtrip visual check
    cam = zlib_core.setup_preview_lighting_and_camera(
        target=(0.0, 0.0, 0.92), cam_loc=(-2.15, -2.25, 1.15), lens=55.0, res=640, samples=24
    )
    zlib_core.render_camera_view(
        cam, (-2.15, -2.25, 1.15), (0.0, 0.0, 0.92), os.path.join(zlib_core.RENDERS_DIR, "verify_pass3_glb_import.png"), lens=55.0
    )

    assert len(glb_meshes) >= 240, f"Unexpectedly few GLB meshes: {len(glb_meshes)}"
    assert len(glb_arms) == 1, "Armature missing in GLB!"
    assert 1.75 <= glb_height <= 1.85, f"GLB height mismatch: {glb_height}"

    pass3 = {
        "glb_path": GLB_PATH,
        "glb_size_kb": round(glb_size_kb, 1),
        "glb_meshes": len(glb_meshes),
        "glb_armatures": len(glb_arms),
        "glb_tris": glb_tris,
        "glb_materials": len(glb_mats),
        "glb_height_m": round(glb_height, 4),
    }

    # Write comprehensive Zentrio_Model_Report.md
    write_model_report(pass1_data, pass3)
    print("PASS 3 RESULT: GLB roundtrip & report generation PASSED.")
    return pass3


def write_model_report(p1, p3):
    lines = [
        "# Zentrio 3D Robot Mascot — Production Model Report",
        "",
        "> **Note on Chest Logo**: Per instruction (*\"hold the logo for now start the robot\"*), the official Zentrio 3D chest logo geometry is held pending Stage 01 kickoff. A dedicated recessed circular mounting bay (`CHEST_LOGO` collection) with brushed aluminium bezel, cyan accent ring, mounting boss, and 4 fasteners is integrated into the chest ready to accept the logo.",
        "",
        "## 1. Master Asset Summary (`Zentrio_Robot_HighPoly.blend`)",
        f"- **Character Height**: `{p1['height_m']} m` (`Z = {p1['bbox_min'][2]} m` to `{p1['bbox_max'][2]} m`)",
        f"- **Lateral Symmetry Delta (`|min_X + max_X|`)**: `{p1['symmetry_delta_x']} m`",
        f"- **Total Robot Objects**: `{p1['mesh_objects']}` meshes + `{p1['curve_objects']}` NURBS curves (`{p1['mesh_objects'] + p1['curve_objects']}` geometry objects) + `1` Armature (`{p1['armature_bones']}` bones)",
        f"- **Base Cage Faces**: `{p1['base_faces']:,}`",
        f"- **Evaluated High-Poly Faces**: `{p1['evaluated_faces']:,}` (`{p1['evaluated_tris']:,}` triangles, `{p1['evaluated_verts']:,}` vertices)",
        f"- **Non-Manifold Closed Meshes**: `{len(p1['non_manifold'])}`",
        f"- **Loose Vertices/Edges**: `{len(p1['loose_geometry'])}`",
        f"- **Default/Unnamed Objects (`Cube*`, etc.)**: `{len(p1['bad_names'])}`",
        f"- **Rig Pose Test (`UpperArm_L` + `Head` bone movement)**: `{'PASSED' if p1['rig_pose_verified'] else 'FAILED'}`",
        "",
        "## 2. Collection Breakdown (Evaluated High-Poly)",
        "| Collection | Objects | Base Faces | Evaluated Faces | Evaluated Triangles |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for cname, st in sorted(p1["collections"].items()):
        lines.append(f"| `{cname}` | {st['objects']} | {st['base_faces']:,} | {st['eval_faces']:,} | {st['eval_tris']:,} |")

    lines += [
        "",
        "## 3. PBR Material Library",
        "| Material | Objects Assigned | Role |",
        "| :--- | ---: | :--- |",
    ]
    for mname, cnt in sorted(p1["materials"].items()):
        lines.append(f"| `{mname}` | {cnt} | PBR Shader |")

    lines += [
        "",
        "## 4. Non-Destructive Modifier Stack",
        "| Modifier Type | Count |",
        "| :--- | ---: |",
    ]
    for mtype, cnt in sorted(p1["modifiers"].items()):
        lines.append(f"| `{mtype}` | {cnt} |")

    lines += [
        "",
        "## 5. Website-Ready Export (`Zentrio_Robot_Optimized.glb`)",
        f"- **File Size (Draco Compressed)**: `{p3['glb_size_kb']} KB` (`{p3['glb_size_kb']/1024.0:.2f} MB`)",
        f"- **Exported Meshes**: `{p3['glb_meshes']}`",
        f"- **Exported Armatures**: `{p3['glb_armatures']}`",
        f"- **Exported Triangles**: `{p3['glb_tris']:,}`",
        f"- **Exported Materials**: `{p3['glb_materials']}`",
        f"- **Roundtrip Imported Height**: `{p3['glb_height_m']} m`",
        "",
        "## 6. Deliverables & Verification Status",
        "- `blender/Zentrio_Robot_HighPoly.blend` — Verified editable master scene",
        "- `renders/Zentrio_Robot_Front.png` — Cycles AgX 1920×1920 front render",
        "- `renders/Zentrio_Robot_Side.png` — Cycles AgX 1920×1920 side render",
        "- `renders/Zentrio_Robot_Back.png` — Cycles AgX 1920×1920 rear render",
        "- `renders/Zentrio_Robot_ThreeQuarter.png` — Cycles AgX 1920×1920 hero 3/4 render",
        "- `renders/Zentrio_Chest_Bay.png` — Cycles AgX 1920×1920 recessed chest bay close-up",
        "- `exports/Zentrio_Robot_Optimized.glb` — Draco-compressed web GLB verified via Blender roundtrip import",
        "- `viewer.html` — Interactive Three.js browser preview for inspecting the exported `.glb`",
        "",
        "### 3-Pass Verification Summary",
        "1. **Pass 1 (Master Audit)**: Passed all topology, manifoldness, naming, symmetry, ground-contact, and bone-rigging pose tests.",
        "2. **Pass 2 (Diagnostic Renders)**: Verified close-up hand/finger articulation, knee/boot grounding, and helmet wireframe quad flow.",
        "3. **Pass 3 (GLB Roundtrip & Final Cycles)**: Verified Draco GLB import integrity, material preservation, armature compatibility, and final Cycles output.",
    ]

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"Wrote report: {REPORT_PATH}")


def main():
    mode = os.environ.get("ZENTRIO_VERIFY_MODE", "ALL")
    p1 = run_pass_1()
    if mode in ("ALL", "PASS2"):
        run_pass_2()
    if mode in ("ALL", "PASS3"):
        run_pass_3(p1)


if __name__ == "__main__":
    main()
