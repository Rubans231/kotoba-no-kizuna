import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../lib/i18n/languages';
import { MESSAGES } from '../lib/i18n/messages';
import { TOUR } from './tour';

describe('the tour', () => {
  it('has a title and a body, in every translated language, for every step', () => {
    for (const l of LANGUAGES.filter((x) => x.ui)) {
      for (const step of TOUR) {
        expect(MESSAGES[l.code][`tour.${step.id}.title`], `${l.code} ${step.id}`).toBeTruthy();
        expect(MESSAGES[l.code][`tour.${step.id}.body`], `${l.code} ${step.id}`).toBeTruthy();
      }
    }
  });
  it('starts and ends without a page to visit', () => {
    expect(TOUR[0].tab).toBeUndefined();
    expect(TOUR[TOUR.length - 1].tab).toBeUndefined();
  });
});
