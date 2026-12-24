import { useBoundStore } from '../../store/useBoundStore';
import { resolvePersona } from '../../lib/personaResolver';
import { CommissionsButton } from '../commissions/Commissions';
import { Avatar } from '../shell/Avatar';
import { SubjectSuggestion } from '../subjects/SubjectSuggestion';
import { SubjectSwitcher } from '../subjects/SubjectSwitcher';
import { ChatPanel } from './components/ChatPanel';

/** A companion and a subject make a chat. */
export function ChatPage() {
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const setActiveCompanion = useBoundStore((s) => s.setActiveCompanion);
  const commissionsHere = useBoundStore((s) => s.settings.commissionsIn === 'chat');
  const subject = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0]);

  return (
    <div className="chat-page">
      <div className="companion-tabs">
        {Object.values(companions).map((c) => (
          <button key={c.instanceId} aria-pressed={activeCompanionId === c.instanceId} onClick={() => setActiveCompanion(c.instanceId)}>
            <Avatar characterId={c.characterId} size={24} />
            {resolvePersona(c.characterId, proceduralCharacters)?.displayName ?? c.characterId}
          </button>
        ))}
        <span className="companion-tabs__subject row">
          {commissionsHere && <CommissionsButton />}
          <SubjectSwitcher />
        </span>
      </div>
      <SubjectSuggestion />
      <div className="chat-page__panel">{activeCompanionId && subject && <ChatPanel instanceId={activeCompanionId} subject={subject} />}</div>
    </div>
  );
}
