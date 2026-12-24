import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Close, Dashboard, Flash, FolderOpen, Menu, RecentlyViewed } from '@carbon/icons-react';
import { useCurrentUser } from '../../lib/currentUser';
import { isAt, navPlaces } from './nav';

const OPEN_KEY = 'nav-open';

function savedOpen(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; }
}

/** The places as groups that fold. The current place opens by itself. */
function Places({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const places = navPlaces(useCurrentUser());
  const current = places.find((p) => p.items.some((i) => isAt(pathname, i.path)))?.id;
  const [open, setOpen] = useState<Record<string, boolean>>(savedOpen);

  useEffect(() => { if (current) setOpen((o) => ({ ...o, [current]: true })); }, [current]);

  const toggle = (id: string, now: boolean) => {
    const next = { ...open, [id]: !now };
    setOpen(next);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* not remembered */ }
  };

  return (
    <>
      {places.map((place) => {
        // Work places start open; Settings opens when someone goes there
        const isOpen = open[place.id] ?? place.id !== 'settings';
        const Icon = place.icon;
        return (
          <div key={place.id} className="app-nav__place">
            <button type="button" className="app-nav__head" aria-expanded={isOpen} onClick={() => toggle(place.id, isOpen)}>
              <Icon size={18} />
              <span>{place.label}</span>
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {isOpen && place.items.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                onClick={onNavigate}
                aria-current={isAt(pathname, item.path) ? 'page' : undefined}
                className="app-nav__item"
              >
                {item.label}
              </Link>
            ))}
          </div>
        );
      })}
    </>
  );
}

/** Side menu: 252px, or a 56px rail of icons. */
export function Sidebar({ isCollapsed, onToggle }: { isCollapsed: boolean; onToggle: () => void }) {
  const { pathname } = useLocation();
  const places = navPlaces(useCurrentUser());
  return (
    <nav aria-label="Main navigation" className={`app-nav ${isCollapsed ? 'app-nav--rail' : ''}`}>
      <div className="app-nav__list">
        {isCollapsed
          ? places.map((place) => (
            <div key={place.id} className="app-nav__railgroup">
              {(place.id === 'settings' ? [{ ...place.items[0], label: 'Settings' }] : place.items).map((item) => {
                const Icon = item.icon;
                const on = place.id === 'settings' ? isAt(pathname, '/settings') : isAt(pathname, item.path);
                return (
                  <Link key={item.path} to={item.path} title={item.label} aria-label={item.label} aria-current={on ? 'page' : undefined} className="app-nav__icon">
                    <Icon size={20} />
                  </Link>
                );
              })}
            </div>
          ))
          : <Places />}
      </div>
      <button type="button" className="app-nav__fold" onClick={onToggle} aria-label={isCollapsed ? 'Expand menu' : 'Collapse menu'} title={isCollapsed ? 'Expand menu' : undefined}>
        {isCollapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /> Collapse</>}
      </button>
    </nav>
  );
}

const PHONE_TABS = [
  { path: '/dashboard', label: 'Dashboard', icon: Dashboard },
  { path: '/projects', label: 'Projects', icon: FolderOpen },
  { path: '/tasks', label: 'Run Flow', icon: Flash },
  { path: '/executions', label: 'Executions', icon: RecentlyViewed },
];

/** Phones: a bottom bar with four destinations, and More for everything else. */
export function BottomBar() {
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [pathname]);
  const inTabs = PHONE_TABS.some((t) => isAt(pathname, t.path));
  return (
    <>
      {more && (
        <div className="app-more" role="dialog" aria-label="Menu">
          <Places onNavigate={() => setMore(false)} />
        </div>
      )}
      <nav aria-label="Main navigation" className="app-bottom">
        {PHONE_TABS.map(({ path, label, icon: Icon }) => (
          <Link key={path} to={path} aria-current={!more && isAt(pathname, path) ? 'page' : undefined}>
            <Icon size={20} />{label}
          </Link>
        ))}
        <button type="button" aria-expanded={more} aria-current={more || !inTabs ? 'page' : undefined} onClick={() => setMore((v) => !v)}>
          {more ? <Close size={20} /> : <Menu size={20} />}More
        </button>
      </nav>
    </>
  );
}
