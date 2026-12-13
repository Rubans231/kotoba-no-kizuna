# Teaching and review

## What happens in a chat turn

1. `buildSystemPrompt` combines the persona, relationship stats, up to 40 known
   words, time of day and enabled [abilities](abilities.md).
2. `send_chat_message` sends it to the model server. The output is constrained to
   `{ speech, translation, vocab_introduced[], relationship_delta{} }`.
3. Each taught word is saved to the dictionary and, if new, to the review deck.
   Existing details are never replaced with empty ones.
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

New words are due immediately. The Review tab shows due cards; flip one and grade
your recall. Scheduling uses SM-2
(`src/features/language-engine/utils/srsAlgorithm.ts`).

| Result | Next review |
|---|---|
| Grade below 3 | 1 day, and progress resets |
| First success | 1 day |
| Second success | 6 days |
| Later successes | Previous interval × ease factor |

The ease factor starts at 2.5 and never drops below 1.3.
