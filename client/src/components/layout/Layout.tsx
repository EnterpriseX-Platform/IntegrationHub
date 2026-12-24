import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { BottomBar, Sidebar } from './Sidebar';
import { Header } from './Header';
import { API_URL } from '../../config/api';
import { refreshCurrentUser } from '../../lib/currentUser';

const MOBILE_BREAKPOINT = 768; // tailwind md
const RAIL_BREAKPOINT = 1056;  // below this the side menu starts as an icon rail
const FOLD_KEY = 'nav-fold';   // 'rail' | 'full', once the person has chosen

// Pages that fill the window and scroll inside themselves; the others grow with their content
const FILL = /^\/(schedulers|tasks|baskets|file-explorer|data-repository|analytics-workbench|projects\/[^/]+)(\/|$)/;
// The flow canvas has no card around it
const CANVAS = /\/designer$/;

function startsFolded(): boolean {
  let saved: string | null = null;
  try { saved = localStorage.getItem(FOLD_KEY); } catch { /* use the width */ }
  return saved ? saved === 'rail' : window.innerWidth < RAIL_BREAKPOINT;
}

const Layout: React.FC = () => {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT
  );
  const [isFolded, setIsFolded] = useState(startsFolded);
  const [authChecked, setAuthChecked] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
      setIsFolded(startsFolded());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const toggleFold = () => {
    try { localStorage.setItem(FOLD_KEY, isFolded ? 'full' : 'rail'); } catch { /* not remembered */ }
    setIsFolded(!isFolded);
  };

  // Check authentication on mount
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login', { replace: true, state: { from: `${location.pathname}${location.search}` } });
      return;
    }

    // Verify token is still valid
    fetch(`${API_URL}/auth/me`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => {
        // Only the app's own 401 ends the session. Anything else that isn't OK
        // (a 5xx, a 403 from a proxy) means we couldn't check — handled below.
        if (!res.ok && res.status !== 401) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        if (!data.success) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          navigate('/login', { replace: true, state: { from: `${location.pathname}${location.search}` } });
        } else {
          // Update user info in case it changed
          localStorage.setItem('user', JSON.stringify(data.data));
          setAuthChecked(true);
        }
      })
      .catch(() => {
        // If API is unreachable, still allow access with existing token
        setAuthChecked(true);
      });
    // Checked once on mount; location is only read to remember where to return after login
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  // Pick up role changes (or a revoked session) without a reload: re-check on
  // navigation and when the tab regains focus (throttled in refreshCurrentUser)
  useEffect(() => {
    if (!authChecked) return;
    const check = () => refreshCurrentUser().then((ok) => {
      if (!ok) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login', { replace: true });
      }
    });
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authChecked, location.pathname]);

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  const kind = CANVAS.test(location.pathname) ? 'canvas' : FILL.test(location.pathname) ? 'fill' : 'flow';
  return (
    <div className="app-shell">
      <Header />
      <div className="app-body">
        {!isMobile && <Sidebar isCollapsed={isFolded} onToggle={toggleFold} />}
        <main id="main-content" className={`app-main app-main--${kind}`}>
          <div className="app-card"><Outlet /></div>
        </main>
      </div>
      {isMobile && <BottomBar />}
    </div>
  );
};

export default Layout;
