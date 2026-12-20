import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { query } from './db';
import { authenticate, generateToken, hashPassword, verifyPassword, roleDisplayName, actorOf } from './auth';
import { writeAudit } from './accounting';
import { masterRouter } from './routes/master';
import { transactionsRouter } from './routes/transactions';
import { journalsRouter } from './routes/journals';
import { operationsRouter } from './routes/operations';
import { reportsRouter } from './routes/reports';

export const app = express();

app.use(cors());
app.use(express.json({ limit: '12mb' }));

// Normalize URL prefix for both local and serverless Vercel environments
app.use((req: Request, _res: Response, next: NextFunction) => {
  if (!req.url.startsWith('/api')) {
    req.url = '/api' + req.url;
  }
  next();
});

// ---------- Health ----------
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const dbRes = await query('SELECT NOW() as current_time, current_database() as db_name;');
    res.json({
      status: 'ok',
      service: 'Pesantren Finance API',
      database: 'PostgreSQL Connected',
      dbTime: dbRes.rows[0].current_time,
      dbName: dbRes.rows[0].db_name,
    });
  } catch (error: any) {
    res.status(500).json({
      status: 'error',
      message: 'Failed to connect to PostgreSQL database',
      error: error.message,
    });
  }
});

// ---------- Auth helpers ----------
async function getPermissionsForRole(roleId: string): Promise<string[]> {
  const result = await query(
    `SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
    [roleId]
  );
  return result.rows.map((r: any) => r.code);
}

function formatProfileUser(p: any, permissions: string[]) {
  return {
    id: p.id,
    name: p.full_name,
    username: p.username,
    role: p.role_name || roleDisplayName(p.role_code),
    roleCode: p.role_code,
    roleName: p.role_name || roleDisplayName(p.role_code),
    title: p.title || p.role_name,
    status: p.status,
    phone: p.phone || '-',
    email: p.email || '-',
    avatarColor: p.avatar_color || 'bg-emerald-700 text-white',
    avatarInitials: p.avatar_initials || 'US',
    lastLogin: p.last_login || '-',
    isFirstLogin: p.is_first_login || false,
    unitId: p.unit_id,
    unitName: p.unit_name || null,
    permissions,
  };
}

async function loadProfileById(id: string) {
  const result = await query(
    `SELECT p.*, r.id AS role_id, r.code AS role_code, r.name AS role_name, u.name AS unit_name
     FROM profiles p
     LEFT JOIN roles r ON r.id = p.role_id
     LEFT JOIN organizational_units u ON u.id = p.unit_id
     WHERE p.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

// ---------- Login ----------
app.post('/api/auth/login', async (req: Request, res: Response) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi' });
  }
  try {
    const userRes = await query(
      `SELECT p.*, r.id AS role_id, r.code AS role_code, r.name AS role_name, u.name AS unit_name
       FROM profiles p
       LEFT JOIN roles r ON r.id = p.role_id
       LEFT JOIN organizational_units u ON u.id = p.unit_id
       WHERE LOWER(p.username) = LOWER($1)`,
      [String(username).trim()]
    );
    if (userRes.rows.length === 0) {
      await writeAudit(null, { id: null, name: String(username) }, 'LOGIN_FAILED', 'auth', null, `Username tidak ditemukan: ${username}.`);
      return res.status(401).json({ error: 'Username atau password salah.' });
    }
    const p = userRes.rows[0];
    if (p.status !== 'Aktif') {
      return res.status(403).json({ error: `Akun Anda berstatus ${p.status}. Hubungi Administrator.` });
    }
    if (!verifyPassword(String(password), p.password_hash)) {
      await query('UPDATE profiles SET failed_attempts = failed_attempts + 1 WHERE id = $1', [p.id]);
      await writeAudit(null, { id: p.id, name: p.full_name }, 'LOGIN_FAILED', 'auth', p.id, 'Kata sandi salah.');
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    const nowFormatted = new Date().toLocaleString('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }) + ' WIB';
    await query(
      `UPDATE profiles SET last_login = $1, failed_attempts = 0, updated_at = NOW() WHERE id = $2`,
      [nowFormatted, p.id]
    );
    const permissions = await getPermissionsForRole(p.role_id);
    const token = generateToken(p.id, p.role_code || 'bendahara');
    await writeAudit(null, { id: p.id, name: p.full_name }, 'LOGIN_SUCCESS', 'auth', p.id, 'Pengguna berhasil masuk ke sistem.');

    res.json({
      success: true,
      token,
      user: formatProfileUser({ ...p, last_login: nowFormatted, role_name: p.role_name }, permissions),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- All /api routes below require authentication ----------
app.use('/api', authenticate);

app.get('/api/auth/me', async (req: Request, res: Response) => {
  try {
    const p = await loadProfileById(req.actor!.id!);
    if (!p) return res.status(404).json({ error: 'Profil tidak ditemukan.' });
    const permissions = await getPermissionsForRole(p.role_id);
    res.json({ user: formatProfileUser(p, permissions) });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/auth/change-password', async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Password saat ini dan password baru wajib diisi.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
  }
  try {
    const p = await loadProfileById(req.actor!.id!);
    if (!p) return res.status(404).json({ error: 'Profil tidak ditemukan.' });
    if (!verifyPassword(String(currentPassword), p.password_hash)) {
      return res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
    }
    await query(
      `UPDATE profiles SET password_hash = $1, is_first_login = FALSE, updated_at = NOW() WHERE id = $2`,
      [hashPassword(String(newPassword)), p.id]
    );
    await writeAudit(null, { id: p.id, name: p.full_name }, 'CHANGE_PASSWORD', 'auth', p.id, 'Pengguna mengubah kata sandi.');
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  const a = actorOf(req);
  await writeAudit(null, { id: a.id, name: a.name }, 'LOGOUT', 'auth', a.id, 'Pengguna keluar dari sesi.');
  res.json({ success: true });
});

// ---------- Module routers ----------
app.use('/api', masterRouter);
app.use('/api', transactionsRouter);
app.use('/api', journalsRouter);
app.use('/api', operationsRouter);
app.use('/api', reportsRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

// Error handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API error:', err);
  res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

export default app;
