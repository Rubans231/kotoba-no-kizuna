import { useEffect, useState } from 'react';
import type { Annotation } from '../../../core/types/chat';
import { segmentWords, splitWords } from '../../../lib/dictionary';
import { furigana } from '../../../lib/text/japanese';
import type { Word } from '../../../lib/text/japanese';

/** How a text is shown. */
export interface ReadingAids {
  words: boolean;
  furigana: boolean;
  /** Of the words; Japanese unless said otherwise. */
  language?: string;
}

/** Something under the pointer. */
export interface HoverTarget {
  start: number;
  end: number;
  word: Word | null;
  element: HTMLElement;
}

interface Piece {
  start: number;
  text: string;
  word: Word | null;
}

/** The words of a text, or null while they aren't needed or ready. */
function useWords(text: string, enabled: boolean, language: string): Word[] | null {
  const [result, setResult] = useState<{ text: string; words: Word[] } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    (language === 'ja' ? splitWords(text) : Promise.resolve(segmentWords(text, language))).then(
      (words) => current && setResult({ text, words }),
      () => undefined, // The plain text is still there.
    );
    return () => {
      current = false;
    };
  }, [text, enabled, language]);
  return enabled && result?.text === text ? result.words : null;
}

/** Words if there are any, else the text cut at the explained passages. */
function toPieces(text: string, words: Word[] | null, annotations: Annotation[]): Piece[] {
  const cuts = words
    ? words.flatMap((word) => [word.start, word.start + word.surface.length])
    : annotations.flatMap((a) => [a.start, a.end]);
  const borders = [...new Set([0, ...cuts, text.length])].filter((n) => n <= text.length).sort((a, b) => a - b);
  const byStart = new Map(words?.map((word) => [word.start, word]));
  return borders.slice(0, -1).map((start, i) => ({ start, text: text.slice(start, borders[i + 1]), word: byStart.get(start) ?? null }));
}

interface MessageTextProps {
  text: string;
  aids: ReadingAids;
  annotations?: Annotation[];
  onHover?: (target: HoverTarget) => void;
  onLeave?: () => void;
  onPick?: (target: HoverTarget) => void;
}

/**
 * A text with furigana, coloured words and explained passages. Every stretch of
 * text knows its offset (`data-start`), so that a selection can be traced back
 * to the original, without the furigana.
 */
export function MessageText({ text, aids, annotations = [], onHover, onLeave, onPick }: MessageTextProps) {
  const words = useWords(text, aids.words || aids.furigana, aids.language ?? 'ja');
  return (
    <>
      {toPieces(text, words, annotations).map(({ start, text: part, word }) => {
        const end = start + part.length;
        const explained = annotations.some((a) => a.start < end && a.end > start);
        const isWord = aids.words && word !== null && word.kind !== 'symbol';
        const interactive = Boolean(onHover) && (isWord || explained);
        const className = [isWord && `word word--${word.kind}`, explained && 'explained'].filter(Boolean).join(' ');
        const target = (element: HTMLElement): HoverTarget => ({ start, end, word: isWord ? word : null, element });

        let offset = start;
        const content =
          aids.furigana && word ? (
            furigana(part, word.reading).map(({ text: piece, ruby }) => {
              const at = offset;
              offset += piece.length;
              return ruby ? (
                <ruby key={at}>
                  <span data-start={at}>{piece}</span>
                  <rt>{ruby}</rt>
                </ruby>
              ) : (
                <span key={at} data-start={at}>
                  {piece}
                </span>
              );
            })
          ) : (
            <span data-start={start}>{part}</span>
          );
        return className ? (
          <span
            key={start}
            className={className}
            onMouseEnter={interactive ? (e) => onHover?.(target(e.currentTarget)) : undefined}
            onMouseLeave={interactive ? onLeave : undefined}
            onClick={interactive ? (e) => onPick?.(target(e.currentTarget)) : undefined}
          >
            {content}
          </span>
        ) : (
          <span key={start}>{content}</span>
        );
      })}
    </>
  );
}
