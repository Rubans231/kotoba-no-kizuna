import { useBoundStore } from '../../../store/useBoundStore';
import { saveSettings } from '../../../lib/db';
import type { ChatViewSettings } from '../../../core/types/settings';
import type { Subject } from '../../../core/types/subject';

const KINDS = ['noun', 'verb', 'adjective', 'adverb', 'particle'] as const;

/** Switches for the reading aids. Settings can take each of them away. */
export function ReadingSwitches({ subject }: { subject: Subject }) {
  const view = useBoundStore((s) => s.settings.chatView);
  const patchSettings = useBoundStore((s) => s.patchSettings);
  if (subject.language !== 'ja' || (!view.wordsSwitch && !view.furiganaSwitch)) return null;

  const change = (patch: Partial<ChatViewSettings>) => {
    const chatView = { ...view, ...patch };
    patchSettings({ chatView });
    void saveSettings({ chatView });
  };
  return (
    <div className="reading-switches">
      <div className="row">
        {view.wordsSwitch && (
          <button
            className="switch"
            aria-pressed={view.words}
            title="Colour words by kind, and show what they mean when you point at them"
            onClick={() => change({ words: !view.words })}
          >
            Words
          </button>
        )}
        {view.furiganaSwitch && (
          <button className="switch" aria-pressed={view.furigana} title="Show readings over kanji" onClick={() => change({ furigana: !view.furigana })}>
            Furigana
          </button>
        )}
      </div>
      {view.wordsSwitch && view.words && (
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
