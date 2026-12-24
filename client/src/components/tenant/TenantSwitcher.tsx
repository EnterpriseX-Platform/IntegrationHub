import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { API_URL, apiFetch } from '../../config/api';
import { refreshCurrentUser, useCurrentUser } from '../../lib/currentUser';

/** Header control (Carbon UI-shell style): shows the active tenant and switches to another one. */
export function TenantSwitcher() {
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const tenants = user?.tenants || [];
  const active = tenants.find((t) => t.id === user?.tenantId);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (tenants.length < 2 || !active) return null;

  const pick = async (id: string) => {
    if (id === user?.tenantId) { setOpen(false); return; }
    setBusy(true);
    try {
      const res = await apiFetch(`${API_URL}/auth/switch-tenant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId: id }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      await refreshCurrentUser(true);
      // Every page holds tenant data in state: start clean on the new tenant
      window.location.reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not switch tenant');
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        title="Switch tenant"
        className="app-header__box"
      >
        <Building2 className="w-[18px] h-[18px] shrink-0" />
        <span className="min-w-0 text-left"><small>Tenant</small><b className="truncate">{active.name}</b></span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-[#a8a8a8] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="app-menu left-0 w-72">
                    {tenants.map((t) => (
            <button
              key={t.id}
              onClick={() => pick(t.id)}
              aria-current={t.id === user?.tenantId || undefined}
            >
              <span className="flex-1 min-w-0">
                <span className="block truncate">{t.name}</span>
                <span className="block text-[12px] text-gray-500">{t.slug} · {t.role === 'tenant-admin' ? 'Admin' : 'Member'}</span>
              </span>
              {t.id === user?.tenantId && <Check className="w-4 h-4 text-blue-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
