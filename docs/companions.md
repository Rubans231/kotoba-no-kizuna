# Companions

## Built-in companions

A new profile owns Rin. The others come from [banners](banners.md).

They come with their art, in `public/characters/`, and never need ComfyUI or a LoRA.

| Name | ID | Rarity | Teaches |
|---|---|---|---|
| Rin | `rin_slang` | ★3 | Slang and internet culture |
| Sora | `sora_news` | ★3 | News and business Japanese |
| Aoi | `aoi_grammar` | ★4 | Grammar |
| Yui | `yui_kanji` | ★5 | Kanji |

Rarity sets how much detail each taught word gets. See
[Teaching depth](teaching.md#teaching-depth).

## Generated companions

A successful pull on the [Random banner](banners.md#random-banner) has the local
model invent a new companion. The pull decides rarity, not the model. Each gets a
`proc_<uuid>` ID and is stored in `procedural_characters`.

## Persona fields

Defined by `CompanionPersona` in `src/core/types/companion.ts`.

| Field | Use |
|---|---|
| `characterId`, `displayName`, `archetype`, `specialty`, `rarity` | Identity |
| `personality`, `teachingPhilosophy`, `speechStyle` | Chat prompt |
| `dailyRoutine` | [Time-of-day line](teaching.md#daily-routine) |
| `visualDesignPrompt` | Image prompt, in plain language. Changes made in the [Studio](art-and-lora.md#studio) replace it |
| `visualTags` | LoRA captions and LoRA prompts, as Danbooru tags |
| `backgroundStyle`, `backgroundScenePrompt` | Chat scene and splash art |

## Characters and instances

A character (`rin_slang`) is a persona. An instance (`inst_rin_slang`) is an owned
copy with its own relationship stats, outfit and voice lines.

## Add a built-in companion

1. Add the persona to `src/data/companions.ts`, and what she says around studying to
   `src/data/buddyLines.ts`.
2. Put `splash`, `sprite`, `scene` and `avatar` (`.webp`) in `public/characters/<id>/` and add
   her ID to `src/data/companionArt.ts`.
3. Add its ID to the banner roster in `src/data/gachaBanner.ts`.

## Collection, selling and copies

The **Collection** page (More menu, or the palette) lists every character. You can keep 30
different characters (`COLLECTION_LIMIT` in `src/lib/collection.ts`).

- **Copies.** Pulling a character you already have in the Standard Summon gives a copy, and
  the shards as before. Every copy after the first is a **skill point** in her skill tree:
  warm-hearted (+15% bond), show don't tell (an extra example per word), patient teacher,
  practice makes perfect, and devoted (+25% bond, +20% sell value). Skills are things she does:
  they are added to her prompt. Selling copies takes the latest skills back.
- **Selling.** Select any number of characters and sell them for shards. A spare copy pays
  more the more copies there are (up to double); the last copy pays the base: ★3 40, ★4 120,
  ★5 400. The sale is a widescreen farewell on a rainy street at night: a figure in a long
  coat pays and takes her, she walks away, and under the last lamp she stops to look back once
  (3D, or a 2D slideshow with Summon effects off; see [Banners](banners.md#summon-animations)).
- **Her chats** when she is sold: *stash* them (they are still there if she returns), *give*
  them to another companion, or *delete* them.
- **Auto-sell.** Tick *Sell automatically when pulled* on a card and every future copy of her
  is sold at once.
- **Full collection.** At 30 you are asked to make room; "Not now" dismisses it. A pull that
  goes over the limit cannot be dismissed: you choose who goes.
- **Several chats.** In the chat, *New chat* starts over and keeps the old one; *Chats* lists
  them. She is the same person in every chat: her bond, memories and skills are hers, and a new
  chat starts with a short reminder of what you said in the others.

These are kept in `settings.collection`.
