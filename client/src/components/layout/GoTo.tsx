import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from '@carbon/icons-react';
import { API_URL } from '../../config/api';
import { useCurrentUser } from '../../lib/currentUser';
import { navPlaces } from './nav';

interface Hit { path: string; label: string; kind: string }

/** The header's search: goes to a page or a project. Opens with Cmd/Ctrl+K. */
export function GoTo() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [projects, setProjects] = useState<Hit[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
    };
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, []);

  useEffect(() => {
    if (!open) { setQ(''); return; }
    input.current?.focus();
    fetch(`${API_URL}/projects`)
      .then((r) => r.json())
      .then((r) => setProjects((r.data || []).map((p: { id: string; name: string }) => ({ path: `/projects/${p.id}`, label: p.name, kind: 'Project' }))))
      .catch(() => setProjects([]));
  }, [open]);

  const hits = useMemo(() => {
    const pages: Hit[] = navPlaces(user).flatMap((p) => p.items.map((i) => ({ path: i.path, label: i.label, kind: p.label })));
    const words = q.trim().toLowerCase();
    return [...pages, ...(projects || [])].filter((h) => h.label.toLowerCase().includes(words)).slice(0, 10);
  }, [q, projects, user]);

  const go = (h?: Hit) => { if (h) { setOpen(false); setAt(0); input.current?.blur(); navigate(h.path); } };

  return (
    <div className={`app-goto ${open ? 'app-goto--open' : ''}`} ref={box}>
      <button type="button" className="app-goto__icon" aria-label="Search" onClick={() => setOpen(true)}><Search size={20} /></button>
      <div className="app-goto__field">
        <Search size={16} />
        <input
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls="app-goto-list"
          aria-label="Search pages and projects"
          placeholder="Search pages and projects"
          value={q}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => { setOpen(true); setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
            if (e.key === 'Enter' && open) go(hits[at]);
            if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
          }}
        />
        {!open && <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}
      </div>
      {open && (
        <ul id="app-goto-list" role="listbox" className="app-goto__list" onMouseDown={(e) => e.preventDefault()}>
          {hits.map((h, i) => (
            <li key={h.path} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); go(h); }}>
              <span className="truncate">{h.label}</span><small>{h.kind}</small>
            </li>
          ))}
          {!hits.length && <li className="app-goto__none">Nothing matches "{q}"</li>}
        </ul>
      )}
    </div>
  );
}
