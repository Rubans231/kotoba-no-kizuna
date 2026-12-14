import { describe, expect, it } from 'vitest';
import { splitMaterial, usefulReading } from './cardGenerator';

describe('material', () => {
  it('is split at paragraphs, and otherwise at sentences', () => {
    expect(splitMaterial('  short  ')).toEqual(['short']);
    expect(splitMaterial('')).toEqual([]);
    expect(splitMaterial('aaaaaa\nbbbbbb', 10)).toEqual(['aaaaaa', 'bbbbbb']);
    expect(splitMaterial('One two. Three four five.', 12)[0]).toBe('One two.');
    const long = 'x'.repeat(25);
    expect(splitMaterial(long, 10).join('')).toBe(long);
  });
});

describe('readings', () => {
  it('are only kept where the script needs them', () => {
    expect(usefulReading('猫', 'ねこ')).toBe('ねこ');
    expect(usefulReading('привет', 'privet')).toBe('privet');
    expect(usefulReading('What is 100 °C?', 'Water boils.')).toBe('');
    expect(usefulReading('café', 'x')).toBe('');
  });
});
