import { aboutThem } from '../../../lib/gender';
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
import { useParallax } from '../useParallax';
import { murmurId } from '../../../lib/voice/murmurs';
import { HeartButton } from '../../favourite/Favourite';

// Only the scene drifts: her `translate` is her voice's nods.
const PARALLAX_LAYERS = { scene: '.chat-stage__bg' };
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
  // Her lips move with her voice: a message of this chat, or a murmur while she listens.
  const speaking = useBoundStore((s) => s.speaking?.state === 'playing' && (s.speaking.id === murmurId(id) || Boolean(s.conversations[id]?.some((m) => m.id === s.speaking?.id))));
  const { scene, sprite } = useCompanionArt(characterId);
  const aids = useReadingAids(subject);
  const stage = useRef<HTMLDivElement>(null);
  const activeTab = useBoundStore((s) => s.activeTab);
  const autoTalk = useBoundStore((s) => s.settings.autoTalk);
  useAutoTalk(id, activeTab === 'chat');
  const motion = useBoundStore((s) => !s.settings.ui.reduceMotion && s.settings.ui.characterMotion !== 'off');
  // Depth: the scene and she drift apart as the pointer moves, as if seen from where you sit.
  useParallax(stage, PARALLAX_LAYERS, motion && activeTab === 'chat' && Boolean(instance && persona));

  // The sprite bounces when a reply lands, but not when a chat is opened.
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


  return (
    <div className="chat-stage" ref={stage}>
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
              title={aboutThem("Auto: she goes on by herself when you're quiet, and chases an answer to her questions", persona)}
              onClick={() => changeSettings({ autoTalk: !autoTalk })}
            >
              <Radio size={13} /> Auto
            </button>
            <HeartButton instanceId={instanceId} size={14} />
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
