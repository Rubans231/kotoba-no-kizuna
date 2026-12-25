import { memo, useState } from 'react';
import { FileText, Languages, Link2, Music, Reply, Video } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { ChatMessage } from '../../../core/types/chat';
import type { Correction, VocabIntroduced } from '../../../core/types/companion';
import { useShallow } from 'zustand/react/shallow';
import { speakMessage } from '../../../lib/voice/voices';
import { SpeakButton } from '../../voice/SpeakButton';
import { annotationsOf } from '../annotationIndex';
import { MessageText } from './MessageText';
import type { HoverTarget, ReadingAids } from './MessageText';
import { ProposalCard } from './ProposalCard';

function NewWords({ items, aids }: { items: VocabIntroduced[]; aids: ReadingAids }) {
  const furiganaOnly = { words: false, furigana: aids.furigana };
  return (
    <div className="new-words">
      <span className="card-label">New in your deck</span>
      {items.map((item) => (
        <div key={item.word}>
          <p>
            <strong lang="ja">
              <MessageText text={item.word} aids={furiganaOnly} />
            </strong>
            {item.reading && item.reading !== item.word && !aids.furigana && <span className="muted"> {item.reading}</span>} {item.meaning}
          </p>
          {item.nuance && (
            <p className="new-words__more">
              <MessageText text={item.nuance} aids={furiganaOnly} />
            </p>
          )}
          {item.mnemonic && <p className="new-words__more new-words__hook">{item.mnemonic}</p>}
          {item.related_words.length > 0 && (
            <p className="new-words__more">
              Related: <MessageText text={item.related_words.join(', ')} aids={furiganaOnly} />
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Under the player's message: what the companion put right, now also a card in the deck. */
function Corrections({ items, aids }: { items: Correction[]; aids: ReadingAids }) {
  const furiganaOnly = { words: false, furigana: aids.furigana };
  return (
    <div className="corrections">
      <span className="card-label">Put right, and added to your deck</span>
      {items.map((item) => (
        <div key={item.said}>
          <p className="corrections__said">
            <MessageText text={item.said} aids={furiganaOnly} />
          </p>
          <p className="corrections__better">
            <MessageText text={item.better} aids={furiganaOnly} />
          </p>
          {item.why && <p className="corrections__why">{item.why}</p>}
        </div>
      ))}
    </div>
  );
}

/** Under the player's message: earlier mistakes it got right, whose cards left the deck. */
function Mastered({ items, aids }: { items: string[]; aids: ReadingAids }) {
  const furiganaOnly = { words: false, furigana: aids.furigana };
  return (
    <div className="corrections corrections--mastered">
      <span className="card-label">Got it right: out of your deck</span>
      {items.map((better) => (
        <p key={better} className="corrections__better">
          <MessageText text={better} aids={furiganaOnly} />
        </p>
      ))}
    </div>
  );
}

interface MessageBubbleProps {
  message: ChatMessage;
  aids: ReadingAids;
  onHover: (message: ChatMessage, target: HoverTarget) => void;
  onLeave: () => void;
  onPick: (message: ChatMessage, target: HoverTarget) => void;
  onReply: (message: ChatMessage) => void;
}

/**
 * One message and its tools. Memoized: a conversation re-renders when a
 * message lands or its state changes, and the other bubbles, each with its
 * words split and furigana laid out, stay as they are. For that the
 * callbacks it gets must be stable (see Conversation).
 */
export const MessageBubble = memo(function MessageBubble({ message, aids, onHover, onLeave, onPick, onReply }: MessageBubbleProps) {
  const { vocab, quote, sources, proposals, attachments, corrections, mastered } = message.details;
  // Shallow: a new passage elsewhere leaves this message's list, and this bubble, as they are.
  const annotations = useBoundStore(useShallow((s) => annotationsOf(s.annotations, message.id)));
  const [translated, setTranslated] = useState(false);

  const showQuoted = () => {
    const target = document.querySelector<HTMLElement>(`[data-bubble="${quote?.messageId}"]`);
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.classList.add('bubble--found');
    window.setTimeout(() => target?.classList.remove('bubble--found'), 1500);
  };

  return (
    <div className={`message message--${message.sender}`}>
      <div className="message__row">
        <div className="bubble" data-bubble={message.id}>
          {quote && (
            <button className="bubble__quote" onClick={showQuoted}>
              {quote.text}
            </button>
          )}
          {attachments && attachments.length > 0 && (
            <ul className="bubble__files">
              {attachments.map((file, i) => (
                <li key={`${file.name}:${i}`} title={file.name}>
                  {file.thumb ? <img src={file.thumb} alt={file.name} /> : file.kind === 'audio' ? <Music size={18} /> : file.kind === 'video' ? <Video size={18} /> : <FileText size={18} />}
                  {!file.thumb && <span>{file.name}</span>}
                </li>
              ))}
            </ul>
          )}
          {message.text && <div className="bubble__text" data-message={message.id}>
            <MessageText
              text={message.text}
              aids={aids}
              annotations={annotations}
              onHover={(target) => onHover(message, target)}
              onLeave={onLeave}
              onPick={(target) => onPick(message, target)}
            />
          </div>}
          {translated && <p className="bubble__translation">{message.translation}</p>}
        </div>
        <div className="message__tools">
          <button aria-label="Reply to this message" title="Reply" onClick={() => onReply(message)}>
            <Reply size={15} />
          </button>
          {message.sender === 'companion' && <SpeakButton id={message.id} label="Listen" onSpeak={() => speakMessage(message)} />}
          {message.translation && (
            <button aria-label="Show the translation" aria-pressed={translated} title="Translation" onClick={() => setTranslated((v) => !v)}>
              <Languages size={15} />
            </button>
          )}
        </div>
      </div>
      {sources && (
        <p className="message__sources">
          <Link2 size={13} /> {sources.map((source) => source.title).join(' · ')}
        </p>
      )}
      {mastered && mastered.length > 0 && <Mastered items={mastered} aids={aids} />}
      {corrections && corrections.length > 0 && <Corrections items={corrections} aids={aids} />}
      {vocab && vocab.length > 0 && <NewWords items={vocab} aids={aids} />}
      {proposals?.map((proposal) => (
        <ProposalCard key={proposal.id} message={message} proposal={proposal} />
      ))}
    </div>
  );
});
