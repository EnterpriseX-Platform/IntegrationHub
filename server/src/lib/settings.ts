import { prisma } from './prisma';
import { getDefaultTenantId } from './tenants';
import { ipInList, isValidIpPattern } from './ipMatch';

/**
 * Typed settings, stored in system_configs. A value is looked up in this order:
 * the tenant's own value, the platform value, the environment variable, the
 * built-in default. Settings marked `strict` are limits a tenant can only tighten.
 */
export type SettingValue = string | number;
export type SettingSection = 'general' | 'execution' | 'security';

export interface SettingDef {
  key: string;
  section: SettingSection;
  label: string;
  help: string;
  type: 'string' | 'int' | 'enum' | 'ipList';
  default: SettingValue;
  env?: string;
  /** The environment variable is in a smaller unit (e.g. ms for a value in minutes). */
  envDivisor?: number;
  min?: number;
  max?: number;
  maxLength?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  /** 0 means "no limit". */
  zeroIsOff?: boolean;
  /** A tenant may only move the platform value this way. */
  strict?: 'lower' | 'higher';
  /** Only a platform value exists (the feature is not tied to a tenant). */
  platformOnly?: boolean;
}

export const SETTINGS: SettingDef[] = [
  {
    key: 'general.name', section: 'general', label: 'Display name', type: 'string', maxLength: 60, default: '',
    help: 'Name in the header and browser tab. Empty uses the built-in name.',
  },
  {
    key: 'general.tagline', section: 'general', label: 'Tagline', type: 'string', maxLength: 100, default: '',
    help: 'Shown under the name on the sign-in page, which always uses the platform value.', platformOnly: true,
  },
  {
    key: 'general.theme', section: 'general', label: 'Default theme', type: 'enum', default: 'light',
    options: [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }],
    help: 'Used until a person picks a theme from the header.',
  },
  {
    key: 'execution.timeoutMinutes', section: 'execution', label: 'Maximum run time', type: 'int', unit: 'minutes',
    env: 'FLOW_EXECUTION_TIMEOUT_MS', envDivisor: 60_000, default: 360, min: 0, max: 10_080, zeroIsOff: true, strict: 'lower',
    help: 'A flow still running after this long is stopped at its next step.',
  },
  {
    key: 'execution.forEachMaxItems', section: 'execution', label: 'For-each item limit', type: 'int', unit: 'items',
    env: 'FLOW_FOREACH_MAX_ITEMS', default: 0, min: 0, max: 10_000_000, zeroIsOff: true, strict: 'lower',
    help: 'Items beyond the limit are skipped, and the run still succeeds. A limit set on the node itself is used instead.',
  },
  {
    key: 'execution.oracleTimeoutSeconds', section: 'execution', label: 'Oracle call timeout', type: 'int', unit: 'seconds',
    env: 'ORACLE_CALL_TIMEOUT_MS', envDivisor: 1000, default: 600, min: 0, max: 86_400, zeroIsOff: true, strict: 'lower',
    help: 'A single Oracle statement is cancelled after this long.',
  },
  {
    key: 'execution.staleHours', section: 'execution', label: 'Mark interrupted runs as failed after', type: 'int', unit: 'hours',
    env: 'EXECUTION_STALE_HOURS', default: 12, min: 0, max: 720, zeroIsOff: true, platformOnly: true,
    help: 'Cleans up runs left as Running by a server restart. Keep it longer than the maximum run time.',
  },
  {
    key: 'security.sessionHours', section: 'security', label: 'Session length', type: 'int', unit: 'hours',
    env: 'AUTH_SESSION_TIMEOUT', default: 24, min: 1, max: 720, strict: 'lower',
    help: 'People sign in again after this long. Shortening it also ends older open sessions.',
  },
  {
    key: 'security.maxLoginAttempts', section: 'security', label: 'Failed sign-ins before lockout', type: 'int', unit: 'attempts',
    env: 'AUTH_MAX_LOGIN_ATTEMPTS', default: 10, min: 0, max: 100, zeroIsOff: true, strict: 'lower',
    help: 'Counts wrong passwords in a row for one account.',
  },
  {
    key: 'security.lockoutMinutes', section: 'security', label: 'Lockout length', type: 'int', unit: 'minutes',
    default: 15, min: 1, max: 1440, strict: 'higher',
    help: 'How long a locked account waits. Setting a new password unlocks it at once.',
  },
  {
    key: 'security.passwordMinLength', section: 'security', label: 'Minimum password length', type: 'int', unit: 'characters',
    default: 8, min: 4, max: 128, strict: 'higher',
    help: 'Checked when a password is set. Existing passwords keep working.',
  },
  {
    key: 'security.ipAllowList', section: 'security', label: 'Allowed IP addresses', type: 'ipList', maxLength: 4000, default: '',
    help: 'One per line: 203.0.113.7, 10.0.0.0/8 or 192.168.1.*. Empty allows every address. A platform list applies as well as a tenant list. Platform admins are never blocked. If people connect from a private network, set TRUST_PROXY on the server to the address of your reverse proxy; otherwise they can forge their address.',
  },
];

const BY_KEY = new Map(SETTINGS.map((d) => [d.key, d]));
export const PLATFORM = 'platform';
/** Every row written here starts with this; the raw config API refuses these keys. */
export const SETTING_ROW_PREFIX = 'setting:';
const rowKey = (scope: string, key: string) => `${SETTING_ROW_PREFIX}${scope}:${key}`;

// Short-lived so another server instance picks up a change without a restart.
const CACHE_MS = 15_000;
const cache = new Map<string, { at: number; values: Record<string, SettingValue> }>();

async function stored(scope: string): Promise<Record<string, SettingValue>> {
  const hit = cache.get(scope);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.values;
  const prefix = rowKey(scope, '');
  const rows = await prisma.systemConfig.findMany({ where: { key: { startsWith: prefix } }, select: { key: true, value: true } });
  const values: Record<string, SettingValue> = {};
  for (const r of rows) {
    const def = BY_KEY.get(r.key.slice(prefix.length));
    if (!def) continue;
    const v = def.type === 'int' ? Number(r.value) : r.value;
    if (def.type === 'int' && !Number.isFinite(v as number)) continue;
    values[def.key] = v;
  }
  cache.set(scope, { at: Date.now(), values });
  return values;
}

function fallback(def: SettingDef): { value: SettingValue; source: 'environment' | 'default' } {
  const raw = def.env ? process.env[def.env] : undefined;
  if (raw !== undefined && raw.trim() !== '' && def.type === 'int') {
    const n = Number(raw) / (def.envDivisor || 1);
    if (Number.isFinite(n) && n >= 0) return { value: n, source: 'environment' };
  }
  return { value: def.default, source: 'default' };
}

/** The stricter of two limits, where 0 can mean "no limit". */
function stricter(def: SettingDef, a: number, b: number): number {
  if (def.zeroIsOff) {
    if (a === 0) return b;
    if (b === 0) return a;
  }
  return def.strict === 'higher' ? Math.max(a, b) : Math.min(a, b);
}

export interface ResolvedSetting {
  value: SettingValue;
  source: 'tenant' | 'platform' | 'environment' | 'default';
  /** Value used when this scope has none of its own. */
  inherited: SettingValue;
}

export async function resolveSettings(tenantId: string | null): Promise<Record<string, ResolvedSetting>> {
  const platform = await stored(PLATFORM);
  const own = tenantId ? await stored(tenantId) : {};
  const out: Record<string, ResolvedSetting> = {};
  for (const def of SETTINGS) {
    const fb = fallback(def);
    const hasPlatform = platform[def.key] !== undefined;
    const base = hasPlatform ? platform[def.key] : fb.value;
    const baseSource = hasPlatform ? ('platform' as const) : fb.source;
    if (tenantId && !def.platformOnly && own[def.key] !== undefined) {
      const mine = own[def.key];
      const value = def.strict ? stricter(def, mine as number, base as number) : mine;
      out[def.key] = { value, source: 'tenant', inherited: base };
    } else {
      out[def.key] = { value: base, source: baseSource, inherited: tenantId ? base : fb.value };
    }
  }
  return out;
}

export async function getSetting<T extends SettingValue>(key: string, tenantId: string | null): Promise<T> {
  return (await resolveSettings(tenantId))[key].value as T;
}

/** Validate one value; returns the value to store, or throws with a message for the user. */
export function parseSetting(def: SettingDef, raw: unknown): SettingValue {
  if (def.type === 'int') {
    const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
    if (typeof n !== 'number' || !Number.isInteger(n)) throw new Error(`${def.label} must be a whole number`);
    if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
      throw new Error(`${def.label} must be between ${def.min} and ${def.max}`);
    }
    return n;
  }
  if (typeof raw !== 'string') throw new Error(`${def.label} must be text`);
  const s = raw.trim();
  if (def.maxLength && s.length > def.maxLength) throw new Error(`${def.label} can have at most ${def.maxLength} characters`);
  if (def.type === 'enum' && !def.options!.some((o) => o.value === s)) throw new Error(`${def.label} is not one of the choices`);
  if (def.type === 'ipList') {
    const list = parseIpList(s);
    const bad = list.find((p) => !isValidIpPattern(p));
    if (bad) throw new Error(`"${bad}" is not an IP address, range or pattern`);
    return list.join('\n');
  }
  return s;
}

export function parseIpList(v: string): string[] {
  return v.split(/[\s,]+/).filter(Boolean);
}

/** Whether the address passes the platform's list and the tenant's own one. */
export function ipAllowed(settings: Record<string, ResolvedSetting>, ip: string): boolean {
  const { value, inherited, source } = settings['security.ipAllowList'];
  return [value, source === 'tenant' ? inherited : ''].every((v) => {
    const list = parseIpList(String(v));
    return !list.length || ipInList(ip, list);
  });
}

/** Save values for the platform (tenantId null) or one tenant. A null value goes back to the inherited one. */
export async function saveSettings(tenantId: string | null, values: Record<string, unknown>, userId: string | null): Promise<void> {
  const base = tenantId ? await resolveSettings(null) : null;
  const writes: { def: SettingDef; value: SettingValue | null }[] = [];
  for (const [key, raw] of Object.entries(values)) {
    const def = BY_KEY.get(key);
    if (!def) throw new Error(`Unknown setting: ${key}`);
    if (tenantId && def.platformOnly) throw new Error(`${def.label} can only be set for the whole platform`);
    const value = raw === null ? null : parseSetting(def, raw);
    if (base && def.strict && value !== null) {
      const limit = base[key].value as number;
      if (stricter(def, value as number, limit) !== value) {
        throw new Error(`${def.label} cannot be ${def.strict === 'higher' ? 'lower' : 'higher'} than the platform limit of ${limit} ${def.unit || ''}`.trim());
      }
    }
    writes.push({ def, value });
  }

  const scope = tenantId || PLATFORM;
  await prisma.$transaction(writes.map(({ def, value }) => {
    const key = rowKey(scope, def.key);
    if (value === null) return prisma.systemConfig.deleteMany({ where: { key } });
    const data = { value: String(value), updatedBy: userId };
    return prisma.systemConfig.upsert({
      where: { key },
      update: data,
      create: { ...data, key, tenantId, category: def.section, description: def.label },
    });
  }));
  cache.delete(scope);
}

/** Limits for one run of a flow, taken from the tenant that owns its project. */
export interface RunLimits {
  forEachMaxItems: number;
  oracleCallTimeoutMs: number;
}

export async function runLimits(projectId: string | null | undefined, startedAt = Date.now()): Promise<{ deadlineAt?: number; limits: RunLimits }> {
  const project = projectId ? await prisma.project.findUnique({ where: { id: projectId }, select: { tenantId: true } }) : null;
  const s = await resolveSettings(project?.tenantId || (await getDefaultTenantId()));
  const minutes = s['execution.timeoutMinutes'].value as number;
  return {
    deadlineAt: minutes > 0 ? startedAt + minutes * 60_000 : undefined,
    limits: {
      forEachMaxItems: s['execution.forEachMaxItems'].value as number,
      oracleCallTimeoutMs: Math.round((s['execution.oracleTimeoutSeconds'].value as number) * 1000),
    },
  };
}

/** Name, tagline and default theme for the UI. */
export async function brandingFor(tenantId: string | null) {
  const s = await resolveSettings(tenantId);
  return {
    name: s['general.name'].value as string,
    tagline: s['general.tagline'].value as string,
    theme: s['general.theme'].value as string,
  };
}
