"""Models, paints and rigs the world's people, from code: the main character and the companions.

    blender -b --factory-startup --python scripts/blender/world_character.py [-- NAME...] [--shape-only]

Each of scripts/blender/people/cast/ writes to public/world/cast/NAME/:

- model.glb: the mesh, skinned, in five materials (skin, face, lash, hair, cloth),
  with what the shader needs in the vertex colours (people/shapes.py, Part);
- face.png: the eyes, lids, brows and mouths, put on the face by the game;
- cloth.png and kinds.png: the clothes' colours, and what is accent, glow, metal.

and its colours to src/data/cast.json. The parts are in people/: the head and
face (head.py), the hair (hair.py), clothes (garments.py, pieces.py), the
bones (rig.py). The game draws and moves them: src/features/world/cast/.
"""

import importlib
import json
import os
import sys
import traceback

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from people import rig  # noqa: E402
from people.head import add_head, paint_features  # noqa: E402
from people.pack import pack  # noqa: E402
from people.paint import save_png  # noqa: E402
from people.shapes import Sculpture  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "public", "world", "cast")
LOOKS = os.path.join(ROOT, "src", "data", "cast.json")
CAST = sorted(f[:-3] for f in os.listdir(os.path.join(HERE, "people", "cast")) if f.endswith(".py") and f != "__init__.py")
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


def make(name, shape_only):
    who = importlib.import_module(f"people.cast.{name}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out = os.path.join(OUT, name)
    os.makedirs(out, exist_ok=True)
    if not shape_only:
        save_png(os.path.join(out, "face.png"), paint_features(who.FACE))
        colours, kinds = who.paint_cloth()
        save_png(os.path.join(out, "cloth.png"), colours)
        save_png(os.path.join(out, "kinds.png"), kinds)
    sculpture = Sculpture(who.atlas)
    proportions = getattr(who, "BUILD", rig.Build())
    add_head(sculpture, who.FACE, proportions)
    who.hair(sculpture)
    for material, part in sculpture.parts:
        part.points = proportions.sized(part.points, hangs=material in ("hair", "cloth"))
    of_head = len(sculpture.parts)
    who.dress(sculpture)
    for _, part in sculpture.parts[of_head:]:
        part.points = proportions.stood(part.points)
    mesh, used = build(sculpture)
    joints = rig.bones({**sculpture.chains, **sculpture.soft, **sculpture.marks}, proportions)
    missing = set(used) - set(joints)
    if missing:
        raise RuntimeError(f"no such bones: {sorted(missing)}")
    armature = rig.make(joints)
    mesh.parent = armature
    mesh.modifiers.new("Armature", "ARMATURE").object = armature
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out, "model.glb"), export_format="GLB", export_yup=True, export_normals=True, export_tangents=True, export_apply=False,
        export_materials="EXPORT", export_colors=True, export_skins=True, export_animations=False,
    )
    pack(os.path.join(out, "model.glb"))
    print(f"MADE {name}: {sum(len(p.vertices) - 2 for p in mesh.data.polygons)} triangles, {len(joints)} bones", flush=True)
    return {**who.LOOK, "lash": who.FACE.lash, "eyes": who.FACE.size, "iris": who.FACE.iris_size, "apart": who.FACE.apart, "lid": who.FACE.low, "brows": who.FACE.brow_up, "mouth": who.FACE.mouth, "chains": sorted(sculpture.chains), "soft": sorted(sculpture.soft)}


def main():
    asked = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    names = [a for a in asked if not a.startswith("--")] or CAST
    looks = {}
    if os.path.exists(LOOKS):
        with open(LOOKS) as f:
            looks = json.load(f)
    for name in names:
        looks[name] = make(name, "--shape-only" in asked)
        with open(LOOKS, "w") as f:
            json.dump(looks, f, indent=2, sort_keys=True)
            f.write("\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
