"""
Stage 03: Build Zentrio Robot Torso, Abdominal Core, Shoulder Sockets & Recessed Chest Bay.
Imports Stage 02 Head & Neck, adds Torso & CHEST_LOGO mounting bay (logo geometry held per user).
Saves blender/Zentrio_Robot_UpperBody.blend and renders Stage 03 inspection views.
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core
import importlib
stage02 = importlib.import_module("02_build_head_neck")


# ---------------------------------------------------------------------------
# Parametric Torso Surface Definition (Z = 1.125 to 1.390)
# ---------------------------------------------------------------------------
def torso_point(theta: float, v_frac: float, scale: float = 1.0) -> Vector:
    """
    Evaluate upper torso carapace surface.
    theta: -pi..pi around Z (0 = front -Y, +pi/2 = left +X, pi = back +Y)
    v_frac: 0.0 (lower chest Z=1.125) .. 1.0 (clavicle/neck base Z=1.385)
    """
    z = 1.125 + (1.385 - 1.125) * v_frac

    # Width rx: tapers from 0.140 at waist-chest base up to 0.212 at pectoral/shoulder line,
    # then curves cleanly inward at clavicle collar (0.118)
    if v_frac < 0.72:
        t = v_frac / 0.72
        rx = 0.140 + 0.072 * (math.sin(t * math.pi * 0.5) ** 0.85)
    else:
        t = (v_frac - 0.72) / 0.28
        rx = 0.212 - 0.094 * (t ** 1.7)

    # Depth ry: fuller pectoral projection at front mid-upper chest
    if v_frac < 0.68:
        t = v_frac / 0.68
        ry = 0.112 + 0.036 * math.sin(t * math.pi * 0.55)
    else:
        t = (v_frac - 0.68) / 0.32
        ry = 0.148 - 0.050 * (t ** 1.6)

    rx *= scale
    ry *= scale

    # Subtle forward chest lean / back contour
    y_shift = 0.008 - 0.014 * math.sin(v_frac * math.pi * 0.85)

    x_dir = math.sin(theta)
    y_dir = -math.cos(theta)
    # Slightly squarer industrial chest cross-section
    exp = 2.0 / 2.45
    px = math.copysign(abs(x_dir) ** exp, x_dir) * rx
    py = math.copysign(abs(y_dir) ** exp, y_dir) * ry + y_shift

    # Gentle clavicle drop toward center-front neck opening
    if v_frac > 0.85 and math.cos(theta) > 0.0:
        z -= 0.012 * ((v_frac - 0.85) / 0.15) * math.cos(theta)

    return Vector((px, py, z))


def _torso_panel(
    name: str,
    theta_range,
    v_range,
    u_steps: int,
    v_steps: int,
    scale: float = 1.0,
    solidify: float = 0.007,
    bevel: float = 0.0018,
    subsurf: int = 2,
    mat=None,
    col_name: str = "TORSO",
    chest_pocket: bool = False,
):
    def fn(uf, vf):
        th = theta_range[0] + (theta_range[1] - theta_range[0]) * uf
        vv = v_range[0] + (v_range[1] - v_range[0]) * vf
        pt = torso_point(th, vv, scale=scale)
        if chest_pocket:
            # Smoothly recess circular chest bay zone around (0, -0.149, 1.250)
            dx = pt.x
            dz = pt.z - 1.250
            r = math.sqrt(dx * dx + dz * dz)
            if r < 0.078 and pt.y < -0.05:
                w = 0.5 * (1.0 + math.cos(math.pi * r / 0.078))
                pt.y += 0.024 * (w ** 0.85)
        return pt

    obj = zlib_core.create_lofted_shell(
        name=name,
        rings_fn=fn,
        u_steps=u_steps,
        v_steps=v_steps,
        u_closed=False,
        v_closed=False,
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


def build_torso(mats):
    """Construct layered ceramic torso, internal core, abdomen, shoulder sockets & chest bay."""
    # -----------------------------------------------------------------------
    # 1. INTERNAL GRAPHITE CHASSIS CORE
    # -----------------------------------------------------------------------
    def inner_fn(uf, vf):
        th = -math.pi + 2.0 * math.pi * uf
        vv = 0.03 + 0.94 * vf
        return torso_point(th, vv, scale=0.935)

    inner_core = zlib_core.create_lofted_shell(
        "Torso_Inner_Chassis",
        inner_fn,
        u_steps=44,
        v_steps=20,
        u_closed=True,
        v_closed=False,
        cap_bottom=True,
        cap_top=True,
    )
    zlib_core.apply_hard_surface_stack(
        inner_core, mat=mats["graphite"], col_name="TORSO", bevel_width=0.0, subsurf_levels=2
    )

    # -----------------------------------------------------------------------
    # 2. LAYERED CERAMIC TORSO SHELLS (tight 3 mm panel seams)
    # -----------------------------------------------------------------------
    # Front Upper Chest Carapace (with smooth recessed pocket for Chest Bay)
    _torso_panel(
        "Torso_Chest_Front_Main",
        theta_range=(-0.82, 0.82),
        v_range=(0.24, 0.98),
        u_steps=26,
        v_steps=20,
        scale=1.005,
        solidify=0.0075,
        mat=mats["ceramic"],
        chest_pocket=True,
    )

    # Front Lower Sternum Armour Plate
    _torso_panel(
        "Torso_Chest_Lower_Plate",
        theta_range=(-0.72, 0.72),
        v_range=(0.02, 0.215),
        u_steps=20,
        v_steps=8,
        scale=0.996,
        solidify=0.0065,
        mat=mats["ceramic_trim"],
    )

    # Left & Right Side Rib Armour Wings
    _torso_panel(
        "Torso_Side_Flank_Left",
        theta_range=(0.845, 1.98),
        v_range=(0.06, 0.90),
        u_steps=18,
        v_steps=18,
        scale=1.00,
        solidify=0.007,
        mat=mats["ceramic"],
    )
    _torso_panel(
        "Torso_Side_Flank_Right",
        theta_range=(-1.98, -0.845),
        v_range=(0.06, 0.90),
        u_steps=18,
        v_steps=18,
        scale=1.00,
        solidify=0.007,
        mat=mats["ceramic"],
    )

    # Upper Shoulder / Trapezoid Collar Cowls
    _torso_panel(
        "Torso_Shoulder_Cowl_Left",
        theta_range=(0.84, 1.85),
        v_range=(0.915, 1.01),
        u_steps=14,
        v_steps=5,
        scale=1.004,
        solidify=0.006,
        mat=mats["ceramic_trim"],
    )
    _torso_panel(
        "Torso_Shoulder_Cowl_Right",
        theta_range=(-1.85, -0.84),
        v_range=(0.915, 1.01),
        u_steps=14,
        v_steps=5,
        scale=1.004,
        solidify=0.006,
        mat=mats["ceramic_trim"],
    )

    # Rear Upper Scapula Carapace
    _torso_panel(
        "Torso_Rear_Upper_Shell",
        theta_range=(2.005, 2.0 * math.pi - 2.005),
        v_range=(0.56, 0.98),
        u_steps=26,
        v_steps=12,
        scale=1.003,
        solidify=0.007,
        mat=mats["ceramic"],
    )

    # Rear Lower Access Hatch & Lateral Rear Plates
    _torso_panel(
        "Torso_Rear_Lower_Left",
        theta_range=(2.005, 2.66),
        v_range=(0.05, 0.535),
        u_steps=12,
        v_steps=14,
        scale=1.00,
        solidify=0.0065,
        mat=mats["ceramic"],
    )
    _torso_panel(
        "Torso_Rear_Lower_Right",
        theta_range=(2.0 * math.pi - 2.66, 2.0 * math.pi - 2.005),
        v_range=(0.05, 0.535),
        u_steps=12,
        v_steps=14,
        scale=1.00,
        solidify=0.0065,
        mat=mats["ceramic"],
    )
    _torso_panel(
        "Torso_Rear_Access_Hatch",
        theta_range=(2.685, 2.0 * math.pi - 2.685),
        v_range=(0.07, 0.525),
        u_steps=14,
        v_steps=14,
        scale=0.996,
        solidify=0.0065,
        mat=mats["ceramic_trim"],
    )

    # Rear Cooling Louvers & Spine Trim
    for idx, vv in enumerate([0.64, 0.70, 0.76, 0.82]):
        _torso_panel(
            f"Torso_Rear_Vent_{idx + 1:02d}",
            theta_range=(math.pi - 0.32, math.pi + 0.32),
            v_range=(vv, vv + 0.032),
            u_steps=12,
            v_steps=3,
            scale=1.012,
            solidify=0.0045,
            bevel=0.0008,
            subsurf=1,
            mat=mats["graphite"],
        )

    # Rear Fasteners
    for fname, th, vv in [
        ("Torso_Fastener_Rear_TL", 2.72, 0.50),
        ("Torso_Fastener_Rear_TR", 2.0 * math.pi - 2.72, 0.50),
        ("Torso_Fastener_Rear_BL", 2.72, 0.11),
        ("Torso_Fastener_Rear_BR", 2.0 * math.pi - 2.72, 0.11),
        ("Torso_Fastener_Chest_L", 0.68, 0.88),
        ("Torso_Fastener_Chest_R", -0.68, 0.88),
    ]:
        pos = torso_point(th, vv, scale=1.005)
        nrm = Vector((pos.x, pos.y, 0.0)).normalized()
        rot = nrm.to_track_quat("Z", "Y").to_euler()
        zlib_core.create_hex_fastener(
            fname, location=pos, normal_rot=rot, radius=0.0048, depth=0.003, mat=mats["aluminium"], col_name="TORSO"
        )

    # Upper Neck Socket Collar Ring (mates cleanly to Neck_Protective_Collar at Z=1.376)
    neck_ring = zlib_core.create_lathe_part(
        "Torso_Neck_Socket_Bezel",
        [(0.056, 1.360), (0.096, 1.360), (0.098, 1.374), (0.085, 1.382), (0.056, 1.382)],
        segments=44,
        center=(0.0, 0.010, 0.0),
    )
    zlib_core.apply_hard_surface_stack(neck_ring, mats["graphite"], "TORSO", bevel_width=0.001, subsurf_levels=1)

    # -----------------------------------------------------------------------
    # 3. SHOULDER CONNECTION HOUSINGS (Left +X & Right -X)
    # -----------------------------------------------------------------------
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        sock_center = Vector((x_sign * 0.208, 0.008, 1.318))
        rot_y = math.pi / 2.0 if x_sign > 0 else -math.pi / 2.0
        sock_rot = (0.0, rot_y, 0.0)

        housing = zlib_core.create_lathe_part(
            f"Torso_Shoulder_Socket_{side_name}",
            [(0.0, -0.025), (0.064, -0.025), (0.066, 0.005), (0.056, 0.018), (0.036, 0.018), (0.036, 0.002), (0.0, 0.002)],
            segments=36,
            center=sock_center,
            rot_euler=sock_rot,
        )
        zlib_core.apply_hard_surface_stack(housing, mats["graphite"], "TORSO", bevel_width=0.001, subsurf_levels=1)

        trim_ring = zlib_core.create_lathe_part(
            f"Torso_Shoulder_Collar_{side_name}",
            [(0.050, 0.005), (0.068, 0.005), (0.068, 0.016), (0.054, 0.020), (0.050, 0.020)],
            segments=36,
            center=sock_center,
            rot_euler=sock_rot,
        )
        zlib_core.apply_hard_surface_stack(trim_ring, mats["aluminium"], "TORSO", bevel_width=0.0008, subsurf_levels=1)

    # -----------------------------------------------------------------------
    # 4. ABDOMINAL MECHANICAL HOUSING (Z = 0.985 to 1.145)
    # -----------------------------------------------------------------------
    # Central spinal cylinder column
    spine_col = zlib_core.create_lathe_part(
        "Torso_Abdomen_Spine_Core",
        [(0.0, 0.975), (0.095, 0.975), (0.092, 1.060), (0.105, 1.145), (0.0, 1.145)],
        segments=36,
        center=(0.0, 0.008, 0.0),
    )
    zlib_core.apply_hard_surface_stack(spine_col, mats["graphite"], "TORSO", bevel_width=0.001, subsurf_levels=1)

    # 4 Articulated Abdominal Vertebra / Rib Rings
    for idx in range(4):
        z_rib = 1.005 + idx * 0.033
        rx_rib = 0.114 + idx * 0.006
        ry_rib = 0.090 + idx * 0.005

        def rib_fn(uf, vf, zr=z_rib, rxr=rx_rib, ryr=ry_rib):
            th = 2.0 * math.pi * uf
            x_d, y_d = math.sin(th), -math.cos(th)
            exp = 2.0 / 2.35
            h_off = (vf - 0.5) * 0.022
            # Subtle radial bulge at center of each rib
            bulge = 1.0 + 0.045 * (1.0 - abs(2.0 * vf - 1.0))
            px = math.copysign(abs(x_d) ** exp, x_d) * rxr * bulge
            py = math.copysign(abs(y_d) ** exp, y_d) * ryr * bulge + 0.008
            return Vector((px, py, zr + h_off))

        rib = zlib_core.create_lofted_shell(
            f"Torso_Abdomen_Rib_{idx + 1:02d}",
            rib_fn,
            u_steps=40,
            v_steps=4,
            u_closed=True,
            v_closed=False,
            cap_bottom=True,
            cap_top=True,
        )
        mat_r = mats["rubber"] if idx % 2 == 0 else mats["graphite"]
        zlib_core.apply_hard_surface_stack(rib, mat_r, "TORSO", bevel_width=0.001, subsurf_levels=1)

    # Front Floating Abdominal Ceramic Plates (2 layered shields)
    for idx, (z0, z1, scale_w) in enumerate([(1.015, 1.062, 0.96), (1.068, 1.118, 1.02)]):
        def ab_plate_fn(uf, vf, za=z0, zb=z1, sw=scale_w):
            th = -0.58 + 1.16 * uf
            zz = za + (zb - za) * vf
            x_d, y_d = math.sin(th), -math.cos(th)
            exp = 2.0 / 2.4
            px = math.copysign(abs(x_d) ** exp, x_d) * 0.124 * sw
            py = math.copysign(abs(y_d) ** exp, y_d) * 0.100 * sw + 0.008
            return Vector((px, py, zz))

        ab_plate = zlib_core.create_lofted_shell(
            f"Torso_Abdomen_Plate_{idx + 1:02d}", ab_plate_fn, u_steps=18, v_steps=6, u_closed=False, v_closed=False
        )
        zlib_core.apply_hard_surface_stack(
            ab_plate, mats["ceramic"], "TORSO", solidify_thickness=0.0055, bevel_width=0.0014, subsurf_levels=2
        )

    # Lateral Waist Pistons & Conduit Cables (Left & Right)
    for side_name, x_sign in [("Left", 1.0), ("Right", -1.0)]:
        p0 = Vector((x_sign * 0.118, 0.008, 0.992))
        p1 = Vector((x_sign * 0.128, 0.008, 1.132))
        mid = (p0 + p1) * 0.5
        vec = p1 - p0
        length = vec.length
        rot = vec.normalized().to_track_quat("Z", "Y").to_euler()

        cyl = zlib_core.create_lathe_part(
            f"Torso_Waist_Actuator_{side_name}",
            [(0.0, -length * 0.45), (0.011, -length * 0.45), (0.011, 0.012), (0.0, 0.012)],
            segments=20,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(cyl, mats["graphite"], "TORSO", bevel_width=0.0006, subsurf_levels=1)

        rod = zlib_core.create_lathe_part(
            f"Torso_Waist_Rod_{side_name}",
            [(0.0, 0.0), (0.006, 0.0), (0.006, length * 0.48), (0.0, length * 0.48)],
            segments=18,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(rod, mats["aluminium"], "TORSO", bevel_width=0.0005, subsurf_levels=1)

        zlib_core.create_curve_cable(
            f"Torso_Waist_Cable_{side_name}",
            [
                (x_sign * 0.095, 0.068, 0.992),
                (x_sign * 0.114, 0.086, 1.045),
                (x_sign * 0.116, 0.084, 1.095),
                (x_sign * 0.102, 0.065, 1.138),
            ],
            radius=0.005,
            mat=mats["rubber"],
            col_name="TORSO",
        )

    # -----------------------------------------------------------------------
    # 5. RECESSED CHEST LOGO MOUNTING BAY (CHEST_LOGO — logo geometry held)
    # -----------------------------------------------------------------------
    # Flush with the sculpted chest pocket normal at (0, -0.145, 1.250)
    bay_center = Vector((0.0, -0.144, 1.250))
    bay_rot = Euler((math.radians(87.0), 0.0, 0.0), "XYZ")  # +Z local points forward (-Y) & slightly up (+Z)

    bay_housing = zlib_core.create_lathe_part(
        "Chest_Bay_Recessed_Housing",
        [(0.0, -0.014), (0.062, -0.014), (0.065, 0.002), (0.056, 0.006), (0.056, -0.008), (0.0, -0.008)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
    )
    zlib_core.apply_hard_surface_stack(bay_housing, mats["graphite"], "CHEST_LOGO", bevel_width=0.0008, subsurf_levels=1)

    bay_bezel = zlib_core.create_lathe_part(
        "Chest_Bay_Aluminium_Bezel",
        [(0.055, -0.003), (0.068, -0.003), (0.068, 0.006), (0.058, 0.009), (0.055, 0.006)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
    )
    zlib_core.apply_hard_surface_stack(bay_bezel, mats["aluminium"], "CHEST_LOGO", bevel_width=0.0008, subsurf_levels=1)

    bay_led_ring = zlib_core.create_lathe_part(
        "Chest_Bay_Cyan_Accent_Ring",
        [(0.050, -0.004), (0.056, -0.004), (0.056, 0.004), (0.050, 0.004)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
    )
    zlib_core.apply_hard_surface_stack(bay_led_ring, mats["cyan"], "CHEST_LOGO", bevel_width=0.0005, subsurf_levels=1)

    # Recessed rear mounting boss & 4 bolts inside bay (ready for Zentrio logo integration)
    bay_boss = zlib_core.create_lathe_part(
        "Chest_Bay_Mounting_Boss",
        [(0.0, -0.009), (0.026, -0.009), (0.028, -0.004), (0.022, -0.004), (0.0, -0.004)],
        segments=32,
        center=bay_center,
        rot_euler=bay_rot,
    )
    zlib_core.apply_hard_surface_stack(bay_boss, mats["aluminium"], "CHEST_LOGO", bevel_width=0.0005, subsurf_levels=1)

    for b_idx, ang in enumerate([0.785, 2.356, 3.927, 5.498]):
        r_b = 0.039
        local_off = bay_rot.to_matrix() @ Vector((r_b * math.cos(ang), r_b * math.sin(ang), -0.007))
        zlib_core.create_hex_fastener(
            f"Chest_Bay_Bolt_{b_idx + 1:02d}",
            location=bay_center + local_off,
            normal_rot=bay_rot,
            radius=0.0036,
            depth=0.0028,
            mat=mats["aluminium"],
            col_name="CHEST_LOGO",
        )


def main():
    zlib_core.reset_scene()
    zlib_core.ensure_collections()
    mats = zlib_core.build_material_library()
    stage02.build_head_and_neck(mats)
    build_torso(mats)

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)

    blend_path = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Robot_UpperBody.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    report = zlib_core.audit_scene()
    print("=== STAGE 03 UPPER BODY AUDIT ===")
    for k, v in report.items():
        print(f"  {k}: {v}")

    cam = zlib_core.setup_preview_lighting_and_camera(
        target=(0.0, 0.0, 1.38), cam_loc=(0.0, -1.65, 1.40), lens=55.0, res=768, samples=26
    )
    zlib_core.render_camera_view(
        cam, (0.0, -1.65, 1.40), (0.0, 0.0, 1.38), os.path.join(zlib_core.RENDERS_DIR, "stage3_upper_front.png"), lens=55.0
    )
    zlib_core.render_camera_view(
        cam, (1.65, 0.0, 1.38), (0.0, 0.0, 1.38), os.path.join(zlib_core.RENDERS_DIR, "stage3_upper_side.png"), lens=55.0
    )
    zlib_core.render_camera_view(
        cam, (-1.20, -1.25, 1.46), (0.0, 0.0, 1.36), os.path.join(zlib_core.RENDERS_DIR, "stage3_upper_threequarter.png"), lens=55.0
    )
    print("Stage 03 renders complete.")


if __name__ == "__main__":
    main()
