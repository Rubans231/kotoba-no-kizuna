import { useEffect, useRef, useState } from 'react';
import { useParallax } from '../features/chat/useParallax';
import { useBoundStore } from '../store/useBoundStore';
import { EXPRESSIONS } from '../core/types/expression';
import type { Expression } from '../core/types/expression';
import { CharacterSprite } from '../features/chat/components/CharacterSprite';
import '../features/chat/components/chatStage.css';

/** A companion on the chat stage, going through her expressions, talking with a made-up voice. */
export function SpriteLab() {
  const [expression, setExpression] = useState<Expression>('neutral');
  const [speaking, setSpeaking] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  useParallax(stage, { scene: '.chat-stage__bg', figure: '.chat-stage__sprite' }, true);
  useEffect(() => {
    if (!speaking) return;
    // Syllables: a level that rises and falls four or five times a second, louder on stressed ones.
    const timer = window.setInterval(() => {
      const t = performance.now() / 1000;
      const level = Math.max(0, Math.sin(t * 28) * 0.09 + Math.sin(t * 5.3) * 0.05 + 0.06);
      useBoundStore.getState().setVoiceLevel(level);
    }, 25);
    return () => window.clearInterval(timer);
  }, [speaking]);
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        {EXPRESSIONS.map((e) => (
          <button key={e} className="btn btn--small" aria-pressed={expression === e} onClick={() => setExpression(e)}>
            {e}
          </button>
        ))}
        <button className="btn btn--small" aria-pressed={speaking} onClick={() => setSpeaking((s) => !s)}>
          talking
        </button>
      </div>
      <div className="chat-stage" ref={stage} style={{ height: 560, width: 900 }}>
        <img className="chat-stage__bg" src="/characters/aoi_grammar/scene.webp" alt="" />
        <CharacterSprite characterId="aoi_grammar" fallback="/characters/aoi_grammar/sprite.webp" expression={expression} speaking={speaking} justReplied={false} className="chat-stage__sprite" alt="Aoi" />
      </div>
    </div>
  );
}
