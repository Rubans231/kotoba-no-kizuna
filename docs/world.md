# The world

**World** in the sidebar: the land of the active subject, to walk around in, in third person.

- **Places**: the library in the middle, where you start, and one place for each topic of the
  subject (4 to 8 in all), named after it: a village, a shrine, a tower or a camp. Roads join
  them. The place you are in is shown at the top.
- **Companions**: the one you chat with walks with you. The others you own wait at the places,
  one each; walk up to one and press **E** (or click "Talk to …") to open her chat.
- **The land**: from the subject. A Japanese subject is a cherry blossom valley; the others are
  green hills, a misty forest, a sunny coast, autumn hills or snowy peaks, by their seed.
  **New world** makes another land for the subject (the same places), and it is kept.

| Key | |
|---|---|
| W A S D or the arrows | Walk |
| Shift | Run |
| Drag | Look around |
| Wheel | Closer or further |
| E | Talk to whoever is close |

## Performance

The frame rate, draw calls, triangles and number of things drawn are shown at the bottom left.
**Stress test** draws three times the plants (about 5,600 trees and 37,000 grass clumps) to see
what the computer can do. It uses the 3D setting of **Settings > Appearance > Summon effects**:
High has shadows and bloom; Low has neither, for weaker graphics cards. If it can't keep up, it
drops to Low by itself. Leaving the page frees everything it held on the graphics card, for the
language model.

On Linux with an NVIDIA card, if the 3D scenes fall back to 2D or the window is blank, start the
app with `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## How it is made

- `src/lib/world/`: the world from a seed, pure and tested: terrain (noise), places, roads,
  buildings, plants (`generate.ts`), walking and collisions (`movement.ts`), the six biomes and
  their colours (`biomes.ts`). The same seed gives the same world, so only the seed is kept
  (`settings.world.seeds`, by subject).
- `src/features/world/`: the page, and the three.js scene (`worldScene.ts`).
- The kit: `scripts/blender/world_assets.py` builds every tree, rock, building and prop in
  Blender, from code:

  ```bash
  blender -b --factory-startup --python scripts/blender/world_assets.py
  ```

  It writes `public/world/kit.glb` and `src/data/worldKit.json`. Faces are coloured by role
  (leaf, roof, window...) from the biome's palette, over a shade baked into each vertex.
  Characters are pictures standing in the world (their sprites); 3D models for the main
  companions come later.
