import { useBoundStore } from '../../store/useBoundStore';
import type { Assignment, HandKind, Lecture, LectureTurn, TurnKind } from '../../core/types/lecture';
import type { Subject } from '../../core/types/subject';
import { charsFor } from '../harness/budget';
import { askModel, contextTokens } from '../harness/model';
import type { ModelMessage } from '../harness/loop';
import { findingsForPrompt } from '../learner/known';
import { currentFindings } from '../learner/known';
import { notify } from '../notify';
import { resolvePersona } from '../personaResolver';
import { splitPassages, rankPassages } from '../text/passages';
import { today } from '../today';
import { readsReplies, speakText } from '../voice/voices';
import * as db from './db';
import { dayAfter, fallbackOutline, LENGTHS, parseAssignments, parseGrade, parseOutline } from './parse';
import type { LectureLength } from './parse';
import { gradeMessages, handMessages, homeworkMessages, planMessages, recapMessages, sectionMessages } from './prompts';
import type { Who } from './prompts';
import { ENGLISH_MARKER, mainText } from './translation';

/**
 * Lecture mode. Everything a lecture does goes through one queue for that lecture,
 * so that a raised hand while the teacher is still talking waits for her turn
 * instead of interrupting the model, and nothing is said out of order.
 */
const chains = new Map<string, Promise<void>>();

const state = () => useBoundStore.getState();
const now = () => new Date().toISOString();
const activity = (id: string, patch: Parameters<ReturnType<typeof state>['patchLectureActivity']>[1]) => state().patchLectureActivity(id, patch);

/** Runs `task` after what the lecture is already doing; shows what it is. */
function enqueue(lectureId: string, status: string, task: () => Promise<void>): Promise<void> {
  const before = chains.get(lectureId) ?? Promise.resolve();
  activity(lectureId, { pending: (state().lectureActivity[lectureId]?.pending ?? 0) + 1, error: null });
  const next = before.then(async () => {
    activity(lectureId, { status });
    try {
      await task();
    } catch (err) {
      activity(lectureId, { error: err instanceof Error ? err.message : String(err) });
    } finally {
      const left = Math.max(0, (state().lectureActivity[lectureId]?.pending ?? 1) - 1);
      activity(lectureId, { pending: left, status: left > 0 ? state().lectureActivity[lectureId]?.status ?? null : null });
    }
  });
  chains.set(lectureId, next);
  return next;
}

/** Who teaches, from what is stored; throws if she or the subject is gone. */
function whoOf(lecture: Pick<Lecture, 'characterId' | 'subjectId'>): Who & { subject: Subject } {
  const store = state();
  const persona = resolvePersona(lecture.characterId, store.proceduralCharacters);
  const subject = store.subjects.find((s) => s.id === lecture.subjectId);
  if (!persona || !subject) throw new Error('The teacher or the subject is gone.');
  return { persona, subject, learnerBlock: findingsForPrompt(currentFindings()) };
}

/** Passages of the subject's material that fit `about`, as text for a prompt. */
function materialFor(subjectId: string, about: string, maxChars: number): string {
  const passages = state()
    .materials.filter((m) => m.subjectId === subjectId)
    .flatMap((m) => splitPassages(m.text).map((text) => ({ source: m.title, text })));
  let left = maxChars;
  const out: string[] = [];
  for (const { source, text } of rankPassages(passages, about, 4)) {
    if (text.length > left) break;
    left -= text.length;
    out.push(`<<${source}>>\n${text}`);
  }
  return out.join('\n\n');
}

async function say(messages: ModelMessage[], maxTokens: number): Promise<string> {
  // A language lecture says everything twice.
  const twice = messages.some((m) => typeof m.content === 'string' && m.content.includes(ENGLISH_MARKER));
  const reply = await askModel(messages, [], twice ? Math.round(maxTokens * 1.8) : maxTokens);
  const text = (reply.content ?? '').trim();
  if (!text) throw new Error('The model said nothing. Is the language model running?');
  return text;
}

/** Keeps a turn, shows it, and reads it aloud if replies are read aloud. */
function addTurn(lecture: Lecture, who: LectureTurn['who'], kind: TurnKind, section: number, text: string): LectureTurn {
  const turn: LectureTurn = { id: crypto.randomUUID(), lectureId: lecture.id, who, kind, section, text, createdAt: now() };
  state().addLectureTurn(turn);
  void db.insertTurn(turn);
  if (who === 'teacher' && readsReplies() && state().openLectureId === lecture.id && state().activeTab === 'lecture') speakText(turn.id, mainText(text), lecture.characterId, lecture.subjectId);
  return turn;
}

function change(lecture: Lecture, patch: Partial<Lecture>): Lecture {
  const next = { ...lecture, ...patch, updatedAt: now() };
  state().putLecture(next);
  void db.upsertLecture(next);
  return next;
}

const latest = (id: string): Lecture => {
  const lecture = state().lectures.find((l) => l.id === id);
  if (!lecture) throw new Error('This lecture is gone.');
  return lecture;
};

const turnsOf = (id: string) => state().lectureTurns[id] ?? [];

// ---------------------------------------------------------------------------
// The lecture
// ---------------------------------------------------------------------------

export interface StartOptions {
  subjectId: string;
  instanceId: string;
  topic: string;
  length: LectureLength;
}

/** Makes a lecture and plans it. Returns its id at once; the plan arrives as it is written. */
export function startLecture({ subjectId, instanceId, topic, length }: StartOptions): string {
  const store = state();
  const instance = store.companions[instanceId];
  if (!instance) throw new Error('Choose a companion to teach.');
  const id = crypto.randomUUID();
  const lecture: Lecture = {
    id, subjectId, instanceId, characterId: instance.characterId, topic: topic.trim(), title: topic.trim(), objectives: [], sections: [], position: 0, status: 'planning', createdAt: now(), updatedAt: now(),
  };
  store.putLecture(lecture);
  void db.upsertLecture(lecture);
  store.setOpenLectureId(id);
  void enqueue(id, 'Preparing the lecture...', async () => {
    const who = whoOf(lecture);
    const tokens = await contextTokens();
    const material = materialFor(subjectId, lecture.topic, charsFor(tokens * 0.25));
    const sections = LENGTHS[length];
    let raw = await say(planMessages(who, lecture.topic, sections, material), 1100);
    let outline = parseOutline(raw);
    if (!outline) {
      // Once more, shorter and stricter, before giving up on the model's plan.
      raw = await say([...planMessages(who, lecture.topic, sections, ''), { role: 'assistant', content: raw }, { role: 'user', content: 'That was not valid JSON. Reply with ONLY the JSON object.' }], 1100);
      outline = parseOutline(raw);
    }
    const plan = outline ?? fallbackOutline(lecture.topic, who.subject.topics, sections);
    const ready = change(lecture, { title: plan.title || lecture.topic, objectives: plan.objectives, sections: plan.sections, status: 'running' });
    addTurn(ready, 'teacher', 'lecture', -1, plan.opening || `Let's begin: today we look at ${ready.title}. We will go through ${plan.sections.length} parts, and you can raise your hand at any time.`);
  });
  return id;
}

/** Teaches the next section, or, after the last, closes the lecture with a recap and homework. */
export function continueLecture(id: string): Promise<void> {
  const lecture = latest(id);
  if (lecture.status === 'planning' || lecture.status === 'done') return Promise.resolve();
  const closing = lecture.position >= lecture.sections.length;
  return enqueue(id, closing ? 'Wrapping up...' : `Teaching: ${lecture.sections[lecture.position].title}...`, async () => {
    const current = latest(id);
    if (current.status !== 'running') return;
    if (current.position >= current.sections.length) return wrapUp(current);
    const who = whoOf(current);
    const tokens = await contextTokens();
    const section = current.sections[current.position];
    const material = materialFor(current.subjectId, `${current.topic} ${section.title} ${section.points.join(' ')}`, charsFor(tokens * 0.2));
    const text = await say(sectionMessages(who, current, current.position, turnsOf(id), material, charsFor(tokens * 0.3)), 800);
    // Position moves only once she has said it: a failure leaves the lecture where it was.
    addTurn(current, 'teacher', 'lecture', current.position, text);
    change(latest(id), { position: current.position + 1 });
  });
}

/** The student raises a hand. Shown at once; the teacher answers when she has finished what she is saying. */
export function raiseHand(id: string, said: string, kind: HandKind): Promise<void> {
  const text = said.trim();
  if (!text) return Promise.resolve();
  const lecture = latest(id);
  addTurn(lecture, 'student', 'hand', Math.max(0, lecture.position - 1), text);
  return enqueue(id, kind === 'question' ? 'Thinking about your question...' : 'Considering what you said...', async () => {
    const current = latest(id);
    const who = whoOf(current);
    const tokens = await contextTokens();
    const material = materialFor(current.subjectId, text, charsFor(tokens * 0.2));
    // Without what the student just said: it is the last message.
    const before = turnsOf(id).slice(0, -1);
    const answer = await say(handMessages(who, current, kind, text, before, material, charsFor(tokens * 0.3)), 600);
    addTurn(current, 'teacher', 'answer', Math.max(0, current.position - 1), answer);
  });
}

async function wrapUp(lecture: Lecture): Promise<void> {
  const who = whoOf(lecture);
  const tokens = await contextTokens();
  const recap = await say(recapMessages(who, lecture, turnsOf(lecture.id), charsFor(tokens * 0.35)), 500);
  addTurn(lecture, 'teacher', 'recap', lecture.sections.length - 1, recap);
  const done = change(latest(lecture.id), { status: 'done' });
  // Homework is part of the class, but the class is over even if it can't be set.
  try {
    const made = await assign(done, 2, done.topic);
    if (made.length) addTurn(done, 'teacher', 'homework', done.sections.length - 1, `Homework: ${made.map((a) => a.title).join('; ')}. You'll find it under Homework.`);
  } catch (err) {
    activity(done.id, { error: `The lecture is done, but homework couldn't be set: ${err instanceof Error ? err.message : String(err)} You can ask for it.` });
  }
}

/** Asks for homework on a lecture, at any time. */
export function askForHomework(id: string, count = 1): Promise<void> {
  return enqueue(id, 'Setting homework...', async () => {
    const lecture = latest(id);
    const made = await assign(lecture, count, lecture.topic);
    if (made.length) addTurn(lecture, 'teacher', 'homework', Math.max(0, lecture.position - 1), `Homework: ${made.map((a) => a.title).join('; ')}. You'll find it under Homework.`);
  });
}

export function deleteLectureNow(id: string): void {
  state().removeLecture(id);
  chains.delete(id);
  void db.deleteLecture(id);
}

// ---------------------------------------------------------------------------
// Homework
// ---------------------------------------------------------------------------

/** Has the teacher set `count` assignments, and keeps them. */
async function assign(lecture: Lecture | null, count: number, topic: string, target?: { subjectId: string; instanceId: string; characterId: string }): Promise<Assignment[]> {
  const base = lecture ?? target!;
  const who = whoOf(base);
  const tokens = await contextTokens();
  const messages = homeworkMessages(who, count, topic, lecture, lecture ? turnsOf(lecture.id) : [], charsFor(tokens * 0.3));
  let drafts = parseAssignments(await say(messages, 900), count);
  if (drafts.length === 0) drafts = parseAssignments(await say([...messages, { role: 'user', content: 'Reply with ONLY the JSON object, in the shape given.' }], 900), count);
  if (drafts.length === 0) throw new Error("The teacher's homework couldn't be read. Try again.");
  const day = today();
  const made = drafts.map((d): Assignment => ({
    id: crypto.randomUUID(), subjectId: base.subjectId, lectureId: lecture?.id ?? null, instanceId: base.instanceId, characterId: base.characterId, title: d.title, instructions: d.instructions,
    kind: d.kind, dueOn: dayAfter(day, d.days), status: 'open', answer: '', attempts: 0, score: null, feedback: '', createdAt: now(), submittedAt: null, gradedAt: null,
  }));
  for (const a of made) {
    state().putAssignment(a);
    await db.upsertAssignment(a);
  }
  notify({ kind: 'done', title: made.length === 1 ? `New homework: ${made[0].title}` : `${made.length} new homework assignments`, action: { label: 'Open', run: () => { state().setOpenAssignmentId(made[0].id); state().setActiveTab('homework'); } } });
  return made;
}

/** Homework on its own: asked for from the Homework page. Returns the assignments made. */
export async function requestAssignment(options: { subjectId: string; instanceId: string; topic: string; count: number }): Promise<Assignment[]> {
  const instance = state().companions[options.instanceId];
  if (!instance) throw new Error('Choose a companion to set it.');
  return assign(null, options.count, options.topic.trim() || state().subjects.find((s) => s.id === options.subjectId)?.name || 'the subject', {
    subjectId: options.subjectId, instanceId: options.instanceId, characterId: instance.characterId,
  });
}

/** Hands in an answer and has it graded. A failed grading leaves it handed in, to grade again. */
export async function submitAssignment(id: string, answer: string): Promise<void> {
  const found = state().assignments.find((a) => a.id === id);
  const text = answer.trim();
  if (!found || !text) return;
  const handed: Assignment = { ...found, status: 'submitted', answer: text, attempts: found.attempts + 1, submittedAt: now() };
  state().putAssignment(handed);
  await db.upsertAssignment(handed);
  await gradeAssignment(id);
}

export async function gradeAssignment(id: string): Promise<void> {
  const handed = state().assignments.find((a) => a.id === id);
  if (!handed || handed.status !== 'submitted') return;
  const who = whoOf(handed);
  const messages = gradeMessages(who, handed, handed.answer, handed.attempts);
  let grade = parseGrade(await say(messages, 700));
  if (!grade) grade = parseGrade(await say([...messages, { role: 'user', content: 'Reply with ONLY the JSON object, in the shape given.' }], 700));
  if (!grade) throw new Error("The grade couldn't be read. Try grading again.");
  const extra = [grade.strengths.length ? `Good: ${grade.strengths.join('; ')}.` : '', grade.fixes.length ? `To fix: ${grade.fixes.join('; ')}.` : ''].filter(Boolean).join('\n');
  const graded: Assignment = { ...handed, status: 'graded', score: grade.score, feedback: [grade.feedback, extra].filter(Boolean).join('\n\n'), gradedAt: now() };
  state().putAssignment(graded);
  await db.upsertAssignment(graded);
}

/** Back to open, to answer again; the last answer stays to start from. */
export function reopenAssignment(id: string): void {
  const a = state().assignments.find((x) => x.id === id);
  if (!a || a.status === 'open') return;
  const next: Assignment = { ...a, status: 'open' };
  state().putAssignment(next);
  void db.upsertAssignment(next);
}

export function deleteAssignmentNow(id: string): void {
  state().removeAssignment(id);
  void db.deleteAssignment(id);
}
