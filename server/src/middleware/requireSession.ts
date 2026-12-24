import { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { resolveTenant } from '../lib/tenants';
import { runWithTenant } from '../lib/tenantContext';
import { ipAllowed, resolveSettings } from '../lib/settings';
import { clientIp } from '../lib/ipMatch';

/**
 * Require a logged-in user (a valid row in `sessions`, as issued by /auth/login).
 *
 * The token is read from `Authorization: Bearer <token>` or, for plain browser
 * downloads (<a href>, window.open) that cannot send a header, from `?token=`.
 */
function reject(req: Request, res: Response, error: string) {
  // Logged so a caller that breaks (a script or partner system that never logged in) shows up
  console.warn(`[auth] 401 ${req.method} ${req.originalUrl.split('?')[0]} — ${error} — ip=${req.ip} ua="${req.get('user-agent') || ''}"`);
  res.status(401).json({ success: false, error });
}

export async function requireSession(req: Request, res: Response, next: NextFunction) {
  // Emergency switch: REQUIRE_LOGIN=false turns the check off without a rebuild
  if (process.env.REQUIRE_LOGIN === 'false') return next();
  if (req.method === 'OPTIONS') return next();

  const header = req.headers.authorization;
  const token = (header?.startsWith('Bearer ') ? header.slice(7) : '') || (typeof req.query.token === 'string' ? req.query.token : '');
  if (!token) return reject(req, res, 'Login required');
  try {
    const session = await prisma.session.findUnique({ where: { token } });
    if (!session || session.expiresAt < new Date()) return reject(req, res, 'Session expired — please log in again');
    (req as any).userId = session.userId;

    // Tenant: the session's active tenant; a super-admin may override per request with X-Tenant-Id
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { role: true, status: true } });
    // A disabled or deleted account loses its open sessions immediately
    if (!user || user.status !== 'active') {
      await prisma.session.deleteMany({ where: { userId: session.userId } }).catch(() => {});
      return reject(req, res, 'Account is disabled');
    }
    const header = req.get('x-tenant-id');
    const wanted = header && user.role === 'admin' ? header : session.tenantId;
    const t = await resolveTenant(session.userId, user.role, wanted);
    if (!t) { res.status(403).json({ success: false, error: 'Your organisation is suspended' }); return; }
    const settings = await resolveSettings(t.tenantId);
    // The length in force now, so shortening it also ends sessions opened earlier
    const sessionMs = (settings['security.sessionHours'].value as number) * 3_600_000;
    if (Date.now() - session.createdAt.getTime() > sessionMs) return reject(req, res, 'Session expired — please log in again');
    if (user.role !== 'admin' && !ipAllowed(settings, clientIp(req))) {
      console.warn(`[auth] 403 ${req.method} ${req.originalUrl.split('?')[0]} — IP not allowed — ip=${clientIp(req)}`);
      res.status(403).json({ success: false, error: 'Your network address is not allowed to use this organisation' });
      return;
    }
    (req as any).tenantId = t.tenantId;
    (req as any).tenantRole = t.role;
    runWithTenant({ tenantId: t.tenantId, isDefault: t.isDefault }, () => next());
  } catch (err) {
    next(err);
  }
}
