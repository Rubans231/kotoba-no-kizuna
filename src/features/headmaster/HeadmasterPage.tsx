import { useBoundStore } from '../../store/useBoundStore';
import { IDLE } from '../../store/slices/createChatSlice';
import { useState } from 'react';
import { History, MessageSquarePlus } from 'lucide-react';
import { HEADMASTER_ART } from '../../data/companionArt';
import { HEADMASTER_NAME } from '../../lib/headmaster';
import { sendDraft } from '../../lib/chat';
import { HEADMASTER_VOICE } from '../../data/voices';
import { CharacterSprite } from '../chat/components/CharacterSprite';
import { Conversation } from '../chat/components/Conversation';
import { ChatSwitches } from '../chat/components/ChatSwitches';
import { useReadingAids } from '../chat/useReadingAids';
import { newHeadmasterChat } from '../../lib/headmasterActions';
import { HeadmasterChats } from './HeadmasterChats';
import { FramesRedraw } from '../art/components/FramesRedraw';
import { HEADMASTER_SPRITE } from '../../lib/generation/expressionFrames';
import '../chat/components/chat.css';

const OPENERS = [
  'I want to learn something new. Help me decide what.',
  'What did I learn this week, and what should I repeat?',
  'Which cards do I keep forgetting, and why might that be?',
];

/** One place to plan subjects and to ask about everything learned so far. */
export function HeadmasterPage() {
  const chat = useBoundStore((s) => s.settings.headmaster.current);
  const [listing, setListing] = useState(false);
  const started = useBoundStore((s) => (s.conversations[s.settings.headmaster.current] ?? []).length > 0);
  const busy = useBoundStore((s) => (s.activity[chat] ?? IDLE).busy);
  const speaking = useBoundStore((s) => s.speaking?.state === 'playing' && Boolean(s.conversations[chat]?.some((m) => m.id === s.speaking?.id)));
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
        expression={busy ? 'thinking' : 'neutral'}
        speaking={speaking}
        justReplied={false}
        className="chat-stage__sprite"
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
          <div className="hm-actions">
            <button className="btn btn--small" disabled={!started} onClick={newHeadmasterChat} title="Start over without what was said so far. The old chat is kept.">
              <MessageSquarePlus size={14} /> New chat
            </button>
            <button className="btn btn--small" onClick={() => setListing(true)} title="Old chats, to carry on with">
              <History size={14} /> Chats
            </button>
            <FramesRedraw characterId={HEADMASTER_VOICE} name={HEADMASTER_NAME} queueName={HEADMASTER_SPRITE.name} toggleClassName="btn btn--small" />
            {subject && <ChatSwitches subject={subject} />}
          </div>
        </header>
        <Conversation
          key={chat}
          id={chat}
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
                    setDraft(chat, text);
                    void sendDraft(chat, { lookUp: false });
                  }}
                >
                  {text}
                </button>
              ))}
            </>
          }
        />
      </div>
      {listing && <HeadmasterChats onClose={() => setListing(false)} />}
    </div>
  );
}
