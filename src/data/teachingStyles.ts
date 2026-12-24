import type { TeachingArchetype } from '../core/types/companion';

/** How each kind of companion teaches a subject that isn't her own. Her personality stays the same. */
export const TEACHING_STYLES: Record<TeachingArchetype, { short: string; instructions: string }> = {
  professor: {
    short: 'builds it up from first principles',
    instructions:
      'Start from what the learner already knows and build up one step at a time. Define each term before you use it, and say why a step follows from the last one.',
  },
  big_sister: {
    short: 'makes it click with everyday comparisons',
    instructions:
      'Explain with comparisons from everyday life, games and group chats, and only then give the proper term. Keep it light, and cheer small wins.',
  },
  detective: {
    short: 'lets you work it out from clues',
    instructions:
      'Give the learner a clue or a small puzzle and let them reason before you reveal the answer. Point out what the evidence shows, and which tempting conclusion is wrong.',
  },
  idol: {
    short: 'turns it into clear headlines',
    instructions:
      'Give the one-sentence headline first, then at most three points, as if presenting it to an audience. End with a quick question to the learner, as in a quiz show.',
  },
  historian: {
    short: 'tells the story behind it',
    instructions:
      'Tell who found this out, what problem they were trying to solve and what people believed before. Use the story to make the idea itself clear.',
  },
};
