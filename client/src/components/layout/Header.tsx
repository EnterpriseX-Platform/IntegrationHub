import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sun, Moon, User, Settings, Logout as LogOut } from '@carbon/icons-react';

import { isAdminUser, useCurrentUser } from '../../lib/currentUser';
import { TenantSwitcher } from '../tenant/TenantSwitcher';
import { BrandLogo } from '../ui/BrandLogo';
import { APP_NAME, applyBranding, applyTheme } from '../../config/brand';
import { BASE_PATH } from '../../config/api';
import { GoTo } from './GoTo';

/** The dark header: the name, the tenant, search, settings and the account menu. */
export function Header() {
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [theme, setTheme] = useState<string>(() => document.documentElement.dataset.theme || 'light');
  const accountRef = useRef<HTMLDivElement>(null);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('theme', next); } catch { /* ignore */ }
    setTheme(next);
  };

  const user = useCurrentUser();
  const isAdmin = isAdminUser(user);
  const brandName = user?.branding?.name || APP_NAME;
  useEffect(() => {
    applyBranding(user?.branding);
    setTheme(document.documentElement.dataset.theme || 'light');
  }, [user?.branding]);
  const userName = user?.name || user?.email || 'Account';

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!accountRef.current?.contains(e.target as Node)) setIsProfileOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsProfileOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  const go = (path: string) => { setIsProfileOpen(false); navigate(path); };
  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = `${BASE_PATH}/login`;
  };

  return (
    <header className="app-header" aria-label={brandName}>
      <a href="#main-content" className="app-header__skip">Skip to main content</a>
      <Link to="/dashboard" className="app-header__name" title={brandName}>
        <BrandLogo size={26} />
        <span className="truncate">{brandName}</span>
      </Link>
      <TenantSwitcher />
      <GoTo />
      {isAdmin && (
        <button type="button" className="app-header__action app-header__settings" aria-label="Settings" title="Settings" onClick={() => go('/settings')}>
          <Settings size={20} />
        </button>
      )}
      <div className="relative" ref={accountRef}>
        <button type="button" className="app-header__avatar" aria-label={`Account: ${userName}`} aria-expanded={isProfileOpen} onClick={() => setIsProfileOpen((v) => !v)}>
          {userName.charAt(0).toUpperCase()}
        </button>
        {isProfileOpen && (
          <div className="app-menu app-header__account">
            <div className="app-menu__who">
              <p className="truncate">{userName}</p>
              {user?.email && user.email !== userName && <small className="truncate">{user.email}</small>}
            </div>
            <button type="button" onClick={() => go('/profile')}><User size={16} /> Your profile</button>
            {isAdmin && <button type="button" onClick={() => go('/settings')}><Settings size={16} /> Settings</button>}
            <button type="button" onClick={toggleTheme}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
            <button type="button" className="app-menu__last" onClick={handleLogout}><LogOut size={16} /> Sign out</button>
          </div>
        )}
      </div>
    </header>
  );
}
