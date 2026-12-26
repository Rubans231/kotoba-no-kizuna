import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from './companion';
import type { PromptContext } from './companion';
import { COMPANIONS } from '../../data/companions';
import type { Subject } from './subject';

const subject = (language: string, level: string): Subject => ({ id: 's', name: language || 'History', description: '', level, topics: [], language, deckId: 'd', schedule: [], createdAt: '' });
const context = (s: Subject): PromptContext => ({
  relationshipStats: { affection: 0, trust: 0, respect: 0, comfort: 0, friendship: 0, studyCompatibility: 0, sharedMemories: 0 },
  knownVocab: [],
  subject: s,
  references: [],
  enabledEffects: [],
  learnerBlock: '',
});
const persona = Object.values(COMPANIONS)[0];

describe('what she says in chat', () => {
  it('in Japanese: all of it in Japanese at the learner\'s level, English only in the translation', () => {
    const prompt = buildSystemPrompt(persona, context(subject('ja', 'N5')));
    expect(prompt).toContain('ALL of it in Japanese, never in English, for a learner at level "N5"');
    expect(prompt).toContain('very short and simple sentences');
    expect(prompt).toContain('English goes only in "translation"');
    expect(prompt).not.toContain('a little English');
  });

  it('in another language: all of it in the language, at the level', () => {
    const prompt = buildSystemPrompt(persona, context(subject('es', 'B1')));
    expect(prompt).toContain('speech: what you say, all of it in Spanish, never in English, for a learner at level "B1"');
    expect(prompt).toContain('translation: the speech in natural English (English goes only here)');
    expect(prompt).not.toContain('mostly in');
  });

  it('in English for a subject that is not a language', () => {
    const prompt = buildSystemPrompt(persona, context(subject('', '')));
    expect(prompt).toContain('speech: what you say, in English.');
    expect(prompt).toContain('translation: an empty string');
  });
});
