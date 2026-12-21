import type { CompanionPersona } from '../../core/types/companion';
import { LANGUAGE_NAMES } from '../../core/types/subject';
import type { Subject } from '../../core/types/subject';
import type { Assignment, HandKind, Lecture, LectureTurn } from '../../core/types/lecture';
import { TEACHING_STYLES } from '../../data/teachingStyles';
import type { ModelMessage } from '../harness/loop';
import { ENGLISH_MARKER, mainText } from './translation';
import { languageOf } from '../i18n/languages';
import { modelLanguage, replyLanguage } from '../i18n';

/**
 * What the model is told in lecture mode. Plain text in her voice for the lessons;
 * JSON only where the app needs a shape (the plan, the homework, the grade).
 * Everything here is a pure function of its arguments, so it is tested.
 */
export interface Who {
  persona: CompanionPersona;
  subject: Subject;
  /** What is known to work for this player, already worded (src/lib/learner/known.ts). */
  learnerBlock?: string;
}

const user = (content: string): ModelMessage => ({ role: 'user', content });
const system = (content: string): ModelMessage => ({ role: 'system', content });

const translationName = (): string => languageOf(modelLanguage()).english;

/** How a language subject is taught: in the language, with the English kept apart. */
export function immersion(language: string, level: string): string {
  return (
    `The student is learning ${language}. TEACH IN ${language.toUpperCase()}: say everything, the explanations too, in ${language}, in words simple enough for ${level ? `level "${level}"` : 'a learner'}; when a word or point is new, explain it with easier ${language}, not with English. ` +
    `Every ${language} word or sentence is written in its own script${language === 'Japanese' ? ', with the reading in kana in parentheses after any kanji the student may not know' : ''}. ` +
    `Then, after your ${language}, put a line containing exactly ${ENGLISH_MARKER} and below it the full translation of what you said into ${translationName()}. The translation is for the student to check against; never mix the translation into the ${language} part.`
  );
}

/** The teacher: who she is and how she teaches, in every prompt. */
export function teacherBlock({ persona, subject, learnerBlock }: Who): string {
  const language = subject.language ? LANGUAGE_NAMES[subject.language] ?? subject.language : '';
  return [
    `You are ${persona.displayName}, teaching a live lecture to one student. Stay in character at all times.`,
    `PERSONALITY: ${persona.personality}`,
    `HOW YOU SPEAK: ${persona.speechStyle}`,
    `YOUR PHILOSOPHY: ${persona.teachingPhilosophy}`,
    `YOUR METHOD for this subject: ${TEACHING_STYLES[persona.archetype].instructions}`,
    `SUBJECT: ${subject.name}.${subject.level ? ` Level: ${subject.level}.` : ''}${subject.description ? ` The student's goal: ${subject.description}` : ''}`,
    language ? immersion(language, subject.level) : '',
    replyLanguage(),
    'Be accurate. If you are not sure of something, say so plainly instead of making it up. Never flatter the student: be warm, but say what is wrong.',
    learnerBlock ? learnerBlock : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const SIZES = { short: 3, normal: 5, long: 8 } as const;

/** Asks for the plan of a lecture on a topic: JSON. `material` is what the student gave to learn from. */
export function planMessages(who: Who, topic: string, sections: number, material: string): ModelMessage[] {
  const count = Object.values(SIZES).includes(sections as 3 | 5 | 8) ? sections : Math.min(10, Math.max(2, sections));
  return [
    system(
      `${teacherBlock(who)}\n\nYou are about to give a lecture. Plan it. Reply with ONLY a JSON object, no other text:\n` +
        `{"title": "a short title", "opening": "what you say to start the class: greet the student in your own voice and say in 2-3 sentences what you will cover (no more than 60 words; in a language subject follow the language rule above, the English after its marker line inside the same string)", ` +
        `"objectives": ["2-4 things the student will be able to do afterwards"], ` +
        `"sections": [{"title": "short title of the part", "points": ["2-4 things this part must get across"]}]}\n` +
        `Exactly ${count} sections, in the order they should be taught, each building on the last.` +
        (material ? `\n\nMATERIAL the student gave you; stick to it where it covers the topic:\n${material}` : ''),
    ),
    user(`The topic of today's lecture: ${topic}`),
  ];
}

/** What is said so far, shortened to `maxChars` from the oldest end. */
export function transcriptText(turns: LectureTurn[], maxChars: number): string {
  const lines = turns.map((t) => `${t.who === 'teacher' ? 'YOU' : 'STUDENT'}${t.kind === 'hand' ? ' (raised a hand)' : ''}: ${mainText(t.text)}`);
  const kept: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (used + lines[i].length > maxChars && kept.length > 0) break;
    kept.unshift(lines[i].slice(0, maxChars));
    used += lines[i].length;
  }
  return kept.join('\n\n');
}

function outlineText(lecture: Lecture, current: number): string {
  return lecture.sections.map((s, i) => `${i === current ? '>> ' : '   '}${i + 1}. ${s.title}${s.points.length ? ` (${s.points.join('; ')})` : ''}`).join('\n');
}

/** Teaches section `index` of a lecture. */
export function sectionMessages(who: Who, lecture: Lecture, index: number, turns: LectureTurn[], material: string, maxChars: number): ModelMessage[] {
  const section = lecture.sections[index];
  const last = index === lecture.sections.length - 1;
  const interjections = turns.filter((t) => t.who === 'student' && t.kind === 'hand');
  return [
    system(
      `${teacherBlock(who)}\n\nLECTURE: "${lecture.title}". Objectives: ${lecture.objectives.join('; ') || 'as planned'}.\nOUTLINE (you are teaching the one marked >>):\n${outlineText(lecture, index)}\n\n` +
        `Teach this section now, as speech to the student, in your own voice. Between 150 and 250 words. Plain paragraphs; a short list with "-" only if it helps; no headings, no markdown, no stage directions.\n` +
        `Cover the points of the section with at least one concrete example. ` +
        (index === 0 ? 'The class has just begun and you have greeted the student already; do not greet again. ' : 'Connect it to what you said before in one sentence; do not repeat it. ') +
        (interjections.length ? 'The student has spoken up during this lecture; if what they said bears on this part, use it and say it was theirs. ' : '') +
        (last ? 'This is the last section: end it with one sentence that closes the lesson, but do not recap yet. ' : 'End with a single short question or a pointer to what comes next, not a summary. ') +
        (material ? `\n\nMATERIAL the student gave you; use it where it fits and say which part:\n${material}` : '') +
        (turns.length ? `\n\nWHAT HAS BEEN SAID SO FAR:\n${transcriptText(turns, maxChars)}` : ''),
    ),
    user(`Teach section ${index + 1}: ${section.title}.`),
  ];
}

/** The student raises a hand: answers a question, or answers an opinion. */
export function handMessages(who: Who, lecture: Lecture, kind: HandKind, said: string, turns: LectureTurn[], material: string, maxChars: number): ModelMessage[] {
  const at = Math.max(0, Math.min(lecture.sections.length - 1, lecture.position - 1));
  const done = lecture.status === 'done';
  const how =
    kind === 'question'
      ? 'The student asks a QUESTION. Answer it directly and correctly first, then check in one sentence that it made sense. If it is off topic but harmless, answer briefly and bring it back to the lesson. If the question rests on a mistake, say so kindly.'
      : "The student shares an OPINION or an idea. Take it seriously: say what is right about it, and where it is weak or wrong, say that and why, with evidence. Don't just agree. Ask them one question about it if there is something worth probing.";
  return [
    system(
      `${teacherBlock(who)}\n\nLECTURE: "${lecture.title}".\nOUTLINE:\n${outlineText(lecture, at)}\n` +
        (done ? 'The lecture is over; the student speaks after class.\n' : `You have taught up to section ${lecture.position} of ${lecture.sections.length}; the lecture pauses while you answer.\n`) +
        `\n${how}\nBetween 60 and 150 words, in your own voice, plain text. ` +
        (done ? '' : 'End by saying you will go on with the lesson when they are ready. ') +
        (material ? `\n\nMATERIAL the student gave you:\n${material}` : '') +
        (turns.length ? `\n\nWHAT HAS BEEN SAID SO FAR:\n${transcriptText(turns, maxChars)}` : ''),
    ),
    user(`${kind === 'question' ? 'My question' : 'What I think'}: ${said}`),
  ];
}

/** The close of a lecture: a short recap, and what to do next. */
export function recapMessages(who: Who, lecture: Lecture, turns: LectureTurn[], maxChars: number): ModelMessage[] {
  return [
    system(
      `${teacherBlock(who)}\n\nLECTURE: "${lecture.title}", now finished.\nOUTLINE:\n${outlineText(lecture, -1)}\n\n` +
        'Close the class. In your own voice, between 80 and 140 words: the three or four things to remember, in order, and one thing the student asked or said that you liked, if there was one. ' +
        'Then tell them you are giving homework. Plain text, no markdown.' +
        `\n\nWHAT HAS BEEN SAID:\n${transcriptText(turns, maxChars)}`,
    ),
    user('Close the class.'),
  ];
}

const KIND_HELP =
  '"short_answer" (a few sentences), "essay" (a developed answer of a few paragraphs), "exercise" (problems or tasks to work through, with the working shown), "reflection" (how the student thinks or feels about the topic, with reasons)';

/** Homework. With a lecture, about what it taught; without, about `topic`. JSON. */
export function homeworkMessages(who: Who, count: number, topic: string, lecture: Lecture | null, turns: LectureTurn[], maxChars: number): ModelMessage[] {
  return [
    system(
      `${teacherBlock(who)}\n\nSet the student homework${lecture ? ` on your lecture "${lecture.title}"` : ` on: ${topic}`}.\n` +
        `Give exactly ${count} assignment${count === 1 ? '' : 's'}, each different in kind where you can, each doable in 10 to 30 minutes by someone who attended. They must be answerable by writing, and instructions must say clearly what a good answer contains.\n` +
        `Reply with ONLY JSON, no other text: {"assignments": [{"title": "...", "instructions": "what to do, written to the student in your own voice (in a language subject follow the language rule above, with the English after its marker line inside the same string)", "kind": ${KIND_HELP}, "days": days until due, 1 to 14}]}` +
        (lecture ? `\n\nWHAT HAS BEEN SAID:\n${transcriptText(turns, maxChars)}` : ''),
    ),
    user(`Set the homework.`),
  ];
}

/** Grades an answer. JSON. */
export function gradeMessages(who: Who, assignment: Assignment, answer: string, attempt: number): ModelMessage[] {
  return [
    system(
      `${teacherBlock(who)}\n\nYou are grading homework you set. Be fair and exact: judge the answer against what the assignment asked, for correctness first, then completeness, then clarity. ` +
        `Do not give credit for length or confidence. A wrong answer is wrong however nicely it is written. 90+ is excellent and rare; 70 is solid; 50 has real gaps; below 30 is mostly wrong or empty.\n` +
        `Reply with ONLY JSON, no other text: {"score": 0-100, "feedback": "3 to 6 sentences to the student in your own voice: what they got right, what is wrong and why, how to fix it (in a language subject follow the language rule above, with the English after its marker line inside the same string)", "strengths": ["up to 3 short points"], "fixes": ["up to 3 short, specific things to correct"]}` +
        (attempt > 1 ? `\nThis is attempt ${attempt}; say whether it is better than before.` : ''),
    ),
    user(`ASSIGNMENT: ${assignment.title}\n${assignment.instructions}\n\nSTUDENT'S ANSWER:\n${answer}`),
  ];
}
