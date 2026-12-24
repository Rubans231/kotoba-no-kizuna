import { useEffect, useRef, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { IDLE } from '../../../store/slices/createChatSlice';
import { conversationId } from '../../../core/types/chat';
import type { Subject } from '../../../core/types/subject';
import { TEACHING_STYLES } from '../../../data/teachingStyles';
import { getCurrentActivity } from '../../../lib/companionStatus';
import { usePersona } from '../../../lib/personaResolver';
import { overallBondLevel } from '../../../lib/relationship';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { CharacterSprite } from './CharacterSprite';
import { Conversation } from './Conversation';
import { CompanionChats } from './CompanionChats';
import { ChatSwitches } from './ChatSwitches';
import { useReadingAids } from '../useReadingAids';
import { RelationshipBars } from './RelationshipBars';
import { useAutoTalk } from '../useAutoTalk';
import { changeSettings } from '../../../lib/settings';
import { Radio } from 'lucide-react';
import './chat.css';

/** The chat with one companion about one subject, in front of her scene. */
export function ChatPanel({ instanceId, subject }: { instanceId: string; subject: Subject }) {
  const [showBond, setShowBond] = useState(false);
  const instance = useBoundStore((s) => s.companions[instanceId]);
  const characterId = instance?.characterId ?? '';
  const persona = usePersona(characterId);
  const first = conversationId(subject.id, instanceId);
  const id = useBoundStore((s) => s.settings.collection.chats.current[first]) ?? first;
  const messageCount = useBoundStore((s) => s.conversations[id]?.length ?? 0);
  const busy = useBoundStore((s) => (s.activity[id] ?? IDLE).busy);
  const network = useBoundStore((s) => s.settings.network);
  const lastExpression = useBoundStore((s) => s.conversations[id]?.findLast((m) => m.sender === 'companion')?.details.expression);
  const speaking = useBoundStore((s) => s.speaking?.state === 'playing' && Boolean(s.conversations[id]?.some((m) => m.id === s.speaking?.id)));
  const { scene, sprite } = useCompanionArt(characterId);
  const aids = useReadingAids(subject);
  const activeTab = useBoundStore((s) => s.activeTab);
  const autoTalk = useBoundStore((s) => s.settings.autoTalk);
  useAutoTalk(id, activeTab === 'chat');

  // The sprite bounces when a reply lands, but not when a chat is opened.
  const stage = useRef<HTMLDivElement>(null);
  const [talking, setTalking] = useState(false);
  const seen = useRef({ id, busy });
  useEffect(() => {
    const before = seen.current;
    seen.current = { id, busy };
    if (before.id !== id || !before.busy || busy) return;
    setTalking(true);
    const timer = window.setTimeout(() => setTalking(false), 1500);
    return () => window.clearTimeout(timer);
  }, [id, busy, messageCount]);

  if (!instance || !persona) return null;
  const japanese = subject.language === 'ja';
  // Depth: the scene and she drift apart a little as the pointer moves, as if seen from where you are.
  const lookAround = (e: React.PointerEvent<HTMLDivElement>) => {
    const node = stage.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    node.style.setProperty('--px', (((e.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
    node.style.setProperty('--py', (((e.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
  };

  return (
    <div className="chat-stage" ref={stage} onPointerMove={lookAround} onPointerLeave={() => (stage.current?.style.setProperty('--px', '0'), stage.current?.style.setProperty('--py', '0'))}>
      {scene && <img className="chat-stage__bg" src={scene} alt="" draggable={false} />}
      {scene && <div className="chat-stage__scrim" />}
      <CharacterSprite
        characterId={characterId}
        fallback={sprite}
        expression={busy ? 'thinking' : (lastExpression ?? 'neutral')}
        speaking={speaking}
        justReplied={talking}
        className="chat-stage__sprite"
        alt={persona.displayName}
      />
      <div className={`chat-stage__column ${scene || sprite ? 'chat-stage__column--with-art' : 'chat-stage__column--centered'}`}>
        <header className="chat-header">
          <button onClick={() => setShowBond((v) => !v)} aria-expanded={showBond}>
            <span>
              <strong>{persona.displayName}</strong>{' '}
              <span className="muted chat-header__line" title={japanese ? persona.specialty : undefined}>
                {japanese ? persona.specialty : `${subject.name}, ${TEACHING_STYLES[persona.archetype].short}`} · Bond Lv.
                {overallBondLevel(instance.relationshipStats)}
              </span>
            </span>
            <small className="chat-header__line" title={getCurrentActivity(persona.dailyRoutine)}>{getCurrentActivity(persona.dailyRoutine)}</small>
          </button>
          <div className="chat-header__tools">
            <button
              className={`btn btn--small chat-auto ${autoTalk ? 'chat-auto--on' : ''}`}
              aria-pressed={autoTalk}
              title="Auto: she goes on by herself when you're quiet, and chases an answer to her questions"
              onClick={() => changeSettings({ autoTalk: !autoTalk })}
            >
              <Radio size={13} /> Auto
            </button>
            <CompanionChats subjectId={subject.id} instanceId={instanceId} current={id} />
            <ChatSwitches subject={subject} />
          </div>
        </header>
        {showBond && <RelationshipBars stats={instance.relationshipStats} />}
        <Conversation
          id={id}
          name={persona.displayName}
          subject={subject}
          persona={persona}
          aids={aids}
          canLookUp={network.enabled && (network.web || network.youtube)}
          empty={
            <p className="muted">
              Say hello to {persona.displayName} to start your first lesson in {subject.name}.
            </p>
          }
        />
      </div>
    </div>
  );
}
