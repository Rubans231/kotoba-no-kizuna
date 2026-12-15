import { describe, expect, it } from 'vitest';
import { withoutFaceTags } from './expressionFrames';

describe('withoutFaceTags', () => {
  it('keeps who she is and drops what her face does', () => {
    const rin = 'short hair, orange hair, messy hair, hair streak, grin, one eye closed, oversized hoodie, smiling';
    expect(withoutFaceTags(rin)).toBe('short hair, orange hair, messy hair, hair streak, oversized hoodie');
    expect(withoutFaceTags('long hair, gentle expression, holding book')).toBe('long hair, holding book');
  });
});
