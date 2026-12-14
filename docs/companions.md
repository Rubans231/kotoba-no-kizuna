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
