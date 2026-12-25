"""
Stage 02: Build Zentrio Robot Head, Helmet, Face Visor & Mechanical Neck.
Produces blender/Zentrio_Robot_Head.blend and stage2 preview renders.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core


# ---------------------------------------------------------------------------
# Parametric Helmet Surface Definition
# ---------------------------------------------------------------------------
HEAD_CENTER = Vector((0.0, 0.0, 1.628))


def helmet_point(theta: float, phi: float, scale: float = 1.0, visor_push: float = 0.0) -> Vector:
    """
    Evaluate a sculpted futuristic AI helmet surface point.
    theta: -pi..pi around Z (0 = front -Y, +pi/2 = left +X, pi = back +Y)
    phi:   -pi/2..pi/2 from bottom chin to top crown
    """
    rx_base = 0.168
    ry_base = 0.172
    rz_base = 0.170

    # Upper cranium sleek and fuller; lower jaw gracefully tapered
    t_lat = 0.82 + 0.21 * math.cos(phi - 0.15)
    if phi < 0.0:
        t_lat *= 1.0 - 0.22 * abs(math.sin(phi)) ** 1.35

    # Slight sleek rearward occipital sweep
    y_shift = 0.012 * math.cos(phi * 0.9) + 0.008 * max(0.0, math.sin(phi))
    front_factor = max(0.0, math.cos(theta))
    back_factor = max(0.0, -math.cos(theta))

    rx = rx_base * t_lat * scale
    ry = ry_base * (0.88 + 0.14 * math.cos(phi - 0.08)) * scale
    if back_factor > 0.1:
        ry *= 1.0 + 0.05 * back_factor * max(0.0, math.cos(phi))
    if phi < -0.10 and front_factor > 0.15:
        ry *= 1.0 - 0.18 * front_factor * min(1.0, (-0.10 - phi) / 0.85)

    # Squircle cross-section in XY for crisp industrial design curvature
    c_phi = math.cos(phi)
    x = math.sin(theta)
    y = -math.cos(theta)
    exp = 2.0 / 2.35
    px = math.copysign(abs(x) ** exp, x) * rx * c_phi
    py = math.copysign(abs(y) ** exp, y) * ry * c_phi + y_shift

    s_phi = math.sin(phi)
    pz = math.copysign(abs(s_phi) ** 0.94, s_phi) * rz_base * scale

    if visor_push != 0.0 and front_factor > 0.0:
        py += visor_push * (front_factor ** 1.25)

    return HEAD_CENTER + Vector((px, py, pz))


def _create_panel_mesh(
    name: str,
    theta_range,
    phi_range,
    u_steps: int,
    v_steps: int,
    scale: float = 1.0,
    solidify: float = 0.006,
    bevel: float = 0.0018,
    subsurf: int = 2,
    mat=None,
    col_name: str = "HEAD",
    visor_cut: bool = False,
):
    """Build an independent quad helmet panel with exact seam spacing."""
    def fn(uf, vf):
        th = theta_range[0] + (theta_range[1] - theta_range[0]) * uf
        ph = phi_range[0] + (phi_range[1] - phi_range[0]) * vf
        pt = helmet_point(th, ph, scale=scale)
        if visor_cut:
            # Smoothly recess near visor border if needed
            pass
        return pt

    obj = zlib_core.create_lofted_shell(
        name=name,
        rings_fn=fn,
        u_steps=u_steps,
        v_steps=v_steps,
        u_closed=False,
        v_closed=False,
        u_range=(0.0, 1.0),
        v_range=(0.0, 1.0),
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


def build_head_and_neck(mats):
    """Construct the complete Stage 02 Head, Face Visor, Ear Modules, and Neck."""
    # -----------------------------------------------------------------------
    # 1. INNER DARK STRUCTURAL CHASSIS (visible inside panel seams & visor bay)
    # -----------------------------------------------------------------------
    def inner_skull_fn(uf, vf):
        th = -math.pi + 2.0 * math.pi * uf
        ph = -math.pi * 0.44 + (math.pi * 0.90) * vf
        # Push front visor zone inward so visor sits recessed
        visor_mask = 0.0
        if abs(th) < 0.95 and -0.45 < ph < 0.42:
            wx = max(0.0, 1.0 - (abs(th) / 0.95) ** 2.4)
            wz = max(0.0, 1.0 - (abs(ph + 0.02) / 0.44) ** 2.4)
            visor_mask = 0.018 * wx * wz
        return helmet_point(th, ph, scale=0.955, visor_push=visor_mask)

    inner_skull = zlib_core.create_lofted_shell(
        "Helmet_Inner_Chassis",
        inner_skull_fn,
        u_steps=48,
        v_steps=28,
        u_closed=True,
        v_closed=False,
        cap_bottom=True,
        cap_top=True,
    )
    zlib_core.apply_hard_surface_stack(
        inner_skull,
        mat=mats["graphite"],
        col_name="HEAD",
        solidify_thickness=0.0,
        bevel_width=0.0,
        subsurf_levels=2,
        weighted_normal=True,
    )

    # -----------------------------------------------------------------------
    # 2. OUTER HELMET CERAMIC PANELS (tight ~2.5-3 mm industrial seams, zero overlap)
    # -----------------------------------------------------------------------
    # Top Center Crown Crest
    _create_panel_mesh(
        "Helmet_Crown_Center",
        theta_range=(-0.29, 0.29),
        phi_range=(0.50, 1.38),
        u_steps=14,
        v_steps=20,
        scale=1.005,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Crown Side Wings (start cleanly at phi=0.50 above Brow Hood -> zero overlap)
    _create_panel_mesh(
        "Helmet_Crown_Left",
        theta_range=(0.315, 1.60),
        phi_range=(0.50, 1.34),
        u_steps=20,
        v_steps=16,
        scale=1.00,
        solidify=0.006,
        bevel=0.0014,
        mat=mats["ceramic"],
    )
    _create_panel_mesh(
        "Helmet_Crown_Right",
        theta_range=(-1.60, -0.315),
        phi_range=(0.50, 1.34),
        u_steps=20,
        v_steps=16,
        scale=1.00,
        solidify=0.006,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Top Occipital Cap (closes top crown smoothly across left/center/right)
    _create_panel_mesh(
        "Helmet_Crown_Cap_Rear",
        theta_range=(-1.60, 1.60),
        phi_range=(1.365, 1.56),
        u_steps=28,
        v_steps=8,
        scale=0.998,
        solidify=0.0055,
        bevel=0.0012,
        mat=mats["ceramic_trim"],
    )

    # Continuous Forehead Brow Hood Band (wraps from -1.60 to +1.60 -> clean seam above cheeks)
    _create_panel_mesh(
        "Helmet_Brow_Hood",
        theta_range=(-1.60, 1.60),
        phi_range=(0.335, 0.475),
        u_steps=34,
        v_steps=6,
        scale=1.003,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Aluminium Brow Accent Strip tucked cleanly above visor
    _create_panel_mesh(
        "Helmet_Brow_Trim_Bar",
        theta_range=(-0.80, 0.80),
        phi_range=(0.30, 0.33),
        u_steps=22,
        v_steps=4,
        scale=0.996,
        solidify=0.0045,
        bevel=0.0008,
        mat=mats["aluminium"],
    )

    # Cheek & Temple Armour Wings (wrap tightly around visor sides down to jaw)
    _create_panel_mesh(
        "Helmet_Cheek_Left",
        theta_range=(0.82, 1.60),
        phi_range=(-0.74, 0.31),
        u_steps=16,
        v_steps=20,
        scale=1.002,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )
    _create_panel_mesh(
        "Helmet_Cheek_Right",
        theta_range=(-1.60, -0.82),
        phi_range=(-0.74, 0.31),
        u_steps=16,
        v_steps=20,
        scale=1.002,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Lower Jaw / Chin Guard (meets Cheek wings cleanly with 3 mm seam)
    _create_panel_mesh(
        "Helmet_Jaw_Guard",
        theta_range=(-0.79, 0.79),
        phi_range=(-0.76, -0.32),
        u_steps=24,
        v_steps=12,
        scale=1.002,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Chin Satin Trim Accent
    _create_panel_mesh(
        "Helmet_Chin_Trim",
        theta_range=(-0.64, 0.64),
        phi_range=(-0.95, -0.785),
        u_steps=18,
        v_steps=5,
        scale=0.996,
        solidify=0.005,
        bevel=0.001,
        mat=mats["ceramic_trim"],
    )

    # Rear Cranial / Occipital Main Shell (meets Crown & Cheek at +-1.63 rad -> 3 mm seam)
    _create_panel_mesh(
        "Helmet_Rear_Shell",
        theta_range=(1.63, 2.0 * math.pi - 1.63),
        phi_range=(-0.68, 1.36),
        u_steps=32,
        v_steps=24,
        scale=1.002,
        solidify=0.0065,
        bevel=0.0014,
        mat=mats["ceramic"],
    )

    # Lower Rear Neck-Cutout Cowl
    _create_panel_mesh(
        "Helmet_Rear_Lower_Cowl",
        theta_range=(1.63, 2.0 * math.pi - 1.63),
        phi_range=(-0.95, -0.705),
        u_steps=24,
        v_steps=6,
        scale=0.994,
        solidify=0.0055,
        bevel=0.0012,
        mat=mats["ceramic_trim"],
    )

    # Rear Vent Louvers & Aluminium Spine Strip
    for idx, phi_v in enumerate([-0.32, -0.22, -0.12, -0.02]):
        _create_panel_mesh(
            f"Helmet_Rear_Vent_Louver_{idx + 1:02d}",
            theta_range=(math.pi - 0.34, math.pi + 0.34),
            phi_range=(phi_v, phi_v + 0.055),
            u_steps=12,
            v_steps=3,
            scale=1.012,
            solidify=0.004,
            bevel=0.0008,
            subsurf=1,
            mat=mats["graphite"],
        )

    _create_panel_mesh(
        "Helmet_Rear_Spine_Accent",
        theta_range=(math.pi - 0.09, math.pi + 0.09),
        phi_range=(0.10, 1.15),
        u_steps=6,
        v_steps=16,
        scale=1.014,
        solidify=0.0045,
        bevel=0.001,
        subsurf=1,
        mat=mats["aluminium"],
    )

    # Helmet Panel Fasteners (6 recessed socket bolts)
    fastener_coords = [
        ("Helmet_Fastener_Brow_L", 0.30, 0.42),
        ("Helmet_Fastener_Brow_R", -0.30, 0.42),
        ("Helmet_Fastener_Temple_L", 1.56, 0.36),
        ("Helmet_Fastener_Temple_R", -1.56, 0.36),
        ("Helmet_Fastener_Rear_L", 2.15, -0.58),
        ("Helmet_Fastener_Rear_R", -2.15, -0.58),
    ]
    for fname, th, ph in fastener_coords:
        pos = helmet_point(th, ph, scale=1.003)
        nrm = (pos - HEAD_CENTER).normalized()
        rot = nrm.to_track_quat("Z", "Y").to_euler()
        zlib_core.create_hex_fastener(
            fname, location=pos, normal_rot=rot, radius=0.0048, depth=0.003, mat=mats["aluminium"], col_name="HEAD"
        )

    # -----------------------------------------------------------------------
    # 3. RECESSED CURVED BLACK GLASS VISOR & FACE DISPLAY (FACE collection)
    # -----------------------------------------------------------------------
    def visor_point(uf: float, vf: float, depth_offset: float = 0.0, clamp_uv: bool = True) -> Vector:
        """
        Custom rounded-rectangle curved visor surface recessed smoothly into the front helmet.
        uf, vf in [-1, 1]
        """
        rx = 0.130
        rz = 0.070
        corner_p = 3.2
        r_len = (abs(uf) ** corner_p + abs(vf) ** corner_p) ** (1.0 / corner_p)
        if clamp_uv and r_len > 1.0:
            uf_c = uf / r_len
            vf_c = vf / r_len
        else:
            uf_c, vf_c = uf, vf

        x = uf_c * rx
        z_local = vf_c * rz + 0.002
        y_curve = -0.149 + 0.036 * (uf_c ** 2) + 0.015 * (vf_c ** 2) + depth_offset
        return HEAD_CENTER + Vector((x, y_curve, z_local))

    def build_visor_disc(name, depth_offset, steps_u=56, steps_v=10, scale_uv=1.0):
        def disc_fn(uf, vf):
            ang = 2.0 * math.pi * uf
            c, s = math.cos(ang), math.sin(ang)
            exp = 2.0 / 3.4
            ux = math.copysign(abs(c) ** exp, c) * vf * scale_uv
            vz = math.copysign(abs(s) ** exp, s) * vf * scale_uv
            return visor_point(ux, vz, depth_offset=depth_offset)

        return zlib_core.create_lofted_shell(
            name,
            disc_fn,
            u_steps=steps_u,
            v_steps=steps_v,
            u_closed=True,
            v_closed=False,
            cap_bottom=True,
            v_range=(0.08, 1.0),
        )

    # Dark Obsidian Black Glass Visor Surface (deep obsidian with crisp clearcoat)
    visor_screen = build_visor_disc("Face_Visor_Black_Glass", depth_offset=0.002, steps_u=56, steps_v=10, scale_uv=1.00)
    zlib_core.apply_hard_surface_stack(
        visor_screen,
        mat=mats["black_glass"],
        col_name="FACE",
        solidify_thickness=0.0035,
        bevel_width=0.0008,
        subsurf_levels=2,
        weighted_normal=True,
    )

    # Separate Visor Display Frame & Rubber Gasket (seals visor cleanly inside cheek/jaw recess)
    def build_visor_ring(name, inner_s, outer_s, y_off, thick, mat, bevel=0.0008):
        def ring_fn(uf, vf):
            ang = 2.0 * math.pi * uf
            c, s = math.cos(ang), math.sin(ang)
            exp = 2.0 / 3.4
            ux = math.copysign(abs(c) ** exp, c)
            vz = math.copysign(abs(s) ** exp, s)
            sc = inner_s + (outer_s - inner_s) * vf
            return visor_point(ux * sc, vz * sc, depth_offset=y_off, clamp_uv=False)

        obj = zlib_core.create_lofted_shell(
            name, ring_fn, u_steps=56, v_steps=2, u_closed=True, v_closed=False
        )
        zlib_core.apply_hard_surface_stack(
            obj, mat=mat, col_name="FACE", solidify_thickness=thick, bevel_width=bevel, subsurf_levels=2
        )
        return obj

    build_visor_ring("Face_Visor_Gasket", inner_s=0.975, outer_s=1.02, y_off=0.0005, thick=0.005, mat=mats["rubber"], bevel=0.0006)
    build_visor_ring("Face_Visor_Bezel_Frame", inner_s=1.01, outer_s=1.055, y_off=-0.001, thick=0.006, mat=mats["graphite"], bevel=0.0008)

    # -----------------------------------------------------------------------
    # 4. DIGITAL FACIAL EXPRESSIONS (FACE collection — separate for animation)
    # -----------------------------------------------------------------------
    def create_curved_eye(name: str, x_sign: float, mat, scale_xy=(1.0, 1.0), y_depth=0.0010):
        """Friendly arched expressive digital eye mapped cleanly onto visor curvature."""
        def eye_fn(uf, vf):
            # Pill/arch cross section around perimeter
            ang = 2.0 * math.pi * uf
            # Arch bend for friendly expression
            ex_local = math.cos(ang) * 0.024 * scale_xy[0]
            ez_local = math.sin(ang) * 0.017 * scale_xy[1] + 0.0065 * (1.0 - (math.cos(ang) ** 2))
            ex_local *= vf
            ez_local *= vf
            # Convert to visor UV
            u_vis = (x_sign * 0.048 + ex_local) / 0.130
            v_vis = (0.014 + ez_local) / 0.070
            return visor_point(u_vis, v_vis, depth_offset=y_depth)

        obj = zlib_core.create_lofted_shell(
            name, eye_fn, u_steps=32, v_steps=3, u_closed=True, v_closed=False, cap_bottom=True
        )
        zlib_core.apply_hard_surface_stack(
            obj, mat=mat, col_name="FACE", solidify_thickness=0.0012, bevel_width=0.0004, subsurf_levels=1
        )
        return obj

    create_curved_eye("Face_Eye_Left", x_sign=1.0, mat=mats["cyan"], scale_xy=(1.0, 1.0), y_depth=0.0007)
    create_curved_eye("Face_Eye_Right", x_sign=-1.0, mat=mats["cyan"], scale_xy=(1.0, 1.0), y_depth=0.0007)
    create_curved_eye("Face_Eye_Halo_Left", x_sign=1.0, mat=mats["cyan_soft"], scale_xy=(1.18, 1.18), y_depth=0.0012)
    create_curved_eye("Face_Eye_Halo_Right", x_sign=-1.0, mat=mats["cyan_soft"], scale_xy=(1.18, 1.18), y_depth=0.0012)

    # Friendly Curved Digital Mouth Arc
    def mouth_fn(uf, vf):
        t = (uf - 0.5) * 2.0  # -1..1
        mx = t * 0.030
        mz = -0.028 + 0.008 * (t ** 2) + (vf - 0.5) * 0.0048
        return visor_point(mx / 0.130, mz / 0.070, depth_offset=0.0008)

    mouth = zlib_core.create_lofted_shell(
        "Face_Mouth_Smile", mouth_fn, u_steps=20, v_steps=2, u_closed=False, v_closed=False
    )
    zlib_core.apply_hard_surface_stack(
        mouth, mat=mats["cyan"], col_name="FACE", solidify_thickness=0.001, bevel_width=0.0004, subsurf_levels=2
    )

    # Small Interface HUD Indicators (cheeks / side ticks)
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        for idx, z_off in enumerate([-0.005, 0.004, 0.013]):
            def tick_fn(uf, vf, xs=x_sign, zo=z_off):
                tx = xs * (0.095 + (uf - 0.5) * 0.011)
                tz = zo + (vf - 0.5) * 0.0028
                return visor_point(tx / 0.130, tz / 0.070, depth_offset=0.0009)

            tick = zlib_core.create_lofted_shell(
                f"Face_HUD_Indicator_{side_name}_{idx + 1:02d}",
                tick_fn,
                u_steps=6,
                v_steps=2,
                u_closed=False,
                v_closed=False,
            )
            zlib_core.apply_hard_surface_stack(
                tick, mat=mats["cyan_soft"], col_name="FACE", solidify_thickness=0.0008, bevel_width=0.0003, subsurf_levels=1
            )

    # -----------------------------------------------------------------------
    # 5. SIDE EAR MODULES (Left +X and Right -X)
    # -----------------------------------------------------------------------
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        ear_center = HEAD_CENTER + Vector((x_sign * 0.163, 0.014, -0.010))
        # Orient lathe Z axis outward along +X (Left) or -X (Right)
        rot_y = math.pi / 2.0 if x_sign > 0 else -math.pi / 2.0
        ear_rot = (0.0, rot_y, 0.0)

        # Dark internal housing & gasket
        base = zlib_core.create_lathe_part(
            f"Helmet_Ear_Housing_{side_name}",
            [(0.0, -0.016), (0.056, -0.016), (0.058, 0.002), (0.048, 0.006), (0.0, 0.006)],
            segments=40,
            center=ear_center,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(base, mats["graphite"], "HEAD", bevel_width=0.001, subsurf_levels=1)

        gasket = zlib_core.create_lathe_part(
            f"Helmet_Ear_Gasket_{side_name}",
            [(0.046, 0.001), (0.055, 0.001), (0.055, 0.007), (0.046, 0.007)],
            segments=40,
            center=ear_center,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(gasket, mats["rubber"], "HEAD", bevel_width=0.0006, subsurf_levels=1)

        # Cyan Illuminated LED Ring
        led = zlib_core.create_lathe_part(
            f"Helmet_Ear_Cyan_Ring_{side_name}",
            [(0.041, 0.004), (0.0465, 0.004), (0.0465, 0.010), (0.041, 0.010)],
            segments=40,
            center=ear_center,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(led, mats["cyan"], "HEAD", bevel_width=0.0006, subsurf_levels=1)

        # Machined Aluminium Bearing Collar
        collar = zlib_core.create_lathe_part(
            f"Helmet_Ear_Bearing_{side_name}",
            [(0.025, 0.006), (0.041, 0.006), (0.041, 0.012), (0.032, 0.015), (0.025, 0.015)],
            segments=36,
            center=ear_center,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(collar, mats["aluminium"], "HEAD", bevel_width=0.0008, subsurf_levels=1)

        # Outer Sculpted Ceramic Ear Cap
        cap = zlib_core.create_lathe_part(
            f"Helmet_Ear_Cap_{side_name}",
            [(0.0, 0.022), (0.024, 0.021), (0.037, 0.016), (0.040, 0.011), (0.028, 0.009), (0.0, 0.009)],
            segments=40,
            center=ear_center,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(cap, mats["ceramic"], "HEAD", bevel_width=0.001, subsurf_levels=2)

    # -----------------------------------------------------------------------
    # 6. MECHANICAL NECK ASSEMBLY (NECK collection — Z = 1.375 to 1.485)
    # -----------------------------------------------------------------------
    neck_xy = (0.0, 0.012)

    # Cranial Lower Ball-Socket Mount
    skull_mount = zlib_core.create_lathe_part(
        "Neck_Cranial_Mount",
        [(0.0, 1.452), (0.058, 1.452), (0.064, 1.470), (0.052, 1.486), (0.0, 1.486)],
        segments=36,
        center=(neck_xy[0], neck_xy[1], 0.0),
    )
    zlib_core.apply_hard_surface_stack(skull_mount, mats["graphite"], "NECK", bevel_width=0.001, subsurf_levels=1)

    # Central Machined Aluminium Pivot Shaft
    pivot_shaft = zlib_core.create_lathe_part(
        "Neck_Pivot_Shaft",
        [(0.0, 1.385), (0.034, 1.385), (0.034, 1.420), (0.028, 1.425), (0.028, 1.456), (0.036, 1.462), (0.0, 1.462)],
        segments=32,
        center=(neck_xy[0], neck_xy[1], 0.0),
    )
    zlib_core.apply_hard_surface_stack(pivot_shaft, mats["aluminium"], "NECK", bevel_width=0.0008, subsurf_levels=1)

    # Flexible Articulated Neck Bellows / Discs (4 stacked rings)
    for idx in range(4):
        z_ring = 1.404 + idx * 0.0135
        r_ring = 0.044 - idx * 0.0018
        mat_ring = mats["rubber"] if idx % 2 == 0 else mats["graphite"]
        disc = zlib_core.create_lathe_part(
            f"Neck_Flex_Joint_Ring_{idx + 1:02d}",
            [(0.026, z_ring - 0.0045), (r_ring, z_ring - 0.0045), (r_ring + 0.003, z_ring), (r_ring, z_ring + 0.0045), (0.026, z_ring + 0.0045)],
            segments=32,
            center=(neck_xy[0], neck_xy[1], 0.0),
        )
        zlib_core.apply_hard_surface_stack(disc, mat_ring, "NECK", bevel_width=0.0007, subsurf_levels=1)

    # Base Rotational Bearing & Ceramic Collar Ring
    bearing = zlib_core.create_lathe_part(
        "Neck_Rotational_Bearing",
        [(0.032, 1.382), (0.066, 1.382), (0.068, 1.394), (0.056, 1.402), (0.032, 1.402)],
        segments=40,
        center=(neck_xy[0], neck_xy[1], 0.0),
    )
    zlib_core.apply_hard_surface_stack(bearing, mats["graphite"], "NECK", bevel_width=0.001, subsurf_levels=1)

    collar_guard = zlib_core.create_lathe_part(
        "Neck_Protective_Collar",
        [(0.058, 1.376), (0.084, 1.376), (0.088, 1.386), (0.074, 1.398), (0.058, 1.398)],
        segments=44,
        center=(neck_xy[0], neck_xy[1], 0.0),
    )
    zlib_core.apply_hard_surface_stack(collar_guard, mats["ceramic"], "NECK", bevel_width=0.0015, subsurf_levels=2)

    # Lateral Neck Hydraulic Actuators & Cables (Left & Right)
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        # Angled piston cylinder + chrome rod
        p0 = Vector((x_sign * 0.048, 0.004, 1.392))
        p1 = Vector((x_sign * 0.038, 0.008, 1.464))
        mid = (p0 + p1) * 0.5
        vec = p1 - p0
        length = vec.length
        rot = vec.normalized().to_track_quat("Z", "Y").to_euler()

        piston = zlib_core.create_lathe_part(
            f"Neck_Actuator_Body_{side_name}",
            [(0.0, -length * 0.45), (0.0095, -length * 0.45), (0.0095, 0.005), (0.0, 0.005)],
            segments=20,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(piston, mats["graphite"], "NECK", bevel_width=0.0005, subsurf_levels=1)

        rod = zlib_core.create_lathe_part(
            f"Neck_Actuator_Rod_{side_name}",
            [(0.0, -0.002), (0.0052, -0.002), (0.0052, length * 0.48), (0.0, length * 0.48)],
            segments=18,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(rod, mats["aluminium"], "NECK", bevel_width=0.0004, subsurf_levels=1)

        # Curved posterior hydraulic/data cable
        pts = [
            (x_sign * 0.042, 0.045, 1.385),
            (x_sign * 0.052, 0.058, 1.415),
            (x_sign * 0.048, 0.055, 1.445),
            (x_sign * 0.035, 0.040, 1.470),
        ]
        zlib_core.create_curve_cable(
            f"Neck_Conduit_Cable_{side_name}", pts, radius=0.0045, mat=mats["rubber"], col_name="NECK"
        )


def main():
    zlib_core.reset_scene()
    zlib_core.ensure_collections()
    mats = zlib_core.build_material_library()
    build_head_and_neck(mats)

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)

    blend_path = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Robot_Head.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    report = zlib_core.audit_scene()
    print("=== STAGE 02 HEAD AUDIT ===")
    for k, v in report.items():
        print(f"  {k}: {v}")

    cam = zlib_core.setup_preview_lighting_and_camera(
        target=(0.0, 0.0, 1.59), cam_loc=(0.0, -0.95, 1.61), lens=65.0, res=768, samples=28
    )
    zlib_core.render_camera_view(
        cam, (0.0, -0.95, 1.61), (0.0, 0.0, 1.59), os.path.join(zlib_core.RENDERS_DIR, "stage2_head_front.png"), lens=65.0
    )
    zlib_core.render_camera_view(
        cam, (0.95, -0.02, 1.59), (0.0, 0.0, 1.59), os.path.join(zlib_core.RENDERS_DIR, "stage2_head_side.png"), lens=65.0
    )
    zlib_core.render_camera_view(
        cam, (-0.72, -0.78, 1.66), (0.0, 0.0, 1.58), os.path.join(zlib_core.RENDERS_DIR, "stage2_head_threequarter.png"), lens=65.0
    )
    print("Stage 02 renders complete.")


if __name__ == "__main__":
    main()
