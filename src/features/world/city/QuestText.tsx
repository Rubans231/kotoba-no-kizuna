import { LearnText } from '../../words/LearnText';
import { useBoundStore } from '../../../store/useBoundStore';
import type { Said } from '../../../lib/immersion';

/**
 * Quest text in the city (src/lib/world/questLines.ts), in the language
 * being learned: the line, its reading and English meaning on hover, and,
 * for `under`, shown under it as the stories' かな / EN buttons say
 * (settings.storyText). Inline, for a button or a title, it is the line alone.
 */
export function QuestText({ said, language, under = false }: { said: Said; language: string; under?: boolean }) {
  const aids = useBoundStore((s) => s.settings.storyText);
  const reading = said.reading && said.reading !== said.say ? said.reading : '';
  const meaning = said.meaning && said.meaning !== said.say ? said.meaning : '';
  const hover = [reading, meaning].filter(Boolean).join(' · ') || undefined;
  if (!under) {
    return (
      <span lang={language || undefined} title={hover}>
        {said.say}
      </span>
    );
  }
  return (
    <span className="quest-text" title={hover}>
      <LearnText text={said.say} language={language} />
      {aids.reading && reading && (
        <small className="quest-text__reading" lang={language || undefined}>
          {reading}
        </small>
      )}
      {aids.meaning && meaning && <small className="quest-text__meaning">{meaning}</small>}
    </span>
  );
}
