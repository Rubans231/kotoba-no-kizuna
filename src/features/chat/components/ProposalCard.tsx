import { Check, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { ChatMessage, Proposal } from '../../../core/types/chat';
import { LANGUAGE_NAMES } from '../../../core/types/subject';
import { answerProposal } from '../../../lib/headmaster';
import { openSubject } from '../../../lib/subjectActions';

const ACCEPT = { subject: 'Create it', cards: 'Add the cards', material: 'Keep it' } as const;

/** Something the headmaster would create. Nothing happens without the button. */
export function ProposalCard({ message, proposal }: { message: ChatMessage; proposal: Proposal }) {
  const subjects = useBoundStore((s) => s.subjects);
  const subject = subjects.find((s) => (proposal.type === 'subject' ? s.name === proposal.name : s.id === proposal.subjectId));

  return (
    <div className="proposal">
      {proposal.type === 'subject' && (
        <>
          <span className="card-label">New subject</span>
          <h3>{proposal.name}</h3>
          {proposal.description && <p>{proposal.description}</p>}
          <p className="muted">{[LANGUAGE_NAMES[proposal.language], proposal.level].filter(Boolean).join(' · ')}</p>
          <ol>
            {proposal.topics.map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ol>
        </>
      )}
      {proposal.type === 'cards' && (
        <>
          <span className="card-label">Cards for {subject?.name ?? 'a deleted subject'}</span>
          <dl>
            {proposal.cards.map((card) => (
              <div key={card.front}>
                <dt>{card.front}</dt>
                <dd>{card.back}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {proposal.type === 'material' && (
        <>
          <span className="card-label">Material for {subject?.name ?? 'a deleted subject'}</span>
          <h3>{proposal.title}</h3>
          <p className="muted">{proposal.url}</p>
        </>
      )}

      {proposal.status === 'open' ? (
        <div className="row">
          <button
            className="btn btn--primary btn--small"
            disabled={proposal.type !== 'subject' && !subject}
            onClick={() => answerProposal(message, proposal, true)}
          >
            {ACCEPT[proposal.type]}
          </button>
          <button className="btn btn--small" onClick={() => answerProposal(message, proposal, false)}>
            No, thanks
          </button>
        </div>
      ) : (
        <div className="row muted">
          {proposal.status === 'accepted' ? <Check size={15} /> : <X size={15} />}
          {proposal.status === 'accepted' ? 'Done' : 'Declined'}
          {proposal.status === 'accepted' && subject && (
            <button className="btn btn--small" onClick={() => openSubject(subject.id)}>
              Open {subject.name}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
