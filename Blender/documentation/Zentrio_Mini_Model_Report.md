# Zentrio Mini Robot Mascot (v2 Levitating Edition) — Production Model Report

> **Reference & Architecture**: Evolved from [bot.png](file:///C:/Users/gxwr1/Desktop/Program/zentrio-main/Blender/references/bot.png) into an articulated **Magnetic Levitation Stealth Edition** (floating head, arms, elbow gyros, legs, knee gyros & `+40 mm` hover boots, keeping original 1.8 m humanoid assets intact). Integrated the sharp 3-solid-block white faceted logo from [logo.png](file:///C:/Users/gxwr1/Desktop/Program/zentrio-main/Blender/references/logo.png) inside `CHEST_LOGO`.

## 1. Flat-Visor Editable Face Display Architecture
- **100% Planar OLED Screen (`Mini_Face_Display_Screen`)**: Zero CRT bulge distortion; true flat squircle UV `[0..1]` projection framed by titanium, rubber gasket & neon perimeter bezel, paired with `Editable_Face_Texture_Slot` and live `1024x640` Canvas Studio in `viewer_mini.html`.
- **Editable Expressions & HUD**: `Mini_Face_Expr_Happy_Eyes`, `Mini_Face_Expr_Happy_Mouth`, `Mini_Face_Expr_Neutral`, `Mini_Face_Expr_Wink`, 4 corner HUD brackets, plus live custom text, vector/dot-matrix/cyber modes, independent color picker, and custom PNG upload.

## 2. Master Asset Summary & Levitation Clearances (`Zentrio_Mini_HighPoly.blend`)
- **Character Height**: `1.0015 m` (`Z = 0.04 m` hover clearance to `1.04153 m`)
- **Verified 3D Floating Air Gaps (`BVHTree`)**: Head↔Collar `0.038 m`, Arm↔Torso `0.0281 m`, UpperArm↔Forearm `0.0649 m` (Elbow Orb clearance `0.0281 m`), Wrist↔Hand `0.0215 m`, Leg↔Pelvis `0.0265 m`, Thigh↔Shin `0.0392 m`, Shin↔Boot `0.0151 m` (`0` overlaps)
- **Symmetry Delta (`|min_X + max_X|`)**: `0.0 m`
- **Mesh Objects**: `340` + `1` Armature (`Armature_Zentrio_Mini`, `19` bones)
- **Evaluated High-Poly Faces**: `1,082,519` (`2,165,030` triangles)
- **Non-Manifold / Loose Geometry / Unnamed**: `0 / 0 / 0`
- **Wave Rig Pose Test**: `PASSED`

## 3. Collection Breakdown
| Collection | Objects | Base Faces | Evaluated Faces | Evaluated Triangles |
| :--- | ---: | ---: | ---: | ---: |
| `CHEST_LOGO` | 11 | 944 | 9,584 | 19,160 |
| `FACE` | 10 | 1,286 | 64,704 | 129,408 |
| `FACE_EXPRESSIONS` | 2 | 211 | 211 | 422 |
| `HEAD` | 41 | 7,840 | 247,840 | 495,680 |
| `LEFT_ARM` | 29 | 3,494 | 88,048 | 176,096 |
| `LEFT_HAND` | 33 | 2,476 | 25,976 | 51,952 |
| `LEFT_LEG` | 45 | 5,984 | 136,312 | 272,624 |
| `NECK` | 4 | 656 | 10,496 | 20,992 |
| `PELVIS` | 15 | 1,872 | 45,304 | 90,608 |
| `RIGHT_ARM` | 29 | 3,494 | 88,048 | 176,096 |
| `RIGHT_HAND` | 33 | 2,476 | 25,976 | 51,952 |
| `RIGHT_LEG` | 45 | 5,984 | 136,312 | 272,624 |
| `TORSO` | 43 | 5,828 | 203,708 | 407,416 |

## 4. Web Exports (`Zentrio_Mini_Optimized.glb` & `Zentrio_Mini_Viewer.glb`)
- **Draco Web GLB**: `1881.5 KB` (`656,224` triangles, `340` meshes, roundtrip height `1.0016 m`)
- **Viewer GLB (Worker-Free)**: `9.47 MB` (bundled into `exports/zentrio_mini_glb_data.js` for offline `viewer_mini.html`)
