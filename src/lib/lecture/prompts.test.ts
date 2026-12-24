import { describe, expect, it } from 'vitest';
import { COMPANIONS } from '../../data/companions';
import type { Subject } from '../../core/types/subject';
import type { Assignment, Lecture, LectureTurn } from '../../core/types/lecture';
import { gradeMessages, handMessages, homeworkMessages, planMessages, recapMessages, sectionMessages, teacherBlock, transcriptText } from './prompts';

const persona = COMPANIONS['aoi_grammar'];
const subject: Subject = { id: 's', name: 'Japanese', description: 'Read manga', level: 'beginner', topics: [], language: 'ja', deckId: 'd', schedule: [], createdAt: '' };
const optics: Subject = { ...subject, name: 'Optics', language: '', description: '' };
const lecture: Lecture = {
  id: 'l', subjectId: 's', instanceId: 'i', characterId: persona.characterId, topic: 'Particles', title: 'Particles',
  objectives: ['Use は and が'], sections: [{ title: 'は', points: ['topic'] }, { title: 'が', points: ['subject'] }, { title: 'Contrast', points: [] }], position: 2, status: 'running', createdAt: '', updatedAt: '',
};
const turn = (who: 'teacher' | 'student', text: string, kind: LectureTurn['kind'] = 'lecture'): LectureTurn => ({ id: text, lectureId: 'l', who, kind, section: 0, text, createdAt: '' });
const who = { persona, subject };
const all = (m: { content: string | null }[]) => m.map((x) => x.content).join('\n');

describe('lecture prompts', () => {
  it('puts her character and method in front of everything', () => {
    const block = teacherBlock(who);
    expect(block).toContain(persona.displayName);
    expect(block).toContain(persona.speechStyle);
    expect(block).toContain('Japanese');
    expect(block).toContain('reading');
    expect(teacherBlock({ persona, subject: optics })).not.toContain('is learning');
  });

  it('asks for a plan of the right length as JSON', () => {
    const text = all(planMessages(who, 'Particles', 5, ''));
    expect(text).toContain('Exactly 5 sections');
    expect(text).toContain('ONLY a JSON object');
    expect(all(planMessages(who, 'x', 3, 'My notes'))).toContain('My notes');
  });

  it('teaches the section it is asked to, and says what the student said', () => {
    const turns = [turn('teacher', 'Welcome.'), turn('student', 'Is wa the same as ga?', 'hand')];
    const text = all(sectionMessages(who, lecture, 1, turns, '', 2000));
    expect(text).toContain('>> 2. が');
    expect(text).toContain('Is wa the same as ga?');
    expect(text).toContain('student has spoken up');
    expect(text).toContain('Teach section 2');
    expect(all(sectionMessages(who, lecture, 0, [], '', 2000))).toContain('do not greet again');
    expect(all(sectionMessages(who, lecture, 2, [], '', 2000))).toContain('last section');
  });

  it('answers a question differently from an opinion', () => {
    const q = all(handMessages(who, lecture, 'question', 'Why?', [], '', 2000));
    const o = all(handMessages(who, lecture, 'opinion', 'I think it is silly', [], '', 2000));
    expect(q).toContain('QUESTION');
    expect(o).toContain('OPINION');
    expect(o).toContain("Don't just agree");
    expect(q).toContain('go on with the lesson');
    expect(all(handMessages(who, { ...lecture, status: 'done' }, 'question', 'Why?', [], '', 2000))).toContain('after class');
  });

  it('shortens a long transcript from the old end, and keeps the last line whole enough', () => {
    const turns = Array.from({ length: 20 }, (_, i) => turn('teacher', `line ${i} ${'x'.repeat(100)}`));
    const text = transcriptText(turns, 500);
    expect(text).toContain('line 19');
    expect(text).not.toContain('line 0 ');
    expect(transcriptText([turn('student', 'hi', 'hand')], 500)).toContain('STUDENT (raised a hand): hi');
  });

  it('sets homework for a lecture or a topic, and grades with the assignment in view', () => {
    expect(all(homeworkMessages(who, 2, '', lecture, [], 500))).toContain('your lecture "Particles"');
    expect(all(homeworkMessages(who, 1, 'Kanji', null, [], 500))).toContain('on: Kanji');
    const a = { title: 'Explain', instructions: 'Write about は.' } as Assignment;
    const grade = all(gradeMessages(who, a, 'Wa marks the topic.', 2));
    expect(grade).toContain('Write about は.');
    expect(grade).toContain('Wa marks the topic.');
    expect(grade).toContain('attempt 2');
    expect(all(recapMessages(who, lecture, [turn('teacher', 'Hi')], 500))).toContain('giving homework');
  });
});

describe('language subjects', () => {
  it('are taught in the language, with the English kept apart', async () => {
    const { immersion } = await import('./prompts');
    const ja = immersion('Japanese', 'N5');
    expect(ja).toContain('TEACH IN JAPANESE');
    expect(ja).toContain('=== ENGLISH ===');
    expect(ja).toContain('kana');
    expect(immersion('Spanish', '')).not.toContain('kana');
  });
});
