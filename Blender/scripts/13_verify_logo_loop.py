"""
Verification Loop for Zentrio_Logo_Master.blend:
  1. Checks manifoldness & loose geometry of all 3 solid blocks + ridge inlays in Blender.
  2. Measures pixel-level Silhouette IoU against references/logo.png.
  3. Generates renders/logo_verify_comparison.png (Reference | 3D Front | Pixel Diff Overlay).
"""

import os
import sys

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REF_PATH = os.path.join(ROOT_DIR, "references", "logo.png")
FRONT_PATH = os.path.join(ROOT_DIR, "renders", "logo_master_front_ortho.png")
SIL_PATH = os.path.join(ROOT_DIR, "renders", "logo_verify_silhouette_alpha.png")
OUT_CMP = os.path.join(ROOT_DIR, "renders", "logo_verify_comparison.png")


def verify_blender_mesh():
    import bpy
    import bmesh
    from mathutils import Vector
    blend_path = os.path.join(ROOT_DIR, "blender", "Zentrio_Logo_Master.blend")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.name.startswith("Env_"):
            continue
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        nm = sum(1 for e in bm.edges if not e.is_manifold)
        lv = sum(1 for v in bm.verts if len(v.link_edges) == 0)
        bm.free()
        ev = obj.evaluated_get(dg).to_mesh()
        ef = len(ev.polygons)
        obj.evaluated_get(dg).to_mesh_clear()
        print(f"  {obj.name}: eval_faces={ef}, non_manifold={nm}, loose_verts={lv}")
        assert nm == 0 and lv == 0, f"Mesh error on {obj.name}: nm={nm}, lv={lv}"

    # Verify strict 3D non-touching gap clearance between all 3 solid blocks via BVHTree
    from mathutils.bvhtree import BVHTree
    blocks = [bpy.data.objects[n] for n in ("Logo_Block_01_TopHook", "Logo_Block_02_LeftBlade", "Logo_Block_03_RightWing")]
    bvhs = [BVHTree.FromObject(o, dg) for o in blocks]
    for i in range(len(blocks)):
        for j in range(i + 1, len(blocks)):
            overlap = bvhs[i].overlap(bvhs[j])
            assert len(overlap) == 0, f"Blocks {blocks[i].name} & {blocks[j].name} overlap ({len(overlap)} pairs)!"
            ev_i = blocks[i].evaluated_get(dg).to_mesh()
            d_ij = min(bvhs[j].find_nearest(blocks[i].matrix_world @ v.co)[3] for v in ev_i.vertices)
            blocks[i].evaluated_get(dg).to_mesh_clear()
            ev_j = blocks[j].evaluated_get(dg).to_mesh()
            d_ji = min(bvhs[i].find_nearest(blocks[j].matrix_world @ v.co)[3] for v in ev_j.vertices)
            blocks[j].evaluated_get(dg).to_mesh_clear()
            d_min = min(d_ij, d_ji)
            print(f"  Gap clearance {blocks[i].name} <-> {blocks[j].name}: min_3d_dist={d_min:.5f} m ({d_min*733.0:.1f} px)")
            assert d_min > 0.018, f"Blocks {blocks[i].name} and {blocks[j].name} too close: {d_min:.5f} m"

    # Render fast exact transparent-background ortho silhouette for pixel-level IoU audit
    scene = bpy.context.scene
    plate = bpy.data.objects.get("Env_Logo_BasePlate")
    if plate:
        plate.hide_render = True
    cam = scene.camera
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 776.0 / 733.0
    cx = (388.0 - 392.5) / 733.0
    cy = (435.5 - 388.0) / 733.0
    cam.location = Vector((cx, cy, 1.5))
    cam.rotation_euler = (Vector((cx, cy, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.cycles.samples = 8
    scene.render.filepath = SIL_PATH
    bpy.ops.render.render(write_still=True)
    print(f"Saved silhouette mask: {SIL_PATH}")


def verify_silhouette_iou():
    import numpy as np
    from PIL import Image
    ref = np.array(Image.open(REF_PATH).convert("RGB"), dtype=np.float32)
    ren = np.array(Image.open(FRONT_PATH).convert("RGB").resize((ref.shape[1], ref.shape[0])), dtype=np.float32)

    # Reference 3-block mask: core dark metal (<98) + glowing ridges, excluding outer thin reticle,
    # and filling interior bright metallic specular facets via exterior flood-fill of light background.
    ref_gray = ref.mean(axis=2)
    glow_ref = (ref[:,:,0] > 180) & ((ref[:,:,0] - ref[:,:,2]) > 50)
    H, W = ref_gray.shape
    from collections import deque

    # Exclude thin outer reticle lines while keeping the bottom-left and bottom-right needle tips
    yy_g, xx_g = np.ogrid[:H, :W]
    inside_roi = (((xx_g - 392.5) ** 2 + (yy_g - 435.5) ** 2) < 345 ** 2) | ((xx_g > 640) & (yy_g > 550)) | ((xx_g < 120) & (yy_g > 600))
    # Core metallic shadow cutoff: solid painted dark faces are < 95 (drop shadows sit around 105..215)
    core_dark = ((ref_gray < 98) | glow_ref) & inside_roi
    ref_mask = np.zeros((H, W), dtype=bool)
    vis = np.zeros((H, W), dtype=bool)
    for y in range(H):
        for x in range(W):
            if core_dark[y, x] and not vis[y, x]:
                st = deque([(y, x)])
                vis[y, x] = True
                pts = []
                while st:
                    cy, cx = st.popleft()
                    pts.append((cy, cx))
                    for dy, dx in ((-1,0),(1,0),(0,-1),(0,1)):
                        ny, nx = cy+dy, cx+dx
                        if 0 <= ny < H and 0 <= nx < W and core_dark[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = True
                            st.append((ny, nx))
                if len(pts) > 2500:
                    for py, px in pts:
                        ref_mask[py, px] = True

    # Fill enclosed bright brushed-silver highlights inside Block 1 & Block 3 (< 192 inside ROI)
    silver_barrier = (((ref_gray < 192) & inside_roi) | glow_ref | ref_mask)
    ext_vis = np.zeros((H, W), dtype=bool)
    q = deque([(0, 0), (0, W-1), (H-1, 0), (H-1, W-1)])
    for sy, sx in q:
        ext_vis[sy, sx] = True
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1,0),(1,0),(0,-1),(0,1)):
            ny, nx = cy+dy, cx+dx
            if 0 <= ny < H and 0 <= nx < W and not ext_vis[ny, nx] and not silver_barrier[ny, nx]:
                ext_vis[ny, nx] = True
                q.append((ny, nx))
    interior_holes = ~ext_vis & ~ref_mask
    ref_mask = ref_mask | interior_holes

    # Rendered 3D logo mask from transparent-film orthographic silhouette alpha
    sil = np.array(Image.open(SIL_PATH).convert("RGBA").resize((ref.shape[1], ref.shape[0])))
    ren_mask = sil[:, :, 3] > 128

    # Align by bounding box center & width to test pure shape accuracy independent of minor camera zoom
    def norm_mask(m):
        ys, xs = np.where(m)
        y0, y1 = ys.min(), ys.max()
        x0, x1 = xs.min(), xs.max()
        crop = Image.fromarray((m[y0:y1+1, x0:x1+1].astype(np.uint8)) * 255).resize((512, int(512 * (y1-y0+1)/(x1-x0+1))), Image.NEAREST)
        canvas = np.zeros((512, 512), dtype=bool)
        ch, cw = crop.size[1], crop.size[0]
        oy = max(0, (512 - ch) // 2)
        canvas[oy:oy+min(ch,512), :cw] = np.array(crop)[:min(ch,512), :] > 128
        return canvas, (x0, y0, x1, y1)

    # 1. Direct pixel-space IoU (without re-centering)
    inter_direct = np.logical_and(ref_mask, ren_mask).sum()
    union_direct = np.logical_or(ref_mask, ren_mask).sum()
    iou_direct = inter_direct / max(1, union_direct)

    # 2. Normalized shape IoU
    m_ref_n, b_ref = norm_mask(ref_mask)
    m_ren_n, b_ren = norm_mask(ren_mask)
    inter_norm = np.logical_and(m_ref_n, m_ren_n).sum()
    union_norm = np.logical_or(m_ref_n, m_ren_n).sum()
    iou_norm = inter_norm / max(1, union_norm)

    print(f"Ref bbox: {b_ref}  Ren bbox: {b_ren}")
    print(f"Direct Pixel-Space IoU: {iou_direct:.4f}")
    print(f"Normalized Shape IoU:   {iou_norm:.4f}")

    # Build visual 3-panel comparison: Reference | Rendered | Overlap (White=Match, Red=Missing, Cyan=Extra)
    ov = np.zeros((H, W, 3), dtype=np.uint8)
    both = np.logical_and(ref_mask, ren_mask)
    miss = np.logical_and(ref_mask, ~ren_mask)
    extra = np.logical_and(~ref_mask, ren_mask)
    ov[both] = [235, 245, 255]
    ov[miss] = [255, 65, 65]
    ov[extra] = [0, 220, 235]

    trip = np.concatenate([ref.astype(np.uint8), ren.astype(np.uint8), ov], axis=1)
    Image.fromarray(trip).save(OUT_CMP)
    print(f"Saved comparison image: {OUT_CMP}")
    return iou_direct, iou_norm


if __name__ == "__main__":
    if "bpy" in sys.modules or os.path.basename(sys.executable).lower().startswith("blender"):
        verify_blender_mesh()
    else:
        verify_silhouette_iou()
