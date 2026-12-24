import { useCallback, useEffect, useState } from 'react';
import {
  Button, ContentSwitcher, InlineNotification, NumberInput, Select, SelectItem, SkeletonText, Switch,
  TextArea, TextInput,
} from '@carbon/react';
import { API_URL, apiFetch } from '../../config/api';
import { isSuperAdmin, refreshCurrentUser, useCurrentUser } from '../../lib/currentUser';

export type SectionId = 'general' | 'execution' | 'security';
type Scope = 'tenant' | 'platform';
type Value = string | number;

interface Setting {
  key: string;
  section: SectionId;
  label: string;
  help: string;
  type: 'string' | 'int' | 'enum' | 'ipList';
  min?: number;
  max?: number;
  maxLength?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  zeroIsOff?: boolean;
  strict?: 'lower' | 'higher';
  value: Value;
  source: 'tenant' | 'platform' | 'environment' | 'default';
  inherited: Value;
}

const INTRO: Record<SectionId, string> = {
  general: 'Name and appearance.',
  execution: 'Limits that keep a single flow from running too long or too wide.',
  security: 'Sign-in, sessions and passwords.',
};

function without<T>(obj: Record<string, T>, key: string): Record<string, T> {
  const rest = { ...obj };
  delete rest[key];
  return rest;
}

function display(s: Setting, v: Value): string {
  if (s.type === 'int') return s.zeroIsOff && v === 0 ? 'no limit' : `${Number(v).toLocaleString('en-US')} ${s.unit || ''}`.trim();
  if (s.type === 'enum') return s.options?.find((o) => o.value === v)?.label || String(v);
  if (v === '') return s.type === 'ipList' ? 'every address' : 'built-in';
  return s.type === 'ipList' ? String(v).split('\n').join(', ') : String(v);
}

function origin(s: Setting, scope: Scope): string {
  if (s.source === 'tenant' || (scope === 'platform' && s.source === 'platform')) {
    return `Set here. ${scope === 'tenant' ? 'Platform value' : 'Without it'}: ${display(s, s.inherited)}.`;
  }
  if (s.source === 'platform') return 'Uses the platform value.';
  if (s.source === 'environment') return 'Set by the server environment.';
  return 'Uses the built-in default.';
}

/** One section of the settings registry, for the active tenant or (super-admin) the whole platform. */
export function SettingsSection({ section }: { section: SectionId }) {
  const user = useCurrentUser();
  const superAdmin = isSuperAdmin(user);
  const [scope, setScope] = useState<Scope>('tenant');
  const [settings, setSettings] = useState<Setting[] | null>(null);
  const [draft, setDraft] = useState<Record<string, Value>>({});
  const [reset, setReset] = useState<Record<string, true>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const clearEdits = () => { setDraft({}); setReset({}); };

  const load = useCallback(async (from: Scope) => {
    setSettings(null);
    try {
      const r = await fetch(`${API_URL}/settings?scope=${from}`).then((x) => x.json());
      if (!r.success) throw new Error(r.error);
      setSettings(r.data);
    } catch (e) {
      setSettings([]);
      setMessage({ kind: 'error', text: (e instanceof Error && e.message) || 'Could not load settings' });
    }
  }, []);

  useEffect(() => { clearEdits(); setMessage(null); load(scope); }, [scope, section, load]);

  const shown = (settings || []).filter((s) => s.section === section);
  const current = (s: Setting) => (reset[s.key] ? s.inherited : draft[s.key] ?? s.value);
  const isOwn = (s: Setting) => s.source === scope;
  const dirty = Object.keys(draft).length + Object.keys(reset).length > 0;

  const change = (s: Setting, v: Value) => {
    setMessage(null);
    setReset((r) => without(r, s.key));
    setDraft((d) => (v === s.value ? without(d, s.key) : { ...d, [s.key]: v }));
  };
  const revert = (s: Setting) => {
    setMessage(null);
    setDraft((d) => without(d, s.key));
    setReset((r) => ({ ...r, [s.key]: true }));
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const values = { ...draft, ...Object.fromEntries(Object.keys(reset).map((k) => [k, null])) };
      const r = await apiFetch(`${API_URL}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, values }),
      }).then((x) => x.json());
      if (!r.success) throw new Error(r.error);
      setSettings(r.data);
      clearEdits();
      setMessage({ kind: 'success', text: 'Settings saved' });
      if (section === 'general') await refreshCurrentUser(true);
    } catch (e) {
      setMessage({ kind: 'error', text: (e instanceof Error && e.message) || 'Could not save settings' });
    } finally {
      setSaving(false);
    }
  };

  const field = (s: Setting) => {
    const common = { id: s.key, labelText: s.label, helperText: s.help };
    const v = current(s);
    if (s.type === 'int') {
      return (
        <NumberInput
          id={s.key}
          label={s.unit ? `${s.label} (${s.unit})` : s.label}
          helperText={s.zeroIsOff ? `${s.help} 0 means no limit.` : s.help}
          min={s.min}
          max={s.max}
          value={v as number | ''}
          allowEmpty
          invalidText={`Enter a whole number from ${s.min} to ${s.max?.toLocaleString('en-US')}.`}
          onChange={(_e: unknown, { value }: { value: string | number }) => change(s, value === '' ? '' : Number(value))}
        />
      );
    }
    if (s.type === 'enum') {
      return (
        <Select {...common} value={v} onChange={(e) => change(s, e.target.value)}>
          {s.options!.map((o) => <SelectItem key={o.value} value={o.value} text={o.label} />)}
        </Select>
      );
    }
    if (s.type === 'ipList') {
      return <TextArea {...common} rows={4} value={v} onChange={(e) => change(s, e.target.value)} />;
    }
    return <TextInput {...common} maxLength={s.maxLength} value={v} onChange={(e) => change(s, e.target.value)} />;
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-gray-600">{INTRO[section]}</p>
        {superAdmin && (
          <div className="w-full sm:w-64 shrink-0">
            <ContentSwitcher
              size="sm"
              selectedIndex={scope === 'tenant' ? 0 : 1}
              onChange={({ name }) => setScope(name as Scope)}
            >
              <Switch name="tenant" text="This tenant" />
              <Switch name="platform" text="Platform" />
            </ContentSwitcher>
          </div>
        )}
      </div>

      {message && (
        <InlineNotification kind={message.kind} title={message.text} lowContrast onCloseButtonClick={() => setMessage(null)} />
      )}

      {!settings ? (
        <SkeletonText paragraph lineCount={6} />
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="space-y-7">
            {shown.map((s) => (
              <div key={s.key}>
                {field(s)}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-gray-500">
                  <span>
                    {reset[s.key] ? `Will use ${display(s, s.inherited)} after saving.` : origin(s, scope)}
                    {scope === 'tenant' && s.strict && !reset[s.key] && !isOwn(s) && ' A tenant can only set a stricter limit.'}
                  </span>
                  {isOwn(s) && !reset[s.key] && (
                    <button type="button" className="text-blue-600 hover:underline" onClick={() => revert(s)}>
                      {scope === 'tenant' ? 'Use platform value' : 'Remove'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {shown.length > 0 && (
            <div className="mt-8 flex gap-2">
              <Button type="submit" size="md" disabled={!dirty || saving}>{saving ? 'Saving' : 'Save changes'}</Button>
              <Button type="button" size="md" kind="ghost" disabled={!dirty || saving} onClick={() => { clearEdits(); setMessage(null); }}>
                Discard
              </Button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
