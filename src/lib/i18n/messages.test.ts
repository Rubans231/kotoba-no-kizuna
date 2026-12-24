import { describe, expect, it } from 'vitest';
import { LANGUAGES } from './languages';
import { MESSAGES, translate } from './messages';

describe('translate', () => {
  it('uses the language, then English, then the key', () => {
    expect(translate('ja', 'page.home')).toBe('ホーム');
    expect(translate('pt', 'page.home')).toBe('Home');
    expect(translate('ja', 'no.such.key')).toBe('no.such.key');
  });
  it('fills in values', () => {
    expect(translate('es', 'go.to', { page: 'Tienda' })).toBe('Ir a Tienda');
  });
  it('has every English key in every language marked as translated', () => {
    for (const l of LANGUAGES.filter((x) => x.ui)) {
      expect(Object.keys(MESSAGES[l.code]).sort(), l.code).toEqual(Object.keys(MESSAGES.en).sort());
    }
  });
});
