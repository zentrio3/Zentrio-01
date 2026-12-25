"""
Zentrio Ultimate Mini Robot — Stealth Matte Black & Neon-White Edge High-Poly Mascot.
Inspired by references/bot.png with flagship hard-surface industrial construction:
  - Stealth Matte Black (#0A0D13) + Satin Charcoal (#131822) multi-panel armor
  - Brushed Gunmetal Titanium (#3B4659) precision bearings, pistons, axles & bolts
  - Razor-thin Neon White (#EDF5FF) inlaid edge light-pipes & ear/chest/ankle halos
  - High-resolution rounded LED dot-matrix editable face display + UV-mapped OLED screen
  - Multi-part exposed mechanical joints (neck dampers, waist vertebrae, shoulder/elbow/
    wrist/hip/knee/ankle bearings, 3-segment articulated fingers + opposable thumb)
  - Properly parented shoulder pauldrons & natural open-palm 'Hii!' wave pose
Saves blender/Zentrio_Mini_HighPoly.blend and renders validation previews.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

import importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core
logo_mod = importlib.import_module("12_build_logo_master")


MINI_HEAD_CENTER = Vector((0.0, 0.0, 0.836))  # Levitates cleanly above collar (total Z ~ 0.044 to 1.042)


def build_repulsor_emitter(
    name_prefix: str,
    center: Vector,
    axis_dir: Vector,
    radius: float,
    mats: dict,
    col_name: str,
    with_core: bool = False,
):
    """Build a multi-part magnetic levitation emitter pad (housing + titanium stator + neon coil)."""
    rot = axis_dir.normalized().to_track_quat("Z", "Y").to_euler()
    dish = zlib_core.create_lathe_part(
        f"{name_prefix}_Dish",
        [(0.0, -0.008), (radius, -0.008), (radius * 1.04, 0.002), (radius * 0.82, 0.004), (radius * 0.72, -0.001), (0.0, -0.001)],
        segments=32,
        center=center,
        rot_euler=rot,
    )
    zlib_core.apply_hard_surface_stack(dish, mats["graphite"], col_name, bevel_width=0.0005, subsurf_levels=1)

    stator = zlib_core.create_lathe_part(
        f"{name_prefix}_Titanium_Stator",
        [(radius * 0.76, 0.0), (radius * 0.96, 0.0), (radius * 0.96, 0.005), (radius * 0.76, 0.005), (radius * 0.76, 0.0)],
        segments=32,
        center=center,
        rot_euler=rot,
        cap_ends=False,
    )
    zlib_core.apply_hard_surface_stack(stator, mats["titanium"], col_name, bevel_width=0.0004, subsurf_levels=1)

    coil = zlib_core.create_lathe_part(
        f"{name_prefix}_Neon_Coil",
        [(radius * 0.54, 0.0005), (radius * 0.72, 0.0005), (radius * 0.72, 0.0045), (radius * 0.54, 0.0045), (radius * 0.54, 0.0005)],
        segments=32,
        center=center,
        rot_euler=rot,
        cap_ends=False,
    )
    zlib_core.apply_hard_surface_stack(coil, mats["edge_neon"], col_name, bevel_width=0.0003, subsurf_levels=1)

    if with_core:
        core_r = radius * 0.34
        core = zlib_core.create_lathe_part(
            f"{name_prefix}_Core",
            [(0.0, -core_r), (core_r * 0.95, 0.0), (0.0, core_r)],
            segments=24,
            center=center + axis_dir.normalized() * (core_r * 0.65),
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(core, mats["titanium"], col_name, bevel_width=0.0004, subsurf_levels=1)


def ensure_mini_collections():
    cols = zlib_core.ensure_collections()
    zroot = bpy.data.collections.get("ZENTRIO_ROBOT")
    if "FACE_EXPRESSIONS" not in bpy.data.collections:
        fcol = bpy.data.collections.new("FACE_EXPRESSIONS")
        zroot.children.link(fcol)
        cols["FACE_EXPRESSIONS"] = fcol
    else:
        cols["FACE_EXPRESSIONS"] = bpy.data.collections["FACE_EXPRESSIONS"]
    return cols


def build_mini_materials():
    mats = zlib_core.build_material_library()

    def make_pbr(name: str, hex_col: str, metallic: float, roughness: float, spec: float = 0.34, micro_var: float = 0.035):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear(hex_col)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Specular IOR Level"].default_value = spec
        bsdf.inputs["Coat Weight"].default_value = 0.0
        zlib_core._add_micro_roughness(nt, bsdf, base_roughness=roughness, variation=micro_var, scale=145.0)
        return m

    mats["ceramic"] = make_pbr("MAT_Zentrio_Matte_Black", "#0A0D13", metallic=0.06, roughness=0.52, spec=0.30)
    mats["ceramic_trim"] = make_pbr("MAT_Zentrio_Stealth_Charcoal", "#141A24", metallic=0.14, roughness=0.44, spec=0.38)
    mats["titanium"] = make_pbr("MAT_Zentrio_Gunmetal_Titanium", "#465266", metallic=0.86, roughness=0.26, spec=0.50, micro_var=0.03)
    mats["graphite"] = make_pbr("MAT_Zentrio_Matte_Obsidian", "#05070B", metallic=0.42, roughness=0.45, spec=0.35)
    mats["rubber"] = make_pbr("MAT_Zentrio_Matte_Rubber", "#040508", metallic=0.02, roughness=0.74, spec=0.22)

    # Editable UV-mapped OLED Screen Backing
    m = bpy.data.materials.new("MAT_Zentrio_Mini_Editable_OLED")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear("#010205")
    bsdf.inputs["Metallic"].default_value = 0.03
    bsdf.inputs["Roughness"].default_value = 0.055
    bsdf.inputs["IOR"].default_value = 1.52
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    bsdf.inputs["Coat Weight"].default_value = 0.52
    bsdf.inputs["Coat Roughness"].default_value = 0.025

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-680, 120)
    tex_img = nt.nodes.new("ShaderNodeTexImage")
    tex_img.name = "Editable_Face_Texture_Slot"
    tex_img.label = "Drop Custom Face Image Here"
    tex_img.location = (-440, 120)
    em_mult = nt.nodes.new("ShaderNodeMath")
    em_mult.operation = "MULTIPLY"
    em_mult.location = (-160, 40)
    em_mult.inputs[1].default_value = 0.0
    nt.links.new(tex_coord.outputs["UV"], tex_img.inputs["Vector"])
    nt.links.new(tex_img.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(tex_img.outputs["Alpha"], em_mult.inputs[0])
    nt.links.new(em_mult.outputs["Value"], bsdf.inputs["Emission Strength"])
    mats["mini_oled"] = m

    # Crisp Neon White LED Matrix (#F8FBFF)
    m_led = bpy.data.materials.new("MAT_Zentrio_Neon_White_LED")
    m_led.use_nodes = True
    bsdf_l = m_led.node_tree.nodes.get("Principled BSDF")
    neon_w = zlib_core.hex_to_linear("#F8FBFF")
    bsdf_l.inputs["Base Color"].default_value = neon_w
    bsdf_l.inputs["Metallic"].default_value = 0.02
    bsdf_l.inputs["Roughness"].default_value = 0.14
    bsdf_l.inputs["Emission Color"].default_value = neon_w
    bsdf_l.inputs["Emission Strength"].default_value = 4.0
    mats["led_neon"] = m_led

    # Razor-clean Neon White Edge Piping & Halo Rings (#ECF4FF)
    m_edge = bpy.data.materials.new("MAT_Zentrio_Neon_White_Edge")
    m_edge.use_nodes = True
    bsdf_r = m_edge.node_tree.nodes.get("Principled BSDF")
    edge_w = zlib_core.hex_to_linear("#ECF4FF")
    bsdf_r.inputs["Base Color"].default_value = edge_w
    bsdf_r.inputs["Roughness"].default_value = 0.16
    bsdf_r.inputs["Emission Color"].default_value = edge_w
    bsdf_r.inputs["Emission Strength"].default_value = 3.2
    mats["edge_neon"] = m_edge

    return mats


# ---------------------------------------------------------------------------
# 1. ULTIMATE HELMET, HD LED DISPLAY, TURBINE EAR PODS & MECHANICAL NECK
# ---------------------------------------------------------------------------
def mini_helmet_point(theta: float, phi: float, scale: float = 1.0) -> Vector:
    rx_base = 0.228
    ry_base = 0.202
    rz_base = 0.206

    t_lat = 0.88 + 0.14 * math.cos(phi + 0.12)
    if phi < -0.25:
        t_lat *= 1.0 - 0.14 * ((-0.25 - phi) / 1.2) ** 1.3

    rx = rx_base * t_lat * scale
    ry = ry_base * (0.90 + 0.12 * math.cos(phi)) * scale
    y_shift = 0.010 * math.cos(phi * 0.85)

    c_phi = math.cos(phi)
    x = math.sin(theta)
    y = -math.cos(theta)
    exp = 2.0 / 2.55
    px = math.copysign(abs(x) ** exp, x) * rx * c_phi
    py = math.copysign(abs(y) ** exp, y) * ry * c_phi + y_shift

    # Gently flatten the front face recess behind the planar flat OLED visor bezel
    if abs(theta) < 1.10 and -0.62 < phi < 0.58 and py < -0.150:
        wx = max(0.0, 1.0 - (abs(theta) / 1.10) ** 2.4)
        wz = max(0.0, 1.0 - (abs(phi + 0.02) / 0.60) ** 2.4)
        blend = wx * wz
        py = py * (1.0 - blend) + (-0.160 * scale) * blend

    s_phi = math.sin(phi)
    pz = math.copysign(abs(s_phi) ** 0.94, s_phi) * rz_base * scale
    return MINI_HEAD_CENTER + Vector((px, py, pz))


def mini_visor_point(uf: float, vf: float, depth_offset: float = 0.0, clamp_uv: bool = True) -> Vector:
    """100% PLANAR / FLAT squircle OLED screen mapping (zero CRT curve distortion)."""
    rx = 0.164
    rz = 0.112
    corner_p = 4.2
    r_len = (abs(uf) ** corner_p + abs(vf) ** corner_p) ** (1.0 / corner_p)
    if clamp_uv and r_len > 1.0:
        uf_c = uf / r_len
        vf_c = vf / r_len
    else:
        uf_c, vf_c = uf, vf

    x = uf_c * rx
    z_local = vf_c * rz - 0.004
    y_flat = -0.175 + depth_offset  # Completely flat planar OLED plane seated cleanly in front bezel!
    return MINI_HEAD_CENTER + Vector((x, y_flat, z_local))


def _mini_helmet_panel(name, th_rng, ph_rng, u_steps, v_steps, scale=1.0, solidify=0.007, bevel=0.0016, subsurf=2, mat=None, col="HEAD"):
    obj = zlib_core.create_lofted_shell(
        name,
        lambda u, v: mini_helmet_point(th_rng[0] + (th_rng[1] - th_rng[0]) * u, ph_rng[0] + (ph_rng[1] - ph_rng[0]) * v, scale=scale),
        u_steps=u_steps,
        v_steps=v_steps,
        u_closed=False,
        v_closed=False,
    )
    zlib_core.apply_hard_surface_stack(
        obj, mat=mat, col_name=col, solidify_thickness=solidify, bevel_width=bevel, subsurf_levels=subsurf
    )
    return obj


def _build_led_matrix_mesh(name: str, cells_uv, pixel_rx: float, pixel_rz: float, depth_offset: float, mat, col_name: str):
    """High-res rounded LED dot-matrix tiles mapped cleanly onto the curved OLED surface."""
    bm = bmesh.new()
    for uc, vc in cells_uv:
        du = pixel_rx / 0.168
        dv = pixel_rz / 0.118
        p0 = mini_visor_point(uc - du, vc - dv, depth_offset=depth_offset, clamp_uv=False)
        p1 = mini_visor_point(uc + du, vc - dv, depth_offset=depth_offset, clamp_uv=False)
        p2 = mini_visor_point(uc + du, vc + dv, depth_offset=depth_offset, clamp_uv=False)
        p3 = mini_visor_point(uc - du, vc + dv, depth_offset=depth_offset, clamp_uv=False)
        bm.faces.new([bm.verts.new(p) for p in (p0, p1, p2, p3)])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    zlib_core.apply_hard_surface_stack(
        obj, mat=mat, col_name=col_name, solidify_thickness=0.0008, bevel_width=0.00035, bevel_segments=1, subsurf_levels=1
    )
    return obj


def build_mini_head_and_neck(mats):
    # 1. Inner Dark Obsidian Chassis (recessed cleanly behind front visor bay)
    def mini_inner_fn(u, v):
        th = -math.pi + 2.0 * math.pi * u
        ph = -math.pi * 0.43 + math.pi * 0.88 * v
        pt = mini_helmet_point(th, ph, scale=0.955)
        if abs(th) < 1.05 and -0.58 < ph < 0.55:
            wx = max(0.0, 1.0 - (abs(th) / 1.05) ** 2.2)
            wz = max(0.0, 1.0 - (abs(ph + 0.02) / 0.56) ** 2.2)
            pt.y += 0.032 * wx * wz
        return pt

    inner = zlib_core.create_lofted_shell(
        "Mini_Helmet_Inner_Chassis", mini_inner_fn, u_steps=48, v_steps=26, u_closed=True, cap_bottom=True, cap_top=True
    )
    zlib_core.apply_hard_surface_stack(inner, mats["graphite"], "HEAD", bevel_width=0.0, subsurf_levels=2)

    # 2. Multi-Panel Stealth Matte-Black Helmet + Satin Charcoal Contrast + Neon Edge Light-Pipes
    _mini_helmet_panel("Mini_Helmet_Crown_Center", (-0.36, 0.36), (0.64, 1.38), 16, 18, scale=1.006, solidify=0.007, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Crown_Left", (0.385, 1.58), (0.64, 1.34), 20, 16, scale=1.00, solidify=0.0065, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Crown_Right", (-1.58, -0.385), (0.64, 1.34), 20, 16, scale=1.00, solidify=0.0065, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Crown_Cap_Rear", (-1.58, 1.58), (1.365, 1.56), 28, 8, scale=0.998, solidify=0.006, mat=mats["ceramic_trim"])

    # Forehead Brow Hood + Titanium Accent Trim (clean flat bezel handles full-perimeter neon glow)
    _mini_helmet_panel("Mini_Helmet_Brow_Hood", (-1.58, 1.58), (0.495, 0.615), 34, 6, scale=1.003, solidify=0.007, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Brow_Titanium_Bar", (-0.82, 0.82), (0.480, 0.500), 24, 3, scale=0.999, solidify=0.004, bevel=0.0008, subsurf=1, mat=mats["titanium"])

    # Cheek & Side Wings
    _mini_helmet_panel("Mini_Helmet_Cheek_Left", (0.86, 1.58), (-0.76, 0.47), 16, 20, scale=1.003, solidify=0.007, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Cheek_Right", (-1.58, -0.86), (-0.76, 0.47), 16, 20, scale=1.003, solidify=0.007, mat=mats["ceramic"])

    # Lower Chin / Mandible Guard
    _mini_helmet_panel("Mini_Helmet_Jaw_Guard", (-0.83, 0.83), (-0.82, -0.52), 24, 10, scale=1.004, solidify=0.007, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Chin_Trim", (-0.64, 0.64), (-0.98, -0.845), 16, 5, scale=0.996, solidify=0.0055, mat=mats["ceramic_trim"])

    # Rear Helmet Shell + Occipital Cooling Louvers + Titanium Spine + Fasteners
    _mini_helmet_panel("Mini_Helmet_Rear_Shell", (1.61, 2.0 * math.pi - 1.61), (-0.72, 1.36), 32, 24, scale=1.002, solidify=0.007, mat=mats["ceramic"])
    _mini_helmet_panel("Mini_Helmet_Rear_Lower_Cowl", (1.61, 2.0 * math.pi - 1.61), (-0.98, -0.745), 22, 6, scale=0.995, solidify=0.006, mat=mats["ceramic_trim"])

    _mini_helmet_panel("Mini_Helmet_Rear_Spine_Bar", (math.pi - 0.08, math.pi + 0.08), (0.15, 1.15), 6, 14, scale=1.009, solidify=0.004, bevel=0.0008, subsurf=1, mat=mats["titanium"])
    for idx, pv in enumerate([-0.34, -0.24, -0.14]):
        _mini_helmet_panel(f"Mini_Helmet_Rear_Vent_{idx + 1:02d}", (math.pi - 0.34, math.pi + 0.34), (pv, pv + 0.048), 12, 3, scale=1.008, solidify=0.004, bevel=0.0006, subsurf=1, mat=mats["graphite"])

    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        _mini_helmet_panel(
            f"Mini_Helmet_Temple_Vent_{sname}",
            (1.36 if xs > 0 else -1.56, 1.56 if xs > 0 else -1.36),
            (0.66, 0.78),
            6,
            4,
            scale=1.007,
            solidify=0.004,
            bevel=0.0006,
            subsurf=1,
            mat=mats["titanium"],
        )

    # 6 Recessed Titanium Hex Fasteners on Helmet
    for fname, th, ph in [
        ("Mini_Helmet_Bolt_Brow_L", 0.36, 0.54),
        ("Mini_Helmet_Bolt_Brow_R", -0.36, 0.54),
        ("Mini_Helmet_Bolt_Temple_L", 1.50, 0.55),
        ("Mini_Helmet_Bolt_Temple_R", -1.50, 0.55),
        ("Mini_Helmet_Bolt_Rear_L", 2.20, -0.60),
        ("Mini_Helmet_Bolt_Rear_R", -2.20, -0.60),
    ]:
        pos = mini_helmet_point(th, ph, scale=1.004)
        rot = (pos - MINI_HEAD_CENTER).normalized().to_track_quat("Z", "Y").to_euler()
        zlib_core.create_hex_fastener(fname, pos, rot, radius=0.0048, depth=0.003, mat=mats["titanium"], col_name="HEAD")

    # 3. 100% FLAT PLANAR UV-MAPPED EDITABLE OLED DISPLAY SCREEN (FACE collection)
    def disc_fn(uf, vf):
        ang = 2.0 * math.pi * uf
        c, s = math.cos(ang), math.sin(ang)
        exp = 2.0 / 4.2
        ux = math.copysign(abs(c) ** exp, c) * vf
        vz = math.copysign(abs(s) ** exp, s) * vf
        return mini_visor_point(ux, vz, depth_offset=0.002, clamp_uv=False)

    oled = zlib_core.create_lofted_shell(
        "Mini_Face_Display_Screen", disc_fn, u_steps=64, v_steps=10, u_closed=True, cap_bottom=True, v_range=(0.05, 1.0)
    )
    bm = bmesh.new()
    bm.from_mesh(oled.data)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co - MINI_HEAD_CENTER
            u_coord = max(0.0, min(1.0, (co.x / 0.328) + 0.5))
            v_coord = max(0.0, min(1.0, ((co.z + 0.004) / 0.224) + 0.5))
            loop[uv_layer].uv = (u_coord, v_coord)
    bm.to_mesh(oled.data)
    bm.free()

    zlib_core.apply_hard_surface_stack(
        oled, mat=mats["mini_oled"], col_name="FACE", solidify_thickness=0.0025, bevel_width=0.0004, subsurf_levels=1
    )

    def build_mini_visor_ring(name, inner_s, outer_s, y_off, thick, mat, col_n="FACE"):
        def ring_fn(uf, vf):
            ang = 2.0 * math.pi * uf
            c, s = math.cos(ang), math.sin(ang)
            exp = 2.0 / 4.2
            ux = math.copysign(abs(c) ** exp, c)
            vz = math.copysign(abs(s) ** exp, s)
            sc = inner_s + (outer_s - inner_s) * vf
            # Taper outer shroud deeply rearward (+Y) so flat bezel seats seamlessly into helmet cheeks/brow
            y_taper = y_off + (0.042 * vf if outer_s > 1.08 else (0.012 * vf if outer_s > 1.03 else 0.0))
            return mini_visor_point(ux * sc, vz * sc, depth_offset=y_taper, clamp_uv=False)

        obj = zlib_core.create_lofted_shell(name, ring_fn, u_steps=64, v_steps=3 if outer_s > 1.08 else 2, u_closed=True)
        zlib_core.apply_hard_surface_stack(obj, mat=mat, col_name=col_n, solidify_thickness=thick, bevel_width=0.0007, subsurf_levels=2)
        return obj

    build_mini_visor_ring("Mini_Face_Visor_Gasket", 0.980, 1.015, -0.001, 0.006, mats["rubber"])
    build_mini_visor_ring("Mini_Face_Visor_Neon_Frame", 1.014, 1.032, -0.0025, 0.004, mats["edge_neon"])
    build_mini_visor_ring("Mini_Face_Visor_Bezel", 1.030, 1.085, -0.003, 0.008, mats["titanium"])
    build_mini_visor_ring("Mini_Helmet_Flat_Visor_Shroud", 1.080, 1.240, -0.001, 0.010, mats["ceramic_trim"], col_n="HEAD")

    # 4. SLEEK CORNER HUD BRACKETS
    corner_specs = [
        ("TL", -0.80, 0.74, 1.0, -1.0),
        ("TR", 0.80, 0.74, -1.0, -1.0),
        ("BL", -0.80, -0.72, 1.0, 1.0),
        ("BR", 0.80, -0.72, -1.0, 1.0),
    ]
    for cname, uc, vc, sx, sz in corner_specs:
        pts = [
            (uc, vc),
            (uc + sx * 0.036, vc),
            (uc + sx * 0.072, vc),
            (uc, vc + sz * 0.052),
            (uc, vc + sz * 0.104),
        ]
        _build_led_matrix_mesh(
            f"Mini_Face_HUD_Corner_{cname}", pts, pixel_rx=0.0024, pixel_rz=0.0024, depth_offset=-0.0002, mat=mats["edge_neon"], col_name="FACE"
        )

    # 5. HIGH-RES ROUNDED LED DOT-MATRIX EXPRESSIONS (Happy, Neutral, Wink)
    happy_eye_cells = []
    for x_sign in (-1.0, 1.0):
        ex_c = x_sign * 0.40
        for col in range(-7, 8):
            t = col / 7.0
            u_cell = ex_c + t * 0.215
            arch_v = 0.04 + 0.215 * (1.0 - t * t)
            for row in range(3):
                if abs(col) == 7 and row == 2:
                    continue
                happy_eye_cells.append((u_cell, arch_v + row * 0.038))

    _build_led_matrix_mesh(
        "Mini_Face_Expr_Happy_Eyes", happy_eye_cells, pixel_rx=0.0036, pixel_rz=0.0028, depth_offset=-0.0004, mat=mats["led_neon"], col_name="FACE"
    )

    happy_mouth_cells = []
    for col in range(-7, 8):
        t = col / 7.0
        u_cell = t * 0.22
        smile_v = -0.37 + 0.105 * (t * t)
        for row in range(2):
            if abs(col) == 7 and row == 1:
                continue
            happy_mouth_cells.append((u_cell, smile_v + row * 0.036))
    _build_led_matrix_mesh(
        "Mini_Face_Expr_Happy_Mouth", happy_mouth_cells, pixel_rx=0.0035, pixel_rz=0.0027, depth_offset=-0.0004, mat=mats["led_neon"], col_name="FACE"
    )

    neutral_cells = []
    for x_sign in (-1.0, 1.0):
        ex_c = x_sign * 0.39
        for col in range(-3, 4):
            for row in range(-4, 5):
                if abs(col) == 3 and abs(row) == 4:
                    continue
                neutral_cells.append((ex_c + col * 0.028, 0.10 + row * 0.036))
    for col in range(-5, 6):
        neutral_cells.append((col * 0.028, -0.32))
    n_obj = _build_led_matrix_mesh(
        "Mini_Face_Expr_Neutral", neutral_cells, pixel_rx=0.0034, pixel_rz=0.0028, depth_offset=-0.0004, mat=mats["led_neon"], col_name="FACE_EXPRESSIONS"
    )
    n_obj.hide_viewport = True
    n_obj.hide_render = True

    wink_cells = []
    for col in range(-7, 8):
        t = col / 7.0
        u_cell = -0.40 + t * 0.215
        arch_v = 0.04 + 0.215 * (1.0 - t * t)
        for row in range(3):
            if abs(col) == 7 and row == 2:
                continue
            wink_cells.append((u_cell, arch_v + row * 0.038))
    for col in range(-5, 6):
        wink_cells.append((0.40 + col * 0.028, 0.10))
    wink_cells.extend(happy_mouth_cells)
    w_obj = _build_led_matrix_mesh(
        "Mini_Face_Expr_Wink", wink_cells, pixel_rx=0.0036, pixel_rz=0.0028, depth_offset=-0.0004, mat=mats["led_neon"], col_name="FACE_EXPRESSIONS"
    )
    w_obj.hide_viewport = True
    w_obj.hide_render = True

    # 6. MULTI-LAYERED PRECISION TURBINE EAR PODS
    for side_name, xs in [("Left", 1.0), ("Right", -1.0)]:
        ear_pos = MINI_HEAD_CENTER + Vector((xs * 0.222, 0.012, -0.014))
        ear_rot = (0.0, math.pi / 2.0 if xs > 0 else -math.pi / 2.0, 0.0)

        ehouse = zlib_core.create_lathe_part(
            f"Mini_Helmet_Ear_Housing_{side_name}",
            [(0.0, -0.020), (0.082, -0.020), (0.085, 0.004), (0.072, 0.012), (0.0, 0.012)],
            segments=44,
            center=ear_pos,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(ehouse, mats["graphite"], "HEAD", bevel_width=0.0012, subsurf_levels=1)

        # Thin razor-crisp neon halo ring (only 4.5 mm radial width!)
        eled_outer = zlib_core.create_lathe_part(
            f"Mini_Helmet_Ear_Neon_Ring_{side_name}",
            [(0.066, 0.009), (0.0715, 0.009), (0.0715, 0.016), (0.066, 0.016), (0.066, 0.009)],
            segments=44,
            center=ear_pos,
            rot_euler=ear_rot,
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(eled_outer, mats["edge_neon"], "HEAD", bevel_width=0.0005, subsurf_levels=1)

        # Machined Titanium Bearing Ring inside ear pod
        etitan = zlib_core.create_lathe_part(
            f"Mini_Helmet_Ear_Titanium_Ring_{side_name}",
            [(0.050, 0.011), (0.066, 0.011), (0.066, 0.018), (0.054, 0.021), (0.050, 0.021), (0.050, 0.011)],
            segments=40,
            center=ear_pos,
            rot_euler=ear_rot,
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(etitan, mats["titanium"], "HEAD", bevel_width=0.0007, subsurf_levels=1)

        ecore = zlib_core.create_lathe_part(
            f"Mini_Helmet_Ear_Dark_Core_{side_name}",
            [(0.0, 0.010), (0.050, 0.010), (0.050, 0.021), (0.038, 0.022), (0.0, 0.022)],
            segments=40,
            center=ear_pos,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(ecore, mats["graphite"], "HEAD", bevel_width=0.0008, subsurf_levels=1)

        ecap = zlib_core.create_lathe_part(
            f"Mini_Helmet_Ear_Center_Cap_{side_name}",
            [(0.0, 0.029), (0.028, 0.028), (0.039, 0.022), (0.030, 0.019), (0.0, 0.019)],
            segments=40,
            center=ear_pos,
            rot_euler=ear_rot,
        )
        zlib_core.apply_hard_surface_stack(ecap, mats["ceramic"], "HEAD", bevel_width=0.001, subsurf_levels=2)

    # Twin swept helmet crown aero crest ridges (sleek hard-surface mecha profile)
    for sname, th_c in [("Left", 0.375), ("Right", -0.375)]:
        _mini_helmet_panel(
            f"Mini_Helmet_Crown_Ridge_{sname}",
            (th_c - 0.025, th_c + 0.025),
            (0.68, 1.32),
            4,
            14,
            scale=1.012,
            solidify=0.0055,
            bevel=0.0010,
            subsurf=1,
            mat=mats["ceramic_trim"],
        )

    # 7. LEVITATING MAGNETIC COLLAR & HEAD COUNTER-REPULSOR (Real ~34mm Floating Air Gap!)
    # Head counter-field emitter under skull base (parents to Head bone)
    build_repulsor_emitter(
        "Mini_Helmet_Base_Repulsor",
        center=Vector((0.0, 0.004, 0.642)),
        axis_dir=Vector((0.0, 0.0, -1.0)),
        radius=0.068,
        mats=mats,
        col_name="HEAD",
        with_core=False,
    )

    # Torso upper magnetic emitter collar (parents to Neck/Spine, open air Z = 0.600 .. 0.630 above it!)
    build_repulsor_emitter(
        "Mini_Neck_Collar_Repulsor",
        center=Vector((0.0, 0.005, 0.594)),
        axis_dir=Vector((0.0, 0.0, 1.0)),
        radius=0.082,
        mats=mats,
        col_name="NECK",
        with_core=False,
    )
    neck_shroud = zlib_core.create_lathe_part(
        "Mini_Neck_Collar_Bezel",
        [(0.072, 0.578), (0.098, 0.578), (0.102, 0.590), (0.084, 0.598), (0.072, 0.598)],
        segments=40,
        center=(0.0, 0.005, 0.0),
    )
    zlib_core.apply_hard_surface_stack(neck_shroud, mats["ceramic"], "NECK", bevel_width=0.0012, subsurf_levels=2)


# ---------------------------------------------------------------------------
# 2. MULTI-LAYERED TORSO, MECHANICAL WAIST CORE & PELVIS (Z = 0.235 to 0.525)
# ---------------------------------------------------------------------------
def mini_torso_point(theta: float, v_frac: float, scale: float = 1.0) -> Vector:
    z = 0.376 + (0.586 - 0.376) * v_frac
    # Athletic V-tapered stealth mecha silhouette: slim sculpted waist flaring into broad heroic chest
    s_chest = max(0.0, math.sin(0.12 + 0.79 * math.pi * v_frac)) ** 1.15
    waist_pinch = 1.0 - 0.06 * math.exp(-((v_frac - 0.16) / 0.14) ** 2)
    rx = (0.088 + 0.072 * s_chest) * waist_pinch * scale
    ry = (0.076 + 0.054 * s_chest) * waist_pinch * scale

    x_d, y_d = math.sin(theta), -math.cos(theta)
    p_sh = 2.45 + 0.35 * s_chest
    exp = 2.0 / p_sh
    px = math.copysign(abs(x_d) ** exp, x_d) * rx
    y_chest_push = -0.008 * math.sin(min(1.0, v_frac * 1.1) * math.pi)
    # Subtle sculpted central chest ridge forward crease
    pectoral_crest = 0.004 * max(0.0, 1.0 - abs(x_d) * 2.4) * max(0.0, s_chest - 0.35) * (1.0 if y_d < 0 else 0.0)
    py = math.copysign(abs(y_d) ** exp, y_d) * ry + 0.005 + y_chest_push - pectoral_crest
    return Vector((px, py, z))


def build_mini_torso_and_pelvis(mats):
    # Inner Obsidian Chassis
    t_core = zlib_core.create_lofted_shell(
        "Mini_Torso_Inner_Core",
        lambda u, v: mini_torso_point(-math.pi + 2.0 * math.pi * u, 0.04 + 0.92 * v, scale=0.92),
        u_steps=48,
        v_steps=18,
        u_closed=True,
        cap_bottom=True,
        cap_top=True,
    )
    zlib_core.apply_hard_surface_stack(t_core, mats["graphite"], "TORSO", bevel_width=0.0, subsurf_levels=2)

    # Upper Pectoral Front Carapace (with sculpted recess for circular chest logo bay)
    def front_fn(u, v):
        pt = mini_torso_point(-0.92 + 1.84 * u, 0.30 + 0.66 * v, scale=1.006)
        dx = pt.x
        dz = pt.z - 0.494
        r = math.sqrt(dx * dx + dz * dz)
        if r < 0.078 and pt.y < -0.04:
            if r < 0.055:
                pt.y += 0.024
            else:
                t = (r - 0.055) / (0.078 - 0.055)
                pt.y += 0.024 * 0.5 * (1.0 + math.cos(math.pi * t))
        return pt

    chest = zlib_core.create_lofted_shell("Mini_Torso_Front_Chest", front_fn, u_steps=28, v_steps=18)
    zlib_core.apply_hard_surface_stack(chest, mats["ceramic"], "TORSO", solidify_thickness=0.0068, bevel_width=0.0014, subsurf_levels=2)

    # Layered Pectoral Wing Overlays & Clavicle Collar Cowl (sharp multi-plane mecha look)
    for sname, th0, th1, n_th in [("Left", 0.34, 0.90, 0.91), ("Right", -0.90, -0.34, -0.91)]:
        pec_w = zlib_core.create_lofted_shell(
            f"Mini_Torso_Pec_Wing_{sname}",
            lambda u, v, a=th0, b=th1: mini_torso_point(a + (b - a) * u, 0.56 + 0.34 * v, scale=1.016),
            u_steps=12,
            v_steps=8,
        )
        zlib_core.apply_hard_surface_stack(pec_w, mats["ceramic_trim"], "TORSO", solidify_thickness=0.005, bevel_width=0.0012, subsurf_levels=2)

        clav = zlib_core.create_lofted_shell(
            f"Mini_Torso_Clavicle_Cowl_{sname}",
            lambda u, v, a=th0 * 0.7, b=th1 * 0.95: mini_torso_point(a + (b - a) * u, 0.88 + 0.11 * v, scale=1.018),
            u_steps=12,
            v_steps=4,
        )
        zlib_core.apply_hard_surface_stack(clav, mats["titanium"], "TORSO", solidify_thickness=0.0042, bevel_width=0.0008, subsurf_levels=1)

        ep = zlib_core.create_lofted_shell(
            f"Mini_Torso_Edge_Neon_{sname}",
            lambda u, v, te=n_th: mini_torso_point(te + (u - 0.5) * 0.015, 0.24 + 0.66 * v, scale=1.008),
            u_steps=2,
            v_steps=14,
        )
        zlib_core.apply_hard_surface_stack(ep, mats["edge_neon"], "TORSO", solidify_thickness=0.0028, bevel_width=0.0004, subsurf_levels=1)

    # 3-Tier Chiseled Abdominal Armor Ribs
    for ab_idx, (v0, v1, mkey) in enumerate([
        (0.20, 0.285, "ceramic_trim"),
        (0.11, 0.190, "ceramic"),
        (0.025, 0.100, "ceramic_trim"),
    ]):
        ab_p = zlib_core.create_lofted_shell(
            f"Mini_Torso_Ab_Plate_{ab_idx + 1:02d}",
            lambda u, v, va=v0, vb=v1: mini_torso_point(-0.74 + 1.48 * u, va + (vb - va) * v, scale=1.004 - 0.006 * (1 - ab_idx)),
            u_steps=20,
            v_steps=4,
        )
        zlib_core.apply_hard_surface_stack(ab_p, mats[mkey], "TORSO", solidify_thickness=0.0055, bevel_width=0.0012, subsurf_levels=2)

    # Side Flanks & Rear Carapace
    for tag, th0, th1, v0, v1, mkey in [
        ("Side_Left", 0.95, 1.92, 0.06, 0.90, "ceramic"),
        ("Side_Right", -1.92, -0.95, 0.06, 0.90, "ceramic"),
        ("Rear_Upper", 1.96, 2.0 * math.pi - 1.96, 0.50, 0.94, "ceramic"),
        ("Rear_Access_Hatch", 2.38, 2.0 * math.pi - 2.38, 0.08, 0.48, "ceramic_trim"),
        ("Rear_Lower_Left", 1.96, 2.35, 0.08, 0.48, "ceramic"),
        ("Rear_Lower_Right", 2.0 * math.pi - 2.35, 2.0 * math.pi - 1.96, 0.08, 0.48, "ceramic"),
    ]:
        p = zlib_core.create_lofted_shell(
            f"Mini_Torso_{tag}",
            lambda u, v, a=th0, b=th1, va=v0, vb=v1: mini_torso_point(a + (b - a) * u, va + (vb - va) * v, scale=1.002),
            u_steps=16,
            v_steps=12,
        )
        zlib_core.apply_hard_surface_stack(p, mats[mkey], "TORSO", solidify_thickness=0.0062, bevel_width=0.0013, subsurf_levels=2)

    # Twin Aerodynamic Rear Jet-Pack Pods + Titanium Vernier Exhaust Cones + Flush Neon Traces
    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        pod_th0 = math.pi + (0.14 if xs > 0 else -0.56)
        pod_th1 = math.pi + (0.56 if xs > 0 else -0.14)
        pod = zlib_core.create_lofted_shell(
            f"Mini_Torso_JetPod_{sname}",
            lambda u, v, a=pod_th0, b=pod_th1: mini_torso_point(
                a + (b - a) * u, 0.42 + 0.42 * v, scale=1.004 + 0.11 * math.sin(v * math.pi) ** 0.75
            ),
            u_steps=12,
            v_steps=12,
        )
        zlib_core.apply_hard_surface_stack(pod, mats["ceramic_trim"], "TORSO", solidify_thickness=0.0055, bevel_width=0.0012, subsurf_levels=2)

        n_th = math.pi + (0.35 if xs > 0 else -0.35)
        jneon = zlib_core.create_lofted_shell(
            f"Mini_Torso_JetPod_Neon_{sname}",
            lambda u, v, te=n_th: mini_torso_point(
                te + (u - 0.5) * 0.020, 0.48 + 0.30 * v, scale=1.008 + 0.11 * math.sin((0.14 + 0.72 * v) * math.pi) ** 0.75
            ),
            u_steps=2,
            v_steps=8,
        )
        zlib_core.apply_hard_surface_stack(jneon, mats["edge_neon"], "TORSO", solidify_thickness=0.0022, bevel_width=0.0004, subsurf_levels=1)

        noz_p = mini_torso_point(n_th, 0.43, scale=1.04)
        noz = zlib_core.create_lathe_part(
            f"Mini_Torso_JetPod_Nozzle_{sname}",
            [(0.0, 0.0), (0.014, 0.0), (0.011, 0.020), (0.007, 0.020), (0.0, 0.005)],
            segments=22,
            center=noz_p,
            rot_euler=(math.radians(164.0), 0.0, 0.0),
        )
        zlib_core.apply_hard_surface_stack(noz, mats["titanium"], "TORSO", bevel_width=0.0005, subsurf_levels=1)

    # Torso Hex Fasteners (front collar + rear hatch)
    for fname, th, vv in [
        ("Mini_Torso_Bolt_Chest_L", 0.72, 0.88),
        ("Mini_Torso_Bolt_Chest_R", -0.72, 0.88),
        ("Mini_Torso_Bolt_Hatch_TL", 2.45, 0.42),
        ("Mini_Torso_Bolt_Hatch_TR", 2.0 * math.pi - 2.45, 0.42),
        ("Mini_Torso_Bolt_Hatch_BL", 2.45, 0.13),
        ("Mini_Torso_Bolt_Hatch_BR", 2.0 * math.pi - 2.45, 0.13),
    ]:
        pos = mini_torso_point(th, vv, scale=1.005)
        rot = Vector((pos.x, pos.y, 0.0)).normalized().to_track_quat("Z", "Y").to_euler()
        zlib_core.create_hex_fastener(fname, pos, rot, radius=0.0042, depth=0.003, mat=mats["titanium"], col_name="TORSO")

    # Magnetic Shoulder Repulsor Sockets (seated proud on side chest flank across ~30mm floating air gap!)
    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        sc = Vector((xs * 0.164, 0.004, 0.532))
        build_repulsor_emitter(
            f"Mini_Torso_Shoulder_Repulsor_{sname}",
            center=sc,
            axis_dir=Vector((xs, 0.0, -0.10)).normalized(),
            radius=0.038,
            mats=mats,
            col_name="TORSO",
            with_core=False,
        )

    # Circular Chest Logo Bay (with Titanium inner bezel + Razor-Clean Neon White Halo Ring!)
    bay_center = Vector((0.0, -0.134, 0.494))
    bay_rot = Euler((math.radians(87.0), 0.0, 0.0), "XYZ")

    bay_cup = zlib_core.create_lathe_part(
        "Mini_Chest_Bay_Housing",
        [(0.0, -0.012), (0.058, -0.012), (0.060, 0.004), (0.052, 0.007), (0.052, -0.002), (0.0, -0.002)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
    )
    zlib_core.apply_hard_surface_stack(bay_cup, mats["rubber"], "CHEST_LOGO", bevel_width=0.0008, subsurf_levels=1)

    bay_ring = zlib_core.create_lathe_part(
        "Mini_Chest_Bay_Neon_Ring",
        [(0.047, 0.0), (0.0515, 0.0), (0.0515, 0.0065), (0.047, 0.0065), (0.047, 0.0)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
        cap_ends=False,
    )
    zlib_core.apply_hard_surface_stack(bay_ring, mats["edge_neon"], "CHEST_LOGO", bevel_width=0.0004, subsurf_levels=1)

    bay_titan = zlib_core.create_lathe_part(
        "Mini_Chest_Bay_Titanium_Ring",
        [(0.0515, 0.0), (0.0565, 0.0), (0.0565, 0.0075), (0.0515, 0.0075), (0.0515, 0.0)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
        cap_ends=False,
    )
    zlib_core.apply_hard_surface_stack(bay_titan, mats["titanium"], "CHEST_LOGO", bevel_width=0.0005, subsurf_levels=1)

    bay_bezel = zlib_core.create_lathe_part(
        "Mini_Chest_Bay_Armor_Rim",
        [(0.0565, 0.0), (0.066, 0.0), (0.066, 0.0065), (0.058, 0.009), (0.0565, 0.006), (0.0565, 0.0)],
        segments=48,
        center=bay_center,
        rot_euler=bay_rot,
        cap_ends=False,
    )
    zlib_core.apply_hard_surface_stack(bay_bezel, mats["ceramic_trim"], "CHEST_LOGO", bevel_width=0.0008, subsurf_levels=1)

    # Mount the verified 3-Solid-Block White Logo inside the recessed chest bay
    logo_mats = logo_mod.build_logo_materials()
    logo_objs = logo_mod.build_logo_geometry(logo_mats, col_name="CHEST_LOGO", dual_sided=False)
    logo_scale = 0.068
    logo_pos = bay_center + (bay_rot.to_matrix() @ Vector((0.0, 0.0, -0.0015)))
    for lobj in logo_objs:
        lobj.name = f"Mini_Chest_{lobj.name}"
        lobj.data.transform(Matrix.Scale(logo_scale, 4))
        for m in lobj.modifiers:
            if m.type == "BEVEL":
                m.width *= logo_scale
        lobj.rotation_euler = bay_rot
        lobj.location = logo_pos

    # EXPOSED ARTICULATED MECHANICAL WAIST CORE (Z = 0.326 to 0.388)
    waist_spine = zlib_core.create_lathe_part(
        "Mini_Torso_Waist_Spine",
        [(0.0, 0.326), (0.060, 0.326), (0.062, 0.388), (0.0, 0.388)],
        segments=32,
        center=(0.0, 0.005, 0.0),
    )
    zlib_core.apply_hard_surface_stack(waist_spine, mats["graphite"], "TORSO", bevel_width=0.0008, subsurf_levels=1)

    for idx in range(3):
        zw = 0.340 + idx * 0.016
        rw = 0.074 + idx * 0.004
        wring = zlib_core.create_lathe_part(
            f"Mini_Torso_Waist_Vertebra_{idx + 1:02d}",
            [(0.056, zw - 0.0045), (rw, zw - 0.0045), (rw + 0.004, zw), (rw, zw + 0.0045), (0.056, zw + 0.0045), (0.056, zw - 0.0045)],
            segments=36,
            center=(0.0, 0.005, 0.0),
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(wring, mats["rubber"] if idx == 1 else mats["titanium"], "TORSO", bevel_width=0.0005, subsurf_levels=1)

    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        p0 = Vector((xs * 0.078, 0.005, 0.330))
        p1 = Vector((xs * 0.088, 0.005, 0.386))
        mid = (p0 + p1) * 0.5
        vec = p1 - p0
        rot = vec.normalized().to_track_quat("Z", "Y").to_euler()
        wc = zlib_core.create_lathe_part(
            f"Mini_Torso_Waist_Piston_{sname}",
            [(0.0, -vec.length * 0.42), (0.0085, -vec.length * 0.42), (0.0085, 0.006), (0.0, 0.006)],
            segments=18,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(wc, mats["graphite"], "TORSO", bevel_width=0.0005, subsurf_levels=1)
        wr = zlib_core.create_lathe_part(
            f"Mini_Torso_Waist_Rod_{sname}",
            [(0.0, 0.0), (0.0046, 0.0), (0.0046, vec.length * 0.45), (0.0, vec.length * 0.45)],
            segments=16,
            center=mid,
            rot_euler=rot,
        )
        zlib_core.apply_hard_surface_stack(wr, mats["titanium"], "TORSO", bevel_width=0.0004, subsurf_levels=1)

    # Sculpted Angular Pelvis, Codpiece Shield & Side Hip Tassets (Z = 0.286 to 0.338)
    pelvis_core = zlib_core.create_lathe_part(
        "Mini_Pelvis_Core",
        [(0.0, 0.292), (0.042, 0.296), (0.084, 0.318), (0.086, 0.336), (0.0, 0.336)],
        segments=36,
        center=(0.0, 0.005, 0.0),
    )
    zlib_core.apply_hard_surface_stack(pelvis_core, mats["graphite"], "PELVIS", bevel_width=0.001, subsurf_levels=1)

    build_repulsor_emitter(
        "Mini_Pelvis_Center_AntiGrav",
        center=Vector((0.0, 0.005, 0.290)),
        axis_dir=Vector((0.0, 0.0, -1.0)),
        radius=0.032,
        mats=mats,
        col_name="PELVIS",
        with_core=True,
    )

    # Tapered Aero Front Codpiece Shield
    pelvis_front = zlib_core.create_lofted_shell(
        "Mini_Pelvis_Front_Shield",
        lambda u, v: Vector((
            math.sin(-0.68 + 1.36 * u) * (0.038 + 0.056 * (v ** 0.85)),
            -math.cos(-0.68 + 1.36 * u) * (0.062 + 0.032 * (v ** 0.85)) + 0.005,
            0.290 + 0.046 * v,
        )),
        u_steps=18,
        v_steps=8,
    )
    zlib_core.apply_hard_surface_stack(pelvis_front, mats["ceramic"], "PELVIS", solidify_thickness=0.0058, bevel_width=0.0012, subsurf_levels=2)

    pelvis_rear = zlib_core.create_lofted_shell(
        "Mini_Pelvis_Rear_Shield",
        lambda u, v: Vector((
            math.sin(2.25 + (2.0 * math.pi - 4.50) * u) * (0.042 + 0.052 * v),
            -math.cos(2.25 + (2.0 * math.pi - 4.50) * u) * (0.060 + 0.030 * v) + 0.005,
            0.292 + 0.044 * v,
        )),
        u_steps=18,
        v_steps=8,
    )
    zlib_core.apply_hard_surface_stack(pelvis_rear, mats["ceramic"], "PELVIS", solidify_thickness=0.0058, bevel_width=0.0012, subsurf_levels=2)

    # Side Hip Aero Skirt Tassets framing the downward/outward hip repulsors
    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        ta0, ta1 = (0.78, 2.08) if xs > 0 else (-2.08, -0.78)
        tasset = zlib_core.create_lofted_shell(
            f"Mini_Pelvis_Hip_Tasset_{sname}",
            lambda u, v, a=ta0, b=ta1: Vector((
                math.sin(a + (b - a) * u) * (0.098 - 0.012 * v),
                -math.cos(a + (b - a) * u) * (0.072 - 0.006 * v) + 0.005,
                0.312 + 0.026 * v,
            )),
            u_steps=12,
            v_steps=6,
        )
        zlib_core.apply_hard_surface_stack(tasset, mats["ceramic_trim"], "PELVIS", solidify_thickness=0.0045, bevel_width=0.0010, subsurf_levels=2)

        hp = Vector((xs * 0.082, 0.005, 0.312))
        build_repulsor_emitter(
            f"Mini_Pelvis_Hip_Repulsor_{sname}",
            center=hp,
            axis_dir=Vector((xs * 0.42, 0.0, -0.91)),
            radius=0.036,
            mats=mats,
            col_name="PELVIS",
            with_core=False,
        )


# ---------------------------------------------------------------------------
# 3. PRECISION JOINTED ARMS, HANDS, LEGS & TACTICAL MINI-BOOTS (grounded Z=0)
# ---------------------------------------------------------------------------
def build_limb_frame(p_start: Vector, p_end: Vector, forward_hint=Vector((0.0, -1.0, 0.0))):
    z_axis = (p_end - p_start).normalized()
    y_hint = (-forward_hint).normalized()
    x_axis = y_hint.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    m = Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    m.translation = p_start
    return m


def mini_limb_shell(name, frame_mat, length, profile_fn, theta_range=(-math.pi, math.pi), u_steps=24, v_steps=10, u_closed=True, cap_ends=False, solidify=0.0055, mat=None, col="LEFT_ARM", power=2.25):
    def fn(uf, vf):
        th = theta_range[0] + (theta_range[1] - theta_range[0]) * uf
        rx, ry = profile_fn(vf)
        x_d, y_d = math.sin(th), -math.cos(th)
        exp = 2.0 / power
        px = math.copysign(abs(x_d) ** exp, x_d) * rx
        py = math.copysign(abs(y_d) ** exp, y_d) * ry
        return frame_mat @ Vector((px, py, length * vf))

    obj = zlib_core.create_lofted_shell(
        name, fn, u_steps=u_steps, v_steps=v_steps, u_closed=u_closed, cap_bottom=cap_ends, cap_top=cap_ends
    )
    zlib_core.apply_hard_surface_stack(
        obj, mat=mat, col_name=col, solidify_thickness=solidify, bevel_width=0.0012, subsurf_levels=2 if solidify > 0 else 1
    )
    return obj


def build_mini_limbs(mats):
    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        arm_col = f"{sname.upper()}_ARM"
        hand_col = f"{sname.upper()}_HAND"
        leg_col = f"{sname.upper()}_LEG"

        p_sh = Vector((xs * 0.218, 0.004, 0.532))
        p_el = Vector((xs * 0.268, 0.012, 0.408))
        p_wr = Vector((xs * 0.302, -0.024, 0.278))

        # --- LEVITATING HIGH-POLY UPPER ARM & SWEPT AERO PAULDRON ---
        sh_frame = build_limb_frame(p_sh, p_el)
        sh_dir = (p_el - p_sh).normalized()
        ua_len = (p_el - p_sh).length

        # Inward Shoulder Repulsor Dish facing Torso Socket (~31mm floating air gap!)
        build_repulsor_emitter(
            f"Mini_Arm_{sname}_Shoulder_Repulsor",
            center=p_sh - Vector((xs * 0.015, 0.0, 0.0)),
            axis_dir=Vector((-xs, 0.0, 0.08)).normalized(),
            radius=0.034,
            mats=mats,
            col_name=arm_col,
            with_core=False,
        )

        # Swept Aero Shoulder Pauldron + Cowl Trim + Flush Neon Wing Stripe
        p_t0, p_t1 = (-math.pi + 0.10, -0.10) if xs > 0 else (0.10, math.pi - 0.10)
        pauldron = mini_limb_shell(
            f"Mini_Arm_{sname}_Shoulder_Pauldron",
            sh_frame,
            0.068,
            lambda v: (0.036 + 0.022 * math.sin((1.0 - v) ** 0.72 * math.pi * 0.85), 0.040 + 0.020 * math.sin((1.0 - v) ** 0.72 * math.pi * 0.85)),
            theta_range=(p_t0, p_t1),
            u_steps=18,
            v_steps=10,
            u_closed=False,
            solidify=0.0055,
            mat=mats["ceramic"],
            col=arm_col,
            power=2.65,
        )
        pauldron.location -= sh_dir * 0.018

        pauldron_cowl = mini_limb_shell(
            f"Mini_Arm_{sname}_Shoulder_Cowl",
            sh_frame,
            0.044,
            lambda v: (0.039 + 0.018 * math.sin((1.0 - v) * math.pi), 0.043 + 0.018 * math.sin((1.0 - v) * math.pi)),
            theta_range=(p_t0 + 0.24, p_t1 - 0.24),
            u_steps=14,
            v_steps=8,
            u_closed=False,
            solidify=0.0042,
            mat=mats["ceramic_trim"],
            col=arm_col,
            power=2.65,
        )
        pauldron_cowl.location -= sh_dir * 0.010

        n_mid = -math.pi * 0.50 if xs > 0 else math.pi * 0.50
        sh_neon = mini_limb_shell(
            f"Mini_Arm_{sname}_Shoulder_Neon_Edge",
            sh_frame,
            0.052,
            lambda v: (0.039 + 0.021 * math.sin((1.0 - v) ** 0.72 * math.pi * 0.85), 0.043 + 0.019 * math.sin((1.0 - v) ** 0.72 * math.pi * 0.85)),
            theta_range=(n_mid - 0.04, n_mid + 0.04),
            u_steps=3,
            v_steps=10,
            u_closed=False,
            solidify=0.0026,
            mat=mats["edge_neon"],
            col=arm_col,
            power=2.65,
        )
        sh_neon.location -= sh_dir * 0.012

        # Sleek Tapered UpperArm Armor (stops cleanly at t=0.68 -> WIDE unmistakable 73mm total elbow air gap!)
        ua_start = sh_dir * (ua_len * 0.08)
        ua_span = ua_len * 0.60
        sh_arm_frame = sh_frame.copy()
        sh_arm_frame.translation = p_sh + ua_start

        mini_limb_shell(
            f"Mini_Arm_{sname}_UpperArm_Core",
            sh_arm_frame,
            ua_span,
            lambda v: (0.022 - 0.004 * v, 0.024 - 0.004 * v),
            u_steps=24,
            v_steps=8,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            mat=mats["graphite"],
            col=arm_col,
            power=2.45,
        )
        ua_specs = [
            ("Outer", -math.pi + 0.16, -0.16, "ceramic"),
            ("Inner", 0.16, math.pi - 0.16, "ceramic_trim"),
        ] if xs > 0 else [
            ("Outer", 0.16, math.pi - 0.16, "ceramic"),
            ("Inner", -math.pi + 0.16, -0.16, "ceramic_trim"),
        ]
        for tag, ta, tb, mkey in ua_specs:
            ua_p = mini_limb_shell(
                f"Mini_Arm_{sname}_UpperArm_{tag}",
                sh_arm_frame,
                ua_span * 0.84,
                lambda v: (0.032 - 0.008 * v + 0.004 * math.sin(v * math.pi), 0.034 - 0.008 * v + 0.004 * math.sin(v * math.pi)),
                theta_range=(ta, tb),
                u_steps=12,
                v_steps=8,
                u_closed=False,
                solidify=0.0042,
                mat=mats[mkey],
                col=arm_col,
                power=2.55,
            )
            ua_p.location += sh_dir * (ua_span * 0.06)

        for rtag, rx_off in [("Front", -0.022), ("Rear", 0.022)]:
            p_r0 = sh_arm_frame @ Vector((0.0, rx_off, ua_span * 0.12))
            p_r1 = sh_arm_frame @ Vector((0.0, rx_off, ua_span * 0.82))
            rmid = (p_r0 + p_r1) * 0.5
            rvec = p_r1 - p_r0
            rod = zlib_core.create_lathe_part(
                f"Mini_Arm_{sname}_Bicep_Rail_{rtag}",
                [(0.0, -rvec.length * 0.5), (0.0038, -rvec.length * 0.5), (0.0038, rvec.length * 0.5), (0.0, rvec.length * 0.5)],
                segments=14,
                center=rmid,
                rot_euler=rvec.normalized().to_track_quat("Z", "Y").to_euler(),
            )
            zlib_core.apply_hard_surface_stack(rod, mats["titanium"], arm_col, bevel_width=0.0003, subsurf_levels=1)

        bicep_t = zlib_core.create_lathe_part(
            f"Mini_Arm_{sname}_Bicep_Titanium",
            [(0.022, -0.0045), (0.031, -0.0045), (0.031, 0.0045), (0.022, 0.0045), (0.022, -0.0045)],
            segments=28,
            center=p_sh.lerp(p_el, 0.42),
            rot_euler=sh_frame.to_euler(),
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(bicep_t, mats["titanium"], arm_col, bevel_width=0.0004, subsurf_levels=1)

        # Compact Distal Elbow Repulsor Dish at t=0.68 (~37mm pure air before elbow center p_el!)
        build_repulsor_emitter(
            f"Mini_Arm_{sname}_Elbow_Distal_Repulsor",
            center=p_sh.lerp(p_el, 0.68),
            axis_dir=sh_dir,
            radius=0.022,
            mats=mats,
            col_name=arm_col,
            with_core=False,
        )

        # Sleek Compact Floating Magnetic Elbow Jewel & Micro-Halo suspended cleanly in center of ~73mm gap
        el_rot = sh_dir.to_track_quat("Z", "Y").to_euler()
        el_orb = zlib_core.create_lathe_part(
            f"Mini_Arm_{sname}_Elbow_Hover_Orb",
            [(0.0, -0.0075), (0.0075, 0.0), (0.0, 0.0075)],
            segments=20,
            center=p_el,
            rot_euler=el_rot,
        )
        zlib_core.apply_hard_surface_stack(el_orb, mats["edge_neon"], arm_col, bevel_width=0.0, subsurf_levels=1)
        el_gyro = zlib_core.create_lathe_part(
            f"Mini_Arm_{sname}_Elbow_Gyro_Ring",
            [(0.0105, -0.0028), (0.0145, -0.0028), (0.0145, 0.0028), (0.0105, 0.0028), (0.0105, -0.0028)],
            segments=26,
            center=p_el,
            rot_euler=el_rot,
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(el_gyro, mats["titanium"], arm_col, bevel_width=0.0003, subsurf_levels=1)

        # --- LEVITATING SCULPTED AERO FOREARM GAUNTLET (0.29 .. 0.86 of p_el -> p_wr) ---
        fa_frame = build_limb_frame(p_el, p_wr)
        fa_dir = (p_wr - p_el).normalized()
        fa_len = (p_wr - p_el).length
        fa_sub = fa_frame.copy()
        fa_sub.translation = p_el + fa_dir * (fa_len * 0.29)
        fa_span = fa_len * 0.57

        build_repulsor_emitter(
            f"Mini_Arm_{sname}_Forearm_Prox_Repulsor",
            center=p_el.lerp(p_wr, 0.29),
            axis_dir=-fa_dir,
            radius=0.022,
            mats=mats,
            col_name=arm_col,
            with_core=False,
        )

        # Tapered inner core & aerodynamic gauntlet bulge tapering crisply into slim wrist
        mini_limb_shell(
            f"Mini_Arm_{sname}_Forearm_Core",
            fa_sub,
            fa_span,
            lambda v: (0.020 + 0.003 * math.sin(v * math.pi), 0.022 + 0.003 * math.sin(v * math.pi)),
            u_steps=24,
            v_steps=8,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            mat=mats["graphite"],
            col=arm_col,
            power=2.45,
        )
        fa_specs = [
            ("Outer", -math.pi + 0.12, -0.12, "ceramic"),
            ("Inner", 0.12, math.pi - 0.12, "ceramic_trim"),
        ] if xs > 0 else [
            ("Outer", 0.12, math.pi - 0.12, "ceramic"),
            ("Inner", -math.pi + 0.12, -0.12, "ceramic_trim"),
        ]
        # Crisp Fighter-Jet Tapered Forearm Gauntlet (flared proximal crest tapering cleanly to slim wrist cuff!)
        def fa_profile(v):
            flare = 0.011 * math.sin(min(1.0, v / 0.28) * math.pi * 0.5) * ((1.0 - v) ** 0.72)
            taper = 0.024 + flare + 0.002 * (1.0 - v)
            return (taper, taper + 0.002)

        for tag, ta, tb, mkey in fa_specs:
            mini_limb_shell(
                f"Mini_Arm_{sname}_Forearm_Gauntlet_{tag}",
                fa_sub,
                fa_span,
                fa_profile,
                theta_range=(ta, tb),
                u_steps=16,
                v_steps=10,
                u_closed=False,
                solidify=0.0044,
                mat=mats[mkey],
                col=arm_col,
                power=2.95,
            )

        # Crisp Titanium Dorsal Aero Fin & Flush Neon Forearm Trace
        fa_fin_mid = -math.pi * 0.50 if xs > 0 else math.pi * 0.50
        fa_fin = mini_limb_shell(
            f"Mini_Arm_{sname}_Forearm_Aero_Fin",
            fa_sub,
            fa_span * 0.76,
            lambda v: fa_profile(0.12 + 0.76 * v),
            theta_range=(fa_fin_mid - 0.14, fa_fin_mid + 0.14),
            u_steps=6,
            v_steps=8,
            u_closed=False,
            solidify=0.0038,
            mat=mats["titanium"],
            col=arm_col,
            power=2.95,
        )
        fa_fin.location += fa_dir * (fa_span * 0.12)

        fa_neon = mini_limb_shell(
            f"Mini_Arm_{sname}_Forearm_Neon_Stripe",
            fa_sub,
            fa_span * 0.66,
            lambda v: (fa_profile(0.17 + 0.66 * v)[0] + 0.001, fa_profile(0.17 + 0.66 * v)[1] + 0.001),
            theta_range=(fa_fin_mid - 0.032, fa_fin_mid + 0.032),
            u_steps=2,
            v_steps=8,
            u_closed=False,
            solidify=0.0020,
            mat=mats["edge_neon"],
            col=arm_col,
            power=2.95,
        )
        fa_neon.location += fa_dir * (fa_span * 0.17)

        cuff_neon = zlib_core.create_lathe_part(
            f"Mini_Arm_{sname}_Cuff_Neon_Edge",
            [(0.024, -0.0016), (0.029, -0.0016), (0.029, 0.0016), (0.024, 0.0016), (0.024, -0.0016)],
            segments=28,
            center=p_el.lerp(p_wr, 0.84),
            rot_euler=fa_frame.to_euler(),
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(cuff_neon, mats["edge_neon"], arm_col, bevel_width=0.0003, subsurf_levels=1)

        # Compact Distal Wrist Repulsor Facing Hand across ~18mm floating wrist air gap
        build_repulsor_emitter(
            f"Mini_Arm_{sname}_Wrist_Repulsor",
            center=p_el.lerp(p_wr, 0.86),
            axis_dir=fa_dir,
            radius=0.022,
            mats=mats,
            col_name=arm_col,
            with_core=False,
        )

        # --- FLOATING ARTICULATED HANDS (with wrist repulsor cup!) ---
        hand_z = (p_wr - p_el).normalized()
        hand_base = p_wr + hand_z * 0.012
        front_hint = Vector((-0.20 * xs, -0.98, 0.0)).normalized()
        hand_y_front = (front_hint - hand_z * front_hint.dot(hand_z)).normalized()
        dorsal_hint = Vector((xs, 0.0, 0.0))
        hand_x_dorsal = (dorsal_hint - hand_z * dorsal_hint.dot(hand_z) - hand_y_front * dorsal_hint.dot(hand_y_front)).normalized()
        if xs > 0:
            mat_y = hand_z.cross(hand_x_dorsal).normalized()
            hand_rot = Matrix((hand_x_dorsal, mat_y, hand_z)).transposed().to_4x4()
        else:
            mat_y = hand_x_dorsal.cross(hand_z).normalized()
            hand_rot = Matrix((hand_x_dorsal, mat_y, hand_z)).transposed().to_4x4()
        hand_rot.translation = hand_base

        build_repulsor_emitter(
            f"Mini_Hand_{sname}_Wrist_Repulsor",
            center=hand_base,
            axis_dir=-hand_z,
            radius=0.022,
            mats=mats,
            col_name=hand_col,
            with_core=False,
        )

        def hpt(dorsal, fwd, dist):
            return hand_base + hand_x_dorsal * dorsal + hand_y_front * fwd + hand_z * dist

        mini_limb_shell(
            f"Mini_Hand_{sname}_Palm_Core",
            hand_rot,
            0.052,
            lambda v: (0.013 + 0.002 * math.sin(v * math.pi), 0.028 + 0.006 * math.sin(v * math.pi * 0.8)),
            u_steps=20,
            v_steps=6,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            mat=mats["graphite"],
            col=hand_col,
            power=2.6,
        )
        palm_arm = mini_limb_shell(
            f"Mini_Hand_{sname}_Palm_Dorsal",
            hand_rot,
            0.044,
            lambda v: (0.016, 0.030 + 0.004 * math.sin(v * math.pi)),
            theta_range=(0.20, math.pi - 0.20),
            u_steps=10,
            v_steps=6,
            u_closed=False,
            solidify=0.0035,
            mat=mats["ceramic"],
            col=hand_col,
        )
        palm_arm.location += hand_z * 0.005

        palm_pad = mini_limb_shell(
            f"Mini_Hand_{sname}_Palm_Grip_Pad",
            hand_rot,
            0.038,
            lambda v: (0.0145, 0.025),
            theta_range=(-math.pi + 0.35, -0.35),
            u_steps=8,
            v_steps=4,
            u_closed=False,
            solidify=0.0025,
            mat=mats["rubber"],
            col=hand_col,
        )
        palm_pad.location += hand_z * 0.009

        for fname, fwd_off, z_kn, l1, l2, l3, rad in [
            ("Index", 0.021, 0.050, 0.017, 0.014, 0.012, 0.0072),
            ("Middle", 0.007, 0.052, 0.018, 0.015, 0.013, 0.0075),
            ("Ring", -0.008, 0.051, 0.017, 0.014, 0.012, 0.0071),
            ("Pinky", -0.022, 0.047, 0.014, 0.011, 0.010, 0.0063),
        ]:
            cur = hpt(0.0, fwd_off, z_kn)
            knuck = zlib_core.create_lathe_part(
                f"Mini_Hand_{sname}_{fname}_Knuckle",
                [(0.0, -rad * 0.85), (rad * 0.9, 0.0), (0.0, rad * 0.85)],
                segments=14,
                center=cur,
                rot_euler=hand_y_front.to_track_quat("Z", "X").to_euler(),
            )
            zlib_core.apply_hard_surface_stack(knuck, mats["titanium"], hand_col, bevel_width=0.0003, subsurf_levels=1)

            for s_idx, (sn, sl, sa) in enumerate([("Proximal", l1, math.radians(10.0)), ("Middle", l2, math.radians(22.0)), ("Distal", l3, math.radians(34.0))]):
                sz = (hand_z * math.cos(sa) - hand_x_dorsal * math.sin(sa)).normalized()
                sx = (hand_x_dorsal * math.cos(sa) + hand_z * math.sin(sa)).normalized()
                sy = sz.cross(sx).normalized()
                sf = Matrix((sx, sy, sz)).transposed().to_4x4()
                sf.translation = cur
                sr = rad * (1.0 - 0.08 * s_idx)
                mini_limb_shell(
                    f"Mini_Hand_{sname}_{fname}_{sn}",
                    sf,
                    sl,
                    lambda v, r=sr, last=(s_idx == 2): (
                        r * (0.32 if (last and v > 0.86) else 0.95),
                        r * (0.34 if (last and v > 0.86) else 1.0),
                    ),
                    u_steps=14,
                    v_steps=5,
                    u_closed=True,
                    cap_ends=True,
                    solidify=0.0,
                    mat=mats["ceramic"] if s_idx < 2 else mats["ceramic_trim"],
                    col=hand_col,
                )
                cur = cur + sz * (sl + 0.0018)
                if s_idx < 2:
                    pin = zlib_core.create_lathe_part(
                        f"Mini_Hand_{sname}_{fname}_Pin_{s_idx + 1:02d}",
                        [(0.0, -sr * 0.85), (sr * 0.80, -sr * 0.85), (sr * 0.80, sr * 0.85), (0.0, sr * 0.85)],
                        segments=12,
                        center=cur,
                        rot_euler=hand_y_front.to_track_quat("Z", "X").to_euler(),
                    )
                    zlib_core.apply_hard_surface_stack(pin, mats["titanium"], hand_col, bevel_width=0.0003, subsurf_levels=1)

        # Opposable Thumb
        tb = hpt(-0.005, 0.025, 0.022)
        td1 = (hand_z * 0.72 + hand_y_front * 0.62 - hand_x_dorsal * 0.30).normalized()
        td2 = (hand_z * 0.86 + hand_y_front * 0.34 - hand_x_dorsal * 0.38).normalized()
        cur_t = tb
        for t_idx, (tn, td, tl, tr) in enumerate([("Proximal", td1, 0.022, 0.0085), ("Distal", td2, 0.020, 0.0078)]):
            tf = build_limb_frame(cur_t, cur_t + td, forward_hint=-hand_x_dorsal)
            mini_limb_shell(
                f"Mini_Hand_{sname}_Thumb_{tn}",
                tf,
                tl,
                lambda v, r=tr, last=(t_idx == 1): (r * (0.34 if (last and v > 0.86) else 1.0), r * (0.34 if (last and v > 0.86) else 1.0)),
                u_steps=14,
                v_steps=5,
                u_closed=True,
                cap_ends=True,
                solidify=0.0,
                mat=mats["ceramic"] if t_idx == 0 else mats["ceramic_trim"],
                col=hand_col,
            )
            cur_t = cur_t + td * (tl + 0.0018)
            if t_idx == 0:
                tp = zlib_core.create_lathe_part(
                    f"Mini_Hand_{sname}_Thumb_Pin",
                    [(0.0, -0.007), (0.007, -0.007), (0.007, 0.007), (0.0, 0.007)],
                    segments=12,
                    center=cur_t,
                    rot_euler=hand_x_dorsal.to_track_quat("Z", "Y").to_euler(),
                )
                zlib_core.apply_hard_surface_stack(tp, mats["titanium"], hand_col, bevel_width=0.0003, subsurf_levels=1)

        # --- LEVITATING HIGH-POLY LEGS, FLOATING KNEE GYROS & STEALTH AERO HOVER BOOTS ---
        p_hip = Vector((xs * 0.112, 0.005, 0.294))
        p_knee = Vector((xs * 0.114, -0.006, 0.184))
        p_ank = Vector((xs * 0.114, 0.005, 0.094))

        th_f = build_limb_frame(p_hip, p_knee)
        th_dir = (p_knee - p_hip).normalized()
        th_l = (p_knee - p_hip).length
        th_sub = th_f.copy()
        th_sub.translation = p_hip + th_dir * (th_l * 0.18)
        th_span = th_l * 0.54

        build_repulsor_emitter(
            f"Mini_Leg_{sname}_Thigh_Hip_Repulsor",
            center=p_hip + th_dir * (th_l * 0.18),
            axis_dir=Vector((-xs * 0.25, 0.0, 0.97)),
            radius=0.026,
            mats=mats,
            col_name=leg_col,
            with_core=False,
        )

        mini_limb_shell(
            f"Mini_Leg_{sname}_Thigh_Core",
            th_sub,
            th_span,
            lambda v: (0.026 - 0.005 * v, 0.028 - 0.005 * v),
            u_steps=26,
            v_steps=8,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            mat=mats["graphite"],
            col=leg_col,
            power=2.7,
        )
        o_t0, o_t1 = (-2.05, -0.92) if xs > 0 else (0.92, 2.05)
        i_t0, i_t1 = (0.92, 2.05) if xs > 0 else (-2.05, -0.92)
        th_specs = [
            ("Front_Crest", -0.80, 0.80, "ceramic"),
            ("Outer_Wing", o_t0, o_t1, "ceramic_trim"),
            ("Inner_Guard", i_t0, i_t1, "ceramic_trim"),
            ("Rear_Caliper", 2.16, 2.0 * math.pi - 2.16, "ceramic"),
        ]
        for tag, ta, tb, mkey in th_specs:
            mini_limb_shell(
                f"Mini_Leg_{sname}_Thigh_{tag}",
                th_sub,
                th_span * 0.88,
                lambda v: (
                    0.036 - 0.011 * v + 0.004 * math.sin(v * math.pi),
                    0.040 - 0.011 * v + 0.004 * math.sin(v * math.pi),
                ),
                theta_range=(ta, tb),
                u_steps=14,
                v_steps=8,
                u_closed=False,
                solidify=0.0045,
                mat=mats[mkey],
                col=leg_col,
                power=2.85,
            )

        for rtag, rx_off in [("Front", -0.026), ("Rear", 0.026)]:
            rp0 = th_sub @ Vector((-xs * 0.016, rx_off, th_span * 0.14))
            rp1 = th_sub @ Vector((-xs * 0.016, rx_off, th_span * 0.84))
            rmid = (rp0 + rp1) * 0.5
            rvec = rp1 - rp0
            trod = zlib_core.create_lathe_part(
                f"Mini_Leg_{sname}_Thigh_Strut_{rtag}",
                [(0.0, -rvec.length * 0.5), (0.0040, -rvec.length * 0.5), (0.0040, rvec.length * 0.5), (0.0, rvec.length * 0.5)],
                segments=14,
                center=rmid,
                rot_euler=rvec.normalized().to_track_quat("Z", "Y").to_euler(),
            )
            zlib_core.apply_hard_surface_stack(trod, mats["titanium"], leg_col, bevel_width=0.0003, subsurf_levels=1)

        th_nmid = -1.45 if xs > 0 else 1.45
        mini_limb_shell(
            f"Mini_Leg_{sname}_Thigh_Neon_Strip",
            th_sub,
            th_span * 0.68,
            lambda v: (
                0.038 - 0.011 * v + 0.004 * math.sin((0.1 + 0.8 * v) * math.pi),
                0.042 - 0.011 * v + 0.004 * math.sin((0.1 + 0.8 * v) * math.pi),
            ),
            theta_range=(th_nmid - 0.04, th_nmid + 0.04),
            u_steps=2,
            v_steps=8,
            u_closed=False,
            solidify=0.0022,
            mat=mats["edge_neon"],
            col=leg_col,
            power=2.85,
        )

        build_repulsor_emitter(
            f"Mini_Leg_{sname}_Knee_Distal_Repulsor",
            center=p_hip.lerp(p_knee, 0.72),
            axis_dir=th_dir,
            radius=0.023,
            mats=mats,
            col_name=leg_col,
            with_core=False,
        )

        # Compact Floating Knee Gyro Core + Curved Aero Patella Shield cleanly inside wide air gap
        kn_rot = th_dir.to_track_quat("Z", "Y").to_euler()
        kn_orb = zlib_core.create_lathe_part(
            f"Mini_Leg_{sname}_Knee_Hover_Orb",
            [(0.0, -0.0085), (0.0085, 0.0), (0.0, 0.0085)],
            segments=22,
            center=p_knee,
            rot_euler=kn_rot,
        )
        zlib_core.apply_hard_surface_stack(kn_orb, mats["edge_neon"], leg_col, bevel_width=0.0, subsurf_levels=1)
        kn_gyro = zlib_core.create_lathe_part(
            f"Mini_Leg_{sname}_Knee_Gyro_Ring",
            [(0.012, -0.0032), (0.0165, -0.0032), (0.0165, 0.0032), (0.012, 0.0032), (0.012, -0.0032)],
            segments=28,
            center=p_knee,
            rot_euler=kn_rot,
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(kn_gyro, mats["titanium"], leg_col, bevel_width=0.0004, subsurf_levels=1)

        pat_frame = Matrix.Translation(p_knee + Vector((0.0, 0.0, -0.011)))
        pat = mini_limb_shell(
            f"Mini_Leg_{sname}_Knee_Patella_Cap",
            pat_frame,
            0.022,
            lambda v: (0.026 * (0.75 + 0.25 * math.sin(v * math.pi)), 0.029 * (0.75 + 0.25 * math.sin(v * math.pi))),
            theta_range=(-0.55, 0.55),
            u_steps=10,
            v_steps=6,
            u_closed=False,
            solidify=0.004,
            mat=mats["ceramic_trim"],
            col=leg_col,
            power=2.6,
        )

        # --- LEVITATING HIGH-POLY SHIN & TWIN CALF VERNIER THRUSTERS ---
        sh_f = build_limb_frame(p_knee, p_ank)
        sh_dir = (p_ank - p_knee).normalized()
        sh_l = (p_ank - p_knee).length
        sh_sub = sh_f.copy()
        sh_sub.translation = p_knee + sh_dir * (sh_l * 0.26)
        sh_span = sh_l * 0.52

        build_repulsor_emitter(
            f"Mini_Leg_{sname}_Shin_Prox_Repulsor",
            center=p_knee.lerp(p_ank, 0.26),
            axis_dir=-sh_dir,
            radius=0.025,
            mats=mats,
            col_name=leg_col,
            with_core=False,
        )

        mini_limb_shell(
            f"Mini_Leg_{sname}_Shin_Core",
            sh_sub,
            sh_span,
            lambda v: (0.027 - 0.004 * v, 0.029 - 0.004 * v),
            u_steps=24,
            v_steps=6,
            u_closed=True,
            cap_ends=True,
            solidify=0.0,
            mat=mats["graphite"],
            col=leg_col,
            power=2.5,
        )
        so_t0, so_t1 = (-2.15, -0.95) if xs > 0 else (0.95, 2.15)
        si_t0, si_t1 = (0.95, 2.15) if xs > 0 else (-2.15, -0.95)
        sh_specs = [
            ("Front_Shield", -0.82, 0.82, "ceramic"),
            ("Outer_Calf", so_t0, so_t1, "ceramic_trim"),
            ("Inner_Guard", si_t0, si_t1, "ceramic"),
            ("Rear_Shell", 2.25, 2.0 * math.pi - 2.25, "ceramic_trim"),
        ]
        for tag, ta, tb, mkey in sh_specs:
            mini_limb_shell(
                f"Mini_Leg_{sname}_Shin_{tag}",
                sh_sub,
                sh_span,
                lambda v: (
                    0.031 + 0.005 * math.sin(v * math.pi * 0.85) - 0.004 * v,
                    0.036 + 0.005 * math.sin(v * math.pi * 0.85) - 0.004 * v,
                ),
                theta_range=(ta, tb),
                u_steps=14,
                v_steps=8,
                u_closed=False,
                solidify=0.0044,
                mat=mats[mkey],
                col=leg_col,
                power=2.85,
            )

        mini_limb_shell(
            f"Mini_Leg_{sname}_Shin_Neon_Rib",
            sh_sub,
            sh_span * 0.78,
            lambda v: (0.039, 0.043),
            theta_range=(-0.055, 0.055),
            u_steps=2,
            v_steps=8,
            u_closed=False,
            solidify=0.0022,
            mat=mats["edge_neon"],
            col=leg_col,
            power=2.85,
        )

        calf_nozzle = zlib_core.create_lathe_part(
            f"Mini_Leg_{sname}_Shin_Calf_Thruster",
            [(0.0, 0.0), (0.015, 0.0), (0.012, 0.022), (0.007, 0.022), (0.0, 0.006)],
            segments=22,
            center=p_knee.lerp(p_ank, 0.56) + Vector((0.0, 0.038, 0.0)),
            rot_euler=(math.radians(152.0), 0.0, 0.0),
        )
        zlib_core.apply_hard_surface_stack(calf_nozzle, mats["titanium"], leg_col, bevel_width=0.0005, subsurf_levels=1)

        build_repulsor_emitter(
            f"Mini_Leg_{sname}_Shin_Distal_Repulsor",
            center=p_knee.lerp(p_ank, 0.78),
            axis_dir=sh_dir,
            radius=0.024,
            mats=mats,
            col_name=leg_col,
            with_core=False,
        )

        # --- ANTI-GRAVITY STEALTH HOVER BOOTS (Levitate +44mm clear off Z=0.0 Floor!) ---
        build_repulsor_emitter(
            f"Mini_Leg_{sname}_Boot_Ankle_Repulsor",
            center=Vector((p_ank.x, 0.005, 0.086)),
            axis_dir=Vector((0.0, 0.0, 1.0)),
            radius=0.024,
            mats=mats,
            col_name=leg_col,
            with_core=False,
        )

        ank_pos = Vector((p_ank.x + xs * 0.040, -0.004, 0.072))
        ank_rot = (0.0, math.pi / 2.0 if xs > 0 else -math.pi / 2.0, 0.0)
        ank_ring = zlib_core.create_lathe_part(
            f"Mini_Leg_{sname}_Ankle_Neon_Ring",
            [(0.015, 0.0), (0.019, 0.0), (0.019, 0.0045), (0.015, 0.0045), (0.015, 0.0)],
            segments=28,
            center=ank_pos,
            rot_euler=ank_rot,
            cap_ends=False,
        )
        zlib_core.apply_hard_surface_stack(ank_ring, mats["edge_neon"], leg_col, bevel_width=0.0004, subsurf_levels=1)

        ank_cap = zlib_core.create_lathe_part(
            f"Mini_Leg_{sname}_Ankle_Titanium_Cap",
            [(0.0, 0.002), (0.015, 0.002), (0.015, 0.0065), (0.009, 0.0095), (0.0, 0.0095)],
            segments=26,
            center=ank_pos,
            rot_euler=ank_rot,
        )
        zlib_core.apply_hard_surface_stack(ank_cap, mats["titanium"], leg_col, bevel_width=0.0005, subsurf_levels=1)

        def pod_loft(name, z0, z1, rx0, rx1, ry0, ry1, y_off, mat):
            def fn(uf, vf):
                th = 2.0 * math.pi * uf
                zz = z0 + (z1 - z0) * vf
                rx = rx0 + (rx1 - rx0) * vf
                ry = ry0 + (ry1 - ry0) * vf
                x_d, y_d = math.sin(th), -math.cos(th)
                exp = 2.0 / 2.60
                # Taper toe slightly sleeker at front (y_d < 0)
                toe_pinch = 0.88 if y_d < 0 else 1.0
                return Vector((
                    p_ank.x + math.copysign(abs(x_d) ** exp, x_d) * rx * toe_pinch,
                    -0.022 + y_off + math.copysign(abs(y_d) ** exp, y_d) * ry,
                    zz,
                ))

            o = zlib_core.create_lofted_shell(name, fn, u_steps=34, v_steps=6, u_closed=True, cap_bottom=True, cap_top=True)
            zlib_core.apply_hard_surface_stack(o, mat, leg_col, bevel_width=0.0011, subsurf_levels=2)
            return o

        pod_loft(f"Mini_Leg_{sname}_Boot_Sole", 0.044, 0.055, 0.044, 0.047, 0.086, 0.088, 0.0, mats["rubber"])
        pod_loft(f"Mini_Leg_{sname}_Boot_Mid", 0.053, 0.066, 0.044, 0.042, 0.083, 0.079, 0.002, mats["titanium"])
        pod_loft(f"Mini_Leg_{sname}_Boot_Neon_Edge", 0.065, 0.069, 0.0435, 0.0438, 0.0805, 0.081, 0.000, mats["edge_neon"])
        pod_loft(f"Mini_Leg_{sname}_Boot_Upper", 0.068, 0.086, 0.042, 0.029, 0.075, 0.044, -0.002, mats["ceramic"])

        for t_tag, ty in [("Front", -0.052), ("Rear", 0.020)]:
            build_repulsor_emitter(
                f"Mini_Leg_{sname}_Boot_Sole_Thruster_{t_tag}",
                center=Vector((p_ank.x, ty, 0.045)),
                axis_dir=Vector((0.0, 0.0, -1.0)),
                radius=0.022,
                mats=mats,
                col_name=leg_col,
                with_core=False,
            )


# ---------------------------------------------------------------------------
# 4. MINI ARMATURE (Floating Limb & Head Pivots!) & NATURAL HII POSE
# ---------------------------------------------------------------------------
def build_mini_armature():
    arm_data = bpy.data.armatures.new("Armature_Zentrio_Mini_Data")
    arm_data.display_type = "STICK"
    arm_obj = bpy.data.objects.new("Armature_Zentrio_Mini", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    zlib_core.link_to_collection(arm_obj, "ZENTRIO_ROBOT")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(name, h, t, parent=None, conn=False):
        b = eb.new(name)
        b.head = Vector(h)
        b.tail = Vector(t)
        if parent:
            b.parent = eb[parent]
            b.use_connect = conn
        return b

    add_b("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14))
    add_b("Pelvis", (0.0, 0.005, 0.312), (0.0, 0.005, 0.378), "Root")
    add_b("Spine", (0.0, 0.005, 0.378), (0.0, 0.005, 0.580), "Pelvis", True)
    add_b("Neck", (0.0, 0.005, 0.580), (0.0, 0.005, 0.634), "Spine", True)
    add_b("Head", (0.0, 0.0, 0.634), (0.0, 0.0, 1.042), "Neck", True)

    for sname, xs in [("Left", 1.0), ("Right", -1.0)]:
        sfx = "L" if xs > 0 else "R"
        p_sh = Vector((xs * 0.218, 0.004, 0.532))
        p_el = Vector((xs * 0.268, 0.012, 0.408))
        p_wr = Vector((xs * 0.302, -0.024, 0.278))
        p_hd = p_wr + (p_wr - p_el).normalized() * 0.075

        add_b(f"Shoulder_{sfx}", (xs * 0.120, 0.004, 0.532), p_sh, "Spine")
        add_b(f"UpperArm_{sfx}", p_sh, p_el, f"Shoulder_{sfx}", True)
        add_b(f"Forearm_{sfx}", p_el, p_wr, f"UpperArm_{sfx}", True)
        add_b(f"Hand_{sfx}", p_wr, p_hd, f"Forearm_{sfx}", True)

        p_hip = Vector((xs * 0.112, 0.005, 0.294))
        p_knee = Vector((xs * 0.114, -0.006, 0.184))
        p_ank = Vector((xs * 0.114, 0.005, 0.094))
        p_toe = Vector((xs * 0.118, -0.095, 0.056))
        add_b(f"Thigh_{sfx}", p_hip, p_knee, "Pelvis")
        add_b(f"Shin_{sfx}", p_knee, p_ank, f"Thigh_{sfx}", True)
        add_b(f"Foot_{sfx}", p_ank, p_toe, f"Shin_{sfx}", True)

    bpy.ops.object.mode_set(mode="OBJECT")

    def resolve(name: str) -> str:
        if name.startswith("Mini_Helmet") or name.startswith("Mini_Face"):
            return "Head"
        if name.startswith("Mini_Neck"):
            return "Neck"
        if name.startswith("Mini_Torso") or name.startswith("Mini_Chest"):
            return "Spine"
        if name.startswith("Mini_Pelvis"):
            return "Pelvis"
        for side, sfx in [("Left", "L"), ("Right", "R")]:
            if name.startswith(f"Mini_Arm_{side}"):
                if "Shoulder" in name or "UpperArm" in name or "Bicep" in name or "Distal_Repulsor" in name:
                    return f"UpperArm_{sfx}"
                return f"Forearm_{sfx}"
            if name.startswith(f"Mini_Hand_{side}"):
                return f"Hand_{sfx}"
            if name.startswith(f"Mini_Leg_{side}"):
                if "Hip" in name or "Thigh" in name or "Knee_Distal" in name:
                    return f"Thigh_{sfx}"
                if "Boot" in name or "Ankle" in name:
                    return f"Foot_{sfx}"
                return f"Shin_{sfx}"
        return "Root"

    bpy.context.view_layer.update()
    for obj in list(bpy.data.objects):
        if obj == arm_obj or obj.type not in ("MESH", "CURVE"):
            continue
        bname = resolve(obj.name)
        saved_mw = obj.matrix_world.copy()
        obj.parent = arm_obj
        obj.parent_type = "BONE"
        obj.parent_bone = bname
        bpy.context.view_layer.update()
        obj.matrix_world = saved_mw

    return arm_obj


def set_wave_pose(arm_obj, enable: bool = True):
    """Apply or reset a natural, open-palm-forward greeting 'Hii!' pose matching bot.png."""
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    if enable:
        arm_obj.pose.bones["Head"].rotation_euler = Euler((math.radians(-4.0), math.radians(-5.0), math.radians(6.0)), "XYZ")

        def point_bone_world(bone_name: str, target_world_dir: Vector, twist_deg: float = 0.0):
            pb = arm_obj.pose.bones[bone_name]
            pb.rotation_mode = "QUATERNION"
            bpy.context.view_layer.update()
            cur_dir = (pb.tail - pb.head).normalized()
            q_delta = cur_dir.rotation_difference(target_world_dir.normalized())
            b_mat = pb.matrix.to_3x3()
            pb.rotation_quaternion = (b_mat.inverted() @ q_delta.to_matrix() @ b_mat).to_quaternion() @ pb.rotation_quaternion
            if abs(twist_deg) > 1e-4:
                pb.rotation_quaternion = pb.rotation_quaternion @ Matrix.Rotation(math.radians(twist_deg), 3, "Y").to_quaternion()
            bpy.context.view_layer.update()

        # Raise Right arm outward & slightly forward clear of BOTH helmet ear-pod AND HUD corner
        point_bone_world("UpperArm_R", Vector((-0.84, -0.22, 0.50)), twist_deg=50.0)
        point_bone_world("Forearm_R", Vector((-0.44, -0.32, 0.84)), twist_deg=22.0)
        point_bone_world("Hand_R", Vector((-0.34, -0.20, 0.92)), twist_deg=14.0)
        point_bone_world("UpperArm_L", Vector((0.36, 0.05, -0.93)))
    bpy.context.view_layer.update()


def setup_mini_studio(samples=96, res=1920):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8

    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.25

    world = bpy.data.worlds.get("Zentrio_Mini_World") or bpy.data.worlds.new("Zentrio_Mini_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = zlib_core.hex_to_linear("#070D1A")
        bg.inputs["Strength"].default_value = 0.72

    floor_mat = bpy.data.materials.new("MAT_Mini_Studio_Floor")
    floor_mat.use_nodes = True
    bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear("#070C18")
    bsdf.inputs["Metallic"].default_value = 0.14
    bsdf.inputs["Roughness"].default_value = 0.34

    floor = zlib_core.create_lathe_part(
        "Env_Mini_Studio_Floor",
        [(0.0, -0.02), (2.4, -0.02), (2.4, -0.0004), (0.0, -0.0004)],
        segments=64,
        center=(0.0, 0.0, 0.0),
    )
    zlib_core.apply_hard_surface_stack(floor, floor_mat, "ENVIRONMENT", bevel_width=0.0, subsurf_levels=0, weighted_normal=False)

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

    aim_mid = (0.0, 0.0, 0.56)
    add_area("Light_Mini_Key", (-1.4, -1.7, 1.65), aim_mid, 175.0, 1.5, "#F6FAFF")
    add_area("Light_Mini_Fill", (1.4, -1.6, 0.95), aim_mid, 75.0, 1.8, "#DCEBFF")
    add_area("Light_Mini_Rim_Left", (-1.3, 1.1, 1.15), aim_mid, 155.0, 1.0, "#E4F1FF")
    add_area("Light_Mini_Rim_Right", (1.3, 1.1, 1.05), aim_mid, 145.0, 1.0, "#C7D8FF")
    add_area("Light_Mini_Top", (0.0, 0.1, 2.15), (0.0, 0.0, 1.00), 95.0, 1.1, "#FFFFFF")

    scene.use_nodes = True
    nt = bpy.data.node_groups.new("Zentrio_Mini_Compositor", "CompositorNodeTree")
    nt.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = nt
    rl = nt.nodes.new("CompositorNodeRLayers")
    gl = nt.nodes.new("CompositorNodeGlare")
    gl.inputs["Type"].default_value = "Fog Glow"
    gl.inputs["Quality"].default_value = "High"
    gl.inputs["Threshold"].default_value = 1.35
    gl.inputs["Size"].default_value = 6
    gl.inputs["Strength"].default_value = 0.18
    out = nt.nodes.new("NodeGroupOutput")
    nt.links.new(rl.outputs["Image"], gl.inputs["Image"])
    nt.links.new(gl.outputs["Image"], out.inputs["Image"])

    cam_data = bpy.data.cameras.new("Camera_Mini_Hero")
    cam_data.lens = 55.0
    cam_obj = bpy.data.objects.new("Camera_Mini_Hero", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    zlib_core.link_to_collection(cam_obj, "CAMERA")
    cam_obj.location = Vector((-1.15, -1.35, 0.72))
    cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.56)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj
    return cam_obj


def main():
    zlib_core.reset_scene()
    ensure_mini_collections()
    mats = build_mini_materials()
    build_mini_head_and_neck(mats)
    build_mini_torso_and_pelvis(mats)
    build_mini_limbs(mats)
    arm_obj = build_mini_armature()
    cam = setup_mini_studio(samples=36, res=768)

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)
    master_path = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Mini_HighPoly.blend")
    bpy.ops.wm.save_as_mainfile(filepath=master_path)
    print(f"Saved Ultimate Mini Master: {master_path}")

    if os.environ.get("ZENTRIO_SKIP_PREVIEWS") != "1":
        zlib_core.render_camera_view(cam, (0.0, -1.80, 0.60), (0.0, 0.0, 0.56), os.path.join(zlib_core.RENDERS_DIR, "mini_preview_front.png"), lens=55.0)
        zlib_core.render_camera_view(cam, (1.80, 0.0, 0.60), (0.0, 0.0, 0.56), os.path.join(zlib_core.RENDERS_DIR, "mini_preview_side.png"), lens=55.0)
        set_wave_pose(arm_obj, True)
        zlib_core.render_camera_view(cam, (-1.15, -1.42, 0.70), (0.0, 0.0, 0.56), os.path.join(zlib_core.RENDERS_DIR, "mini_preview_wave.png"), lens=55.0)
        set_wave_pose(arm_obj, False)
        print("Ultimate Mini preview renders complete.")


if __name__ == "__main__":
    main()
