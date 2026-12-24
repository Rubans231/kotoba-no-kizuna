import { BookOpen, Play, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { mediaSrc } from '../../lib/artUrl';
import { allStories, openStory } from '../../lib/story/producer';
import { requestGeneration } from '../../lib/generation/queue';
import type { Story } from '../../lib/story/story';
import './story.css';

/** How far along a story still being made is, 0..1. */
function made(story: Story): number {
  const lines = story.scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line');
  const steps = story.places.length + story.props.length + lines.length;
  const done = story.places.filter((p) => p.image !== undefined).length + story.props.filter((p) => p.image !== undefined).length + lines.filter((b) => b.kind === 'line' && b.audio).length;
  return steps ? done / steps : 0;
}

/**
 * Stories your companions act out about what you study, made in the
 * background while you use the app. Watch one, answer its questions, keep
 * what it taught as cards.
 */
export function StoriesPage() {
  useBoundStore((s) => s.generatedAssets);
  const subjects = useBoundStore((s) => s.subjects);
  const list = allStories()
    .filter((s) => s.kind === 'story')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="panel stories">
      <h2>
        <BookOpen size={20} style={{ verticalAlign: -3 }} /> Stories
      </h2>
      <p className="muted">
        Your companions act out stories about what you're learning: written, painted and voiced in the background while you use the app. Answer their questions as you watch, and keep what you learned as cards.
      </p>
      <button className="btn" onClick={requestGeneration} style={{ marginBottom: 16 }}>
        <Sparkles size={14} /> Make the next one now
      </button>
      {list.length === 0 && <p className="muted">None yet. The first is written as soon as the language model is free; it needs a subject and a companion with a picture.</p>}
      <div className="stories__list">
        {list.map((story) => {
          const cover = story.places.find((p) => p.image)?.image;
          const ready = story.status === 'ready';
          return (
            <button key={story.id} className="stories__card" disabled={!ready} onClick={() => openStory(story)}>
              <div className="stories__cover" style={cover ? { backgroundImage: `url("${mediaSrc(cover) ?? ''}")` } : undefined}>
                {ready ? <Play size={30} /> : <span>{Math.round(made(story) * 100)}%</span>}
              </div>
              <div className="stories__text">
                <strong>{story.title}</strong>
                <small className="muted">{subjects.find((s) => s.id === story.subjectId)?.name ?? ''}</small>
                <small>{ready ? (story.seen ? 'Watched' : 'New') : 'Being made...'}</small>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
