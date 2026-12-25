"""
Stage 05: Rigging Preparation, Studio Lighting, Compositor, High-Poly Master Save & Final Cycles Renders.
Builds Armature_Zentrio (bone-parenting all independent moving parts without joining meshes),
configures cinematic studio lighting + AgX + OpenImageDenoise + Fog Glow compositor,
saves blender/Zentrio_Robot_HighPoly.blend, and renders 1920x1920 final presentation views.
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core
import importlib
stage02 = importlib.import_module("02_build_head_neck")
stage03 = importlib.import_module("03_build_torso")
stage04 = importlib.import_module("04_build_limbs_pelvis")


# ---------------------------------------------------------------------------
# 1. RIGGING PREPARATION (Armature_Zentrio)
# ---------------------------------------------------------------------------
def build_armature_and_parent():
    """Create a complete hierarchical rig armature and bone-parent all independent meshes."""
    arm_data = bpy.data.armatures.new("Armature_Zentrio_Data")
    arm_data.display_type = "STICK"
    arm_obj = bpy.data.objects.new("Armature_Zentrio", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    zlib_core.link_to_collection(arm_obj, "ZENTRIO_ROBOT")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connected
        return b

    # Spine & Head chain
    add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.15))
    add_bone("Pelvis", (0.0, 0.008, 0.880), (0.0, 0.008, 0.990), "Root")
    add_bone("Spine", (0.0, 0.008, 0.990), (0.0, 0.008, 1.380), "Pelvis", connected=True)
    add_bone("Neck", (0.0, 0.012, 1.380), (0.0, 0.012, 1.465), "Spine", connected=True)
    add_bone("Head", (0.0, 0.0, 1.465), (0.0, 0.0, 1.795), "Neck", connected=True)
    add_bone("Face_Eye_Ctrl_L", (0.048, -0.140, 1.642), (0.048, -0.165, 1.642), "Head")
    add_bone("Face_Eye_Ctrl_R", (-0.048, -0.140, 1.642), (-0.048, -0.165, 1.642), "Head")
    add_bone("Face_Mouth_Ctrl", (0.0, -0.142, 1.600), (0.0, -0.165, 1.600), "Head")

    # Left & Right Arms + Hands + Fingers
    for side, xs in [("Left", 1.0), ("Right", -1.0)]:
        sfx = "L" if xs > 0 else "R"
        p_sh = Vector((xs * 0.246, 0.008, 1.318))
        p_el = Vector((xs * 0.304, 0.015, 1.062))
        p_wr = Vector((xs * 0.346, -0.024, 0.822))
        p_hand_end = p_wr + (p_wr - p_el).normalized() * 0.085

        add_bone(f"Shoulder_{sfx}", (xs * 0.160, 0.008, 1.318), p_sh, "Spine")
        add_bone(f"UpperArm_{sfx}", p_sh, p_el, f"Shoulder_{sfx}", connected=True)
        add_bone(f"Forearm_{sfx}", p_el, p_wr, f"UpperArm_{sfx}", connected=True)
        add_bone(f"Hand_{sfx}", p_wr, p_hand_end, f"Forearm_{sfx}", connected=True)

        # Finger bone chains
        hand_z = (p_wr - p_el).normalized()
        front_hint = Vector((-0.18 * xs, -0.98, 0.0)).normalized()
        hand_y_front = (front_hint - hand_z * front_hint.dot(hand_z)).normalized()
        dorsal_hint = Vector((xs, 0.0, 0.0))
        hand_x_dorsal = (dorsal_hint - hand_z * dorsal_hint.dot(hand_z) - hand_y_front * dorsal_hint.dot(hand_y_front)).normalized()

        def hpt(dorsal, fwd, dist):
            return p_wr + hand_x_dorsal * dorsal + hand_y_front * fwd + hand_z * dist

        for fname, fwd_off, z_kn, l1, l2, l3 in [
            ("Index", 0.024, 0.075, 0.032, 0.024, 0.019),
            ("Middle", 0.008, 0.077, 0.035, 0.026, 0.020),
            ("Ring", -0.009, 0.076, 0.032, 0.024, 0.019),
            ("Pinky", -0.025, 0.072, 0.025, 0.019, 0.016),
        ]:
            cur = hpt(0.0, fwd_off, z_kn)
            prev_b = f"Hand_{sfx}"
            for sname, slen, sang, conn in [
                ("Proximal", l1, math.radians(12.0), False),
                ("Middle", l2, math.radians(26.0), True),
                ("Distal", l3, math.radians(38.0), True),
            ]:
                seg_z = (hand_z * math.cos(sang) - hand_x_dorsal * math.sin(sang)).normalized()
                nxt = cur + seg_z * (slen + 0.002)
                bname = f"{fname}_{sname}_{sfx}"
                add_bone(bname, cur, nxt, prev_b, connected=conn)
                cur = nxt
                prev_b = bname

        # Thumb chain
        tb = hpt(-0.006, 0.028, 0.028)
        td1 = (hand_z * 0.72 + hand_y_front * 0.62 - hand_x_dorsal * 0.30).normalized()
        td2 = (hand_z * 0.86 + hand_y_front * 0.34 - hand_x_dorsal * 0.38).normalized()
        tm = tb + td1 * 0.030
        te = tm + td2 * 0.026
        add_bone(f"Thumb_Proximal_{sfx}", tb, tm, f"Hand_{sfx}")
        add_bone(f"Thumb_Distal_{sfx}", tm, te, f"Thumb_Proximal_{sfx}", connected=True)

        # Legs & Feet
        p_hip = Vector((xs * 0.125, 0.005, 0.875))
        p_knee = Vector((xs * 0.132, -0.012, 0.495))
        p_ank = Vector((xs * 0.136, 0.008, 0.105))
        p_toe = Vector((xs * 0.136, -0.135, 0.015))
        add_bone(f"Thigh_{sfx}", p_hip, p_knee, "Pelvis")
        add_bone(f"Shin_{sfx}", p_knee, p_ank, f"Thigh_{sfx}", connected=True)
        add_bone(f"Foot_{sfx}", p_ank, p_toe, f"Shin_{sfx}", connected=True)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Map every object name to its controlling bone
    def resolve_bone(name: str) -> str:
        if name.startswith("Helmet_") or name.startswith("Face_Visor"):
            return "Head"
        if name.startswith("Face_Eye_Left") or name.startswith("Face_Eye_Halo_Left"):
            return "Face_Eye_Ctrl_L"
        if name.startswith("Face_Eye_Right") or name.startswith("Face_Eye_Halo_Right"):
            return "Face_Eye_Ctrl_R"
        if name.startswith("Face_Mouth") or name.startswith("Face_HUD"):
            return "Face_Mouth_Ctrl" if name.startswith("Face_Mouth") else "Head"
        if name.startswith("Neck_"):
            return "Neck"
        if name.startswith("Torso_") or name.startswith("Chest_Bay"):
            return "Spine"
        if name.startswith("Pelvis_"):
            return "Pelvis"
        for side, sfx in [("Left", "L"), ("Right", "R")]:
            if name.startswith(f"Arm_{side}"):
                if "Shoulder" in name:
                    return f"Shoulder_{sfx}" if "Pauldron" in name or "Shoulder" in name else f"UpperArm_{sfx}"
                if "UpperArm" in name or "Bicep" in name:
                    return f"UpperArm_{sfx}"
                if "Elbow" in name or "Forearm" in name or "Wrist" in name:
                    return f"Forearm_{sfx}"
            if name.startswith(f"Hand_{side}"):
                if "Palm" in name:
                    return f"Hand_{sfx}"
                for fn in ("Index", "Middle", "Ring", "Pinky"):
                    if fn in name:
                        if "Proximal" in name or "Knuckle" in name:
                            return f"{fn}_Proximal_{sfx}"
                        if "Middle" in name or "Pin_01" in name:
                            return f"{fn}_Middle_{sfx}"
                        return f"{fn}_Distal_{sfx}"
                if "Thumb" in name:
                    if "Distal" in name:
                        return f"Thumb_Distal_{sfx}"
                    return f"Thumb_Proximal_{sfx}"
            if name.startswith(f"Leg_{side}"):
                if "Hip" in name or "Thigh" in name:
                    return f"Thigh_{sfx}"
                if "Knee" in name or "Shin" in name or "Calf" in name:
                    return f"Shin_{sfx}"
                return f"Foot_{sfx}"
        return "Root"

    bpy.context.view_layer.update()
    for obj in list(bpy.data.objects):
        if obj == arm_obj or obj.type not in ("MESH", "CURVE"):
            continue
        bname = resolve_bone(obj.name)
        saved_mw = obj.matrix_world.copy()
        obj.parent = arm_obj
        obj.parent_type = "BONE"
        obj.parent_bone = bname
        bpy.context.view_layer.update()
        obj.matrix_world = saved_mw

    return arm_obj


# ---------------------------------------------------------------------------
# 2. CINEMATIC STUDIO ENVIRONMENT, LIGHTING & FOG GLOW COMPOSITOR
# ---------------------------------------------------------------------------
def setup_production_studio(mats, samples: int = 128, res: int = 1920):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6

    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.20

    # Deep dark navy atmospheric world
    world = bpy.data.worlds.get("Zentrio_Studio_World") or bpy.data.worlds.new("Zentrio_Studio_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = zlib_core.hex_to_linear("#030712")
        bg.inputs["Strength"].default_value = 0.45

    # Subtle matte dark studio floor disc under boots (at Z = -0.0004)
    floor_mat = bpy.data.materials.new("MAT_Studio_Floor")
    floor_mat.use_nodes = True
    bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear("#050A14")
    bsdf.inputs["Metallic"].default_value = 0.15
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Specular IOR Level"].default_value = 0.35

    floor = zlib_core.create_lathe_part(
        "Env_Studio_Floor",
        [(0.0, -0.02), (3.2, -0.02), (3.2, -0.0004), (0.0, -0.0004)],
        segments=64,
        center=(0.0, 0.0, 0.0),
    )
    zlib_core.apply_hard_surface_stack(
        floor, floor_mat, "ENVIRONMENT", bevel_width=0.0, subsurf_levels=0, weighted_normal=False
    )

    # 6-Light Cinematic Product Studio Setup
    def add_area(name, loc, aim, energy, size, color_hex):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = zlib_core.hex_to_linear(color_hex)[:3]
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.scene.collection.objects.link(lobj)
        zlib_core.link_to_collection(lobj, "LIGHTING")
        lobj.location = Vector(loc)
        lobj.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lobj

    target_mid = (0.0, 0.0, 0.96)
    target_head = (0.0, 0.0, 1.55)
    add_area("Light_Key_Soft_Main", (-1.9, -2.4, 2.3), target_mid, 240.0, 1.8, "#F6F9FF")
    add_area("Light_Fill_Front", (1.8, -2.3, 1.35), target_mid, 75.0, 2.2, "#DCE8FF")
    add_area("Light_Rim_Cyan", (-1.8, 1.6, 1.55), target_mid, 170.0, 1.1, "#00DCEB")
    add_area("Light_Rim_Purple", (1.8, 1.6, 1.45), target_mid, 175.0, 1.1, "#A13DFF")
    add_area("Light_Top_Helmet", (0.0, 0.15, 3.1), target_head, 110.0, 1.2, "#FFFFFF")
    add_area("Light_Chest_Bay_Accent", (0.25, -1.25, 1.45), (0.0, -0.14, 1.25), 22.0, 0.55, "#E8F4FF")

    # Compositor Fog Glow (Blender 5.3 compositing_node_group)
    scene.use_nodes = True
    nt = bpy.data.node_groups.new("Zentrio_Compositor", "CompositorNodeTree")
    nt.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = nt

    rl = nt.nodes.new("CompositorNodeRLayers")
    rl.location = (-300, 0)
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.location = (0, 0)
    glare.inputs["Type"].default_value = "Fog Glow"
    glare.inputs["Quality"].default_value = "High"
    glare.inputs["Threshold"].default_value = 1.25
    glare.inputs["Size"].default_value = 7
    glare.inputs["Strength"].default_value = 0.22
    out = nt.nodes.new("NodeGroupOutput")
    out.location = (300, 0)

    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], out.inputs["Image"])

    # Primary Production Camera
    cam_data = bpy.data.cameras.new("Camera_Hero")
    cam_data.lens = 55.0
    cam_obj = bpy.data.objects.new("Camera_Hero", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    zlib_core.link_to_collection(cam_obj, "CAMERA")
    scene.camera = cam_obj
    return cam_obj


def main():
    render_final = os.environ.get("ZENTRIO_RENDER_FINAL", "1") == "1"
    samples = int(os.environ.get("ZENTRIO_SAMPLES", "128"))
    res = int(os.environ.get("ZENTRIO_RES", "1920"))

    zlib_core.reset_scene()
    zlib_core.ensure_collections()
    mats = zlib_core.build_material_library()

    stage02.build_head_and_neck(mats)
    stage03.build_torso(mats)
    stage04.build_all_limbs_and_pelvis(mats)
    build_armature_and_parent()
    cam = setup_production_studio(mats, samples=samples, res=res)

    # Set default hero 3/4 camera pose before saving master blend
    cam.location = Vector((-2.15, -2.25, 1.15))
    cam.data.lens = 55.0
    cam.rotation_euler = (Vector((0.0, 0.0, 0.92)) - cam.location).to_track_quat("-Z", "Y").to_euler()

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)
    master_blend = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Robot_HighPoly.blend")
    bpy.ops.wm.save_as_mainfile(filepath=master_blend)
    print(f"Saved High-Poly Master: {master_blend}")

    if render_final:
        views = [
            ("Zentrio_Robot_Front.png", (0.0, -3.15, 0.96), (0.0, 0.0, 0.91), 55.0),
            ("Zentrio_Robot_Side.png", (3.15, 0.0, 0.96), (0.0, 0.0, 0.91), 55.0),
            ("Zentrio_Robot_Back.png", (0.0, 3.15, 0.96), (0.0, 0.0, 0.91), 55.0),
            ("Zentrio_Robot_ThreeQuarter.png", (-2.15, -2.25, 1.15), (0.0, 0.0, 0.92), 55.0),
            ("Zentrio_Chest_Bay.png", (-0.28, -0.78, 1.30), (0.0, -0.14, 1.25), 65.0),
        ]
        for fname, loc, tgt, lens in views:
            out_path = os.path.join(zlib_core.RENDERS_DIR, fname)
            zlib_core.render_camera_view(cam, loc, tgt, out_path, lens=lens)
            print(f"Rendered: {out_path}")


if __name__ == "__main__":
    main()
