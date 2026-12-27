# Teaching and review

## Immersion

In a language subject, whatever a character says is in that language, at the subject's level
(`Subject.level`; very short and simple at a beginner's level: "beginner", N5/N4, A1/A2,
HSK 1–2), with how it is read (kana for Japanese, pinyin for Chinese) and what it means in
English kept beside it. The app's own interface (buttons, menus, settings, errors) stays in
English, and so does everything for a subject that isn't a language. The rules for the
prompts and the checks on what comes back are in `src/lib/immersion.ts` (tested).

| Where | How it is shown |
|---|---|
| Chat replies | All in the language; the translation button and furigana as before. A reply that slipped into English is asked for again once |
| The headmaster | In the active subject's language, with the English as the message's translation; reminded once if he slips into English |
| Stories and moments | Every line, the title and the quizzes in the language, the reading and meaning under them ([Stories](stories.md)) |
| Lectures and homework | In the language, the English after its marker line ([Lectures](lectures.md)) |
| The favourite's greetings and cheers | In the language, reading and meaning under them ([Profile](profile.md)) |
| The home page and study breaks | Her hand-written lines: her own in Japanese, anyone's in Chinese, Korean, Spanish, French and German, English otherwise |
| The bar | Her lines in the language ([Banners](banners.md)) |
| Murmurs | In the language (aizuchi for Japanese) |
| Her diary | In the language, on her character sheet; her storyline stays in English for the prompts |
| The city | People, signs, and the companions' quests with their menus, buttons and what to do next, in the language ([World](world.md)) |

Under the lines, the reading and the meaning follow the stories' **かな / EN** buttons
(`settings.storyText`) everywhere (`src/features/shell/SaidText.tsx`). The chat's tools are on all of them, and in the
stories, lectures, homework and the city's conversations (`src/features/words/LearnText.tsx`):
**Words** sets the words apart (for Japanese coloured by kind, with the dictionary; in other
languages the model explains them), **Furigana** shows the readings over kanji, and anything
selected can be explained.

What was written ahead in English (cheers, bar lines, murmurs, moments, today's diary) records
the language it is in and is written again in the background when it doesn't match the
subject's; the old one is used until the new one is there. Switching the active subject to
another language writes them again in that one.

## What happens in a chat turn

For Japanese. Other subjects use a shorter prompt; see [Subjects](subjects.md).

1. `buildSystemPrompt` combines the persona, relationship stats, up to 40 known
   words, time of day, enabled [abilities](abilities.md), and what is
   [known about how you learn](learning.md).
2. `send_chat_message` sends it to the model server. The output is constrained to
   `{ speech, delivery, expression, translation, vocab_introduced[], relationship_delta{},
   player_state, answer_check }`. `expression` picks her face in the chat; the last two are
   [observations](learning.md#what-is-measured) about your message.
3. Each taught word becomes a card in the companion's [deck](study.md). For a word you
   already have, only missing details are filled in.
4. The relationship changes are applied.
5. Ability unlocks and [commissions](commissions.md) are updated.

## Teaching depth

| Rarity | Details per word |
|---|---|
| ★3 | Word, reading, meaning |
| ★4 | Adds a usage note |
| ★5 | Adds a usage note, a memory hook and 2-4 related words |

The Deep Teaching ability gives every companion ★5 depth.

`translation` and `meaning` cannot contain Japanese script; the output constraint
enforces it. `nuance` and `mnemonic` may quote individual words or kanji.

## Relationship

Each owned companion has seven stats from 0 to 100. All start at 10 except
`sharedMemories`, which starts at 0.

| Stat | Rises when |
|---|---|
| `affection` | The exchange is warm |
| `trust` | You admit confusion and get support |
| `respect` | You show you understood something taught |
| `comfort` | You chat about everyday things |
| `friendship` | You keep talking |
| `studyCompatibility` | The teaching style works for you |
| `sharedMemories` | A turn is especially memorable |

Bond level = `floor(average / 20) + 1`, from 1 to 6. It unlocks
[abilities](abilities.md).

## Daily routine

The prompt includes the companion's current activity, by local time.

| Block | Hours |
|---|---|
| Morning | 05:00-11:00 |
| Afternoon | 11:00-17:00 |
| Evening | 17:00-22:00 |
| Late night | 22:00-05:00 |

## Review

Taught words become cards in the companion's deck. See [Study](study.md).
