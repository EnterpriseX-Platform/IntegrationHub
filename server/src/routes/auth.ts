import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { resolveTenant, tenantsForUser } from '../lib/tenants';
import crypto from 'crypto';
import { brandingFor, ipAllowed, resolveSettings } from '../lib/settings';
import { clientIp } from '../lib/ipMatch';
import { requireSession } from '../middleware/requireSession';

const router = Router();

// Hash password
function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Generate token
function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Count a wrong password; lock the account once the limit is reached.
 * Each write checks the lock in the database, so a guess that was already on its
 * way when the account got locked cannot unlock it.
 */
async function recordFailedLogin(id: string, { limit, minutes }: { limit: number; minutes: number }) {
  if (limit <= 0) return;
  // A lock that ran out starts the count again
  await prisma.user.updateMany({ where: { id, lockedUntil: { lte: new Date() } }, data: { failedLogins: 0, lockedUntil: null } });
  await prisma.user.updateMany({ where: { id, lockedUntil: null }, data: { failedLogins: { increment: 1 } } });
  const lockedUntil = new Date(Date.now() + minutes * 60_000);
  const { count } = await prisma.user.updateMany({
    where: { id, lockedUntil: null, failedLogins: { gte: limit } },
    data: { lockedUntil, failedLogins: 0 },
  });
  if (count) console.warn(`[auth] account ${id} locked until ${lockedUntil.toISOString()} after ${limit} failed sign-ins`);
}

type Settings = Awaited<ReturnType<typeof resolveSettings>>;

/** The strictest lockout among the user's tenants: one password opens all of them. */
function lockoutOf(all: Settings[]) {
  const limits = all.map((s) => s['security.maxLoginAttempts'].value as number).filter((n) => n > 0);
  return {
    limit: limits.length ? Math.min(...limits) : 0,
    minutes: Math.max(...all.map((s) => s['security.lockoutMinutes'].value as number)),
  };
}

/**
 * Tenants a sign-in may start in, the usual one first, each with its settings.
 * A platform admin can enter every tenant, so only the usual one counts: otherwise
 * any tenant could lock platform admins out with its own limits.
 */
async function signInTenants(user: { id: string; role: string }) {
  const first = await resolveTenant(user.id, user.role);
  if (!first) return [];
  const others = user.role === 'admin' ? [] : (await tenantsForUser(user.id, user.role)).filter((t) => t.id !== first.tenantId);
  return Promise.all([first.tenantId, ...others.map((t) => t.id)].map(async (tenantId) => ({ tenantId, policy: await resolveSettings(tenantId) })));
}

// GET /auth/branding - name, tagline and theme for the sign-in page (no login needed)
router.get('/branding', async (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, data: await brandingFor(null) });
  } catch (error) {
    console.error('Branding error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// POST /auth/login - Login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required'
      });
    }

    const user = await prisma.user.findUnique({
      where: { email }
    });

    const tenants = user ? await signInTenants(user) : [];
    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      return res.status(429).json({
        success: false,
        error: `Too many failed sign-ins. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
      });
    }

    if (!user || user.password !== hashPassword(password)) {
      if (user) {
        const policies = tenants.length ? tenants.map((t) => t.policy) : [await resolveSettings(null)];
        await recordFailedLogin(user.id, lockoutOf(policies));
      }
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: 'Account is disabled'
      });
    }

    if (!tenants.length) {
      return res.status(403).json({ success: false, error: 'Your organisation is suspended' });
    }
    // One tenant's address list must not keep the user out of their other tenants
    const tenant = user.role === 'admin' ? tenants[0] : tenants.find((t) => ipAllowed(t.policy, clientIp(req)));
    if (!tenant) {
      return res.status(403).json({ success: false, error: 'Your network address is not allowed to use this organisation' });
    }
    if (user.failedLogins || user.lockedUntil) {
      await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    }

    // Create session
    const token = generateToken();
    const expiresAt = new Date(Date.now() + (tenant.policy['security.sessionHours'].value as number) * 3_600_000);
    await prisma.session.create({
      data: {
        userId: user.id,
        tenantId: tenant.tenantId,
        token,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] || '',
        expiresAt
      }
    });

    return res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        },
        tenantId: tenant.tenantId,
        expiresAt
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// POST /auth/logout - Logout
router.post('/logout', async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (token) {
      await prisma.session.deleteMany({
        where: { token }
      });
    }

    return res.json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    console.error('Logout error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// GET /auth/me - Get current user
router.get('/me', async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'No token provided'
      });
    }

    const session = await prisma.session.findUnique({
      where: { token }
    });

    if (!session || session.expiresAt < new Date()) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired token'
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User not found'
      });
    }

    const tenant = await resolveTenant(user.id, user.role, session.tenantId);
    if (!tenant) {
      return res.status(403).json({ success: false, error: 'Your organisation is suspended' });
    }
    const tenants = await tenantsForUser(user.id, user.role);
    return res.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt,
        tenantId: tenant.tenantId,
        tenantRole: tenant.role,
        branding: await brandingFor(tenant.tenantId),
        tenants: tenants.map((t) => ({ id: t.id, slug: t.slug, name: t.name, role: t.role, branding: safeJson(t.branding) })),
      }
    });
  } catch (error) {
    console.error('Get me error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

function safeJson(v: string | null | undefined) {
  try { return v ? JSON.parse(v) : {}; } catch { return {}; }
}

async function sessionFromHeader(req: Request) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return null;
  const session = await prisma.session.findUnique({ where: { token } });
  if (!session || session.expiresAt < new Date()) return null;
  return session;
}

// PUT /auth/profile { name } - the signed-in user's own name
router.put('/profile', requireSession, async (req: Request, res: Response) => {
  try {
    const session = await sessionFromHeader(req);
    if (!session) return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ success: false, error: 'Enter a name' });
    const user = await prisma.user.update({
      where: { id: session.userId },
      data: { name },
      select: { id: true, email: true, name: true, role: true },
    });
    return res.json({ success: true, data: user });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// PUT /auth/password { currentPassword, newPassword } - ends every other session of the user
router.put('/password', requireSession, async (req: Request, res: Response) => {
  try {
    const session = await sessionFromHeader(req);
    const user = session && await prisma.user.findUnique({ where: { id: session.userId } });
    if (!session || !user) return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({ success: false, error: 'Current and new password are required' });
    }
    const policy = await resolveSettings(session.tenantId);
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(429).json({ success: false, error: 'Too many wrong passwords. Try again later.' });
    }
    if (user.password !== hashPassword(currentPassword)) {
      const tenants = await signInTenants(user);
      await recordFailedLogin(user.id, lockoutOf([policy, ...tenants.map((t) => t.policy)]));
      return res.status(400).json({ success: false, error: 'The current password is wrong' });
    }
    const min = policy['security.passwordMinLength'].value as number;
    if (newPassword.length < min) {
      return res.status(400).json({ success: false, error: `Use at least ${min} characters` });
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashPassword(newPassword), failedLogins: 0, lockedUntil: null },
    });
    await prisma.session.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
    return res.json({ success: true });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// POST /auth/switch-tenant { tenantId } - change the active tenant of this login
router.post('/switch-tenant', async (req: Request, res: Response) => {
  try {
    const session = await sessionFromHeader(req);
    if (!session) return res.status(401).json({ success: false, error: 'Invalid or expired token' });
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return res.status(401).json({ success: false, error: 'User not found' });
    const wanted = String(req.body?.tenantId || '');
    const list = await tenantsForUser(user.id, user.role);
    const t = list.find((x) => x.id === wanted || x.slug === wanted);
    if (!t) return res.status(403).json({ success: false, error: 'You are not a member of that tenant' });
    await prisma.session.update({ where: { id: session.id }, data: { tenantId: t.id } });
    return res.json({ success: true, data: { tenantId: t.id, slug: t.slug, name: t.name, role: t.role } });
  } catch (error) {
    console.error('Switch tenant error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Middleware to check authentication
export async function authMiddleware(req: Request, res: Response, next: Function) {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'No token provided'
      });
    }

    const session = await prisma.session.findUnique({
      where: { token }
    });

    if (!session || session.expiresAt < new Date()) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired token'
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User not found'
      });
    }

    // Attach user to request
    (req as any).user = user;
    return next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
}

// Middleware to check admin role
export function adminMiddleware(req: Request, res: Response, next: Function) {
  const user = (req as any).user;
  
  if (!user || user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Admin access required'
    });
  }
  
  return next();
}

export default router;
