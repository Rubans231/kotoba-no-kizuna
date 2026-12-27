import { describe, expect, it } from 'vitest';
import { aboutThem, genderNote, genderOf, isWanted, lookTags, nextGender, soloTags } from './gender';

const her = { displayName: 'Mio', visualTags: 'blue hair, long hair' };
const him = { displayName: 'Kai', visualTags: '1boy, male focus, black hair' };

describe('companions who are men', () => {
  it('are known by their tags; everyone from before is a woman', () => {
    expect([genderOf(her), genderOf(him), genderOf(null)]).toEqual(['female', 'male', 'female']);
  });

  it('are as many as the player wants', () => {
    const rolls = (share: number) => Array.from({ length: 100 }, (_, i) => nextGender(share, () => i / 100)).filter((g) => g === 'male').length;
    expect([rolls(0), rolls(0.2), rolls(1)]).toEqual([0, 20, 100]);
    expect([isWanted(him, 0), isWanted(him, 0.2), isWanted(her, 0.9), isWanted(her, 1)]).toEqual([false, true, true, false]);
  });

  it('are drawn as men', () => {
    expect(lookTags('1girl, solo, black hair, suit', 'male')).toBe('1boy, male focus, black hair, suit');
    expect(lookTags(him.visualTags, 'male')).toBe(him.visualTags);
    expect(lookTags(her.visualTags, 'female')).toBe(her.visualTags);
    expect(soloTags(him.visualTags)).toBe('1boy, solo, male focus, black hair');
    expect(soloTags(her.visualTags)).toBe('1girl, solo, blue hair, long hair');
  });

  it('are spoken of as men, in prompts and in the interface', () => {
    expect(genderNote(her)).toBe('');
    expect(genderNote(him)).toContain('Kai is a man');
    const said: [string, string][] = [
      ['Talk with her', 'Talk with him'],
      ['Hear her voice', 'Hear his voice'],
      ['How she teaches', 'How he teaches'],
      ['You and her · bond level 3', 'You and him · bond level 3'],
      ["Bet her on one more spin - win and she's replaced by someone new, lose and she's gone", "Bet him on one more spin - win and he's replaced by someone new, lose and he's gone"],
      ['Hers alone. Each for each of her replies, for a copy of her. Higher', 'His alone. Each for each of his replies, for a copy of him. Higher'],
      ['Outdrink her and she comes home with you.', 'Outdrink him and he comes home with you.'],
      ['No art of her yet.', 'No art of him yet.'],
      ['Do you like her?', 'Do you like him?'],
    ];
    for (const [text, his] of said) {
      expect(aboutThem(text, him)).toBe(his);
      expect(aboutThem(text, her)).toBe(text);
    }
  });
});
