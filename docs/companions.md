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

**Women and men.** **Settings > Companions > New companions** sets how many of them are men:
20% unless you change it, from only women to only men (`settings.maleShare`). It is a roll of the
dice for each one. A few are made ahead, so a change shows after those; at either end it holds at
once (whoever you no longer want waits, in case you change your mind). Those you have stay as
they are. A man's look tags begin with `1boy`, and that is what says so everywhere
(`src/lib/gender.ts`): his art and LoRA captions, his voice, the prompts and the interface's words.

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
  the shards as before. Every copy after the first gives her 200 **resonance**, which grows her
  own talents (see [Talents](talents.md)).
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

## Feelings, time, and conversations that go on

- **How she's treated.** Before she says anything, the model judges your message
  (`player_tone`: kind, neutral, playful, rude, hostile, lewd, apologetic), so her line and her
  face follow from it. Rude, hostile or lewd: she reacts as someone with her personality would
  (hurt, cold, offended, sharp), doesn't teach that turn, and the bond drops. She stays cooler
  until you apologize, or for a day (`src/lib/conduct.ts`); the app makes sure an insult never
  gets a smile. Friendly teasing is fine.
- **Time passes for her.** She knows the time, how long since you talked, and what she did
  meanwhile: a diary of a few lines a day per companion, written in the background (group
  "Their days"), each day following on from the last, with a storyline of her own that moves
  along (`src/lib/life.ts`). After a long time away she greets you first, in her own way.
  In a language subject she writes her diary in the language, at your level, with its reading
  and meaning (on her character sheet).
- **Auto** (the switch in the chat header). You don't have to answer every line: when you're
  quiet, once she has finished speaking and you aren't typing or talking, she goes on by
  herself a few steps; after a question she asks again, more simply, then checks whether you
  really don't want to answer, then lets it go in her own way and moves on, and waits for you
  (`src/lib/autoTalk.ts`). These notes of silence are sent to the model in [brackets] and never
  shown in the chat. Auto works in a spoken conversation too.

  You can cut in at any time: start typing, or start speaking in a spoken conversation, while
  she is writing one of these, and she stops and listens. What she was writing is dropped. Her
  answer to something you said is never cut off.
