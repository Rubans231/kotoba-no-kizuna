# How the app learns about you

Companions and the headmaster teach with what is known to work for you, and only that.
Nothing about you is guessed: a statement is made only once your own results show it
clearly. See them in **Stats > How you learn**, each with what it rests on.

## What is measured

| From | What | Kept |
|---|---|---|
| Flashcard reviews | Whether you remembered a learned card when it was due. Practice and learning steps don't count | `review_log` |
| Every companion reply | How your last message showed you to be: unclear, engaged, pleased, confused, frustrated or bored. **Unclear** unless your words clearly show it; a short or plain message is unclear | `learning_observations` |
| Check questions | About every fifth turn, a companion asks about something taught a few turns earlier. Whether your answer was right, partly right or wrong | `learning_observations` |

With each observation, the app keeps what you were reacting to: how long the companion's
turn before was, how many words it taught, and how long the conversation had gone on.

## What can be found

| Question | Compares |
|---|---|
| Do memory hooks help? | Cards with a mnemonic against cards without |
| Do notes and examples help? | Cards with notes against cards without |
| Who teaches you best? | Cards each companion taught against the others' |
| When do you remember best? | Reviews in the morning, afternoon, evening or late at night against the rest |
| When do you tire? | The first 40 reviews of a day against the ones after |
| Do long turns confuse you? | Confused or frustrated after turns of 400 characters or more against shorter ones |
| Too many words at once? | The same after turns that taught several words against one or none |
| When does attention drop? | Right answers to checks after 20 minutes of conversation against before |
| Who suits you? | How often you are pleased with each companion, and how well you answer her checks |

## When something is said

All three must hold:

- at least 30 cases on each side
- at least 8 percentage points apart
- a two-proportion z-test at 99%: a difference that large would almost never come from chance

Only the last 120 days count, so what is said follows you as you change. Until something
holds, Stats shows how much evidence there is so far, and the companions get nothing.

The rules are in `src/lib/learner/stats.ts`, the comparisons in
`src/lib/learner/findings.ts`. The tests in `findings.test.ts` check that noise, little
evidence and old evidence say nothing.
