import { useEffect, useState } from 'react';
import { Loading, Select, SelectItem, TextInput } from '@carbon/react';
import { Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '../ui/Button';
import { State } from '../ui/State';
import { API_URL, apiFetch } from '../../config/api';

interface Member { id: string; role: string; user: { id: string; email: string; name: string | null } }
interface Tenant { id: string; slug: string; name: string; status: string; projectCount: number; members: Member[] }


/** Settings → Tenants (super-admin): create tenants, suspend them, manage who belongs to each. */
export function TenantsPanel() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState({ slug: '', name: '' });
  const [member, setMember] = useState({ email: '', role: 'member' });

  const load = async () => {
    try {
      const r = await fetch(`${API_URL}/admin/tenants`).then((x) => x.json());
      if (!r.success) throw new Error(r.error || 'Could not load tenants');
      setTenants(r.data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tenants');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const call = async (url: string, method: string, body?: unknown) => {
    const r = await apiFetch(`${API_URL}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then((x) => x.json());
    if (!r.success) { alert(r.error || 'Failed'); return false; }
    await load();
    return true;
  };

  if (loading) return <div className="app-wait"><Loading small withOverlay={false} description="Loading tenants" /></div>;

  return (
    <div className="space-y-5">
      {error && <p className="app-error">{error}</p>}

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => { e.preventDefault(); if (await call('/admin/tenants', 'POST', form)) setForm({ slug: '', name: '' }); }}
      >
        <TextInput id="tenant-slug" className="w-40 flex-none" labelText="Short name" placeholder="acme" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required />
        <TextInput id="tenant-name" className="max-w-sm flex-1" labelText="Name" placeholder="Acme Co., Ltd." value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <Button type="submit" leftIcon={<Plus className="h-4 w-4" />}>New tenant</Button>
      </form>

      <div className="app-table">
        <table>
          <thead><tr>
            <th>Tenant</th><th className="app-hide-s">Short name</th><th className="app-hide-s">Projects</th>
            <th>Members</th><th>Status</th><th aria-label="Actions" />
          </tr></thead>
          <tbody>
            {tenants.map((t) => {
              const isOpen = openId === t.id;
              return [
                <tr key={t.id} className="cursor-pointer" onClick={() => setOpenId(isOpen ? null : t.id)}>
                  <td className="app-table__main"><span className="flex items-center gap-2">
                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    {t.name}
                  </span></td>
                  <td className="app-hide-s">{t.slug}</td>
                  <td className="app-hide-s">{t.projectCount}</td>
                  <td>{t.members.length}</td>
                  <td>
                    <State tone={t.status === 'active' ? 'ok' : 'quiet'}>{t.status === 'active' ? 'Active' : 'Suspended'}</State>
                  </td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    {t.slug !== 'default' && (
                      <button className="text-[13px] text-blue-600 hover:underline"
                        onClick={() => call(`/admin/tenants/${t.id}`, 'PUT', { status: t.status === 'active' ? 'suspended' : 'active' })}>
                        {t.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>,
                isOpen && (
                  <tr key={`${t.id}-m`} className="bg-gray-50">
                    <td colSpan={6} className="!whitespace-normal !p-4">
                      <div className="flex flex-wrap items-end gap-3 mb-3">
                        <TextInput id="member-email" className="max-w-xs flex-1" labelText="Username" hideLabel placeholder="Username" value={member.email}
                          onChange={(e) => setMember({ ...member, email: e.target.value })} />
                        <Select id="member-role" className="w-40 flex-none" labelText="Role" hideLabel value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })}>
                          <SelectItem value="member" text="Member" />
                          <SelectItem value="tenant-admin" text="Tenant admin" />
                        </Select>
                        <Button variant="secondary" onClick={async () => { if (await call(`/admin/tenants/${t.id}/members`, 'POST', member)) setMember({ email: '', role: 'member' }); }}>
                          Add member
                        </Button>
                      </div>
                      {t.members.length === 0 ? <p className="text-gray-500 text-sm">No members.</p> : (
                        <ul className="app-list">
                          {t.members.map((m) => (
                            <li key={m.id} className="app-row">
                              <span className="flex-1 text-gray-900">{m.user.name || m.user.email} <span className="text-gray-500">{m.user.email}</span></span>
                              <span className="text-[12px] text-gray-600">{m.role === 'tenant-admin' ? 'Tenant admin' : 'Member'}</span>
                              <button title="Remove" className="text-gray-500 hover:text-red-600"
                                onClick={() => call(`/admin/tenants/${t.id}/members/${m.id}`, 'DELETE')}>
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
