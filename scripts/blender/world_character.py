"""Models, paints and rigs the world's main character, from code.

    blender -b --factory-startup --python scripts/blender/world_character.py

An original anime hero, 1.72 m, for whom words are bonds: the brackets 「 」
on the back and in the hair, a knotted cord, ことば down the sleeve and a case
of word cards on the thigh. Writes to public/world/hero/:

- hero.glb: the mesh, skinned, in four materials (skin, face, hair, cloth),
  with what the shader needs in the vertex colours (hero/shapes.py, Part);
- face.png: the eyes, lids, brows and mouths, put on the face by the game;
- cloth.png and kinds.png: the clothes' colours, and what is accent, glow, metal.

The parts are in hero/: the head and face (head.py), the hair (hair.py), the
clothes (outfit.py) and what is painted on them (cloth.py), the bones (rig.py).
The game draws and moves it: src/features/world/hero/.
"""

import os
import sys
import traceback

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from hero import cloth, rig  # noqa: E402
from hero.hair import add_hair  # noqa: E402
from hero.head import add_head, paint_features  # noqa: E402
from hero.outfit import add_outfit, coat_chains  # noqa: E402
from hero.paint import save_png  # noqa: E402
from hero.shapes import Sculpture  # noqa: E402

OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "world", "hero"))
#: As many bones as the graphics card blends for a point.
INFLUENCES = 4


def strongest(weights):
    """Only the bones that matter most to each point, together 1."""
    order = np.argsort(-weights, axis=1)
    np.put_along_axis(weights, order[:, INFLUENCES:], 0, 1)
    weights[weights < 0.004] = 0
    total = weights.sum(1, keepdims=True)
    if (total <= 0).any():
        raise RuntimeError(f"{int((total <= 0).sum())} points follow no bone")
    return weights / total


def build(sculpture):
    """Into a Blender mesh."""
    points, faces, owner, materials, uv, colour, normals, bones = sculpture.arrays()
    mesh = bpy.data.meshes.new("hero")
    mesh.from_pydata(points.tolist(), [], faces)
    mesh.polygons.foreach_set("material_index", owner)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    for name in materials:
        mesh.materials.append(bpy.data.materials.new(name))
    corner = np.zeros(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", corner)
    # A texture's v goes down, Blender's up; the exporter turns it round again.
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", np.column_stack([uv[corner, 0], 1 - uv[corner, 1]]).astype(np.float32).ravel())
    mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set("color", colour.astype(np.float32).ravel())
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
    mesh.normals_split_custom_set_from_vertices(normals.tolist())
    obj = bpy.data.objects.new("hero", mesh)
    bpy.context.collection.objects.link(obj)
    names = sorted(bones)
    weights = strongest(np.column_stack([np.maximum(bones[n], 0) for n in names]))
    for k, name in enumerate(names):
        group = obj.vertex_groups.new(name=name)
        for i in np.flatnonzero(weights[:, k]):
            group.add([int(i)], float(weights[i, k]), "REPLACE")
    return obj, names


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT, exist_ok=True)
    if "--shape-only" not in sys.argv:
        save_png(os.path.join(OUT, "face.png"), paint_features())
        colours, kinds = cloth.paint_cloth()
        save_png(os.path.join(OUT, "cloth.png"), colours)
        save_png(os.path.join(OUT, "kinds.png"), kinds)
    sculpture = Sculpture(cloth.atlas)
    add_head(sculpture)
    add_hair(sculpture)
    for _, part in sculpture.parts:
        part.points = rig.larger(part.points)
    add_outfit(sculpture)
    mesh, used = build(sculpture)
    joints = rig.bones(coat_chains())
    missing = set(used) - set(joints)
    if missing:
        raise RuntimeError(f"no such bones: {sorted(missing)}")
    armature = rig.make(joints)
    mesh.parent = armature
    mesh.modifiers.new("Armature", "ARMATURE").object = armature
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "hero.glb"), export_format="GLB", export_yup=True, export_normals=True, export_apply=False,
        export_materials="EXPORT", export_colors=True, export_skins=True, export_animations=False,
    )
    print(f"HERO {sum(len(p.vertices) - 2 for p in mesh.data.polygons)} triangles, {len(joints)} bones", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
