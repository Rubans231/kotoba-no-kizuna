import { useMemo } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Subject } from '../../core/types/subject';
import type { ReadingAids } from './components/MessageText';

/** The reading aids that are on: words apart in every language, furigana in Japanese. */
export function useReadingAids(subject: Pick<Subject, 'language'> | undefined): ReadingAids {
  const view = useBoundStore((s) => s.settings.chatView);
  return useMemo(
    () => ({ words: Boolean(subject?.language) && view.wordsSwitch && view.words, furigana: subject?.language === 'ja' && view.furiganaSwitch && view.furigana, language: subject?.language || undefined }),
    [subject?.language, view],
  );
}
