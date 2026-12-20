import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { query } from './db';

export type { ActorLike } from './accounting';

const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 12;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  // Legacy plaintext hashes (seeded by an earlier version) remain verifiable
  if (!stored.includes(':')) {
    return password === stored;
  }
  const [scheme, salt, hash] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(derived);
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateToken(profileId: string, roleCode: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: profileId, role: roleCode, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS })
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyToken(token: string): { sub: string; role: string; exp: number } | null {
  try {
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return null;
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export interface Actor {
  id: string | null;
  username: string;
  name: string;
  roleCode: string;
  roleName: string;
  unitId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      actor?: Actor;
    }
  }
}

const ROLE_LEGACY_MAP: Record<string, string> = {
  super_admin: 'Super Admin',
  pimpinan: 'Pimpinan Pesantren',
  direktur: 'Direktur',
  bendahara: 'Bendahara',
  auditor: 'Auditor',
};

export function roleDisplayName(code: string): string {
  return ROLE_LEGACY_MAP[code] || code;
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const decoded = token ? verifyToken(token) : null;
    if (!decoded) {
      return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
    }
    const result = await query(
      `SELECT p.*, r.code AS role_code, r.name AS role_name
       FROM profiles p LEFT JOIN roles r ON r.id = p.role_id
       WHERE p.id = $1`,
      [decoded.sub]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Akun tidak ditemukan.' });
    }
    const p = result.rows[0];
    if (p.status !== 'Aktif') {
      return res.status(403).json({ error: 'Akun Anda tidak aktif. Hubungi Administrator.' });
    }
    req.actor = {
      id: p.id,
      username: p.username,
      name: p.full_name,
      roleCode: p.role_code || 'bendahara',
      roleName: p.role_name || roleDisplayName(p.role_code || 'bendahara'),
      unitId: p.unit_id,
    };
    next();
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
}

export function requireRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const role = req.actor?.roleCode || '';
    if (!roles.includes(role)) {
      return res.status(403).json({ error: 'Anda tidak memiliki kewenangan untuk aksi ini.' });
    }
    next();
  };
}

export function actorOf(req: Request): { id: string | null; name: string; roleCode: string } {
  if (req.actor) return { id: req.actor.id, name: req.actor.name, roleCode: req.actor.roleCode };
  const fallbackUser = (req.body && req.body.created_by) || req.headers['x-user-name'] || 'Sistem';
  return { id: null, name: String(fallbackUser), roleCode: 'system' };
}
