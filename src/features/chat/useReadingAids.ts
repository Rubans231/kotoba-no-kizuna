import { useMemo } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Subject } from '../../core/types/subject';
import type { ReadingAids } from './components/MessageText';

/** The reading aids that are on. They need a tokenizer, so there are only some for Japanese. */
export function useReadingAids(subject: Subject | undefined): ReadingAids {
  const view = useBoundStore((s) => s.settings.chatView);
  const available = subject?.language === 'ja';
  return useMemo(
    () => ({ words: available && view.wordsSwitch && view.words, furigana: available && view.furiganaSwitch && view.furigana }),
    [available, view],
  );
}
