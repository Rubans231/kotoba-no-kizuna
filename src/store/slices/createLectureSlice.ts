import type { StateCreator } from 'zustand';
import type { Assignment, Lecture, LectureTurn } from '../../core/types/lecture';

/** What a lecture is doing now; not kept. */
export interface LectureActivity {
  /** Things waiting for the teacher, the one she is on included. */
  pending: number;
  status: string | null;
  error: string | null;
}

export interface LectureSlice {
  /** Newest first. */
  lectures: Lecture[];
  /** Oldest first, by lecture. */
  lectureTurns: Record<string, LectureTurn[]>;
  assignments: Assignment[];
  lectureActivity: Record<string, LectureActivity>;
  /** The lecture open on the Lecture page. */
  openLectureId: string | null;
  /** The assignment open on the Homework page. */
  openAssignmentId: string | null;
  setLectureData: (data: { lectures: Lecture[]; turns: LectureTurn[]; assignments: Assignment[] }) => void;
  putLecture: (lecture: Lecture) => void;
  removeLecture: (id: string) => void;
  removeLecturesOf: (subjectId: string) => void;
  addLectureTurn: (turn: LectureTurn) => void;
  putAssignment: (assignment: Assignment) => void;
  removeAssignment: (id: string) => void;
  patchLectureActivity: (id: string, patch: Partial<LectureActivity>) => void;
  setOpenLectureId: (id: string | null) => void;
  setOpenAssignmentId: (id: string | null) => void;
}

const IDLE: LectureActivity = { pending: 0, status: null, error: null };
const byTime = (a: Lecture, b: Lecture) => b.createdAt.localeCompare(a.createdAt);

export const createLectureSlice: StateCreator<LectureSlice> = (set) => ({
  lectures: [],
  lectureTurns: {},
  assignments: [],
  lectureActivity: {},
  openLectureId: null,
  openAssignmentId: null,
  setLectureData: ({ lectures, turns, assignments }) => {
    const grouped: Record<string, LectureTurn[]> = {};
    for (const turn of turns) (grouped[turn.lectureId] ??= []).push(turn);
    set({ lectures, lectureTurns: grouped, assignments });
  },
  putLecture: (lecture) => set((s) => ({ lectures: (s.lectures.some((l) => l.id === lecture.id) ? s.lectures.map((l) => (l.id === lecture.id ? lecture : l)) : [lecture, ...s.lectures]).sort(byTime) })),
  removeLecture: (id) =>
    set((s) => {
      const { [id]: _gone, ...turns } = s.lectureTurns;
      return { lectures: s.lectures.filter((l) => l.id !== id), lectureTurns: turns, assignments: s.assignments.filter((a) => a.lectureId !== id), openLectureId: s.openLectureId === id ? null : s.openLectureId };
    }),
  removeLecturesOf: (subjectId) =>
    set((s) => {
      const gone = new Set(s.lectures.filter((l) => l.subjectId === subjectId).map((l) => l.id));
      return {
        lectures: s.lectures.filter((l) => !gone.has(l.id)),
        lectureTurns: Object.fromEntries(Object.entries(s.lectureTurns).filter(([id]) => !gone.has(id))),
        assignments: s.assignments.filter((a) => a.subjectId !== subjectId),
        openLectureId: s.openLectureId && gone.has(s.openLectureId) ? null : s.openLectureId,
      };
    }),
  addLectureTurn: (turn) => set((s) => ({ lectureTurns: { ...s.lectureTurns, [turn.lectureId]: [...(s.lectureTurns[turn.lectureId] ?? []), turn] } })),
  putAssignment: (assignment) =>
    set((s) => ({ assignments: s.assignments.some((a) => a.id === assignment.id) ? s.assignments.map((a) => (a.id === assignment.id ? assignment : a)) : [assignment, ...s.assignments] })),
  removeAssignment: (id) => set((s) => ({ assignments: s.assignments.filter((a) => a.id !== id), openAssignmentId: s.openAssignmentId === id ? null : s.openAssignmentId })),
  patchLectureActivity: (id, patch) =>
    set((s) => ({ lectureActivity: { ...s.lectureActivity, [id]: { ...IDLE, ...s.lectureActivity[id], ...patch } } })),
  setOpenLectureId: (id) => set({ openLectureId: id }),
  setOpenAssignmentId: (id) => set({ openAssignmentId: id }),
});
