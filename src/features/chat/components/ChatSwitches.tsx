import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import type { ChatViewSettings } from '../../../core/types/settings';
import type { Subject } from '../../../core/types/subject';
import { VoiceSwitch } from '../../voice/VoiceSwitch';

const KINDS = ['noun', 'verb', 'adjective', 'adverb', 'particle'] as const;

/** Switches for the voice and the reading aids. Settings can take each of them away. */
export function ChatSwitches({ subject }: { subject: Subject }) {
  const view = useBoundStore((s) => s.settings.chatView);
  const reading = subject.language === 'ja';

  const change = (patch: Partial<ChatViewSettings>) => changeSettings({ chatView: { ...view, ...patch } });
  return (
    <div className="reading-switches">
      <div className="row">
        <VoiceSwitch />
        {subject.language && view.wordsSwitch && (
          <button
            className="switch"
            aria-pressed={view.words}
            title="Colour words by kind, and show what they mean when you point at them"
            onClick={() => change({ words: !view.words })}
          >
            Words
          </button>
        )}
        {reading && view.furiganaSwitch && (
          <button className="switch" aria-pressed={view.furigana} title="Show readings over kanji" onClick={() => change({ furigana: !view.furigana })}>
            Furigana
          </button>
        )}
      </div>
      {reading && view.wordsSwitch && view.words && (
        <p className="reading-switches__legend">
          {KINDS.map((kind) => (
            <span key={kind} className={`word--${kind}`}>
              {kind}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
