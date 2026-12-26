import type { ElementType } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Said } from '../../lib/immersion';

/**
 * Something a character says, in the language being learned: the line, and
 * under it how it is read (kana, pinyin) and what it means in English, each
 * shown or not as in the stories (settings.storyText, their かな / EN
 * buttons). A line in English is just the line.
 */
export function SaidText({ said, language, as: Tag = 'p', className = '', quoted = false }: { said: Said; language?: string; as?: ElementType; className?: string; quoted?: boolean }) {
  const aids = useBoundStore((s) => s.settings.storyText);
  const reading = aids.reading && said.reading && said.reading !== said.say ? said.reading : '';
  const meaning = aids.meaning && said.meaning && said.meaning !== said.say ? said.meaning : '';
  return (
    <Tag className={`said ${className}`}>
      <span className="said__say" lang={language || undefined}>
        {quoted ? `“${said.say}”` : said.say}
      </span>
      {reading && (
        <span className="said__reading" lang={language || undefined}>
          {reading}
        </span>
      )}
      {meaning && <span className="said__meaning">{meaning}</span>}
    </Tag>
  );
}
