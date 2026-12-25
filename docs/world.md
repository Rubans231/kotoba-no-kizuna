# The world

**World** in the sidebar: the active subject's world, to walk around in, in third person. It
opens in the **city** (a demo); **Countryside** switches to the open land, and the choice is kept.

## The city

Seven kinds, chosen from the subject (`src/lib/world/city/styles.ts`):

| City | Subjects |
|---|---|
| Neon metropolis | Japanese, Chinese, Korean |
| Grand boulevards | European languages; history, law, philosophy, literature, art |
| Desert skyline | Arabic, Hindi |
| Science city | Physics, mathematics, programming, engineering |
| Garden city | Biology, medicine, chemistry, the environment |
| Financial district | Economics, business, accounting, statistics |
| Metropolis | Anything else |

A language wins; otherwise the words of the subject's name count most, then its description and
topics. The shop signs are in the language being learned, the big screens show the topics, and
each topic (up to eight) has a district with a landmark, where one of your companions waits.
The companion you chat with follows you. Companions are pictures for now.

| Key | |
|---|---|
| W A S D or the arrows | Walk |
| Shift | Run |
| Space | Jump |
| Drag | Look around, also up at the towers |
| Wheel | Closer or further |
| M | The map: click a district to go there |
| T | Sunset, night, day |
| E | Talk to whoever is close |

What the demo doesn't have yet: sound, interiors, quests, and lessons in the world.

## The countryside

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
- `src/features/world/`: the page, and the countryside's three.js scene (`worldScene.ts`).
- `src/lib/world/city/`: the city from a seed, pure and tested (`styles.ts`, `plan.ts`,
  `walk.ts`, `traffic.ts`). `src/features/world/city/`: its scene, a file for each thing it
  draws (`facade`, `streets`, `signs`, `life`, `atmosphere`, `character`).
- The city's kit and the main character are modelled, and the character rigged, in Blender
  from code. The walking, running and jumping are animated in `character.ts`:

  ```bash
  blender -b --factory-startup --python scripts/blender/world_city.py
  blender -b --factory-startup --python scripts/blender/world_character.py
  ```
- The kit: `scripts/blender/world_assets.py` builds every tree, rock, building and prop in
  Blender, from code:

  ```bash
  blender -b --factory-startup --python scripts/blender/world_assets.py
  ```

  It writes `public/world/kit.glb` and `src/data/worldKit.json`. Faces are coloured by role
  (leaf, roof, window...) from the biome's palette, over a shade baked into each vertex.
  Characters are pictures standing in the world (their sprites); 3D models for the main
  companions come later.
