import type { StateCreator } from 'zustand';
import type { Material, Subject } from '../../core/types/subject';

export interface SubjectSlice {
  /** Oldest first. */
  subjects: Subject[];
  materials: Material[];
  setSubjectData: (data: { subjects: Subject[]; materials: Material[] }) => void;
  putSubject: (subject: Subject) => void;
  removeSubject: (id: string) => void;
  addMaterial: (material: Material) => void;
  removeMaterial: (id: string) => void;
  /** The subject everything is about right now. */
  activeSubjectId: string | null;
  setActiveSubjectId: (id: string | null) => void;
  /** Offered instead of switching while the player is in the middle of something. */
  suggestedSubjectId: string | null;
  setSuggestedSubjectId: (id: string | null) => void;
  /** The subject open on the Subjects page. */
  openSubjectId: string | null;
  setOpenSubjectId: (id: string | null) => void;
}

export const createSubjectSlice: StateCreator<SubjectSlice> = (set) => ({
  subjects: [],
  materials: [],
  setSubjectData: (data) => set(data),
  putSubject: (subject) =>
    set((s) => ({
      subjects: s.subjects.some((other) => other.id === subject.id)
        ? s.subjects.map((other) => (other.id === subject.id ? subject : other))
        : [...s.subjects, subject],
    })),
  removeSubject: (id) =>
    set((s) => ({ subjects: s.subjects.filter((x) => x.id !== id), materials: s.materials.filter((m) => m.subjectId !== id) })),
  addMaterial: (material) => set((s) => ({ materials: [...s.materials, material] })),
  removeMaterial: (id) => set((s) => ({ materials: s.materials.filter((m) => m.id !== id) })),
  activeSubjectId: null,
  setActiveSubjectId: (id) => set({ activeSubjectId: id }),
  suggestedSubjectId: null,
  setSuggestedSubjectId: (id) => set({ suggestedSubjectId: id }),
  openSubjectId: null,
  setOpenSubjectId: (id) => set({ openSubjectId: id }),
});
