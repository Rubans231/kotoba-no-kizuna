import { useBoundStore } from '../../store/useBoundStore';
import { IDLE } from '../../store/slices/createChatSlice';
import { HEADMASTER_CONVERSATION } from '../../core/types/chat';
import { HEADMASTER_ART } from '../../data/companionArt';
import { HEADMASTER_NAME } from '../../lib/headmaster';
import { sendDraft } from '../../lib/chat';
import { HEADMASTER_VOICE } from '../../data/voices';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import { Conversation } from '../chat/components/Conversation';
import { ChatSwitches } from '../chat/components/ChatSwitches';
import { useReadingAids } from '../chat/useReadingAids';
import '../chat/components/chat.css';

const OPENERS = [
  'I want to learn something new. Help me decide what.',
  'What did I learn this week, and what should I repeat?',
  'Which cards do I keep forgetting, and why might that be?',
];

/** One place to plan subjects and to ask about everything learned so far. */
export function HeadmasterPage() {
  const busy = useBoundStore((s) => (s.activity[HEADMASTER_CONVERSATION] ?? IDLE).busy);
  const speaking = useBoundStore(
    (s) => s.speaking?.state === 'playing' && Boolean(s.conversations[HEADMASTER_CONVERSATION]?.some((m) => m.id === s.speaking?.id)),
  );
  const setDraft = useBoundStore((s) => s.setDraft);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const internet = useBoundStore((s) => s.settings.network.enabled);
  // For cards from this chat, and for reading aids when he quotes Japanese.
  const subject = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0]);
  const aids = useReadingAids(subject);

  return (
    <div className="chat-stage">
      <img className="chat-stage__bg" src={HEADMASTER_ART.scene} alt="" draggable={false} />
      <div className="chat-stage__scrim" />
      <CharacterSprite
        characterId={HEADMASTER_VOICE}
        fallback={HEADMASTER_ART.sprite}
        expression="neutral"
        speaking={speaking}
        justReplied={false}
        className={`chat-stage__sprite ${busy ? 'chat-stage__sprite--thinking' : ''}`}
        alt={HEADMASTER_NAME}
      />
      <div className="chat-stage__column chat-stage__column--with-art">
        <header className="chat-header">
          <div>
            <strong>{HEADMASTER_NAME}</strong>
            <small>
              Plans what you learn, and knows your cards and chats.{' '}
              {internet ? 'May look things up on the internet.' : 'Works offline.'}
              {!internet && (
                <button className="link" onClick={() => setActiveTab('settings')}>
                  Allow the internet
                </button>
              )}
            </small>
          </div>
          {subject && <ChatSwitches subject={subject} />}
        </header>
        <Conversation
          id={HEADMASTER_CONVERSATION}
          name={HEADMASTER_NAME}
          subject={subject}
          persona={null}
          aids={aids}
          canLookUp={false}
          empty={
            <>
              <p>Good to see you. What shall we talk about?</p>
              {OPENERS.map((text) => (
                <button
                  key={text}
                  className="choice"
                  onClick={() => {
                    setDraft(HEADMASTER_CONVERSATION, text);
                    void sendDraft(HEADMASTER_CONVERSATION, { lookUp: false });
                  }}
                >
                  {text}
                </button>
              ))}
            </>
          }
        />
      </div>
    </div>
  );
}
