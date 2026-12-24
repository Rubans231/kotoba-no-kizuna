# Study

Decks of cards for any topic, reviewed at growing intervals.

## Home

The sidebar holds the navigation, quick sessions and every deck with what is left today:
new, learning and to review. The main page shows today's numbers, the streak, a heatmap and
how far along each topic is. Click a deck to study it or change its options.

| Quick session | Contents |
|---|---|
| Everything due | All decks |
| Just 5 minutes | The same, and offers to stop after 5 minutes |
| Tricky cards | The 20 hardest cards, as extra practice |

## Decks and cards

Make one deck per topic, with subdecks for its parts. Studying a deck includes its
subdecks, and its daily limits cap them.

The **Decks** page (in the sidebar, or the Decks heading above the deck list) lists every deck
as a tree. Open a row's arrow for its description, all its tags with how many cards have
each, and its subdecks; the row itself shows the card count, progress, what is due and the
most used tags, with a Study button. Search by name or description, or click a tag to show
only the decks whose own cards have it. Opening a deck there shows its page, with a way back
to the list. The home page no longer shows decks; its Decks widget links here.

A card has a front and a back, and optionally a reading, notes, a memory hook and tags. Ways to
add cards:

| | |
|---|---|
| Chat | Words a companion teaches go to her own deck under Japanese |
| **Add → Write** | By hand |
| **Add → Generate** | The local model writes them from text you paste or open, or from what it knows about the topic. You check them before they are added |

### Search

**Browse** finds, sorts and edits cards, and changes many at once.

| Type | Finds |
|---|---|
| `water` | Cards that contain it anywhere |
| `"to eat"` | Those exact words |
| `deck:kanji`, `tag:verb` | By deck or tag |
| `is:new`, `is:learning`, `is:review`, `is:due`, `is:suspended` | By state |
| `-tag:verb` | Everything else |

## Sessions

| Key | Does |
|---|---|
| Space, Enter | Show the answer; then rate it Good |
| r | Hear the card, with [voices](voices.md) installed |
| 1-4 | Again, Hard, Good, Easy |
| Ctrl+Z | Undo |
| E, B, S | Edit; hide until tomorrow; suspend |

**Custom study** on a deck practises what you recently forgot, the hardest cards, or those due
soonest. Practice counts for the streak but doesn't change the schedule.

## Options

Set for every deck in **Settings → Study**, or for one under its **Options**. A deck inherits
what it doesn't set from the deck above it. Defined in `src/core/types/study.ts`.

| Option | Default | Why |
|---|---|---|
| New cards a day | 20 | Each one brings several reviews over the next weeks |
| Most reviews a day | 200 | Skipped reviews turn into forgotten cards |
| Wanted retention | 90% | 95% takes about twice the reviews |
| Learning steps | 1m 10m | A new card comes back twice on its first day |
| Order | Mixed | Mixing topics feels harder and is remembered better |
| Type the answer | Off | |
| Seconds per card, minutes per session | Off | |
| Leech after | 8 lapses | Better to rewrite a card than to keep forgetting it |

## Schedule

Cards are scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), the
algorithm Anki offers. It estimates for each card how likely you still know it, and shows it
when that falls to the wanted retention. Answers are never used to train it; it runs with its
published parameters.

Words learned when the app still used SM-2 were converted and keep their due dates.

## Streak

A day counts when you answered at least one card. It starts at 4:00, and one missed day in seven
doesn't break the streak. Both can be changed in **Settings → App**.

## Pomodoro

Start the timer in the sidebar. A break never interrupts a card: it begins after you rate it.
Lengths and sound are in **Settings → Timer**.

## Code

| File | Role |
|---|---|
| `src/lib/study/` | Scheduling, daily limits, search, streak and statistics, without UI. Tested by `pnpm test` |
| `src/lib/studyActions.ts` | Every change to decks, cards and reviews |
| `src/lib/cardGenerator.ts` | Cards from material |
| `src/features/study/useStudySession.ts` | The course of a session |
