import { useRef } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { HomeWidget } from '../../core/types/ui';
import { addable, widgetLabel, widgetPage } from '../../lib/layout';
import { pageIcon } from '../shell/pageIcons';
import { CompanionWidget, DecksWidget, HeatmapWidget, IncompleteWidget, TodayWidget, WelcomeWidget } from './widgets';

/** Carries a widget from the gallery to the grid. */
export const DRAG_WIDGET = 'application/x-kotoba-widget';

/** What a page is, in a few words, for its card. */
const ABOUT: Record<string, string> = {
  add: 'Add cards by hand or generate them',
  browse: 'Search and edit every card',
  stats: 'Your progress and how you learn',
  subjects: 'What you study, and its schedule',
  gacha: 'Summon new companions',
  shop: 'Today\'s offers',
  commissions: 'Tasks that pay gems',
  random: 'The random banner',
  abilities: 'What your bond levels unlock',
  studio: 'Design and train characters',
  archive: 'Companions you put away',
  sandbox: 'Try the Japanese analyzer',
};

/** The widgets themselves, shown small. */
const LIVE: Record<string, () => ReactNode> = {
  welcome: () => <WelcomeWidget />,
  today: () => <TodayWidget />,
  heatmap: () => <HeatmapWidget />,
  decks: () => <DecksWidget />,
  incomplete: () => <IncompleteWidget />,
  companion: () => <CompanionWidget />,
};

/** Width the previews are laid out at before they are scaled down. */
const PREVIEW_WIDTH = 760;

function Card({ id, onAdd }: { id: string; onAdd: (id: string) => void }) {
  const tab = widgetPage(id);
  const Icon = tab ? pageIcon(tab) : null;
  return (
    <button
      className="gallery__card"
      draggable
      onDragStart={(e) => e.dataTransfer.setData(DRAG_WIDGET, id)}
      onClick={() => onAdd(id)}
      aria-label={`Add ${widgetLabel(id)}`}
    >
      <span className="gallery__preview" aria-hidden>
        {Icon ? (
          <span className="gallery__icon">
            <Icon size={34} />
            <small>{ABOUT[tab!] ?? ''}</small>
          </span>
        ) : (
          <span className="gallery__live" style={{ width: PREVIEW_WIDTH }} inert>
            {LIVE[id]?.()}
          </span>
        )}
      </span>
      <span className="gallery__name">
        <Plus size={13} /> {widgetLabel(id)}
      </span>
    </button>
  );
}

/**
 * What can be added, as a row of cards to scroll through (wheel, arrows or
 * touchpad), like the widget picker of a phone. Click one, press Enter on it,
 * or drag it to where it should go.
 */
export function WidgetGallery({ widgets, onAdd }: { widgets: HomeWidget[]; onAdd: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const ids = addable(widgets);
  const scroll = (by: number) => row.current?.scrollBy({ left: by * (row.current.clientWidth * 0.8), behavior: 'smooth' });

  return (
    <section className="gallery" aria-label="Widgets to add">
      <div className="gallery__head">
        <strong>Add a widget</strong>
        <span className="muted">Click to add, or drag one into place</span>
        <span className="gallery__arrows">
          <button className="btn btn--ghost btn--icon" aria-label="Scroll left" onClick={() => scroll(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button className="btn btn--ghost btn--icon" aria-label="Scroll right" onClick={() => scroll(1)}>
            <ChevronRight size={16} />
          </button>
        </span>
      </div>
      {ids.length === 0 ? (
        <p className="muted" style={{ padding: 12 }}>Everything is already on the page.</p>
      ) : (
        <div
          className="gallery__row"
          ref={row}
          // A mouse wheel scrolls it sideways, as there is no other way to move along a row with one.
          onWheel={(e) => {
            if (e.deltaY !== 0 && e.deltaX === 0) row.current?.scrollBy({ left: e.deltaY });
          }}
        >
          {ids.map((id) => (
            <Card key={id} id={id} onAdd={onAdd} />
          ))}
        </div>
      )}
    </section>
  );
}
