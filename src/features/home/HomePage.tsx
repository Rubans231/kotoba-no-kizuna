import { useEffect, useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Pencil, PanelLeft, RotateCcw, Check, X, MoveVertical } from 'lucide-react';
import type { RefObject } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { pageInfo } from '../../data/pages';
import { addWidget, homeWidgets, moveBefore, resize, widgetLabel, widgetOfTab, widgetPage } from '../../lib/layout';
import { changeUi } from '../../lib/uiSettings';
import type { HomeWidget } from '../../core/types/ui';
import { PAGES } from '../shell/pages';
import { DRAG_TAB } from '../shell/pageIcons';
import { WidgetGallery, DRAG_WIDGET } from './WidgetGallery';
import { FavouriteGreeting } from '../favourite/Favourite';
import { CompanionWidget, DecksWidget, HeatmapWidget, IncompleteWidget, TodayWidget, WelcomeWidget } from './widgets';
import '../../panels.css';
import './home.css';

/**
 * While something is dragged: no pointer events inside widgets (they would
 * fire enter/leave for every child and make the highlight blink), and the
 * page scrolls when the pointer is near its top or bottom.
 */
const EDGE = 90;
const MAX_SPEED = 22;

function useDragging(setDragging: (on: boolean) => void, setOver: (id: string | null) => void, grid: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let y = -1;
    let timer: number | undefined;
    const scroller = () => grid.current?.closest<HTMLElement>('.shell__page') ?? null;
    const tick = () => {
      const box = scroller();
      if (!box || y < 0) return;
      const rect = box.getBoundingClientRect();
      const fromTop = y - rect.top;
      const fromBottom = rect.bottom - y;
      if (fromTop < EDGE) box.scrollBy({ top: -Math.ceil((1 - Math.max(fromTop, 0) / EDGE) * MAX_SPEED) });
      else if (fromBottom < EDGE) box.scrollBy({ top: Math.ceil((1 - Math.max(fromBottom, 0) / EDGE) * MAX_SPEED) });
    };
    const start = () => {
      setDragging(true);
      timer ??= window.setInterval(tick, 16);
    };
    const stop = () => {
      setDragging(false);
      setOver(null);
      window.clearInterval(timer);
      timer = undefined;
      y = -1;
    };
    const move = (e: globalThis.DragEvent) => {
      y = e.clientY;
    };
    document.addEventListener('dragstart', start);
    document.addEventListener('dragover', move);
    document.addEventListener('dragend', stop);
    document.addEventListener('drop', stop);
    return () => {
      document.removeEventListener('dragstart', start);
      document.removeEventListener('dragover', move);
      document.removeEventListener('dragend', stop);
      document.removeEventListener('drop', stop);
      window.clearInterval(timer);
    };
  }, [setDragging, setOver, grid]);
}

const BUILT_IN: Record<string, () => ReactNode> = {
  welcome: () => <WelcomeWidget />,
  today: () => <TodayWidget />,
  heatmap: () => <HeatmapWidget />,
  decks: () => <DecksWidget />,
  incomplete: () => <IncompleteWidget />,
  companion: () => <CompanionWidget />,
};

function WidgetBody({ id }: { id: string }) {
  const tab = widgetPage(id);
  if (tab) {
    const Page = PAGES[tab];
    return Page ? <Page /> : null;
  }
  return <>{BUILT_IN[id]?.()}</>;
}

/** The home page: widgets in a grid of four columns, which the player arranges. */
function Overview() {
  const ui = useBoundStore((s) => s.settings.ui);
  const editing = useBoundStore((s) => s.homeEditing);
  const setEditing = useBoundStore((s) => s.setHomeEditing);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  useDragging(setDragging, setOver, grid);
  const widgets = homeWidgets(ui);
  const save = (next: HomeWidget[]) => changeUi({ home: next });
  const ids = widgets.map((w) => w.id);

  const pinned = (id: string) => {
    const tab = widgetPage(id);
    return tab ? (ui.navPlace[tab] ?? pageInfo(tab)?.place) !== 'off' : false;
  };

  const onDrop = (event: DragEvent, before: string | null) => {
    event.preventDefault();
    setOver(null);
    const moved = event.dataTransfer.getData(DRAG_WIDGET);
    const tab = event.dataTransfer.getData(DRAG_TAB);
    if (moved && !ids.includes(moved)) save(addWidget(widgets, moved, before));
    else if (moved) save(moveBefore(widgets, widgets.find((w) => w.id === moved)!, widgets.find((w) => w.id === before) ?? null));
    else if (tab) {
      // A page dragged from the sidebar becomes a widget, and stays in the sidebar.
      const id = widgetOfTab(tab);
      if (id) {
        save(addWidget(widgets, id, before));
        setEditing(true);
      }
    }
  };

  return (
    <div className="panel home">
      <div className="home__bar row row--end">
        {editing ? (
          <>
            <button className="btn btn--small" onClick={() => changeUi({ home: null })}>
              <RotateCcw size={13} /> Reset
            </button>
            <button className="btn btn--small btn--primary" onClick={() => setEditing(false)}>
              <Check size={13} /> Done
            </button>
          </>
        ) : (
          <button className="btn btn--small btn--ghost" onClick={() => setEditing(true)} title="Rearrange, resize, add or remove what is here">
            <Pencil size={13} /> Customize
          </button>
        )}
      </div>

      {!editing && <FavouriteGreeting />}
      {editing && <WidgetGallery widgets={widgets} onAdd={(id) => save(addWidget(widgets, id))} />}

      <div ref={grid} className={`home__grid ${editing ? 'home__grid--editing' : ''} ${dragging ? 'home__grid--dragging' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, null)}>
        {widgets.map((widget, i) => {
          const tab = widgetPage(widget.id);
          return (
            <div
              key={widget.id}
              className={`widget widget--${widget.cols} ${tab ? 'widget--page' : ''} ${tab && widget.tall ? 'widget--tall' : ''} ${over === widget.id ? 'widget--over' : ''}`}
              draggable={editing}
              onDragStart={(e) => e.dataTransfer.setData(DRAG_WIDGET, widget.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setOver((now) => (now === widget.id ? now : widget.id));
              }}
              onDragLeave={(e) => {
                // Moving onto something inside it is not leaving.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((now) => (now === widget.id ? null : now));
              }}
              onDrop={(e) => {
                e.stopPropagation();
                onDrop(e, widget.id);
              }}
            >
              {editing && (
                <div className="widget__tools" role="toolbar" aria-label={widgetLabel(widget.id)}>
                  <strong>{widgetLabel(widget.id)}</strong>
                  <button aria-label="Move earlier" disabled={i === 0} onClick={() => save(moveBefore(widgets, widget, widgets[i - 1]))}>
                    <ArrowUp size={14} />
                  </button>
                  <button aria-label="Move later" disabled={i === widgets.length - 1} onClick={() => save(moveBefore(widgets, widget, widgets[i + 2] ?? null))}>
                    <ArrowDown size={14} />
                  </button>
                  <button aria-label="Narrower" disabled={widget.cols === 1} onClick={() => save(resize(widgets, widget.id, -1))}>
                    <ChevronLeft size={14} />
                  </button>
                  <button aria-label="Wider" disabled={widget.cols === 4} onClick={() => save(resize(widgets, widget.id, 1))}>
                    <ChevronRight size={14} />
                  </button>
                  {tab && (
                    <>
                      <button aria-label="Taller or shorter" aria-pressed={widget.tall} onClick={() => save(widgets.map((w) => (w === widget ? { ...w, tall: !w.tall } : w)))}>
                        <MoveVertical size={14} />
                      </button>
                      <button
                        aria-label="In the sidebar"
                        aria-pressed={pinned(widget.id)}
                        title={pinned(widget.id) ? 'In the sidebar: click to take it out' : 'Put it in the sidebar too'}
                        onClick={() => changeUi({ navPlace: { ...ui.navPlace, [tab]: pinned(widget.id) ? 'off' : 'main' } })}
                      >
                        <PanelLeft size={14} />
                      </button>
                    </>
                  )}
                  <button aria-label="Remove" onClick={() => save(widgets.filter((w) => w !== widget))}>
                    <X size={14} />
                  </button>
                </div>
              )}
              <div className="widget__body" inert={editing && !!tab}>
                <WidgetBody id={widget.id} />
              </div>
            </div>
          );
        })}
        {widgets.length === 0 && (
          <p className="muted home__empty">
            Nothing here. {editing ? 'Add a widget above, or drag a page here from the sidebar.' : 'Use Customize to add widgets.'}
          </p>
        )}
      </div>
    </div>
  );
}

/** The overview, or the deck chosen in the sidebar. */
export function HomePage() {
  return <Overview />;
}

