"""
Stage 04: Build Articulated Pelvis, Shoulders, Arms, Segmented Hands, Legs & Boots.
Imports Stage 02 (Head/Neck) + Stage 03 (Torso/Chest Bay) and completes the full 1.80m robot.
Saves blender/Zentrio_Robot_Body.blend and renders full-body inspection views.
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


# ---------------------------------------------------------------------------
# Local Coordinate Frame Helper for Limb Segments
# ---------------------------------------------------------------------------
def build_limb_frame(p_start: Vector, p_end: Vector, forward_hint=Vector((0.0, -1.0, 0.0))):
    """
    Build a 4x4 transform matrix at p_start where local +Z points from p_start -> p_end,
    local -Y points roughly toward forward_hint (front of robot), and +X is lateral.
    """
    z_axis = (p_end - p_start).normalized()
    # forward_hint is -Y, so +Y_target = -forward_hint
    y_hint = (-forward_hint).normalized()
    x_axis = y_hint.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot_mat = Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    rot_mat.translation = p_start
    return rot_mat


def limb_shell(
    name: str,
    frame_mat: Matrix,
    length: float,
    profile_fn,
    theta_range=(-math.pi, math.pi),
    u_steps: int = 24,
    v_steps: int = 12,
    u_closed: bool = True,
    cap_ends: bool = False,
    solidify: float = 0.0055,
    bevel: float = 0.0014,
    subsurf: int = 2,
    mat=None,
    col_name: str = "LEFT_ARM",
    power: float = 2.3,
):
    """
    Create a sculpted quad-grid limb shell in a bone segment's local frame.
    profile_fn(v_frac) -> (rx, ry, y_offset)
    """
    def fn(uf, vf):
        th = theta_range[0] + (theta_range[1] - theta_range[0]) * uf
        rx, ry, y_off = profile_fn(vf)
        x_d, y_d = math.sin(th), -math.cos(th)
        exp = 2.0 / power
        px = math.copysign(abs(x_d) ** exp, x_d) * rx
        py = math.copysign(abs(y_d) ** exp, y_d) * ry + y_off
        pz = length * vf
        return frame_mat @ Vector((px, py, pz))

    obj = zlib_core.create_lofted_shell(
        name=name,
        rings_fn=fn,
        u_steps=u_steps,
        v_steps=v_steps,
        u_closed=u_closed,
        v_closed=False,
        cap_bottom=cap_ends,
        cap_top=cap_ends,
    )
    zlib_core.apply_hard_surface_stack(
        obj,
        mat=mat,
        col_name=col_name,
        solidify_thickness=solidify,
        bevel_width=bevel,
        bevel_segments=2,
        subsurf_levels=subsurf,
        weighted_normal=True,
    )
    return obj


# ---------------------------------------------------------------------------
# 1. PELVIS & WAIST ASSEMBLY (Z = 0.818 to 0.985)
# ---------------------------------------------------------------------------
def build_pelvis(mats):
    # Waist Rotational Bearing (mates to Torso_Abdomen_Spine_Core at Z=0.975)
    waist_ring = zlib_core.create_lathe_part(
        "Pelvis_Waist_Bearing",
        [(0.0, 0.955), (0.104, 0.955), (0.108, 0.972), (0.096, 0.984), (0.0, 0.984)],
        segments=40,
        center=(0.0, 0.008, 0.0),
    )
    zlib_core.apply_hard_surface_stack(waist_ring, mats["graphite"], "PELVIS", bevel_width=0.001, subsurf_levels=1)

    waist_trim = zlib_core.create_lathe_part(
        "Pelvis_Belt_Trim",
        [(0.098, 0.942), (0.122, 0.942), (0.125, 0.954), (0.106, 0.962), (0.098, 0.962)],
        segments=40,
        center=(0.0, 0.008, 0.0),
    )
    zlib_core.apply_hard_surface_stack(waist_trim, mats["aluminium"], "PELVIS", bevel_width=0.0008, subsurf_levels=1)

    # Internal Pelvic Graphite Core
    def pelvis_point(th: float, vf: float, scale: float = 1.0) -> Vector:
        z = 0.822 + (0.955 - 0.822) * vf
        # Wider at upper hip crest, tapers sharply at lower groin
        rx = 0.055 + 0.098 * (math.sin(vf * math.pi * 0.52) ** 0.75)
        ry = 0.068 + 0.038 * math.sin(vf * math.pi * 0.65)
        x_d, y_d = math.sin(th), -math.cos(th)
        exp = 2.0 / 2.4
        px = math.copysign(abs(x_d) ** exp, x_d) * rx * scale
        py = math.copysign(abs(y_d) ** exp, y_d) * ry * scale + 0.008
        return Vector((px, py, z))

    core = zlib_core.create_lofted_shell(
        "Pelvis_Core_Chassis",
        lambda u, v: pelvis_point(-math.pi + 2.0 * math.pi * u, v, scale=0.94),
        u_steps=40,
        v_steps=14,
        u_closed=True,
        cap_bottom=True,
        cap_top=True,
    )
    zlib_core.apply_hard_surface_stack(core, mats["graphite"], "PELVIS", bevel_width=0.0, subsurf_levels=2)

    # Front Ceramic Pelvic Guard
    front_guard = zlib_core.create_lofted_shell(
        "Pelvis_Front_Armor",
        lambda u, v: pelvis_point(-0.78 + 1.56 * u, 0.02 + 0.95 * v, scale=1.01),
        u_steps=20,
        v_steps=14,
        u_closed=False,
    )
    zlib_core.apply_hard_surface_stack(
        front_guard, mats["ceramic"], "PELVIS", solidify_thickness=0.0065, bevel_width=0.0014, subsurf_levels=2
    )

    # Rear Pelvic Carapace
    rear_guard = zlib_core.create_lofted_shell(
        "Pelvis_Rear_Armor",
        lambda u, v: pelvis_point(2.15 + (2.0 * math.pi - 4.30) * u, 0.06 + 0.90 * v, scale=1.01),
        u_steps=22,
        v_steps=14,
        u_closed=False,
    )
    zlib_core.apply_hard_surface_stack(
        rear_guard, mats["ceramic"], "PELVIS", solidify_thickness=0.0065, bevel_width=0.0014, subsurf_levels=2
    )

    # Lateral Hip Armour Wings & Hip Joint Bearings
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        th0, th1 = (0.82, 2.10) if x_sign > 0 else (-2.10, -0.82)
        hip_plate = zlib_core.create_lofted_shell(
            f"Pelvis_Hip_Wing_{side_name}",
            lambda u, v, a=th0, b=th1: pelvis_point(a + (b - a) * u, 0.38 + 0.58 * v, scale=1.03),
            u_steps=14,
            v_steps=10,
            u_closed=False,
        )
        zlib_core.apply_hard_surface_stack(
            hip_plate, mats["ceramic_trim"], "PELVIS", solidify_thickness=0.006, bevel_width=0.0014, subsurf_levels=2
        )

        # Hip Spherical Ball & Socket Bearing at (+-0.125, 0.005, 0.875)
        hip_pos = Vector((x_sign * 0.118, 0.005, 0.875))
        rot_y = math.pi / 2.0 if x_sign > 0 else -math.pi / 2.0
        hip_socket = zlib_core.create_lathe_part(
            f"Pelvis_Hip_Socket_{side_name}",
            [(0.0, -0.024), (0.048, -0.024), (0.050, 0.004), (0.042, 0.018), (0.0, 0.018)],
            segments=32,
            center=hip_pos,
            rot_euler=(0.0, rot_y, 0.0),
        )
        zlib_core.apply_hard_surface_stack(hip_socket, mats["graphite"], "PELVIS", bevel_width=0.001, subsurf_levels=1)

        hip_ring = zlib_core.create_lathe_part(
            f"Pelvis_Hip_Bearing_Ring_{side_name}",
            [(0.036, 0.004), (0.052, 0.004), (0.052, 0.015), (0.036, 0.018)],
            segments=32,
            center=hip_pos,
            rot_euler=(0.0, rot_y, 0.0),
        )
        zlib_core.apply_hard_surface_stack(hip_ring, mats["aluminium"], "PELVIS", bevel_width=0.0008, subsurf_levels=1)


# ---------------------------------------------------------------------------
# 2. ARTICULATED ARMS & HANDS (LEFT_ARM, RIGHT_ARM, LEFT_HAND, RIGHT_HAND)
# ---------------------------------------------------------------------------
def build_arm_and_hand(side_name: str, x_sign: float, mats):
    arm_col = f"{side_name.upper()}_ARM"
    hand_col = f"{side_name.upper()}_HAND"
    prefix = f"Arm_{side_name}"
    h_prefix = f"Hand_{side_name}"

    p_sh = Vector((x_sign * 0.246, 0.008, 1.318))
    p_el = Vector((x_sign * 0.304, 0.015, 1.062))
    p_wr = Vector((x_sign * 0.346, -0.024, 0.822))

    # --- SHOULDER BEARING & LAYERED PAULDRON ---
    sh_frame = build_limb_frame(p_sh, p_el)
    # Spherical shoulder joint core
    sh_ball = zlib_core.create_lathe_part(
        f"{prefix}_Shoulder_Ball",
        [(0.0, -0.044), (0.034, -0.036), (0.047, -0.012), (0.047, 0.012), (0.034, 0.036), (0.0, 0.044)],
        segments=32,
        center=p_sh,
        rot_euler=sh_frame.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(sh_ball, mats["graphite"], arm_col, bevel_width=0.0008, subsurf_levels=1)

    sh_collar = zlib_core.create_lathe_part(
        f"{prefix}_Shoulder_Bearing_Ring",
        [(0.036, 0.024), (0.052, 0.024), (0.052, 0.038), (0.042, 0.044), (0.036, 0.044)],
        segments=32,
        center=p_sh,
        rot_euler=sh_frame.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(sh_collar, mats["aluminium"], arm_col, bevel_width=0.0008, subsurf_levels=1)

    # Outer sculpted ceramic shoulder pauldron (starts higher over shoulder ball for heroic silhouette)
    th_p0, th_p1 = (0.08, math.pi - 0.08) if x_sign > 0 else (-math.pi + 0.08, -0.08)
    pauldron = limb_shell(
        f"{prefix}_Shoulder_Pauldron",
        sh_frame,
        length=0.125,
        profile_fn=lambda v: (
            0.048 + 0.025 * math.sin(v * math.pi * 0.85),
            0.052 + 0.025 * math.sin(v * math.pi * 0.85),
            0.0,
        ),
        theta_range=(th_p0, th_p1),
        u_steps=16,
        v_steps=10,
        u_closed=False,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
        col_name=arm_col,
    )
    pauldron.location -= (p_el - p_sh).normalized() * 0.026

    # Pauldron lower satin trim flap
    pauldron_trim = limb_shell(
        f"{prefix}_Shoulder_Pauldron_Trim",
        sh_frame,
        length=0.036,
        profile_fn=lambda v: (0.065 - 0.005 * v, 0.067 - 0.005 * v, 0.0),
        theta_range=(th_p0, th_p1),
        u_steps=14,
        v_steps=4,
        u_closed=False,
        solidify=0.0045,
        bevel=0.001,
        mat=mats["ceramic_trim"],
        col_name=arm_col,
    )
    pauldron_trim.location += (p_el - p_sh).normalized() * 0.086

    # --- UPPER ARM (p_sh -> p_el) ---
    ua_len = (p_el - p_sh).length
    limb_shell(
        f"{prefix}_UpperArm_Core",
        sh_frame,
        length=ua_len,
        profile_fn=lambda v: (0.033 - 0.003 * math.sin(v * math.pi), 0.035 - 0.003 * math.sin(v * math.pi), 0.0),
        u_steps=28,
        v_steps=10,
        u_closed=True,
        cap_ends=True,
        solidify=0.0,
        bevel=0.0,
        subsurf=1,
        mat=mats["graphite"],
        col_name=arm_col,
    )

    # Split Ceramic Upper-Arm Shells (Outer & Inner with crisp 3 mm seam)
    for part_tag, th_a, th_b in [
        ("Outer", 0.08 if x_sign > 0 else -math.pi + 0.08, math.pi - 0.08 if x_sign > 0 else -0.08),
        ("Inner", math.pi + 0.08 if x_sign > 0 else -2.0 * math.pi + 0.08, 2.0 * math.pi - 0.08 if x_sign > 0 else -math.pi - 0.08),
    ]:
        limb_shell(
            f"{prefix}_UpperArm_Armor_{part_tag}",
            sh_frame,
            length=ua_len * 0.72,
            profile_fn=lambda v: (
                0.044 + 0.006 * math.sin(v * math.pi),
                0.047 + 0.006 * math.sin(v * math.pi),
                0.0,
            ),
            theta_range=(th_a, th_b),
            u_steps=14,
            v_steps=10,
            u_closed=False,
            solidify=0.005,
            bevel=0.0012,
            mat=mats["ceramic"],
            col_name=arm_col,
        )
        bpy.data.objects[f"{prefix}_UpperArm_Armor_{part_tag}"].location += (p_el - p_sh).normalized() * (ua_len * 0.16)

    # Bicep Rotational Aluminium Ring & Internal Actuator
    bicep_ring_pos = p_sh.lerp(p_el, 0.52)
    bicep_ring = zlib_core.create_lathe_part(
        f"{prefix}_Bicep_Swivel_Ring",
        [(0.032, -0.010), (0.045, -0.010), (0.046, 0.0), (0.045, 0.010), (0.032, 0.010)],
        segments=32,
        center=bicep_ring_pos,
        rot_euler=sh_frame.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(bicep_ring, mats["aluminium"], arm_col, bevel_width=0.0006, subsurf_levels=1)

    # --- ELBOW ROTARY JOINT (p_el) ---
    # Joint axle oriented laterally (along frame X_axis)
    el_x = sh_frame.to_3x3() @ Vector((1.0, 0.0, 0.0))
    el_rot = el_x.normalized().to_track_quat("Z", "Y").to_euler()

    el_drum = zlib_core.create_lathe_part(
        f"{prefix}_Elbow_Drum",
        [(0.0, -0.036), (0.036, -0.036), (0.038, -0.018), (0.034, 0.0), (0.038, 0.018), (0.036, 0.036), (0.0, 0.036)],
        segments=32,
        center=p_el,
        rot_euler=el_rot,
    )
    zlib_core.apply_hard_surface_stack(el_drum, mats["graphite"], arm_col, bevel_width=0.0008, subsurf_levels=1)

    for cap_tag, off_s in [("Outer", x_sign * 0.036), ("Inner", -x_sign * 0.036)]:
        cap = zlib_core.create_lathe_part(
            f"{prefix}_Elbow_Bearing_{cap_tag}",
            [(0.0, -0.006), (0.026, -0.006), (0.028, 0.004), (0.020, 0.009), (0.0, 0.009)],
            segments=28,
            center=p_el + el_x.normalized() * off_s,
            rot_euler=(el_x.normalized() * (1.0 if off_s > 0 else -1.0)).to_track_quat("Z", "Y").to_euler(),
        )
        zlib_core.apply_hard_surface_stack(cap, mats["aluminium"], arm_col, bevel_width=0.0006, subsurf_levels=1)

    # --- FOREARM (p_el -> p_wr) ---
    fa_frame = build_limb_frame(p_el, p_wr)
    fa_len = (p_wr - p_el).length

    limb_shell(
        f"{prefix}_Forearm_Core",
        fa_frame,
        length=fa_len,
        profile_fn=lambda v: (0.032 - 0.008 * v, 0.034 - 0.009 * v, 0.0),
        u_steps=26,
        v_steps=10,
        u_closed=True,
        cap_ends=True,
        solidify=0.0,
        bevel=0.0,
        subsurf=1,
        mat=mats["graphite"],
        col_name=arm_col,
    )

    # Outer & Inner Sculpted Ceramic Forearm Shells
    for part_tag, th_a, th_b in [
        ("Outer", 0.08 if x_sign > 0 else -math.pi + 0.08, math.pi - 0.08 if x_sign > 0 else -0.08),
        ("Inner", math.pi + 0.08 if x_sign > 0 else -2.0 * math.pi + 0.08, 2.0 * math.pi - 0.08 if x_sign > 0 else -math.pi - 0.08),
    ]:
        limb_shell(
            f"{prefix}_Forearm_Armor_{part_tag}",
            fa_frame,
            length=fa_len * 0.78,
            profile_fn=lambda v: (
                0.044 * (1.0 - 0.25 * v) + 0.005 * math.sin(v * math.pi),
                0.046 * (1.0 - 0.22 * v) + 0.005 * math.sin(v * math.pi),
                0.0,
            ),
            theta_range=(th_a, th_b),
            u_steps=14,
            v_steps=10,
            u_closed=False,
            solidify=0.005,
            bevel=0.0012,
            mat=mats["ceramic"],
            col_name=arm_col,
        )
        bpy.data.objects[f"{prefix}_Forearm_Armor_{part_tag}"].location += (p_wr - p_el).normalized() * (fa_len * 0.11)

    # Subtle Cyan Accent LED Band on Wrist Cuff
    wrist_led = zlib_core.create_lathe_part(
        f"{prefix}_Wrist_Cyan_Ring",
        [(0.025, -0.003), (0.031, -0.003), (0.031, 0.003), (0.025, 0.003)],
        segments=32,
        center=p_wr.lerp(p_el, 0.10),
        rot_euler=fa_frame.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(wrist_led, mats["cyan_soft"], arm_col, bevel_width=0.0004, subsurf_levels=1)

    # Wrist Rotational Gimbal
    wrist_joint = zlib_core.create_lathe_part(
        f"{prefix}_Wrist_Bearing",
        [(0.0, -0.014), (0.027, -0.014), (0.029, -0.002), (0.025, 0.010), (0.0, 0.010)],
        segments=28,
        center=p_wr,
        rot_euler=fa_frame.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(wrist_joint, mats["aluminium"], arm_col, bevel_width=0.0006, subsurf_levels=1)

    # --- HAND & ARTICULATED FINGERS (hand_col) ---
    # Consistent anatomical hand frame for BOTH Left (+X) and Right (-X):
    #   hand_z:        down along forearm toward fingertips
    #   hand_y_front:  forward (-Y) toward thumb side (projected perpendicular to hand_z)
    #   hand_x_dorsal: outward (+x_sign * X) dorsal back-of-hand direction
    hand_z = (p_wr - p_el).normalized()
    front_hint = Vector((-0.18 * x_sign, -0.98, 0.0)).normalized()
    hand_y_front = (front_hint - hand_z * front_hint.dot(hand_z)).normalized()
    dorsal_hint = Vector((x_sign, 0.0, 0.0))
    hand_x_dorsal = (dorsal_hint - hand_z * dorsal_hint.dot(hand_z) - hand_y_front * dorsal_hint.dot(hand_y_front)).normalized()
    # Keep right-handed rotation matrix for Blender Object transforms; use x_sign when offsetting
    if x_sign > 0:
        # hand_z x hand_x_dorsal -> -Y (hand_y_front); ensure det = +1
        mat_y = hand_z.cross(hand_x_dorsal).normalized()
        hand_rot = Matrix((hand_x_dorsal, mat_y, hand_z)).transposed().to_4x4()
    else:
        mat_y = hand_x_dorsal.cross(hand_z).normalized()
        hand_rot = Matrix((hand_x_dorsal, mat_y, hand_z)).transposed().to_4x4()
    hand_rot.translation = p_wr

    # Helper to convert anatomical (dorsal, forward, distal) -> world point cleanly
    def hand_pt(dorsal: float, forward: float, distal: float) -> Vector:
        return p_wr + hand_x_dorsal * dorsal + hand_y_front * forward + hand_z * distal

    # Palm Core Chassis (graphite)
    limb_shell(
        f"{h_prefix}_Palm_Core",
        hand_rot,
        length=0.076,
        profile_fn=lambda v: (0.012 + 0.002 * math.sin(v * math.pi), 0.032 + 0.006 * math.sin(v * math.pi * 0.8), 0.0),
        u_steps=20,
        v_steps=6,
        u_closed=True,
        cap_ends=True,
        solidify=0.0,
        bevel=0.0008,
        subsurf=1,
        mat=mats["graphite"],
        col_name=hand_col,
        power=2.8,
    )

    # Dorsal Ceramic Back-of-Hand Armour Plate (+X_dorsal side -> theta near +pi/2)
    limb_shell(
        f"{h_prefix}_Palm_Dorsal_Armor",
        hand_rot,
        length=0.068,
        profile_fn=lambda v: (0.015 + 0.002 * math.sin(v * math.pi), 0.034 + 0.005 * math.sin(v * math.pi * 0.8), 0.0),
        theta_range=(0.25, math.pi - 0.25),
        u_steps=10,
        v_steps=6,
        u_closed=False,
        solidify=0.0035,
        bevel=0.0008,
        mat=mats["ceramic"],
        col_name=hand_col,
        power=2.6,
    )
    bpy.data.objects[f"{h_prefix}_Palm_Dorsal_Armor"].location += hand_z * 0.005

    # Inner Rubber Grip Pad (-X_dorsal side -> theta near -pi/2)
    limb_shell(
        f"{h_prefix}_Palm_Grip_Pad",
        hand_rot,
        length=0.056,
        profile_fn=lambda v: (0.014, 0.029, 0.0),
        theta_range=(-math.pi + 0.35, -0.35),
        u_steps=8,
        v_steps=4,
        u_closed=False,
        solidify=0.0025,
        bevel=0.0006,
        subsurf=1,
        mat=mats["rubber"],
        col_name=hand_col,
        power=2.6,
    )
    bpy.data.objects[f"{h_prefix}_Palm_Grip_Pad"].location += hand_z * 0.012

    # 4 Articulated Fingers (Index forward -> Pinky backward) — Knuckle + 3 Segments each
    finger_specs = [
        ("Index", 0.024, 0.075, 0.032, 0.024, 0.019, 0.0072),
        ("Middle", 0.008, 0.077, 0.035, 0.026, 0.020, 0.0074),
        ("Ring", -0.009, 0.076, 0.032, 0.024, 0.019, 0.0070),
        ("Pinky", -0.025, 0.072, 0.025, 0.019, 0.016, 0.0062),
    ]
    for fname, fwd_off, z_knuck, l1, l2, l3, rad in finger_specs:
        knuck_pos = hand_pt(0.0, fwd_off, z_knuck)
        curl_angles = [math.radians(12.0), math.radians(26.0), math.radians(38.0)]
        seg_lengths = [l1, l2, l3]
        seg_names = ["Proximal", "Middle", "Distal"]

        knuck = zlib_core.create_lathe_part(
            f"{h_prefix}_{fname}_Knuckle",
            [(0.0, -rad * 0.9), (rad * 0.85, -rad * 0.6), (rad * 0.95, 0.0), (rad * 0.85, rad * 0.6), (0.0, rad * 0.9)],
            segments=16,
            center=knuck_pos,
            rot_euler=hand_y_front.to_track_quat("Z", "X").to_euler(),
        )
        zlib_core.apply_hard_surface_stack(knuck, mats["graphite"], hand_col, bevel_width=0.0004, subsurf_levels=1)

        cur_pos = knuck_pos
        for s_idx, (s_name, s_len, s_ang) in enumerate(zip(seg_names, seg_lengths, curl_angles)):
            # Curl inward toward palm (-hand_x_dorsal) around hand_y_front
            # Notice: rotation around hand_y_front by +s_ang moves hand_z -> hand_y_front x hand_z = -hand_x_dorsal (wait: check right-hand rule!)
            # Actually compute curl explicitly in (hand_z, hand_x_dorsal) plane so BOTH Left & Right curl inward!
            seg_z = (hand_z * math.cos(s_ang) - hand_x_dorsal * math.sin(s_ang)).normalized()
            seg_x = (hand_x_dorsal * math.cos(s_ang) + hand_z * math.sin(s_ang)).normalized()
            seg_y = seg_z.cross(seg_x).normalized()
            seg_frame = Matrix((seg_x, seg_y, seg_z)).transposed().to_4x4()
            seg_frame.translation = cur_pos

            seg_r = rad * (1.0 - 0.10 * s_idx)
            limb_shell(
                f"{h_prefix}_{fname}_{s_name}",
                seg_frame,
                length=s_len,
                profile_fn=lambda v, r=seg_r, last=(s_idx == 2): (
                    r * (0.30 if (last and v > 0.92) else (0.72 if (last and v > 0.72) else 0.92)),
                    r * (0.32 if (last and v > 0.92) else (0.76 if (last and v > 0.72) else 1.0)),
                    0.0,
                ),
                u_steps=14,
                v_steps=6 if s_idx == 2 else 4,
                u_closed=True,
                cap_ends=True,
                solidify=0.0,
                bevel=0.0004,
                subsurf=1,
                mat=mats["ceramic"] if s_idx < 2 else mats["ceramic_trim"],
                col_name=hand_col,
                power=2.2,
            )

            next_pos = cur_pos + seg_z * (s_len + 0.002)
            if s_idx < 2:
                pin = zlib_core.create_lathe_part(
                    f"{h_prefix}_{fname}_Pin_{s_idx + 1:02d}",
                    [(0.0, -seg_r * 0.9), (seg_r * 0.78, -seg_r * 0.9), (seg_r * 0.78, seg_r * 0.9), (0.0, seg_r * 0.9)],
                    segments=14,
                    center=next_pos,
                    rot_euler=hand_y_front.to_track_quat("Z", "X").to_euler(),
                )
                zlib_core.apply_hard_surface_stack(pin, mats["graphite"], hand_col, bevel_width=0.0003, subsurf_levels=1)
            cur_pos = next_pos

    # Opposable Articulated Thumb (ALWAYS forward +hand_y_front and inward -hand_x_dorsal)
    thumb_base = hand_pt(-0.006, 0.028, 0.028)
    th_knuck = zlib_core.create_lathe_part(
        f"{h_prefix}_Thumb_Knuckle",
        [(0.0, -0.009), (0.009, -0.005), (0.010, 0.0), (0.009, 0.005), (0.0, 0.009)],
        segments=16,
        center=thumb_base,
        rot_euler=hand_rot.to_euler(),
    )
    zlib_core.apply_hard_surface_stack(th_knuck, mats["graphite"], hand_col, bevel_width=0.0004, subsurf_levels=1)

    thumb_dir_1 = (hand_z * 0.72 + hand_y_front * 0.62 - hand_x_dorsal * 0.30).normalized()
    thumb_dir_2 = (hand_z * 0.86 + hand_y_front * 0.34 - hand_x_dorsal * 0.38).normalized()
    cur_t = thumb_base
    for t_idx, (t_name, t_dir, t_len, t_rad) in enumerate([("Proximal", thumb_dir_1, 0.028, 0.0085), ("Distal", thumb_dir_2, 0.024, 0.0075)]):
        t_frame = build_limb_frame(cur_t, cur_t + t_dir, forward_hint=-hand_x_dorsal)
        limb_shell(
            f"{h_prefix}_Thumb_{t_name}",
            t_frame,
            length=t_len,
            profile_fn=lambda v, r=t_rad, last=(t_idx == 1): (
                r * (0.32 if (last and v > 0.90) else (1.0 - 0.18 * v)),
                r * (0.34 if (last and v > 0.90) else (1.0 - 0.15 * v)),
                0.0,
            ),
            u_steps=14,
            v_steps=6 if t_idx == 1 else 4,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            bevel=0.0004,
            subsurf=1,
            mat=mats["ceramic"] if t_idx == 0 else mats["ceramic_trim"],
            col_name=hand_col,
        )
        cur_t = cur_t + t_dir * (t_len + 0.002)
        if t_idx == 0:
            t_pin = zlib_core.create_lathe_part(
                f"{h_prefix}_Thumb_Pin_01",
                [(0.0, -0.0072), (0.0068, -0.0072), (0.0068, 0.0072), (0.0, 0.0072)],
                segments=14,
                center=cur_t,
                rot_euler=hand_x_dorsal.to_track_quat("Z", "Y").to_euler(),
            )
            zlib_core.apply_hard_surface_stack(t_pin, mats["graphite"], hand_col, bevel_width=0.0003, subsurf_levels=1)


# ---------------------------------------------------------------------------
# 3. LEGS, KNEES & FUTURISTIC BOOTS (LEFT_LEG, RIGHT_LEG — grounded at Z=0)
# ---------------------------------------------------------------------------
def build_leg(side_name: str, x_sign: float, mats):
    leg_col = f"{side_name.upper()}_LEG"
    prefix = f"Leg_{side_name}"

    p_hip = Vector((x_sign * 0.125, 0.005, 0.875))
    p_knee = Vector((x_sign * 0.132, -0.012, 0.495))
    p_ank = Vector((x_sign * 0.136, 0.008, 0.105))

    # --- HIP JOINT BALL ---
    hip_ball = zlib_core.create_lathe_part(
        f"{prefix}_Hip_Ball",
        [(0.0, -0.044), (0.042, -0.028), (0.046, 0.0), (0.042, 0.028), (0.0, 0.044)],
        segments=32,
        center=p_hip,
    )
    zlib_core.apply_hard_surface_stack(hip_ball, mats["graphite"], leg_col, bevel_width=0.0008, subsurf_levels=1)

    # --- THIGH (p_hip -> p_knee) ---
    th_frame = build_limb_frame(p_hip, p_knee)
    th_len = (p_knee - p_hip).length

    limb_shell(
        f"{prefix}_Thigh_Core",
        th_frame,
        length=th_len,
        profile_fn=lambda v: (0.048 - 0.008 * v, 0.052 - 0.008 * v, 0.0),
        u_steps=30,
        v_steps=12,
        u_closed=True,
        cap_ends=True,
        solidify=0.0,
        bevel=0.0,
        subsurf=1,
        mat=mats["graphite"],
        col_name=leg_col,
    )

    # Front & Rear Ceramic Thigh Armour Shells (clean 3 mm lateral seams)
    for part_tag, th_a, th_b in [
        ("Front", -math.pi * 0.46, math.pi * 0.46),
        ("Rear", math.pi * 0.54, math.pi * 1.46),
    ]:
        limb_shell(
            f"{prefix}_Thigh_Armor_{part_tag}",
            th_frame,
            length=th_len * 0.80,
            profile_fn=lambda v: (
                0.064 * (1.0 - 0.16 * v) + 0.008 * math.sin(v * math.pi),
                0.068 * (1.0 - 0.16 * v) + 0.008 * math.sin(v * math.pi),
                0.0,
            ),
            theta_range=(th_a, th_b),
            u_steps=18,
            v_steps=12,
            u_closed=False,
            solidify=0.0065,
            bevel=0.0014,
            mat=mats["ceramic"],
            col_name=leg_col,
        )
        bpy.data.objects[f"{prefix}_Thigh_Armor_{part_tag}"].location += (p_knee - p_hip).normalized() * (th_len * 0.10)

    # Lateral Aluminium Thigh Accent & Actuator
    th_side_x = th_frame.to_3x3() @ Vector((x_sign, 0.0, 0.0))
    for idx, z_f in enumerate([0.35, 0.65]):
        pos = p_hip.lerp(p_knee, z_f) + th_side_x.normalized() * 0.056
        zlib_core.create_hex_fastener(
            f"{prefix}_Thigh_Fastener_{idx + 1:02d}",
            location=pos,
            normal_rot=th_side_x.normalized().to_track_quat("Z", "Y").to_euler(),
            radius=0.006,
            depth=0.0035,
            mat=mats["aluminium"],
            col_name=leg_col,
        )

    # --- KNEE MECHANISM (p_knee) ---
    kn_rot = Vector((1.0, 0.0, 0.0)).to_track_quat("Z", "Y").to_euler()
    kn_drum = zlib_core.create_lathe_part(
        f"{prefix}_Knee_Drum",
        [(0.0, -0.046), (0.044, -0.046), (0.048, -0.022), (0.042, 0.0), (0.048, 0.022), (0.044, 0.046), (0.0, 0.046)],
        segments=36,
        center=p_knee,
        rot_euler=kn_rot,
    )
    zlib_core.apply_hard_surface_stack(kn_drum, mats["graphite"], leg_col, bevel_width=0.001, subsurf_levels=1)

    for cap_tag, x_off in [("Outer", x_sign * 0.046), ("Inner", -x_sign * 0.046)]:
        bcap = zlib_core.create_lathe_part(
            f"{prefix}_Knee_Bearing_{cap_tag}",
            [(0.0, -0.006), (0.034, -0.006), (0.036, 0.004), (0.026, 0.010), (0.0, 0.010)],
            segments=32,
            center=p_knee + Vector((x_off, 0.0, 0.0)),
            rot_euler=Vector((1.0 if x_off > 0 else -1.0, 0.0, 0.0)).to_track_quat("Z", "Y").to_euler(),
        )
        zlib_core.apply_hard_surface_stack(bcap, mats["aluminium"], leg_col, bevel_width=0.0008, subsurf_levels=1)

    # Front Ceramic Patella Knee Cap Guard
    kn_cap_frame = build_limb_frame(p_knee + Vector((0.0, 0.0, 0.048)), p_knee + Vector((0.0, 0.0, -0.048)))
    limb_shell(
        f"{prefix}_Knee_Patella_Cap",
        kn_cap_frame,
        length=0.096,
        profile_fn=lambda v: (0.044 + 0.008 * math.sin(v * math.pi), 0.052 + 0.012 * math.sin(v * math.pi), 0.0),
        theta_range=(-0.62, 0.62),
        u_steps=14,
        v_steps=8,
        u_closed=False,
        solidify=0.0065,
        bevel=0.0015,
        mat=mats["ceramic"],
        col_name=leg_col,
    )

    # --- SHIN & CALF (p_knee -> p_ank) ---
    sh_frame_leg = build_limb_frame(p_knee, p_ank)
    sh_len = (p_ank - p_knee).length

    limb_shell(
        f"{prefix}_Shin_Core",
        sh_frame_leg,
        length=sh_len,
        profile_fn=lambda v: (0.040 - 0.010 * v, 0.044 - 0.011 * v, 0.0),
        u_steps=28,
        v_steps=12,
        u_closed=True,
        cap_ends=True,
        solidify=0.0,
        bevel=0.0,
        subsurf=1,
        mat=mats["graphite"],
        col_name=leg_col,
    )

    # Sculpted Front Ceramic Shin Armor & Rear Calf Shell
    limb_shell(
        f"{prefix}_Shin_Armor_Front",
        sh_frame_leg,
        length=sh_len * 0.80,
        profile_fn=lambda v: (
            0.056 * (1.0 - 0.25 * v) + 0.007 * math.sin(v * math.pi * 0.8),
            0.062 * (1.0 - 0.26 * v) + 0.008 * math.sin(v * math.pi * 0.8),
            0.0,
        ),
        theta_range=(-0.95, 0.95),
        u_steps=18,
        v_steps=14,
        u_closed=False,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
        col_name=leg_col,
    )
    bpy.data.objects[f"{prefix}_Shin_Armor_Front"].location += (p_ank - p_knee).normalized() * (sh_len * 0.10)

    limb_shell(
        f"{prefix}_Shin_Calf_Armor",
        sh_frame_leg,
        length=sh_len * 0.72,
        profile_fn=lambda v: (
            0.058 * (1.0 - 0.28 * v) + 0.012 * math.sin(v * math.pi * 0.65),
            0.065 * (1.0 - 0.28 * v) + 0.014 * math.sin(v * math.pi * 0.65),
            0.0,
        ),
        theta_range=(1.10, 2.0 * math.pi - 1.10),
        u_steps=18,
        v_steps=12,
        u_closed=False,
        solidify=0.006,
        bevel=0.0014,
        mat=mats["ceramic_trim"],
        col_name=leg_col,
    )
    bpy.data.objects[f"{prefix}_Shin_Calf_Armor"].location += (p_ank - p_knee).normalized() * (sh_len * 0.11)

    # Rear Calf Piston & Cable
    p0_c = p_knee + Vector((0.0, 0.044, -0.060))
    p1_c = p_ank + Vector((0.0, 0.032, 0.050))
    mid_c = (p0_c + p1_c) * 0.5
    vec_c = p1_c - p0_c
    rot_c = vec_c.normalized().to_track_quat("Z", "Y").to_euler()
    calf_cyl = zlib_core.create_lathe_part(
        f"{prefix}_Calf_Damper_Body",
        [(0.0, -vec_c.length * 0.45), (0.010, -vec_c.length * 0.45), (0.010, 0.01), (0.0, 0.01)],
        segments=18,
        center=mid_c,
        rot_euler=rot_c,
    )
    zlib_core.apply_hard_surface_stack(calf_cyl, mats["graphite"], leg_col, bevel_width=0.0005, subsurf_levels=1)
    calf_rod = zlib_core.create_lathe_part(
        f"{prefix}_Calf_Damper_Rod",
        [(0.0, 0.0), (0.0055, 0.0), (0.0055, vec_c.length * 0.48), (0.0, vec_c.length * 0.48)],
        segments=16,
        center=mid_c,
        rot_euler=rot_c,
    )
    zlib_core.apply_hard_surface_stack(calf_rod, mats["aluminium"], leg_col, bevel_width=0.0004, subsurf_levels=1)

    # --- ANKLE BEARING & FUTURISTIC BOOT (grounded cleanly at Z = 0.000) ---
    ank_drum = zlib_core.create_lathe_part(
        f"{prefix}_Ankle_Bearing",
        [(0.0, -0.044), (0.034, -0.044), (0.036, -0.015), (0.031, 0.0), (0.036, 0.015), (0.034, 0.044), (0.0, 0.044)],
        segments=32,
        center=p_ank,
        rot_euler=kn_rot,
    )
    zlib_core.apply_hard_surface_stack(ank_drum, mats["graphite"], leg_col, bevel_width=0.0008, subsurf_levels=1)

    for cap_tag, x_off in [("Outer", x_sign * 0.044), ("Inner", -x_sign * 0.044)]:
        acap = zlib_core.create_lathe_part(
            f"{prefix}_Ankle_Cap_{cap_tag}",
            [(0.0, -0.005), (0.025, -0.005), (0.027, 0.004), (0.018, 0.009), (0.0, 0.009)],
            segments=28,
            center=p_ank + Vector((x_off, 0.0, 0.0)),
            rot_euler=Vector((1.0 if x_off > 0 else -1.0, 0.0, 0.0)).to_track_quat("Z", "Y").to_euler(),
        )
        zlib_core.apply_hard_surface_stack(acap, mats["aluminium"], leg_col, bevel_width=0.0006, subsurf_levels=1)

    # Boot geometry centered laterally at x_foot = p_ank.x, resting at Z = 0.000
    x_f = p_ank.x
    y_f = -0.028  # shifts foot forward naturally (-Y)

    def boot_loft(name, z0, z1, rx0, rx1, ry0, ry1, y_off=0.0, mat=None, power=2.5, bevel=0.0012):
        def fn(uf, vf):
            th = 2.0 * math.pi * uf
            zz = z0 + (z1 - z0) * vf
            rx = rx0 + (rx1 - rx0) * vf
            ry = ry0 + (ry1 - ry0) * vf
            x_d, y_d = math.sin(th), -math.cos(th)
            exp = 2.0 / power
            px = x_f + math.copysign(abs(x_d) ** exp, x_d) * rx
            py = y_f + y_off + math.copysign(abs(y_d) ** exp, y_d) * ry
            return Vector((px, py, zz))

        obj = zlib_core.create_lofted_shell(
            name, fn, u_steps=36, v_steps=6, u_closed=True, cap_bottom=True, cap_top=True
        )
        zlib_core.apply_hard_surface_stack(obj, mat, leg_col, bevel_width=bevel, subsurf_levels=2)
        return obj

    # Layer 1: Flat Rubber Ground Outsole (Z = 0.000 to 0.022 — exact Z=0 ground contact!)
    boot_loft(
        f"{prefix}_Boot_Outsole", 0.000, 0.022, 0.056, 0.058, 0.122, 0.124, y_off=0.0, mat=mats["rubber"], power=2.7, bevel=0.001
    )
    # Layer 2: Graphite Midsole Chassis (Z = 0.020 to 0.044)
    boot_loft(
        f"{prefix}_Boot_Midsole", 0.020, 0.044, 0.054, 0.050, 0.118, 0.110, y_off=0.004, mat=mats["graphite"], power=2.6, bevel=0.001
    )
    # Layer 3: Sculpted Ceramic Rounded Toe Cap (Z = 0.040 to 0.092, forward half)
    boot_loft(
        f"{prefix}_Boot_Toe_Armor", 0.040, 0.088, 0.049, 0.038, 0.082, 0.054, y_off=-0.026, mat=mats["ceramic"], power=2.3, bevel=0.0014
    )
    # Layer 4: Instep Bridge Collar & Rear Heel Stabilizer
    boot_loft(
        f"{prefix}_Boot_Instep_Bridge", 0.044, 0.106, 0.045, 0.039, 0.068, 0.048, y_off=0.024, mat=mats["ceramic"], power=2.4, bevel=0.0014
    )
    boot_loft(
        f"{prefix}_Boot_Heel_Stabilizer", 0.038, 0.098, 0.047, 0.042, 0.044, 0.036, y_off=0.068, mat=mats["ceramic_trim"], power=2.5, bevel=0.0012
    )


def build_all_limbs_and_pelvis(mats):
    build_pelvis(mats)
    build_arm_and_hand("Left", 1.0, mats)
    build_arm_and_hand("Right", -1.0, mats)
    build_leg("Left", 1.0, mats)
    build_leg("Right", -1.0, mats)


def main():
    zlib_core.reset_scene()
    zlib_core.ensure_collections()
    mats = zlib_core.build_material_library()
    stage02.build_head_and_neck(mats)
    stage03.build_torso(mats)
    build_all_limbs_and_pelvis(mats)

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)

    blend_path = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Robot_Body.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    report = zlib_core.audit_scene()
    print("=== STAGE 04 FULL BODY AUDIT ===")
    for k, v in report.items():
        print(f"  {k}: {v}")

    cam = zlib_core.setup_preview_lighting_and_camera(
        target=(0.0, 0.0, 0.90), cam_loc=(0.0, -2.95, 0.95), lens=50.0, res=768, samples=24
    )
    zlib_core.render_camera_view(
        cam, (0.0, -2.95, 0.95), (0.0, 0.0, 0.90), os.path.join(zlib_core.RENDERS_DIR, "stage4_body_front.png"), lens=50.0
    )
    zlib_core.render_camera_view(
        cam, (2.95, 0.0, 0.95), (0.0, 0.0, 0.90), os.path.join(zlib_core.RENDERS_DIR, "stage4_body_side.png"), lens=50.0
    )
    zlib_core.render_camera_view(
        cam, (-2.10, -2.15, 1.05), (0.0, 0.0, 0.90), os.path.join(zlib_core.RENDERS_DIR, "stage4_body_threequarter.png"), lens=50.0
    )
    print("Stage 04 renders complete.")


if __name__ == "__main__":
    main()
