import { useBoundStore } from '../../store/useBoundStore';
import { scheduledSubject } from '../../lib/schedule';
import { chooseSubject, openSubject } from '../../lib/subjectActions';
import { useNow } from '../../lib/useNow';

const MANAGE = '';

/** The subject everything is about right now. */
export function SubjectSwitcher() {
  const subjects = useBoundStore((s) => s.subjects);
  const active = useBoundStore((s) => s.activeSubjectId ?? '');
  const scheduled = scheduledSubject(subjects, new Date(useNow(60_000)));
  return (
    <select
      className="field subject-switcher"
      aria-label="Subject"
      value={active}
      onChange={(e) => (e.target.value === MANAGE ? openSubject(null) : chooseSubject(e.target.value))}
    >
      {subjects.map((subject) => (
        <option key={subject.id} value={subject.id}>
          {subject.name}
          {subject.id === scheduled ? ' (now)' : ''}
        </option>
      ))}
      <option value={MANAGE}>Manage subjects...</option>
    </select>
  );
}
