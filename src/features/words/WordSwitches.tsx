import { useBoundStore } from '../../store/useBoundStore';
import { changeSettings } from '../../lib/settings';

/** The chat's Words and Furigana switches, for wherever else its tools are. One setting for all. */
export function WordSwitches({ language, className }: { language: string; className: string }) {
  const view = useBoundStore((s) => s.settings.chatView);
  const toggle = (aid: 'words' | 'furigana') => changeSettings({ chatView: { ...view, [aid]: !view[aid] } });
  return (
    <>
      {view.wordsSwitch && (
        <button className={className} aria-pressed={view.words} title="The words apart, and what each means when you point at it" onClick={() => toggle('words')}>
          Words
        </button>
      )}
      {language === 'ja' && view.furiganaSwitch && (
        <button className={className} aria-pressed={view.furigana} title="Readings over the kanji" onClick={() => toggle('furigana')}>
          Furigana
        </button>
      )}
    </>
  );
}
