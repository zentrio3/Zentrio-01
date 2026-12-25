"""
Stage 01 (Custom 3-Solid-Block Logo): Build Zentrio_Logo_Master.blend
Exact faceted 3D reconstruction of references/logo.png (3 solid blocks in satin white
with glowing neon-white ridge creases) preserving exact proportions, gaps, and facet slopes.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core


# Image coordinate conversion: logo.png is 776x776
# Logo blocks span X: 26..759 (center ~392.5, width 733), Y: 169..702 (center ~435.5, height 533)
IMG_CX = 392.5
IMG_CY = 435.5
IMG_SCALE = 1.0 / 733.0  # Normalizes logo width to exactly 1.000 m


def px_to_3d(px: float, py: float, z: float = 0.0) -> Vector:
    """Convert logo.png pixel (px, py) to Blender local X-Y plane (Z forward/up)."""
    x = (px - IMG_CX) * IMG_SCALE
    y = (IMG_CY - py) * IMG_SCALE
    return Vector((x, y, z))


def lerp_pxz(a, b, t: float, dz: float = 0.0):
    """Linearly interpolate (px, py, z) between two mesh vertices with optional Z bias."""
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t + dz,
    )


def create_dual_faceted_solid_block(
    name: str,
    perim_px,
    ridge_px_z,
    top_faces,
    mat,
    col_name: str,
    bevel_w: float = 0.0,
    dual_sided: bool = True,
):
    """
    Build a watertight closed manifold faceted 3D solid block:
      - Front (+Z) & Back (-Z) sculpted ridge architecture meet directly along the
        exact single razor-sharp perimeter seam (z = 0.0), eliminating any broad
        vertical border wall.
      - Zero rounding (bevel_w = 0.0 by default) for knife-sharp edges and planar shade.
    """
    n_perim = len(perim_px)
    bm = bmesh.new()

    perim_verts = [bm.verts.new(px_to_3d(px, py, 0.0)) for (px, py) in perim_px]
    f_ridge_verts = [bm.verts.new(px_to_3d(px, py, rz)) for (px, py, rz) in ridge_px_z]
    front_pxz = [(px, py, 0.0) for (px, py) in perim_px] + [(px, py, rz) for (px, py, rz) in ridge_px_z]
    f_lookup = perim_verts + f_ridge_verts

    # Front sculpted facets
    for face_ids in top_faces:
        bm.faces.new([f_lookup[i] for i in face_ids])

    if dual_sided:
        b_ridge_verts = [bm.verts.new(px_to_3d(px, py, -rz * 0.92)) for (px, py, rz) in ridge_px_z]
        back_pxz = [(px, py, 0.0) for (px, py) in perim_px] + [(px, py, -rz * 0.92) for (px, py, rz) in ridge_px_z]
        b_lookup = perim_verts + b_ridge_verts
        # Mirror faces directly back onto the shared z=0 razor perimeter loop (zero flat border belt!)
        for face_ids in top_faces:
            bm.faces.new([b_lookup[i] for i in reversed(face_ids)])
    else:
        back_pxz = [(px, py, 0.0) for (px, py) in perim_px]
        bm.faces.new(list(reversed(perim_verts)))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    zlib_core.link_to_collection(obj, col_name)
    zlib_core.assign_material(obj, mat)
    zlib_core.set_smooth(obj, False)
    if bevel_w > 0.0:
        mod = zlib_core.add_bevel(obj, width=bevel_w, segments=1, angle_deg=16.0)
        mod.use_clamp_overlap = True
        mod.harden_normals = False
    return obj, front_pxz, back_pxz


def create_crease_inlay(name: str, ridge_pts_px_z, widths, mat, col_name: str, z_sign: float = 1.0):
    """
    Build a tapered 3D diamond-profile glowing ridge inlay tucked cleanly into the
    bright crease line of a faceted block (+Z front or -Z back).
    """
    bm = bmesh.new()
    rings = []
    n_pts = len(ridge_pts_px_z)
    pts3 = [px_to_3d(px, py, z) for (px, py, z) in ridge_pts_px_z]

    for i, p in enumerate(pts3):
        if i == 0:
            tangent = (pts3[1] - pts3[0]).normalized()
        elif i == n_pts - 1:
            tangent = (pts3[-1] - pts3[-2]).normalized()
        else:
            tangent = (pts3[i + 1] - pts3[i - 1]).normalized()

        up = Vector((0.0, 0.0, z_sign))
        side = tangent.cross(up).normalized()
        if side.length < 1e-4:
            side = Vector((1.0, 0.0, 0.0))
        w = widths[i]
        ring = [
            bm.verts.new(p + side * w),
            bm.verts.new(p + up * (w * 0.85)),
            bm.verts.new(p - side * w),
            bm.verts.new(p - up * (w * 0.55)),
        ]
        rings.append(ring)

    for i in range(n_pts - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])

    # Cap ends cleanly
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    zlib_core.link_to_collection(obj, col_name)
    zlib_core.assign_material(obj, mat)
    zlib_core.set_smooth(obj, True)
    return obj


def build_logo_materials():
    """Create crisp Satin/Brushed Pearl White + Neon White Glow materials for the 3-block logo."""
    mats = {}

    # Satin Brushed Pearl White Solid Block (shows crisp facet shading & brushed grain)
    m_white = bpy.data.materials.new("MAT_Logo_Solid_White")
    m_white.use_nodes = True
    nt = m_white.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear("#EDF2FA")
    bsdf.inputs["Metallic"].default_value = 0.22
    bsdf.inputs["Roughness"].default_value = 0.28
    bsdf.inputs["Specular IOR Level"].default_value = 0.55
    bsdf.inputs["Anisotropic"].default_value = 0.35
    zlib_core._add_micro_roughness(nt, bsdf, base_roughness=0.28, variation=0.04, scale=180.0)
    mats["white_block"] = m_white

    # Glowing Neon White Ridge Crease (#FFFFFF)
    m_glow = bpy.data.materials.new("MAT_Logo_Neon_White_Crease")
    m_glow.use_nodes = True
    bsdf_g = m_glow.node_tree.nodes.get("Principled BSDF")
    nw = zlib_core.hex_to_linear("#F6FAFF")
    bsdf_g.inputs["Base Color"].default_value = nw
    bsdf_g.inputs["Roughness"].default_value = 0.14
    bsdf_g.inputs["Emission Color"].default_value = nw
    bsdf_g.inputs["Emission Strength"].default_value = 6.0
    mats["crease_glow"] = m_glow

    return mats


def build_logo_geometry(mats, col_name: str = "CHEST_LOGO", dual_sided: bool = True):
    """
    Construct the exact 3 solid faceted blocks + front (and optional back) ridge
    crease inlays from references/logo.png with razor-sharp zero-border knife edges.
    Returns list of created objects.
    """
    objs = []
    bevel_w = 0.0

    # -----------------------------------------------------------------------
    # BLOCK 1: Top Hook & Central Diagonal Stem (exact scanline perimeter & gap)
    # -----------------------------------------------------------------------
    b1_perim = [
        (136.0, 321.0),  # 0: Far-left needle tip
        (330.0, 170.0),  # 1: Top-left shoulder corner
        (626.0, 170.0),  # 2: Top-right sharp tip
        (440.0, 456.0),  # 3: Stem lower-right brushed facet corner
        (425.0, 480.0),  # 4: Stem bottom-right corner
        (344.0, 479.0),  # 5: Stem bottom-left corner
        (434.0, 309.0),  # 6: Inner underside elbow (17+ px clear gap from B2)
        (285.0, 312.0),  # 7: Underside slight upward taper corner
    ]
    b1_ridge = [
        (352.0, 258.0, 0.095),  # 8: Left-arm ridge apex
        (473.0, 256.0, 0.108),  # 9: Main upper-right ridge peak
        (392.0, 434.0, 0.086),  # 10: Lower stem spine peak
    ]
    b1_faces = [
        (0, 1, 8),
        (1, 2, 9, 8),
        (2, 3, 10, 9),
        (3, 4, 10),
        (4, 5, 10),
        (5, 6, 10),
        (6, 9, 10),
        (6, 7, 8, 9),
        (7, 0, 8),
    ]
    o1, f1, bk1 = create_dual_faceted_solid_block(
        "Logo_Block_01_TopHook", b1_perim, b1_ridge, b1_faces, mats["white_block"], col_name, bevel_w=bevel_w, dual_sided=dual_sided
    )
    objs.append(o1)

    b1_crease_f = [
        lerp_pxz(f1[0], f1[8], 0.54, dz=0.0005),
        lerp_pxz(f1[8], f1[8], 0.0, dz=0.0008),
        lerp_pxz(f1[9], f1[9], 0.0, dz=0.0008),
        lerp_pxz(f1[9], f1[2], 0.30, dz=0.0005),
    ]
    objs.append(create_crease_inlay("Logo_Crease_01_TopHook", b1_crease_f, [0.0006, 0.0040, 0.0040, 0.0006], mats["crease_glow"], col_name, z_sign=1.0))
    if dual_sided:
        b1_crease_b = [
            lerp_pxz(bk1[0], bk1[8], 0.54, dz=-0.0005),
            lerp_pxz(bk1[8], bk1[8], 0.0, dz=-0.0008),
            lerp_pxz(bk1[9], bk1[9], 0.0, dz=-0.0008),
            lerp_pxz(bk1[9], bk1[2], 0.30, dz=-0.0005),
        ]
        objs.append(create_crease_inlay("Logo_Crease_01_TopHook_Back", b1_crease_b, [0.0006, 0.0040, 0.0040, 0.0006], mats["crease_glow"], col_name, z_sign=-1.0))

    # -----------------------------------------------------------------------
    # BLOCK 2: Lower-Left Angled Blade (5 crisp corners + 3 ridge peaks)
    # -----------------------------------------------------------------------
    b2_perim = [
        (26.0, 700.0),   # 0: Far bottom-left needle tip
        (196.0, 430.0),  # 1: Left outer shoulder corner
        (290.0, 346.0),  # 2: Top-left corner
        (395.0, 346.0),  # 3: Top-right inner tip (17+ px clear gap to Block 1)
        (216.0, 610.0),  # 4: Bottom-right elbow corner
    ]
    b2_ridge = [
        (339.0, 401.0, 0.088),  # 5: Upper ridge peak
        (229.0, 502.0, 0.102),  # 6: Central blade ridge peak
        (119.0, 606.0, 0.062),  # 7: Lower tapering ridge
    ]
    b2_faces = [
        (0, 1, 7),
        (1, 2, 5, 6, 7),
        (2, 3, 5),
        (3, 4, 6, 5),
        (4, 0, 7, 6),
    ]
    o2, f2, bk2 = create_dual_faceted_solid_block(
        "Logo_Block_02_LeftBlade", b2_perim, b2_ridge, b2_faces, mats["white_block"], col_name, bevel_w=bevel_w, dual_sided=dual_sided
    )
    objs.append(o2)

    b2_crease_f = [
        lerp_pxz(f2[0], f2[7], 0.70, dz=0.0004),
        lerp_pxz(f2[7], f2[7], 0.0, dz=0.0007),
        lerp_pxz(f2[6], f2[6], 0.0, dz=0.0008),
        lerp_pxz(f2[5], f2[5], 0.0, dz=0.0007),
        lerp_pxz(f2[5], f2[3], 0.44, dz=0.0004),
    ]
    objs.append(create_crease_inlay("Logo_Crease_02_LeftBlade", b2_crease_f, [0.0006, 0.0030, 0.0042, 0.0034, 0.0006], mats["crease_glow"], col_name, z_sign=1.0))
    if dual_sided:
        b2_crease_b = [
            lerp_pxz(bk2[0], bk2[7], 0.70, dz=-0.0004),
            lerp_pxz(bk2[7], bk2[7], 0.0, dz=-0.0007),
            lerp_pxz(bk2[6], bk2[6], 0.0, dz=-0.0008),
            lerp_pxz(bk2[5], bk2[5], 0.0, dz=-0.0007),
            lerp_pxz(bk2[5], bk2[3], 0.44, dz=-0.0004),
        ]
        objs.append(create_crease_inlay("Logo_Crease_02_LeftBlade_Back", b2_crease_b, [0.0006, 0.0030, 0.0042, 0.0034, 0.0006], mats["crease_glow"], col_name, z_sign=-1.0))

    # -----------------------------------------------------------------------
    # BLOCK 3: Lower-Right Faceted L-Wing (with full swept right wing!)
    # -----------------------------------------------------------------------
    b3_perim = [
        (536.0, 336.0),  # 0: Top vertical spike
        (726.0, 526.0),  # 1: Swept outer right wing knee
        (758.0, 698.0),  # 2: Far bottom-right needle tip
        (604.0, 642.0),  # 3: Bottom horizontal-right knee
        (396.0, 633.0),  # 4: Bottom-left corner
        (302.0, 511.0),  # 5: Horizontal left tip
        (528.0, 505.0),  # 6: Inner L-junction corner
    ]
    b3_ridge = [
        (586.0, 444.0, 0.078),  # 7: Upper vertical ridge
        (629.0, 529.0, 0.108),  # 8: Main L-corner apex
        (445.0, 526.0, 0.072),  # 9: Left horizontal wing ridge
        (692.0, 614.0, 0.056),  # 10: Right tail taper ridge
    ]
    b3_faces = [
        (0, 1, 7),
        (1, 8, 7),
        (1, 2, 10, 8),
        (2, 3, 10),
        (3, 8, 10),
        (3, 4, 9, 8),
        (4, 5, 9),
        (5, 6, 9),
        (6, 8, 9),
        (6, 7, 8),
        (6, 0, 7),
    ]
    o3, f3, bk3 = create_dual_faceted_solid_block(
        "Logo_Block_03_RightWing", b3_perim, b3_ridge, b3_faces, mats["white_block"], col_name, bevel_w=bevel_w, dual_sided=dual_sided
    )
    objs.append(o3)

    b3_vf = [
        lerp_pxz(f3[0], f3[7], 0.54, dz=0.0004),
        lerp_pxz(f3[7], f3[7], 0.0, dz=0.0007),
        lerp_pxz(f3[8], f3[8], 0.0, dz=0.0008),
    ]
    b3_hf = [
        lerp_pxz(f3[5], f3[9], 0.72, dz=0.0004),
        lerp_pxz(f3[9], f3[9], 0.0, dz=0.0007),
        lerp_pxz(f3[8], f3[8], 0.0, dz=0.0008),
    ]
    objs.append(create_crease_inlay("Logo_Crease_03_RightWing_V", b3_vf, [0.0006, 0.0032, 0.0042], mats["crease_glow"], col_name, z_sign=1.0))
    objs.append(create_crease_inlay("Logo_Crease_03_RightWing_H", b3_hf, [0.0006, 0.0032, 0.0042], mats["crease_glow"], col_name, z_sign=1.0))
    if dual_sided:
        b3_vb = [
            lerp_pxz(bk3[0], bk3[7], 0.54, dz=-0.0004),
            lerp_pxz(bk3[7], bk3[7], 0.0, dz=-0.0007),
            lerp_pxz(bk3[8], bk3[8], 0.0, dz=-0.0008),
        ]
        b3_hb = [
            lerp_pxz(bk3[5], bk3[9], 0.72, dz=-0.0004),
            lerp_pxz(bk3[9], bk3[9], 0.0, dz=-0.0007),
            lerp_pxz(bk3[8], bk3[8], 0.0, dz=-0.0008),
        ]
        objs.append(create_crease_inlay("Logo_Crease_03_RightWing_V_Back", b3_vb, [0.0006, 0.0032, 0.0042], mats["crease_glow"], col_name, z_sign=-1.0))
        objs.append(create_crease_inlay("Logo_Crease_03_RightWing_H_Back", b3_hb, [0.0006, 0.0032, 0.0042], mats["crease_glow"], col_name, z_sign=-1.0))

    return objs


def setup_logo_studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.resolution_x = 776
    scene.render.resolution_y = 776
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.15

    # Dark Obsidian studio backdrop so White 3-block logo + Neon White creases pop cleanly
    world = bpy.data.worlds.new("Zentrio_Logo_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = zlib_core.hex_to_linear("#080D18")
    bg.inputs["Strength"].default_value = 0.65

    # Subtle matte dark base plate behind logo (Z = -0.001)
    plate_mat = bpy.data.materials.new("MAT_Logo_Backdrop_Plate")
    plate_mat.use_nodes = True
    bsdf = plate_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = zlib_core.hex_to_linear("#0B111E")
    bsdf.inputs["Metallic"].default_value = 0.15
    bsdf.inputs["Roughness"].default_value = 0.48

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=2.5)
    for v in bm.verts:
        v.co.z = -0.145
    mesh = bpy.data.meshes.new("Env_Logo_BasePlate")
    bm.to_mesh(mesh)
    bm.free()
    plate = bpy.data.objects.new("Env_Logo_BasePlate", mesh)
    bpy.context.scene.collection.objects.link(plate)
    zlib_core.link_to_collection(plate, "ENVIRONMENT")
    zlib_core.assign_material(plate, plate_mat)

    def add_area(name, loc, aim, energy, size, col_hex):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = zlib_core.hex_to_linear(col_hex)[:3]
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        zlib_core.link_to_collection(lo, "LIGHTING")
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    add_area("Light_Logo_Key", (-0.8, 0.9, 1.4), (0, 0, 0.05), 85.0, 1.1, "#FFFFFF")
    add_area("Light_Logo_Fill", (1.0, -0.6, 1.2), (0, 0, 0.05), 35.0, 1.4, "#D6E6FF")
    add_area("Light_Logo_Rim", (0.2, 1.2, 0.55), (0, 0, 0.05), 55.0, 0.8, "#E8F4FF")

    cam_data = bpy.data.cameras.new("Camera_Logo")
    cam_data.lens = 55.0
    cam_obj = bpy.data.objects.new("Camera_Logo", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    zlib_core.link_to_collection(cam_obj, "CAMERA")
    scene.camera = cam_obj
    return cam_obj


def main():
    zlib_core.reset_scene()
    zlib_core.ensure_collections()
    mats = build_logo_materials()
    build_logo_geometry(mats, col_name="CHEST_LOGO")
    cam = setup_logo_studio()

    os.makedirs(zlib_core.BLENDER_DIR, exist_ok=True)
    os.makedirs(zlib_core.RENDERS_DIR, exist_ok=True)
    blend_path = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Logo_Master.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved Logo Master: {blend_path}")

    # Render Front (exact 776x776 pixel center match to logo.png), Three-Quarter, Side, and Top-Angle perspectives
    ref_img_center = px_to_3d(388.0, 388.0, 0.0)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 776.0 * IMG_SCALE  # Exact 776x776 px frame match!
    zlib_core.render_camera_view(
        cam,
        (ref_img_center.x, ref_img_center.y, 1.5),
        (ref_img_center.x, ref_img_center.y, 0.0),
        os.path.join(zlib_core.RENDERS_DIR, "logo_master_front_ortho.png"),
    )

    cam.data.type = "PERSP"
    cam.data.lens = 50.0
    zlib_core.render_camera_view(cam, (-0.55, -0.85, 0.95), (0.0, 0.0, 0.0), os.path.join(zlib_core.RENDERS_DIR, "logo_master_threequarter.png"), lens=50.0)
    zlib_core.render_camera_view(cam, (0.95, -0.18, 0.25), (0.0, 0.0, 0.0), os.path.join(zlib_core.RENDERS_DIR, "logo_master_side.png"), lens=50.0)
    zlib_core.render_camera_view(cam, (0.35, 0.75, 0.90), (0.0, 0.0, 0.0), os.path.join(zlib_core.RENDERS_DIR, "logo_master_top_rear.png"), lens=50.0)

    # Verify Backside (-Z) 3D faceted sculpture & creases explicitly
    plate = bpy.data.objects.get("Env_Logo_BasePlate")
    if plate:
        plate.hide_render = True
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 776.0 * IMG_SCALE
    zlib_core.render_camera_view(cam, (ref_img_center.x, ref_img_center.y, -1.5), (ref_img_center.x, ref_img_center.y, 0.0), os.path.join(zlib_core.RENDERS_DIR, "logo_master_back_ortho.png"))
    if plate:
        plate.hide_render = False
    print("Logo Master multi-perspective renders complete.")


if __name__ == "__main__":
    main()
