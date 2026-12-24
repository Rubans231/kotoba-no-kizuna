import { CalendarClock } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { chooseSubject, dismissSuggestion } from '../../lib/subjectActions';
import './subjects.css';

/** Says that it is time for another subject, instead of switching in the middle of something. */
export function SubjectSuggestion() {
  const suggested = useBoundStore((s) => s.subjects.find((x) => x.id === s.suggestedSubjectId));
  const current = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId));
  if (!suggested) return null;
  return (
    <div className="subject-suggestion" role="status">
      <CalendarClock size={17} />
      <span>It's time for {suggested.name}.</span>
      <button className="btn btn--primary btn--small" onClick={() => chooseSubject(suggested.id)}>
        Switch
      </button>
      <button className="btn btn--small" onClick={dismissSuggestion}>
        Stay with {current?.name}
      </button>
    </div>
  );
}
