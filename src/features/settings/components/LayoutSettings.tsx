import { pageName } from '../../../lib/i18n';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { PAGE_INFO } from '../../../data/pages';
import type { PageTab } from '../../../data/pages';
import { changeUi } from '../../../lib/uiSettings';
import type { NavPlace, SidebarMode } from '../../../core/types/ui';
import { addWidget, homeWidgets, orderedTabs, placeOf, shift } from '../../../lib/layout';
import { Toggle } from './Toggle';
import { pageIcon } from '../../shell/pageIcons';

/** Where each page is: sidebar, home page, both or neither. */
export function LayoutSettings() {
  const ui = useBoundStore((s) => s.settings.ui);
  const commissionsPage = useBoundStore((s) => s.settings.commissionsIn === 'page');
  const setHomeEditing = useBoundStore((s) => s.setHomeEditing);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const order = orderedTabs(ui);
  const widgets = homeWidgets(ui);

  const setHome = (id: string, on: boolean) => changeUi({ home: on ? addWidget(widgets, id) : widgets.filter((w) => w.id !== id) });

  return (
    <>
      <section className="card">
        <h3>Sidebar</h3>
        <label className="setting">
          <span>
            Width
            <small>Compact shows only icons. Auto is compact on the pages that need the width.</small>
          </span>
          <select className="field" value={ui.sidebar} onChange={(e) => changeUi({ sidebar: e.target.value as SidebarMode })}>
            <option value="auto">Auto</option>
            <option value="expanded">Always expanded</option>
            <option value="compact">Always compact</option>
          </select>
        </label>
        <Toggle
          label="Hide the sidebar"
          hint="A small button at the left edge, and its key (Ctrl+Shift+B), bring it back."
          checked={ui.sidebarHidden}
          onChange={(sidebarHidden) => changeUi({ sidebarHidden })}
        />
      </section>

      <section className="card">
        <h3>Pages</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          Put each page in the sidebar, under More, on the home page as a widget, or several. A page that is nowhere is still one
          search away: <kbd>Ctrl</kbd>+<kbd>K</kbd>. Home and Settings always stay in the sidebar.
        </p>
        <div className="layout-table" role="table">
          {order.map((tab: PageTab, i) => {
            const info = PAGE_INFO.find((p) => p.tab === tab)!;
            const Icon = pageIcon(tab);
            const widget = info.widget;
            return (
              <div className="layout-row" role="row" key={tab}>
                <span className="layout-row__name">
                  <Icon size={16} /> {pageName(tab, info.label)}
                </span>
                <select
                  className="field"
                  aria-label={`${pageName(tab, info.label)} in the sidebar`}
                  value={placeOf(ui, tab, commissionsPage)}
                  onChange={(e) => changeUi({ navPlace: { ...ui.navPlace, [tab]: e.target.value as NavPlace } })}
                >
                  <option value="main">Sidebar</option>
                  <option value="more">Under More</option>
                  {!info.essential && <option value="off">Not in the sidebar</option>}
                </select>
                <label className="layout-row__home">
                  <input
                    type="checkbox"
                    disabled={!widget}
                    checked={!!widget && widgets.some((w) => w.id === widget)}
                    onChange={(e) => widget && setHome(widget, e.target.checked)}
                  />
                  Home
                </label>
                <span className="row" style={{ gap: 2 }}>
                  <button className="btn btn--ghost btn--icon" aria-label={`Move ${pageName(tab, info.label)} up`} disabled={i === 0} onClick={() => changeUi({ navOrder: shift(order, tab, -1) })}>
                    <ArrowUp size={14} />
                  </button>
                  <button className="btn btn--ghost btn--icon" aria-label={`Move ${pageName(tab, info.label)} down`} disabled={i === order.length - 1} onClick={() => changeUi({ navOrder: shift(order, tab, 1) })}>
                    <ArrowDown size={14} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button
            className="btn"
            onClick={() => {
              setActiveTab('home');
              setHomeEditing(true);
            }}
          >
            Arrange the home page
          </button>
          <button className="btn" onClick={() => changeUi({ navOrder: [], navPlace: {}, home: null, sidebar: 'auto', sidebarHidden: false })}>
            Restore the default layout
          </button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          You can also drag a page from the sidebar onto the home page, and drag pages in the sidebar to reorder them.
        </p>
      </section>
    </>
  );
}
