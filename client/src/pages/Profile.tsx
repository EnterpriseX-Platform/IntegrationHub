import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { InlineNotification, Loading, PasswordInput, TextInput } from '@carbon/react';
import { Button } from '../components/ui/Button';
import { API_URL, apiFetch } from '../config/api';
import { refreshCurrentUser } from '../lib/currentUser';

interface UserProfile { id: string; email: string; name: string; role: string; createdAt?: string }

const EMPTY = { current: '', next: '', again: '' };

async function send(path: string, body?: unknown) {
  const res = await apiFetch(`${API_URL}${path}`, body === undefined ? {} : {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || `The server answered ${res.status}`);
  return json.data;
}

export default function Profile() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [pw, setPw] = useState(EMPTY);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(() => send('/auth/me')
    .then((u: UserProfile) => { setProfile(u); setName(u.name || ''); })
    .catch((e) => setNote({ kind: 'error', text: e.message })), []);
  useEffect(() => { load(); }, [load]);

  const save = (what: string, done: string, work: () => Promise<unknown>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(what); setNote(null);
    try { await work(); setNote({ kind: 'success', text: done }); }
    catch (err) { setNote({ kind: 'error', text: err instanceof Error ? err.message : String(err) }); }
    finally { setBusy(''); }
  };

  const saveName = save('name', 'Your name is saved', async () => {
    await send('/auth/profile', { name });
    await Promise.all([refreshCurrentUser(true), load()]);
  });
  const savePassword = save('password', 'Your password is changed. Other devices are signed out.', async () => {
    if (pw.next !== pw.again) throw new Error('The two new passwords are not the same');
    await send('/auth/password', { currentPassword: pw.current, newPassword: pw.next });
    setPw(EMPTY);
  });

  if (!profile && !note) return <div className="app-wait"><Loading small withOverlay={false} description="Loading your profile" /></div>;

  return (
    <div className="app-page app-narrow">
      <h1>My profile</h1>
      {note && <InlineNotification kind={note.kind} lowContrast title={note.text} onClose={() => { setNote(null); return false; }} />}
      {profile && (
        <>
          <form className="app-form" onSubmit={saveName}>
            <TextInput id="profile-name" labelText="Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <TextInput id="profile-email" labelText="Username" value={profile.email} readOnly helperText="Only an administrator can change this." />
            <TextInput id="profile-role" labelText="Role" value={profile.role === 'admin' ? 'Administrator' : 'User'} readOnly />
            <div><Button type="submit" isLoading={busy === 'name'} disabled={!name.trim() || name === profile.name}>Save name</Button></div>
          </form>
          <form className="app-form" onSubmit={savePassword}>
            <h2>Change password</h2>
            <PasswordInput id="profile-current-password" labelText="Current password" autoComplete="current-password" value={pw.current}
              onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
            <PasswordInput id="profile-new-password" labelText="New password" autoComplete="new-password" value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
            <PasswordInput id="profile-confirm-password" labelText="New password again" autoComplete="new-password" value={pw.again}
              onChange={(e) => setPw({ ...pw, again: e.target.value })} required />
            <div><Button type="submit" isLoading={busy === 'password'}>Change password</Button></div>
          </form>
        </>
      )}
    </div>
  );
}
