"""
Zentrio Robot — Shared Blender 5.3 Core Library
Provides project collections, exact PBR materials, procedural quad-loft builders,
hard-surface modifier stacks, rigging helpers, and geometry verification utilities.
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# ---------------------------------------------------------------------------
# Project Paths
# ---------------------------------------------------------------------------
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLENDER_DIR = os.path.join(ROOT_DIR, "blender")
SCRIPTS_DIR = os.path.join(ROOT_DIR, "scripts")
RENDERS_DIR = os.path.join(ROOT_DIR, "renders")
EXPORTS_DIR = os.path.join(ROOT_DIR, "exports")
DOCS_DIR = os.path.join(ROOT_DIR, "documentation")
REFS_DIR = os.path.join(ROOT_DIR, "references")


# ---------------------------------------------------------------------------
# Color Utilities
# ---------------------------------------------------------------------------
def hex_to_linear(hex_str: str, alpha: float = 1.0):
    """Convert #RRGGBB hex color (sRGB) to linear RGBA tuple for Blender shaders."""
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def srgb_to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), alpha)


# ---------------------------------------------------------------------------
# Scene & Collection Management
# ---------------------------------------------------------------------------
COLLECTION_TREE = {
    "ZENTRIO_ROBOT": [
        "REFERENCE",
        "HEAD",
        "FACE",
        "NECK",
        "TORSO",
        "CHEST_LOGO",
        "LEFT_ARM",
        "RIGHT_ARM",
        "LEFT_HAND",
        "RIGHT_HAND",
        "PELVIS",
        "LEFT_LEG",
        "RIGHT_LEG",
    ],
    "MATERIALS": [],
    "LIGHTING": [],
    "CAMERA": [],
    "ENVIRONMENT": [],
}


def reset_scene():
    """Clear the default scene cleanly and set metric units (1.0 = 1 metre)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"
    return scene


def ensure_collections():
    """Create and return the full named Zentrio collection hierarchy."""
    scene = bpy.context.scene
    root_col = scene.collection
    cols = {}

    def get_or_create(name, parent):
        if name in bpy.data.collections:
            col = bpy.data.collections[name]
        else:
            col = bpy.data.collections.new(name)
            parent.children.link(col)
        cols[name] = col
        return col

    for parent_name, children in COLLECTION_TREE.items():
        pcol = get_or_create(parent_name, root_col)
        for child_name in children:
            get_or_create(child_name, pcol)

    return cols


def link_to_collection(obj, col_name: str):
    """Link an object exclusively to the named collection."""
    cols = ensure_collections()
    target = cols.get(col_name) or bpy.data.collections.get(col_name)
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    target.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# PBR Material Library
# ---------------------------------------------------------------------------
def _set_input(node, name: str, value):
    if name in node.inputs:
        node.inputs[name].default_value = value


def _add_micro_roughness(nt, bsdf, base_roughness: float, variation: float = 0.03, scale: float = 85.0):
    """Add subtle procedural micro-surface variation so materials don't look flat CG."""
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-600, -180)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-400, -180)
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.55

    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.location = (-180, -180)
    ramp.inputs["From Min"].default_value = 0.25
    ramp.inputs["From Max"].default_value = 0.75
    ramp.inputs["To Min"].default_value = max(0.02, base_roughness - variation)
    ramp.inputs["To Max"].default_value = min(0.95, base_roughness + variation)

    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])


def build_material_library():
    """Create the complete Zentrio PBR material library and return dict by name."""
    mats = {}

    def make_mat(name: str):
        if name in bpy.data.materials:
            bpy.data.materials.remove(bpy.data.materials[name], do_unlink=True)
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        return m, nt, bsdf

    # 1. Pearl Ceramic White (#E8F0FA, Metallic 0.24, Roughness 0.21, subtle Coat)
    m, nt, bsdf = make_mat("MAT_Zentrio_Pearl_Ceramic")
    _set_input(bsdf, "Base Color", hex_to_linear("#E8F0FA"))
    _set_input(bsdf, "Metallic", 0.24)
    _set_input(bsdf, "Roughness", 0.21)
    _set_input(bsdf, "Specular IOR Level", 0.55)
    _set_input(bsdf, "Coat Weight", 0.22)
    _set_input(bsdf, "Coat Roughness", 0.12)
    _add_micro_roughness(nt, bsdf, base_roughness=0.21, variation=0.025, scale=120.0)
    mats["ceramic"] = m

    # 2. Secondary Satin Ceramic Trim (slightly warmer/matte contrast for panel variety)
    m, nt, bsdf = make_mat("MAT_Zentrio_Ceramic_Trim")
    _set_input(bsdf, "Base Color", hex_to_linear("#D6E1EE"))
    _set_input(bsdf, "Metallic", 0.28)
    _set_input(bsdf, "Roughness", 0.27)
    _add_micro_roughness(nt, bsdf, base_roughness=0.27, variation=0.025, scale=110.0)
    mats["ceramic_trim"] = m

    # 3. Graphite Mechanical Material (#101B2A, Metallic 0.76, Roughness 0.31)
    m, nt, bsdf = make_mat("MAT_Zentrio_Graphite_Mechanical")
    _set_input(bsdf, "Base Color", hex_to_linear("#101B2A"))
    _set_input(bsdf, "Metallic", 0.76)
    _set_input(bsdf, "Roughness", 0.31)
    _add_micro_roughness(nt, bsdf, base_roughness=0.31, variation=0.04, scale=95.0)
    mats["graphite"] = m

    # 4. Rubber Gasket / Joint Seal (Matte dark elastomer — prevents whole robot looking glossy)
    m, nt, bsdf = make_mat("MAT_Zentrio_Rubber_Joint")
    _set_input(bsdf, "Base Color", hex_to_linear("#0B1018"))
    _set_input(bsdf, "Metallic", 0.02)
    _set_input(bsdf, "Roughness", 0.68)
    _set_input(bsdf, "Specular IOR Level", 0.30)
    _add_micro_roughness(nt, bsdf, base_roughness=0.68, variation=0.05, scale=160.0)
    mats["rubber"] = m

    # 5. Black Glass Visor (#020711 — deep obsidian dielectric glass with crisp clearcoat)
    m, nt, bsdf = make_mat("MAT_Zentrio_Black_Glass")
    _set_input(bsdf, "Base Color", hex_to_linear("#010307"))
    _set_input(bsdf, "Metallic", 0.04)
    _set_input(bsdf, "Roughness", 0.06)
    _set_input(bsdf, "IOR", 1.52)
    _set_input(bsdf, "Specular IOR Level", 0.28)
    _set_input(bsdf, "Coat Weight", 0.55)
    _set_input(bsdf, "Coat Roughness", 0.03)
    mats["black_glass"] = m

    # 6. Protective Clear Glass Cover (pure AR glass — zero milky tint)
    m, nt, bsdf = make_mat("MAT_Zentrio_Clear_Glass")
    _set_input(bsdf, "Base Color", (1.0, 1.0, 1.0, 1.0))
    _set_input(bsdf, "Metallic", 0.0)
    _set_input(bsdf, "Roughness", 0.025)
    _set_input(bsdf, "IOR", 1.46)
    _set_input(bsdf, "Transmission Weight", 0.98)
    _set_input(bsdf, "Specular IOR Level", 0.35)
    _set_input(bsdf, "Alpha", 1.0)
    mats["clear_glass"] = m

    # 7. Brushed Aluminium (#A8B8C8, Metallic 0.85, Roughness 0.22)
    m, nt, bsdf = make_mat("MAT_Zentrio_Aluminium")
    _set_input(bsdf, "Base Color", hex_to_linear("#A8B8C8"))
    _set_input(bsdf, "Metallic", 0.85)
    _set_input(bsdf, "Roughness", 0.22)
    _set_input(bsdf, "Anisotropic", 0.35)
    _add_micro_roughness(nt, bsdf, base_roughness=0.22, variation=0.03, scale=140.0)
    mats["aluminium"] = m

    # 8. Zentrio Cyan Emissive (#00DCEB — calibrated for AgX saturation)
    m, nt, bsdf = make_mat("MAT_Zentrio_Cyan_Glow")
    cyan = hex_to_linear("#00DCEB")
    _set_input(bsdf, "Base Color", cyan)
    _set_input(bsdf, "Metallic", 0.05)
    _set_input(bsdf, "Roughness", 0.14)
    _set_input(bsdf, "Emission Color", cyan)
    _set_input(bsdf, "Emission Strength", 3.6)
    mats["cyan"] = m

    # 9. Zentrio Cyan Soft Accent (softer glow for ear/bay rings)
    m, nt, bsdf = make_mat("MAT_Zentrio_Cyan_Accent")
    _set_input(bsdf, "Base Color", cyan)
    _set_input(bsdf, "Roughness", 0.18)
    _set_input(bsdf, "Emission Color", cyan)
    _set_input(bsdf, "Emission Strength", 2.0)
    mats["cyan_soft"] = m

    # 10. Zentrio Purple Emissive (#A13DFF)
    m, nt, bsdf = make_mat("MAT_Zentrio_Purple_Glow")
    purple = hex_to_linear("#A13DFF")
    _set_input(bsdf, "Base Color", purple)
    _set_input(bsdf, "Metallic", 0.1)
    _set_input(bsdf, "Roughness", 0.15)
    _set_input(bsdf, "Emission Color", purple)
    _set_input(bsdf, "Emission Strength", 4.5)
    mats["purple"] = m

    return mats


def assign_material(obj, mat):
    """Assign material cleanly to slot 0 of mesh or curve object."""
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


# ---------------------------------------------------------------------------
# Smooth Shading & Modifier Stack Helpers
# ---------------------------------------------------------------------------
def set_smooth(obj, smooth: bool = True):
    """Set polygon smooth shading (Blender 4.1+/5.x safe)."""
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()


def add_solidify(obj, thickness: float = 0.005, offset: float = -1.0, use_rim: bool = True):
    mod = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    mod.thickness = thickness
    mod.offset = offset
    mod.use_rim = use_rim
    mod.use_even_offset = False
    return mod


def add_bevel(obj, width: float = 0.002, segments: int = 2, angle_deg: float = 35.0):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.miter_outer = "MITER_ARC"
    mod.harden_normals = False
    mod.use_clamp_overlap = True
    return mod


def add_subsurf(obj, levels: int = 2, render_levels: int = 2):
    mod = obj.modifiers.new(name="Subdivision", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = render_levels
    mod.uv_smooth = "PRESERVE_CORNERS"
    return mod


def add_weighted_normal(obj):
    mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.weight = 50
    return mod


def apply_hard_surface_stack(
    obj,
    mat,
    col_name: str,
    solidify_thickness: float = 0.0,
    bevel_width: float = 0.002,
    bevel_segments: int = 2,
    subsurf_levels: int = 2,
    weighted_normal: bool = True,
):
    """Standard high-poly modifier stack keeping geometry non-destructive and editable."""
    link_to_collection(obj, col_name)
    assign_material(obj, mat)
    set_smooth(obj, True)
    if solidify_thickness > 0.0:
        add_solidify(obj, thickness=solidify_thickness, offset=-1.0)
    if bevel_width > 0.0:
        add_bevel(obj, width=bevel_width, segments=bevel_segments)
    if subsurf_levels > 0:
        add_subsurf(obj, levels=subsurf_levels, render_levels=subsurf_levels)
    if weighted_normal:
        add_weighted_normal(obj)
    return obj


# ---------------------------------------------------------------------------
# Parametric Quad-Grid Mesh Builders (Zero-Primitive High-Poly Geometry)
# ---------------------------------------------------------------------------
def superellipse_point(theta: float, rx: float, ry: float, power: float = 2.4):
    """Evaluate a smooth squircle/superellipse point at angle theta."""
    c = math.cos(theta)
    s = math.sin(theta)
    exp = 2.0 / power
    x = math.copysign(abs(c) ** exp, c) * rx
    y = math.copysign(abs(s) ** exp, s) * ry
    return x, y


def create_lofted_shell(
    name: str,
    rings_fn,
    u_steps: int,
    v_steps: int,
    u_closed: bool = True,
    v_closed: bool = False,
    cap_bottom: bool = False,
    cap_top: bool = False,
    u_range=(0.0, 1.0),
    v_range=(0.0, 1.0),
):
    """
    Create a clean quad-topology mesh from a parametric surface function:
      rings_fn(u_frac, v_frac) -> Vector(x, y, z)
    u wraps around the circumference (or width), v moves from bottom to top.
    """
    bm = bmesh.new()
    grid = []
    u0, u1 = u_range
    v0, v1 = v_range

    u_count = u_steps if u_closed else u_steps + 1
    v_count = v_steps if v_closed else v_steps + 1

    for iv in range(v_count):
        vf = v0 + (v1 - v0) * (iv / v_steps)
        row = []
        for iu in range(u_count):
            uf = u0 + (u1 - u0) * (iu / u_steps)
            pt = rings_fn(uf, vf)
            row.append(bm.verts.new(pt))
        grid.append(row)

    bm.verts.ensure_lookup_table()

    for iv in range(v_steps):
        iv_next = (iv + 1) % v_count if v_closed else iv + 1
        for iu in range(u_steps):
            iu_next = (iu + 1) % u_count if u_closed else iu + 1
            v_a = grid[iv][iu]
            v_b = grid[iv][iu_next]
            v_c = grid[iv_next][iu_next]
            v_d = grid[iv_next][iu]
            # Avoid degenerate zero-area faces at poles if vertices coincide
            pts = [v_a, v_b, v_c, v_d]
            if len({v for v in pts}) >= 3:
                try:
                    bm.faces.new(pts)
                except ValueError:
                    pass

    if cap_bottom and u_closed and not v_closed:
        center_pos = sum((v.co for v in grid[0]), Vector((0, 0, 0))) / len(grid[0])
        c_vert = bm.verts.new(center_pos)
        for iu in range(u_steps):
            iu_next = (iu + 1) % u_count
            try:
                bm.faces.new([c_vert, grid[0][iu_next], grid[0][iu]])
            except ValueError:
                pass

    if cap_top and u_closed and not v_closed:
        center_pos = sum((v.co for v in grid[-1]), Vector((0, 0, 0))) / len(grid[-1])
        c_vert = bm.verts.new(center_pos)
        for iu in range(u_steps):
            iu_next = (iu + 1) % u_count
            try:
                bm.faces.new([c_vert, grid[-1][iu], grid[-1][iu_next]])
            except ValueError:
                pass

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def create_lathe_part(
    name: str,
    profile_rz,
    segments: int = 36,
    axis: str = "Z",
    center=(0.0, 0.0, 0.0),
    rot_euler=(0.0, 0.0, 0.0),
    cap_ends: bool = True,
):
    """
    Revolve a 2D (radius, z_local) profile around an axis to form a precision-machined
    mechanical joint, bearing ring, collar, or piston housing.
    """
    bm = bmesh.new()
    rings = []
    for r, z_loc in profile_rz:
        if r <= 1e-6:
            # Pole vertex
            v = bm.verts.new(Vector((0.0, 0.0, z_loc)))
            rings.append([v])
        else:
            ring = []
            for i in range(segments):
                ang = 2.0 * math.pi * i / segments
                ring.append(bm.verts.new(Vector((r * math.cos(ang), r * math.sin(ang), z_loc))))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        r0 = rings[idx]
        r1 = rings[idx + 1]
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segments):
                inext = (i + 1) % segments
                bm.faces.new([r0[0], r1[i], r1[inext]])
        elif len(r0) > 1 and len(r1) == 1:
            for i in range(segments):
                inext = (i + 1) % segments
                bm.faces.new([r0[i], r1[0], r0[inext]])
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segments):
                inext = (i + 1) % segments
                bm.faces.new([r0[i], r1[i], r1[inext], r0[inext]])

    if cap_ends:
        if len(rings[0]) > 1:
            c0 = bm.verts.new(Vector((0.0, 0.0, profile_rz[0][1])))
            for i in range(segments):
                inext = (i + 1) % segments
                bm.faces.new([c0, rings[0][inext], rings[0][i]])
        if len(rings[-1]) > 1:
            c1 = bm.verts.new(Vector((0.0, 0.0, profile_rz[-1][1])))
            for i in range(segments):
                inext = (i + 1) % segments
                bm.faces.new([c1, rings[-1][i], rings[-1][inext]])

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if axis == "X":
        obj.rotation_euler = Euler((0.0, math.pi / 2.0, 0.0), "XYZ")
    elif axis == "Y":
        obj.rotation_euler = Euler((math.pi / 2.0, 0.0, 0.0), "XYZ")
    if rot_euler != (0.0, 0.0, 0.0):
        obj.rotation_euler = Euler(rot_euler, "XYZ")
    obj.location = Vector(center)
    return obj


def create_curve_cable(
    name: str,
    points,
    radius: float = 0.005,
    bevel_res: int = 6,
    res_u: int = 16,
    mat=None,
    col_name: str = "NECK",
):
    """Create a smooth 3D Bezier/NURBS cable or hydraulic conduit."""
    curve_data = bpy.data.curves.new(name, type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = res_u
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for idx, pt in enumerate(points):
        spline.points[idx].co = (pt[0], pt[1], pt[2], 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.scene.collection.objects.link(obj)
    link_to_collection(obj, col_name)
    if mat:
        assign_material(obj, mat)
    return obj


def create_hex_fastener(name: str, location, normal_rot, radius: float = 0.0055, depth: float = 0.0035, mat=None, col_name="TORSO"):
    """Create a recessed socket-head fastener with chamfered flange."""
    profile = [
        (0.0, -depth * 0.4),
        (radius * 1.15, -depth * 0.4),
        (radius * 1.15, 0.0),
        (radius * 0.95, depth * 0.35),
        (radius * 0.78, depth * 0.55),
        (radius * 0.52, depth * 0.55),
        (radius * 0.48, depth * 0.12),
        (0.0, depth * 0.12),
    ]
    obj = create_lathe_part(
        name=name,
        profile_rz=profile,
        segments=12,
        center=location,
        rot_euler=normal_rot,
        cap_ends=False,
    )
    apply_hard_surface_stack(
        obj,
        mat=mat,
        col_name=col_name,
        solidify_thickness=0.0,
        bevel_width=0.0005,
        bevel_segments=1,
        subsurf_levels=1,
        weighted_normal=True,
    )
    return obj


# ---------------------------------------------------------------------------
# Verification & Geometry Audit Utilities
# ---------------------------------------------------------------------------
def audit_scene():
    """
    Audit all mesh/curve objects in the current Blender scene using evaluated
    dependency-graph geometry (after modifiers) and base mesh checks.
    Returns a structured report dict.
    """
    depsgraph = bpy.context.evaluated_depsgraph_get()
    report = {
        "total_objects": 0,
        "mesh_objects": 0,
        "curve_objects": 0,
        "base_faces": 0,
        "evaluated_faces": 0,
        "evaluated_verts": 0,
        "non_manifold_objects": [],
        "bad_names": [],
        "zero_material_objects": [],
        "collections": {},
        "bbox_min": [1e9, 1e9, 1e9],
        "bbox_max": [-1e9, -1e9, -1e9],
    }

    bad_prefixes = ("Cube", "Sphere", "Cylinder", "Plane", "Cone", "Torus")

    for obj in bpy.data.objects:
        report["total_objects"] += 1
        if any(obj.name.startswith(p) for p in bad_prefixes):
            report["bad_names"].append(obj.name)

        for col in obj.users_collection:
            report["collections"].setdefault(col.name, {"count": 0, "eval_faces": 0})
            report["collections"][col.name]["count"] += 1

        if obj.type == "MESH":
            report["mesh_objects"] += 1
            report["base_faces"] += len(obj.data.polygons)
            if not obj.data.materials:
                report["zero_material_objects"].append(obj.name)

            # Check base mesh manifoldness on closed non-solidify shells
            has_solidify = any(m.type == "SOLIDIFY" for m in obj.modifiers)
            if not has_solidify:
                bm = bmesh.new()
                bm.from_mesh(obj.data)
                nm_edges = sum(1 for e in bm.edges if not e.is_manifold)
                bm.free()
                if nm_edges > 0:
                    report["non_manifold_objects"].append((obj.name, nm_edges))

            eval_obj = obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            fcount = len(eval_mesh.polygons)
            vcount = len(eval_mesh.vertices)
            report["evaluated_faces"] += fcount
            report["evaluated_verts"] += vcount
            for col in obj.users_collection:
                report["collections"][col.name]["eval_faces"] += fcount

            mat_w = eval_obj.matrix_world
            for corner in eval_obj.bound_box:
                w = mat_w @ Vector(corner)
                for i in range(3):
                    report["bbox_min"][i] = min(report["bbox_min"][i], w[i])
                    report["bbox_max"][i] = max(report["bbox_max"][i], w[i])
            eval_obj.to_mesh_clear()

        elif obj.type == "CURVE":
            report["curve_objects"] += 1
            if not obj.data.materials:
                report["zero_material_objects"].append(obj.name)
            eval_obj = obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            fcount = len(eval_mesh.polygons)
            vcount = len(eval_mesh.vertices)
            report["evaluated_faces"] += fcount
            report["evaluated_verts"] += vcount
            for col in obj.users_collection:
                report["collections"][col.name]["eval_faces"] += fcount
            eval_obj.to_mesh_clear()

    return report


def setup_preview_lighting_and_camera(
    target=(0.0, 0.0, 1.55),
    cam_loc=(0.0, -1.1, 1.58),
    lens=55.0,
    res=720,
    samples=24,
    engine="CYCLES",
):
    """Set up a clean studio preview lighting rig & camera for stage validation."""
    scene = bpy.context.scene
    scene.render.engine = engine
    if engine == "CYCLES":
        scene.cycles.device = "CPU"
        scene.cycles.samples = samples
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        scene.cycles.max_bounces = 6
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.25

    # Dark studio world
    world = bpy.data.worlds.get("Zentrio_World") or bpy.data.worlds.new("Zentrio_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear("#050914")
        bg.inputs["Strength"].default_value = 0.55

    def add_area(name, loc, aim, energy, size, color_hex):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = hex_to_linear(color_hex)[:3]
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.scene.collection.objects.link(lobj)
        link_to_collection(lobj, "LIGHTING")
        lobj.location = Vector(loc)
        direction = Vector(aim) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    add_area("Light_Key_Main", (-1.6, -1.8, 2.3), target, 120.0, 1.4, "#F5F8FF")
    add_area("Light_Fill_Front", (1.4, -1.7, 1.5), target, 45.0, 1.8, "#DCE8FF")
    add_area("Light_Rim_Cyan", (-1.4, 1.2, 1.8), target, 90.0, 0.9, "#00DCEB")
    add_area("Light_Rim_Purple", (1.4, 1.2, 1.7), target, 90.0, 0.9, "#A13DFF")
    add_area("Light_Top_Crown", (0.0, 0.1, 2.9), target, 65.0, 1.0, "#FFFFFF")

    cam_data = bpy.data.cameras.new("Preview_Camera")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new("Preview_Camera", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    link_to_collection(cam_obj, "CAMERA")
    cam_obj.location = Vector(cam_loc)
    direction = Vector(target) - Vector(cam_loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj
    return cam_obj


def render_camera_view(cam_obj, loc, target, filepath: str, lens: float = 55.0):
    """Move camera, point at target, and render PNG."""
    cam_obj.location = Vector(loc)
    cam_obj.data.lens = lens
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj
    bpy.context.scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)
