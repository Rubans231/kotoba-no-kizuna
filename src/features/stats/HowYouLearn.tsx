import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useBoundStore } from '../../store/useBoundStore';
import { MIN_GROUP } from '../../lib/learner/stats';
import { currentFindings, evidenceSoFar } from '../../lib/learner/known';
import { WINDOW_DAYS } from '../../lib/learner/findings';

/** What the app knows about how the player learns, and what it rests on. Nothing guessed. */
export function HowYouLearn() {
  const evidence = useBoundStore(
    useShallow((s) => ({ reviews: s.reviews, cards: s.cards, observations: s.observations, proceduralCharacters: s.proceduralCharacters })),
  );
  const findings = useMemo(() => currentFindings(evidence), [evidence]);
  const so = useMemo(() => evidenceSoFar(evidence), [evidence]);

  return (
    <section className="card">
      <h3>How you learn</h3>
      <p className="muted" style={{ marginBottom: 12 }}>
        From your own reviews and conversations of the last {WINDOW_DAYS} days. Something is only said here, and to your companions, once
        your results show it clearly: at least {MIN_GROUP} cases on each side, and a difference that is very unlikely to be chance.
      </p>
      {findings.length > 0 ? (
        <ul className="findings">
          {findings.map((finding) => (
            <li key={finding.id}>
              {finding.text}
              <small className="muted"> Based on {finding.evidence}.</small>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          Nothing certain yet. So far: {so.reviews} reviews of learned cards, {so.messages} messages in which your mood could be read, and{' '}
          {so.answers} answers to check questions. Keep studying and chatting; nothing is guessed in the meantime.
        </p>
      )}
    </section>
  );
}
