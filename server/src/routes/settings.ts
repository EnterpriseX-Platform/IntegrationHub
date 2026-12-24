import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { currentUser } from '../lib/access';
import { clientIp, ipInList } from '../lib/ipMatch';
import { SETTINGS, parseIpList, resolveSettings, saveSettings } from '../lib/settings';

const router = Router();

// Tenant-admins manage their own tenant's values; platform values need a super-admin.
router.use(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const u = await currentUser(req);
    if (!u.isAdmin) return res.status(403).json({ success: false, error: 'Admin access required' });
    const row = u.id ? await prisma.user.findUnique({ where: { id: u.id }, select: { role: true } }) : null;
    (req as any).superAdmin = u.id ? row?.role === 'admin' : true; // no user only with REQUIRE_LOGIN=false
    return next();
  } catch (err) {
    return next(err);
  }
});

/** The tenant to act on, null for the platform, undefined when refused (response sent). */
function scopeOf(req: Request, res: Response, scope: unknown): string | null | undefined {
  if (scope === 'platform') {
    if ((req as any).superAdmin) return null;
    res.status(403).json({ success: false, error: 'Only a platform admin can change platform settings' });
    return undefined;
  }
  const tenantId = (req as any).tenantId as string | undefined;
  if (scope === 'tenant' && tenantId) return tenantId;
  res.status(400).json({ success: false, error: 'scope must be "tenant" or "platform"' });
  return undefined;
}

async function payload(tenantId: string | null) {
  const resolved = await resolveSettings(tenantId);
  return SETTINGS
    .filter((d) => !(tenantId && d.platformOnly))
    .map(({ env: _env, envDivisor: _divisor, ...def }) => ({ ...def, ...resolved[def.key] }));
}

// GET /settings?scope=tenant|platform
router.get('/', async (req: Request, res: Response) => {
  const tenantId = scopeOf(req, res, req.query.scope ?? 'tenant');
  if (tenantId === undefined) return undefined;
  try {
    return res.json({ success: true, data: await payload(tenantId) });
  } catch (error) {
    console.error('Get settings error:', error);
    return res.status(500).json({ success: false, error: 'Could not load settings' });
  }
});

// PUT /settings { scope, values: { key: value | null } } - null goes back to the inherited value
router.put('/', async (req: Request, res: Response) => {
  const { scope, values } = req.body || {};
  const tenantId = scopeOf(req, res, scope);
  if (tenantId === undefined) return undefined;
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return res.status(400).json({ success: false, error: 'values must be an object' });
  }
  const list = values['security.ipAllowList'];
  if (typeof list === 'string' && list.trim() && !(req as any).superAdmin && !ipInList(clientIp(req), parseIpList(list))) {
    return res.status(400).json({ success: false, error: `Your own address (${clientIp(req)}) is not in the list. Add it first, or you would lock yourself out.` });
  }
  try {
    await saveSettings(tenantId, values, (req as any).userId || null);
  } catch (error: any) {
    if (error?.constructor === Error) return res.status(400).json({ success: false, error: error.message });
    console.error('Save settings error:', error);
    return res.status(500).json({ success: false, error: 'Could not save settings' });
  }
  return res.json({ success: true, data: await payload(tenantId) });
});

export default router;
