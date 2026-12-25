"""
Export Zentrio_Logo_Master.blend into standalone Web GLBs + offline JS bundle:
  - exports/Zentrio_Logo_Optimized.glb (Draco compressed, upright +Y up / +Z front)
  - exports/Zentrio_Logo_Viewer.glb (Worker-free uncompressed GLB)
  - exports/zentrio_logo_glb_data.js (window.ZENTRIO_LOGO_GLB_B64 for file:// viewer_logo.html)
Performs roundtrip GLB import verification inside Blender.
"""

import base64
import json
import math
import os
import sys
import bpy
from mathutils import Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zentrio_lib as zlib_core


LOGO_BLEND = os.path.join(zlib_core.BLENDER_DIR, "Zentrio_Logo_Master.blend")
LOGO_OPT_GLB = os.path.join(zlib_core.EXPORTS_DIR, "Zentrio_Logo_Optimized.glb")
LOGO_VIEW_GLB = os.path.join(zlib_core.EXPORTS_DIR, "Zentrio_Logo_Viewer.glb")
LOGO_JS_BUNDLE = os.path.join(zlib_core.EXPORTS_DIR, "zentrio_logo_glb_data.js")


def main():
    os.makedirs(zlib_core.EXPORTS_DIR, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=LOGO_BLEND)

    # Remove studio environment/lighting/camera objects prior to web export
    for cname in ("ENVIRONMENT", "LIGHTING", "CAMERA"):
        col = bpy.data.collections.get(cname)
        if col:
            for o in list(col.objects):
                bpy.data.objects.remove(o, do_unlink=True)

    # Normalize material nodes so glTF 2.0 export has clean roughness (0.28) and zero UV-less anisotropy artifacts
    m_solid = bpy.data.materials.get("MAT_Logo_Solid_White")
    if m_solid and m_solid.node_tree:
        bsdf = m_solid.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            for link in list(m_solid.node_tree.links):
                if link.to_socket == bsdf.inputs.get("Roughness"):
                    m_solid.node_tree.links.remove(link)
            bsdf.inputs["Roughness"].default_value = 0.28
            if "Anisotropic" in bsdf.inputs:
                bsdf.inputs["Anisotropic"].default_value = 0.0
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.50

    # Orient +90 deg X so glTF Y-up export puts the logo standing upright facing +Z
    upright_rot = Euler((math.radians(90.0), 0.0, 0.0), "XYZ")
    logo_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    for obj in logo_objs:
        obj.rotation_euler = upright_rot

    bpy.context.view_layer.update()

    # Optimized Draco GLB
    bpy.ops.export_scene.gltf(
        filepath=LOGO_OPT_GLB,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    # Worker-free Viewer GLB + Base64 JS bundle for file:// offline HTML
    bpy.ops.export_scene.gltf(
        filepath=LOGO_VIEW_GLB,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_draco_mesh_compression_enable=False,
    )
    with open(LOGO_VIEW_GLB, "rb") as f:
        raw_glb = f.read()
    with open(LOGO_JS_BUNDLE, "w", encoding="utf-8") as f:
        f.write('window.ZENTRIO_LOGO_GLB_B64 = "' + base64.b64encode(raw_glb).decode("ascii") + '";\n')

    # Roundtrip check
    zlib_core.reset_scene()
    bpy.ops.import_scene.gltf(filepath=LOGO_OPT_GLB)
    glb_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and not any(c.name.startswith("glTF_not_exported") for c in o.users_collection)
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

    info = {
        "meshes": len(glb_meshes),
        "tris": glb_tris,
        "width_x": round(gmax[0] - gmin[0], 4),
        "depth_y": round(gmax[1] - gmin[1], 4),
        "height_z": round(gmax[2] - gmin[2], 4),
        "opt_glb_kb": round(os.path.getsize(LOGO_OPT_GLB) / 1024.0, 2),
        "view_glb_kb": round(os.path.getsize(LOGO_VIEW_GLB) / 1024.0, 2),
    }
    print("LOGO EXPORT RESULT:", json.dumps(info, indent=2))
    assert len(glb_meshes) == 11, f"Expected 11 logo meshes (3 blocks + 4 front creases + 4 back creases), got {len(glb_meshes)}"


if __name__ == "__main__":
    main()
