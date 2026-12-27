# Banners and currency

A new profile starts with 300 gems and 60 shards.

| Currency | Spent on | Earned from |
|---|---|---|
| Gems | Standard Summon, the [Shop](shop.md) | [Commissions](commissions.md), duplicate refunds, the Shop |
| Shards | Random banner, the Shop | Every [Standard Summon](#standard-summon) pull, the Shop |

## Standard Summon

A board game, after Neverness to Everness's Scarborough Fair. The board is 24 tiles round a
square, tilted in 3D, and every tile is a prize you can see. **Roll ×1** (100 gems) or
**Roll ×10** (ten rolls, 1,000 gems: no discount) and the pawn hops that many tiles; the tile
it lands on is yours. The board and the pawn are kept between visits (setting `summon`), and
every roll is saved as it happens. Logic in `src/lib/board.ts`, the page in
`src/features/gacha/`.

**The pawn** is the month's featured ★5 (`featuredFive` in `src/lib/chibi.ts`, the same all
month), as a chibi: the app has ComfyUI draw six small poses from her sprite (idle, two walk
steps, jump, cheer, dizzy) in the background, group "Chibi pawn", this month's and next
month's. Code hops the pawn between tiles, alternating the walk poses. Until they are drawn
her face is the pawn. The ★5 tiles are her. Her picture is also in the landmark in the middle.

Each pose is one figure on a portrait canvas (768x1024, `chibiPrompt` and `CHIBI_NEGATIVE` in
`src/lib/chibi.ts`): "1girl, solo, one head", her look without the framing, poses or props of
her portrait, and a negative against two heads, duplicates and second figures. They used to
come out with two heads now and then: the prompt said "2 heads tall", which the text encoder
reads as two heads, on a square canvas with room for a second one. After drawing, ComfyUI's
face detector counts the faces (`count_faces`); a chibi with more than one is drawn again, at
most twice, and the last try is kept. **Redraw chibi**, at the top right of the board, shows
her poses: Redraw forgets one (or all) and its file, and the background generation draws it
again next.

| Prize | Ordinary board | Generous board |
|---|---|---|
| ★5 / ★4 / ★3 built-in companion | 1 / 2 / 5 tiles | 3 / 4 / 5 tiles |
| Item (a gift or a study boost, as in the [Shop](shop.md)) | 4 | 4 |
| Gems | 5, 30 to 60 each | 3, 60 to 120 each |
| Shards | 4, 5 to 12 each | 2, 10 to 24 each |
| Free roll | 2 | 2 |
| Start (shards) | 1 | 1 |

- **Board modification:** after 5 rolls without a ★5 the board is made again, kinder, with the
  pawn where it was; you see it change. (It is called the generous board in the code.) A ★5 is always within one die of the token.
- **Pity:** the 10th roll without a ★5 lands on one: the die is set to it. Landing on a ★5
  makes the board ordinary again, and a different one.
- A companion tile gives shards (★3 5, ★4 15, ★5 45), also for a duplicate, which refunds
  20 gems. Items are used at once: gifts go to the companion in the chat, study boosts to the
  subject you study. If that can't be done, they become 30 gems.

## Seasonal banner

The second tab on the Summon page. It follows a built-in calendar of twelve Japanese seasons
and festivals (`src/data/calendar.ts`): Snow Country Nights, the Bean-Throwing Festival,
Cherry Blossom Festival, Golden Week Breeze, Rainy Season Hydrangeas, Tanabata, Summer
Matsuri, Harvest Moon Gathering, Midnight Masquerade, Autumn Leaves Retreat, Winter
Illumination and Hatsumode New Year. Each runs from its start until the next one, every
year, and the tab shows the whole year so you can see what is coming.

What follows the event:
- **The characters.** A companion won here is invented by the language model for the event:
  its outfit and scene are in the prompt (`theme` in `src/lib/characterGenerator.ts`), so a
  Tanabata companion wears a star yukata. One pull at a time, since each is made on the spot.
  It joins as a generated companion (under the same collection limit), with
  source `seasonal_banner`.
- **An item** only this banner gives: a gift with its own bond points (Hanami dango, Wish
  strip, Omamori charm...).
- **The background** of the banner: a picture drawn by ComfyUI in the background generation
  (`src/lib/generation/bannerArt.ts`, group "Banner backgrounds"), the event on now first.
  Until it is drawn the banner shows the event's colours.

| | |
|---|---|
| Cost | 150 gems per pull |
| Companion | ★5 5%, ★4 15%, ★3 25% |
| Item | 55%: half the event's own gift, half a gift or boost of the Shop |
| Pity | The 10th pull without a ★5 is one (its own counter) |
| Shards per pull | ★3 8, ★4 20, ★5 60, item 5 |

## Random banner

A tab inside the Summon page, next to Standard and Seasonal.

A drinking duel, after Drunken Goddess Reflux, with the one you would take home: Outdrink
her and she is yours (a new [companion](companions.md#generated-companions), whose design you
then review in the [Studio](art-and-lora.md#studio)). Lose, and the bar pays you anyway, with
a look for your profile you don't have yet (a background, frame, card style or title that is
always on sale; gems if you have them all, `src/lib/summon/consolation.ts`). Configured in
`src/lib/randomBanner.ts`; the game is `src/lib/barGame.ts`, the scene
`src/features/randomBanner/components/BarScene.tsx`.

| | |
|---|---|
| Cost | 15 shards, refunded if generation fails |
| Chance of winning her | 1 in 6 |
| Rarity when you win | ★3 68%, ★4 25%, ★5 7% |
| Limit | The [collection limit](companions.md#collection-selling-and-copies) |

**The game.** Three glasses on the bar, all hidden. You pick one (click, or 1, 2, 3), she
picks one of the others, and one glass is strong (+28 to 38) while the others are weak (+3 to
9). Whoever drinks the strong glass climbs the meter; the first to 100 passes out and loses.
Cards, one of each a game:

- **Peek** looks into a glass before you pick. What it shows is true.
- **Ward** makes your glass this round only water.
- **Swap** trades your glass with hers before they are drunk.

Rules bend as you get drunker: at 30 (either of you) **Chaser** makes strong glasses a quarter
stronger; at 40 (her) she **shuffles** the glasses; at 70 (either) it is **last orders**: no
more cards.

**Who wins is decided before the first glass**, by the odds above, so that the banner's odds
stay exactly what they say. The game is played to arrive there: where the strong glass is
gets settled when you pick (a peek's answer stays true), the one fated to win never passes
out, and the cards only change how long the game takes (the loser is made to take a strong
glass within about 7 rounds, 12 at most, however many cards you use). So your picks and cards
shape the story and not the outcome. `src/lib/barGame.test.ts` plays thousands of games to
check it.

The one across the bar looks the same whether you win or not: she is someone waiting in the
companion pool (or, if nobody is, a bartender), and when you lose she doesn't join. The pool's
companions are drawn ahead in the background (group "Someone at the bar": the sprite, then the
splash art after it, and its silhouette; then their faces and lip-sync), so if you win, the splash
art is there at once, and meanwhile she is there in person: she lifts her glass and drinks each round, flinches and
blushes when the strong one gets her, sways and hiccups more the drunker she is, cheers when she
wins and slumps over when she passes out. Every line she says is spoken in her voice, with her
lips moving, when a voice is set up; until her pictures are drawn she is a name at the bar.
In a language subject (the active one) her lines are in the language, at your level, with the
reading and meaning under them (`src/lib/barScript.ts`); the generic ones, until hers are
written, are in Japanese for Japanese and in English otherwise. Her lines are written again
when the active subject's language changes.

A win joins at once: at every start, and after every win, the app has the language model
make two ★3 companions, one ★4 and one ★5 ahead, while you aren't chatting. If none of
the rarity is waiting, she is made while "someone pulls up a stool", which takes a minute.
The wait is at least 2.5 seconds either way so that it doesn't tell how it went.

## Summon animations

Each banner plays its own scene before its result, with sound effects, then a reveal that
depends on the best rarity. Click, Space or Escape skips ahead (in the reveal: once to her splash
art, again to the end). A prize that is not a companion
(gems, an item) is shown as a card.

They are 3D scenes (three.js), with the 2D versions kept as the fallback:

| Banner | 3D | 2D fallback |
|---|---|---|
| Standard | The board is a lacquered table: a thrown die that lands on the number rolled, the chibi pawn hopping tile to tile, a pillar of light where she lands, tiles flipping over when the board is made again | A tilted CSS board |
| Seasonal | Red light, green light as a first-person run up a night festival street, in the event's colours, with a great lantern over the shrine gate that turns green or red. A companion: you reach the gate. Only an item: you stumble on red, CAUGHT, the lantern's searchlight pins you, a portal opens under your feet and you wake up back at the start line | A runner on a track |
| Random | The [drinking duel](#random-banner) in front of a 3D bar that reacts to each round and sways as you get drunk | A gradient |
| Reveal (all) | Silhouettes of the cast go by on a reel over a magic circle, in time with the reel's sound, slowing, the glow turning from a three-star's blue to the rarity's colour; it stops on hers with a burst of light, she fills in, and her splash art takes the screen. The featured five-star speaks while it spins | The same reel over a glow |

Selling a companion has its own scene: a rainy street at night
([Companions](companions.md#collection-selling-and-copies)).

**Settings > Appearance > Summon effects**: *Auto* picks *Low* on integrated and software
graphics and *High* elsewhere; *Off* uses the 2D versions, as do Reduce motion (the app's or
the system's) and a computer without WebGL2. The scenes are made to share the graphics card
with the language model and ComfyUI:

- three.js loads only when a scene plays, and a closed scene frees everything it put on the GPU
- High: bloom at half resolution, soft shadows, up to 3.7 megapixels (about 120 MB of video
  memory at 1440p); Low: no post-processing or shadows, fewer particles, up to 1.3 megapixels
  (under 30 MB)
- If frames come slower than about 38 per second, a High scene drops to Low by itself
- The board on the page draws at 10 frames per second while nothing moves, and not at all when
  scrolled away or hidden

The silhouettes are each companion's splash art cut out of its background with SAM2, made in
the background (group "Summon silhouettes"); until hers is made, her sprite stands in. The
reveal's timeline and the reel's order are in `src/lib/summon/reveal.ts`; the tick times in
`src/lib/summon/reel.ts` come from `scripts/make-sfx.py` with the sound.

The code: the engine in `src/features/scene3d/engine/` (stage, effects), the scenes in
`src/features/scene3d/scenes/`, tiers in `src/lib/scene3d/quality.ts`, timings in
`src/lib/scene3d/timelines.ts`. The slides' data stays in `src/lib/summon/slides.ts`: a scene
draws a slide's data, so the pacing is the same in 2D and 3D. To try them without spending
anything, see the [animation lab](development.md#animation-lab).

The sounds are made by `python3 -I scripts/make-sfx.py` from plucked strings (Karplus-Strong
synthesis, a guitar body and a small room, all in D major), so they have no license; they are in `src-tauri/sounds/` and played by the backend. Turn them off in
Settings > Appearance.

While these are tried out, a development run (`pnpm tauri dev`) starts with at least 999,999
shards and gems (`src/lib/testing.ts`; delete it with its use in `App.tsx` when done). A
built app doesn't.
