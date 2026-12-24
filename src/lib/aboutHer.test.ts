import { describe, expect, it } from 'vitest';
import { aboutHer } from './companionStatus';

describe('her routine, about her', () => {
  it('turns what is written to her into what is said about her', () => {
    expect(aboutHer('You are half-watching a stream while doodling in the margins of your notebook.')).toBe("She's half-watching a stream while doodling in the margins of her notebook.");
    expect(aboutHer("Reading, telling yourself you're done soon.")).toBe("Reading, telling herself she's done soon.");
  });
});
