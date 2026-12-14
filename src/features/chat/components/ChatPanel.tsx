import { useEffect, useRef, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { useCompanionChat } from '../hooks/useCompanionChat';
import { usePersona } from '../../../lib/personaResolver';
import type { VocabIntroduced } from '../../../core/types/companion';
import { getCurrentActivity } from '../../../lib/companionStatus';
import { overallBondLevel } from '../../../lib/relationship';
import { RelationshipBars } from './RelationshipBars';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import './chatStage.css';

interface ChatPanelProps {
  instanceId: string;
}

function parseVocab(japaneseTokens: string | undefined): VocabIntroduced[] {
  if (!japaneseTokens) return [];
  try {
    const parsed = JSON.parse(japaneseTokens);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function VocabCallout({ items }: { items: VocabIntroduced[] }) {
  if (items.length === 0) return null;
  return (
    <div
      style={{
        alignSelf: 'flex-start',
        maxWidth: '85%',
        background: '#15202b',
        border: '1px solid #274050',
        borderRadius: 10,
        padding: '8px 12px',
        fontSize: 13,
      }}
    >
      <div style={{ color: '#7fd1b9', fontSize: 11, marginBottom: 4 }}>NEW WORDS</div>
      {items.map((v, i) => (
        <div key={i} style={{ marginBottom: i < items.length - 1 ? 8 : 0 }}>
          <div>
            <strong>{v.word}</strong>
            <span style={{ color: 'var(--muted)' }}> ({v.reading})</span> — {v.meaning}
          </div>
          {v.nuance && <div style={{ color: 'var(--text-2)', marginTop: 2 }}>{v.nuance}</div>}
          {v.mnemonic && (
            <div style={{ color: 'var(--gold)', marginTop: 2 }}>💡 {v.mnemonic}</div>
          )}
          {v.related_words.length > 0 && (
            <div style={{ color: 'var(--muted)', marginTop: 2 }}>
              Related: {v.related_words.join(', ')}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function ChatPanel({ instanceId }: ChatPanelProps) {
  const [showBond, setShowBond] = useState(false);
  const instance = useBoundStore((s) => s.companions[instanceId]);
  const messages = useBoundStore((s) => s.conversations[instanceId] || []);
  const draft = useBoundStore((s) => s.drafts[instanceId] ?? '');
  const setDraft = useBoundStore((s) => s.setDraft);
  const persona = usePersona(instance?.characterId ?? '');
  const { sendMessage, isSending, error } = useCompanionChat(instanceId);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // All optional: a generated companion may not have any yet.
  const { scene: backgroundSrc, sprite: spriteSrc } = useCompanionArt(instance?.characterId ?? '');

  // Sprite "talks" (a short bounce) when a new companion message lands. The
  // first run for a conversation only records the last message id, so
  // opening a chat or switching companions doesn't trigger it.
  const [talking, setTalking] = useState(false);
  const talkTimer = useRef<number | undefined>(undefined);
  const lastSeen = useRef<{ instanceId: string; messageId: string | null } | null>(null);
  useEffect(() => {
    const last = messages[messages.length - 1];
    const messageId = last?.messageId ?? null;
    const prev = lastSeen.current;
    lastSeen.current = { instanceId, messageId };
    if (!prev || prev.instanceId !== instanceId || prev.messageId === messageId) return;
    if (last?.sender !== 'companion') return;
    setTalking(true);
    window.clearTimeout(talkTimer.current);
    talkTimer.current = window.setTimeout(() => setTalking(false), 1500);
  }, [instanceId, messages]);
  useEffect(() => () => window.clearTimeout(talkTimer.current), []);

  // Scroll to the most recent message whenever the conversation grows or
  // the active companion changes - matches "chat opens at the bottom by
  // default". Tab-switch-and-back scroll *position* preservation is
  // handled separately by keeping ChatPanel mounted across tabs (see
  // App.tsx) rather than here - this effect intentionally does NOT fire
  // on unrelated re-renders, only on new messages or a companion switch.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [instanceId, messages.length]);

  if (!instance) return <div style={{ padding: 24, color: 'var(--muted)' }}>Loading companion...</div>;
  if (!persona) return <div style={{ padding: 24, color: 'var(--muted)' }}>Loading persona...</div>;

  const handleSend = async () => {
    if (!draft.trim() || isSending) return;
    const text = draft;
    setDraft(instanceId, '');
    await sendMessage(text);
  };

  const spriteMood = isSending
    ? 'chat-stage__sprite--thinking'
    : talking
      ? 'chat-stage__sprite--talking'
      : '';

  return (
    <div className="chat-stage">
      {backgroundSrc && <img className="chat-stage__bg" src={backgroundSrc} alt="" draggable={false} />}
      {backgroundSrc && <div className="chat-stage__scrim" />}
      {spriteSrc && (
        <img
          className={`chat-stage__sprite ${spriteMood}`}
          src={spriteSrc}
          alt={persona.displayName}
          draggable={false}
        />
      )}
      <div
        className={`chat-stage__column ${backgroundSrc || spriteSrc ? 'chat-stage__column--with-art' : 'chat-stage__column--centered'}`}
      >
        <button
          onClick={() => setShowBond((v) => !v)}
          style={{
            textAlign: 'left',
            padding: '12px 16px',
            background: 'transparent',
            border: 'none',
            borderBottom: '1px solid var(--border)',
            color: 'inherit',
            cursor: 'pointer',
            width: '100%',
            flexShrink: 0,
          }}
        >
          <div>
            <strong>{persona.displayName}</strong>
            <span style={{ marginLeft: 8, color: 'var(--muted)', fontSize: 13 }}>
              {persona.specialty} · Bond Lv.{overallBondLevel(instance.relationshipStats)}
            </span>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 3, fontStyle: 'italic' }}>
            {getCurrentActivity(persona.dailyRoutine)}
          </div>
        </button>

        {showBond && (
          <div style={{ flexShrink: 0 }}>
            <RelationshipBars stats={instance.relationshipStats} />
          </div>
        )}

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {messages.length === 0 && (
            <div style={{ color: 'var(--muted)', fontStyle: 'italic' }}>
              Say hello to {persona.displayName} to start your first lesson.
            </div>
          )}
          {messages.map((m) => (
            <div key={m.messageId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  alignSelf: m.sender === 'player' ? 'flex-end' : 'flex-start',
                  background: m.sender === 'player' ? 'var(--accent-strong)' : 'var(--surface-2)',
                  color: '#fff',
                  padding: '8px 12px',
                  borderRadius: 12,
                  maxWidth: '75%',
                }}
              >
                {m.rawText}
              </div>
              {m.sender === 'companion' && <VocabCallout items={parseVocab(m.japaneseTokens)} />}
            </div>
          ))}
          {isSending && (
            <div style={{ color: 'var(--muted)', fontStyle: 'italic' }}>
              {persona.displayName} is typing...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {error && <div style={{ color: 'var(--danger)', padding: '0 16px 8px', flexShrink: 0 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8, padding: 16, borderTop: '1px solid var(--border)', flexShrink: 0 }}>
          <input
            value={draft}
            onChange={(e) => setDraft(instanceId, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={`Talk to ${persona.displayName}...`}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: '#fff',
            }}
          />
          <button
            onClick={handleSend}
            disabled={isSending}
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              background: 'var(--accent-strong)',
              color: '#fff',
              border: 'none',
              cursor: isSending ? 'default' : 'pointer',
            }}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
