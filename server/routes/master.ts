import { Router, Request, Response } from 'express';
import { query } from '../db';
import { ActorLike, actorOf, hashPassword, requireRoles } from '../auth';
import {
  createJournal,
  getFinancialAccountsWithBalance,
  nextNumber,
  toDateOnly,
  writeAudit,
} from '../accounting';
import { withTransaction } from '../db';

export const masterRouter = Router();

const actorFrom = (req: Request): ActorLike => ({
  id: actorOf(req).id,
  name: actorOf(req).name,
  roleCode: actorOf(req).roleCode,
});

const logAudit = (req: Request, action: string, entityType: string, entityId: string | null, details: string) =>
  writeAudit(null, actorFrom(req), action, entityType, entityId, details);

// ---------- Aggregated bootstrap ----------
masterRouter.get('/master/all', async (_req: Request, res: Response) => {
  try {
    const [units, accounts, categories, fundingSources, expenseUsers, financialAccounts, fiscalYears, settings] = await Promise.all([
      query('SELECT * FROM organizational_units ORDER BY code'),
      query(`SELECT a.*, p.code AS parent_code, p.name AS parent_name
             FROM accounts a LEFT JOIN accounts p ON p.id = a.parent_id
             ORDER BY a.code`),
      query(`SELECT c.*, p.name AS parent_name, p.code AS parent_code, a.code AS coa_code, a.name AS coa_name
             FROM transaction_categories c
             LEFT JOIN transaction_categories p ON p.id = c.parent_id
             LEFT JOIN accounts a ON a.id = c.coa_account_id
             ORDER BY c.sort_order, c.code`),
      query(`SELECT f.*,
                    (SELECT COUNT(*)::int FROM transactions t WHERE t.funding_source_id = f.id) AS transaction_count,
                    (SELECT COUNT(*)::int FROM assets a WHERE a.funding_source_id = f.id) AS asset_count
             FROM funding_sources f
             ORDER BY f.code`),
      query(`SELECT eu.*, u.name AS unit_name,
                    (SELECT COUNT(*)::int FROM transactions t WHERE t.expense_user_id = eu.id) AS transaction_count
             FROM expense_users eu
             LEFT JOIN organizational_units u ON u.id = eu.unit_id
             ORDER BY eu.name, eu.code`),
      getFinancialAccountsWithBalance(),
      query('SELECT * FROM fiscal_years ORDER BY start_date DESC'),
      query('SELECT key, value FROM system_settings'),
    ]);

    const settingsMap: Record<string, any> = {};
    settings.rows.forEach((r: any) => (settingsMap[r.key] = r.value));

    res.json({
      units: units.rows.map((u: any) => ({
        id: u.id, code: u.code, name: u.name, unitType: u.unit_type,
        parentId: u.parent_id, isActive: u.is_active,
      })),
      accounts: accounts.rows.map((a: any) => ({
        id: a.id, code: a.code, name: a.name, accountType: a.account_type,
        normalBalance: a.normal_balance, parentId: a.parent_id, parentCode: a.parent_code,
        parentName: a.parent_name, isHeader: a.is_header, isActive: a.is_active, description: a.description,
      })),
      categories: categories.rows.map((c: any) => ({
        id: c.id, code: c.code, name: c.name, categoryType: c.category_type,
        parentId: c.parent_id, parentName: c.parent_name, parentCode: c.parent_code,
        coaAccountId: c.coa_account_id, coaCode: c.coa_code, coaName: c.coa_name,
        description: c.description, isActive: c.is_active, sortOrder: c.sort_order,
      })),
      fundingSources: fundingSources.rows.map((f: any) => ({
        id: f.id, code: f.code, name: f.name, description: f.description, isActive: f.is_active,
        transactionCount: f.transaction_count || 0, assetCount: f.asset_count || 0,
      })),
      expenseUsers: expenseUsers.rows.map((e: any) => ({
        id: e.id, code: e.code, name: e.name, userType: e.user_type,
        unitId: e.unit_id, unitName: e.unit_name, description: e.description,
        isActive: e.is_active, transactionCount: e.transaction_count || 0,
      })),
      financialAccounts,
      fiscalYears: fiscalYears.rows.map((f: any) => ({
        id: f.id, yearLabel: f.year_label, startDate: f.start_date, endDate: f.end_date,
        isActive: f.is_active, isClosed: f.is_closed,
      })),
      settings: settingsMap,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Organizational units ----------
masterRouter.get('/units', async (_req: Request, res: Response) => {
  try {
    const result = await query('SELECT * FROM organizational_units ORDER BY code');
    res.json(result.rows.map((u: any) => ({
      id: u.id, code: u.code, name: u.name, unitType: u.unit_type,
      parentId: u.parent_id, isActive: u.is_active,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/units', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { code, name, unitType, parentId, isActive } = req.body;
  if (!code || !name) return res.status(400).json({ error: 'Kode dan nama unit wajib diisi.' });
  try {
    const result = await query(
      `INSERT INTO organizational_units (code, name, unit_type, parent_id, is_active)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [code, name, unitType || 'unit', parentId || null, isActive !== false]
    );
    logAudit(req, 'CREATE_UNIT', 'unit', result.rows[0].id, `Menambah unit ${code} - ${name}`);
    res.json({ success: true, unit: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/units/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { code, name, unitType, parentId, isActive } = req.body;
  try {
    const result = await query(
      `UPDATE organizational_units SET
        code = COALESCE($1, code), name = COALESCE($2, name), unit_type = COALESCE($3, unit_type),
        parent_id = COALESCE($4, parent_id), is_active = COALESCE($5, is_active), updated_at = NOW()
       WHERE id = $6 RETURNING *`,
      [code, name, unitType, parentId, isActive, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Unit tidak ditemukan.' });
    await logAudit(req, 'UPDATE_UNIT', 'unit', req.params.id, `Memperbarui unit ${result.rows[0].code}`);
    res.json({ success: true, unit: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Chart of Accounts ----------
masterRouter.get('/accounts', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT a.*, p.code AS parent_code FROM accounts a LEFT JOIN accounts p ON p.id = a.parent_id ORDER BY a.code`
    );
    res.json(result.rows.map((a: any) => ({
      id: a.id, code: a.code, name: a.name, accountType: a.account_type, normalBalance: a.normal_balance,
      parentId: a.parent_id, parentCode: a.parent_code, isHeader: a.is_header, isActive: a.is_active,
      description: a.description,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/accounts', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { code, name, accountType, normalBalance, parentId, isHeader, description } = req.body;
  if (!code || !name || !accountType) return res.status(400).json({ error: 'Kode, nama, dan tipe akun wajib diisi.' });
  const normal = normalBalance || (['asset', 'expense'].includes(accountType) ? 'debit' : 'credit');
  try {
    const result = await query(
      `INSERT INTO accounts (code, name, account_type, normal_balance, parent_id, is_header, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [code, name, accountType, normal, parentId || null, !!isHeader, description || '']
    );
    await logAudit(req, 'CREATE_ACCOUNT', 'account', result.rows[0].id, `Menambah akun COA ${code} - ${name}`);
    res.json({ success: true, account: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/accounts/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { code, name, accountType, normalBalance, parentId, isHeader, isActive, description } = req.body;
  try {
    const result = await query(
      `UPDATE accounts SET
        code = COALESCE($1, code), name = COALESCE($2, name), account_type = COALESCE($3, account_type),
        normal_balance = COALESCE($4, normal_balance), parent_id = COALESCE($5, parent_id),
        is_header = COALESCE($6, is_header), is_active = COALESCE($7, is_active),
        description = COALESCE($8, description), updated_at = NOW()
       WHERE id = $9 RETURNING *`,
      [code, name, accountType, normalBalance, parentId, isHeader, isActive, description, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Akun tidak ditemukan.' });
    await logAudit(req, 'UPDATE_ACCOUNT', 'account', req.params.id, `Memperbarui akun COA ${result.rows[0].code}`);
    res.json({ success: true, account: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Transaction categories ----------
masterRouter.get('/categories', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT c.*, p.name AS parent_name, p.code AS parent_code, a.code AS coa_code, a.name AS coa_name
       FROM transaction_categories c
       LEFT JOIN transaction_categories p ON p.id = c.parent_id
       LEFT JOIN accounts a ON a.id = c.coa_account_id
       ORDER BY c.sort_order, c.code`
    );
    res.json(result.rows.map((c: any) => ({
      id: c.id, code: c.code, name: c.name, categoryType: c.category_type, parentId: c.parent_id,
      parentName: c.parent_name, parentCode: c.parent_code, coaAccountId: c.coa_account_id,
      coaCode: c.coa_code, coaName: c.coa_name, description: c.description, isActive: c.is_active,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/categories', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const { code, name, categoryType, parentId, coaAccountId, description, isActive } = req.body;
  if (!name || !categoryType) return res.status(400).json({ error: 'Nama dan jenis kategori wajib diisi.' });
  try {
    const finalCode = code || `${categoryType === 'income' ? 'INC' : 'EXP'}-${Date.now().toString().slice(-6)}`;
    const result = await query(
      `INSERT INTO transaction_categories (code, name, category_type, parent_id, coa_account_id, description, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [finalCode, name, categoryType, parentId || null, coaAccountId || null, description || '', isActive !== false]
    );
    await logAudit(req, 'CREATE_CATEGORY', 'category', result.rows[0].id, `Menambah kategori ${name}`);
    res.json({ success: true, category: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/categories/:id', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const { code, name, categoryType, parentId, coaAccountId, description, isActive } = req.body;
  try {
    const result = await query(
      `UPDATE transaction_categories SET
        code = COALESCE($1, code), name = COALESCE($2, name), category_type = COALESCE($3, category_type),
        parent_id = $4, coa_account_id = $5, description = COALESCE($6, description),
        is_active = COALESCE($7, is_active), updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [code, name, categoryType, parentId || null, coaAccountId || null, description, isActive, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });
    await logAudit(req, 'UPDATE_CATEGORY', 'category', req.params.id, `Memperbarui kategori ${result.rows[0].name}`);
    res.json({ success: true, category: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Funding sources ----------
masterRouter.get('/funding-sources', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT f.*,
              (SELECT COUNT(*)::int FROM transactions t WHERE t.funding_source_id = f.id) AS transaction_count,
              (SELECT COUNT(*)::int FROM assets a WHERE a.funding_source_id = f.id) AS asset_count
       FROM funding_sources f
       ORDER BY f.code`
    );
    res.json(result.rows.map((f: any) => ({
      id: f.id, code: f.code, name: f.name, description: f.description, isActive: f.is_active,
      transactionCount: f.transaction_count || 0, assetCount: f.asset_count || 0,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/funding-sources', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const code = String(req.body?.code || '').trim();
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  const isActive = req.body?.isActive !== false;
  if (!code || !name) return res.status(400).json({ error: 'Kode dan nama sumber dana wajib diisi.' });
  try {
    const result = await query(
      `INSERT INTO funding_sources (code, name, description, is_active) VALUES ($1,$2,$3,$4) RETURNING *`,
      [code, name, description, isActive]
    );
    await logAudit(req, 'CREATE_FUNDING_SOURCE', 'funding_source', result.rows[0].id, `Menambah sumber dana ${code} - ${name}`);
    res.json({ success: true, fundingSource: result.rows[0] });
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: `Kode sumber dana "${code}" sudah digunakan.` });
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/funding-sources/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const code = req.body?.code !== undefined ? String(req.body.code).trim() : null;
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : null;
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : null;
  const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : null;
  if (code !== null && !code) return res.status(400).json({ error: 'Kode sumber dana wajib diisi.' });
  if (name !== null && !name) return res.status(400).json({ error: 'Nama sumber dana wajib diisi.' });
  try {
    const result = await query(
      `UPDATE funding_sources SET code = COALESCE($1, code), name = COALESCE($2, name),
        description = COALESCE($3, description), is_active = COALESCE($4, is_active), updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [code, name, description, isActive, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Sumber dana tidak ditemukan.' });
    await logAudit(req, 'UPDATE_FUNDING_SOURCE', 'funding_source', req.params.id, `Memperbarui sumber dana ${result.rows[0].code} - ${result.rows[0].name}`);
    res.json({ success: true, fundingSource: result.rows[0] });
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: `Kode sumber dana "${code}" sudah digunakan.` });
    if (error.code === '22P02') return res.status(400).json({ error: 'ID sumber dana tidak valid.' });
    res.status(500).json({ error: error.message });
  }
});

masterRouter.delete('/funding-sources/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  try {
    const cur = await query('SELECT id, code, name FROM funding_sources WHERE id = $1', [req.params.id]);
    if (cur.rows.length === 0) return res.status(404).json({ error: 'Sumber dana tidak ditemukan.' });
    const fsRow = cur.rows[0];

    const usage = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM transactions WHERE funding_source_id = $1) AS tx_count,
         (SELECT COUNT(*)::int FROM assets WHERE funding_source_id = $1) AS asset_count`,
      [req.params.id]
    );
    const txCount = usage.rows[0]?.tx_count || 0;
    const assetCount = usage.rows[0]?.asset_count || 0;
    if (txCount > 0 || assetCount > 0) {
      const parts: string[] = [];
      if (txCount > 0) parts.push(`${txCount} transaksi`);
      if (assetCount > 0) parts.push(`${assetCount} aset`);
      return res.status(400).json({
        error: `Sumber dana "${fsRow.name}" tidak dapat dihapus karena masih digunakan oleh ${parts.join(' dan ')}. Nonaktifkan statusnya saja.`,
      });
    }

    await query('DELETE FROM funding_sources WHERE id = $1', [req.params.id]);
    await logAudit(req, 'DELETE_FUNDING_SOURCE', 'funding_source', req.params.id, `Menghapus sumber dana ${fsRow.code} - ${fsRow.name}`);
    res.json({ success: true, deletedId: req.params.id });
  } catch (error: any) {
    if (error.code === '22P02') return res.status(400).json({ error: 'ID sumber dana tidak valid.' });
    res.status(500).json({ error: error.message });
  }
});

// ---------- Expense users (Unit Pengguna Dana - khusus pengeluaran) ----------
const VALID_EXPENSE_USER_TYPES = ['panitia', 'instansi', 'bagian', 'lainnya'];

masterRouter.get('/expense-users', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT eu.*, u.name AS unit_name,
              (SELECT COUNT(*)::int FROM transactions t WHERE t.expense_user_id = eu.id) AS transaction_count
       FROM expense_users eu
       LEFT JOIN organizational_units u ON u.id = eu.unit_id
       ORDER BY eu.name, eu.code`
    );
    res.json(result.rows.map((e: any) => ({
      id: e.id, code: e.code, name: e.name, userType: e.user_type,
      unitId: e.unit_id, unitName: e.unit_name, description: e.description,
      isActive: e.is_active, transactionCount: e.transaction_count || 0,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/expense-users', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const rawCode = String(req.body?.code || '').trim();
  const code = rawCode || `UP-${Date.now().toString().slice(-6)}`;
  const name = String(req.body?.name || '').trim();
  const userType = String(req.body?.userType || 'panitia').trim();
  const unitId = req.body?.unitId ? String(req.body.unitId).trim() : null;
  const description = String(req.body?.description || '').trim();
  const isActive = req.body?.isActive !== false;
  if (!name) return res.status(400).json({ error: 'Nama unit pengguna dana wajib diisi.' });
  if (!VALID_EXPENSE_USER_TYPES.includes(userType)) {
    return res.status(400).json({ error: 'Tipe unit pengguna dana tidak valid.' });
  }
  try {
    const result = await query(
      `INSERT INTO expense_users (code, name, user_type, unit_id, description, is_active)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [code, name, userType, unitId, description, isActive]
    );
    await logAudit(req, 'CREATE_EXPENSE_USER', 'expense_user', result.rows[0].id, `Menambah unit pengguna dana ${code} - ${name} (${userType})`);
    const created = result.rows[0];
    let unitName: string | null = null;
    if (created.unit_id) {
      const uRes = await query('SELECT name FROM organizational_units WHERE id = $1', [created.unit_id]);
      unitName = uRes.rows[0]?.name || null;
    }
    res.json({
      success: true,
      expenseUser: {
        id: created.id, code: created.code, name: created.name, userType: created.user_type,
        unitId: created.unit_id, unitName, description: created.description,
        isActive: created.is_active, transactionCount: 0,
      },
    });
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: `Kode unit pengguna "${code}" sudah digunakan.` });
    if (error.code === '22P02' || error.code === '23503') return res.status(400).json({ error: 'Unit / Bagian induk tidak valid.' });
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/expense-users/:id', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const code = req.body?.code !== undefined ? String(req.body.code).trim() : null;
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : null;
  const userType = req.body?.userType !== undefined ? String(req.body.userType).trim() : null;
  const hasUnitId = req.body?.unitId !== undefined;
  const unitId = hasUnitId ? (req.body.unitId ? String(req.body.unitId).trim() : null) : null;
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : null;
  const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : null;
  if (code !== null && !code) return res.status(400).json({ error: 'Kode unit pengguna dana wajib diisi.' });
  if (name !== null && !name) return res.status(400).json({ error: 'Nama unit pengguna dana wajib diisi.' });
  if (userType !== null && !VALID_EXPENSE_USER_TYPES.includes(userType)) {
    return res.status(400).json({ error: 'Tipe unit pengguna dana tidak valid.' });
  }
  try {
    const curRes = await query('SELECT * FROM expense_users WHERE id = $1', [req.params.id]);
    if (curRes.rows.length === 0) return res.status(404).json({ error: 'Unit pengguna dana tidak ditemukan.' });
    const cur = curRes.rows[0];
    const nextUnitId = hasUnitId ? unitId : cur.unit_id;
    const result = await query(
      `UPDATE expense_users SET
        code = COALESCE($1, code),
        name = COALESCE($2, name),
        user_type = COALESCE($3, user_type),
        unit_id = $4,
        description = COALESCE($5, description),
        is_active = COALESCE($6, is_active),
        updated_at = NOW()
       WHERE id = $7 RETURNING *`,
      [code, name, userType, nextUnitId, description, isActive, req.params.id]
    );
    await logAudit(req, 'UPDATE_EXPENSE_USER', 'expense_user', req.params.id, `Memperbarui unit pengguna dana ${result.rows[0].code} - ${result.rows[0].name}`);
    res.json({ success: true, expenseUser: result.rows[0] });
  } catch (error: any) {
    if (error.code === '23505') return res.status(400).json({ error: `Kode unit pengguna "${code}" sudah digunakan.` });
    if (error.code === '22P02' || error.code === '23503') return res.status(400).json({ error: 'ID atau unit induk tidak valid.' });
    res.status(500).json({ error: error.message });
  }
});

masterRouter.delete('/expense-users/:id', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  try {
    const cur = await query('SELECT id, code, name FROM expense_users WHERE id = $1', [req.params.id]);
    if (cur.rows.length === 0) return res.status(404).json({ error: 'Unit pengguna dana tidak ditemukan.' });
    const row = cur.rows[0];
    const usage = await query('SELECT COUNT(*)::int AS tx_count FROM transactions WHERE expense_user_id = $1', [req.params.id]);
    const txCount = usage.rows[0]?.tx_count || 0;
    if (txCount > 0) {
      return res.status(400).json({
        error: `Unit pengguna "${row.name}" tidak dapat dihapus karena masih digunakan oleh ${txCount} transaksi pengeluaran. Nonaktifkan statusnya saja.`,
      });
    }
    await query('DELETE FROM expense_users WHERE id = $1', [req.params.id]);
    await logAudit(req, 'DELETE_EXPENSE_USER', 'expense_user', req.params.id, `Menghapus unit pengguna dana ${row.code} - ${row.name}`);
    res.json({ success: true, deletedId: req.params.id });
  } catch (error: any) {
    if (error.code === '22P02') return res.status(400).json({ error: 'ID unit pengguna dana tidak valid.' });
    res.status(500).json({ error: error.message });
  }
});

// ---------- Financial accounts (kas & bank) ----------
masterRouter.get('/financial-accounts', async (req: Request, res: Response) => {
  try {
    const asOf = typeof req.query.as_of === 'string' ? req.query.as_of : undefined;
    res.json(await getFinancialAccountsWithBalance(asOf));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/financial-accounts', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const {
    code, name, accountType, bankName, accountNumber, accountHolder, coaAccountId,
    openingBalance, openingBalanceDate, unitId, status, notes,
  } = req.body;
  if (!name || !coaAccountId) return res.status(400).json({ error: 'Nama rekening dan akun COA wajib diisi.' });
  try {
    const result = await query(
      `INSERT INTO financial_accounts (
        code, name, account_type, bank_name, account_number, account_holder, coa_account_id,
        opening_balance, opening_balance_date, unit_id, status, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        code || `ACC-${Date.now().toString().slice(-6)}`, name, accountType === 'cash' ? 'cash' : 'bank',
        bankName || null, accountNumber || null, accountHolder || null, coaAccountId,
        Number(openingBalance || 0), openingBalanceDate || null, unitId || null, status || 'Aktif', notes || '',
      ]
    );
    await logAudit(req, 'CREATE_FINANCIAL_ACCOUNT', 'financial_account', result.rows[0].id, `Menambah rekening ${name}`);
    res.json({ success: true, financialAccount: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/financial-accounts/:id', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const { name, accountType, bankName, accountNumber, accountHolder, coaAccountId, unitId, status, notes, openingBalanceDate } = req.body;
  try {
    const result = await query(
      `UPDATE financial_accounts SET
        name = COALESCE($1, name), account_type = COALESCE($2, account_type), bank_name = COALESCE($3, bank_name),
        account_number = COALESCE($4, account_number), account_holder = COALESCE($5, account_holder),
        coa_account_id = COALESCE($6, coa_account_id), unit_id = $7, status = COALESCE($8, status),
        notes = COALESCE($9, notes), opening_balance_date = COALESCE($10, opening_balance_date), updated_at = NOW()
       WHERE id = $11 RETURNING *`,
      [name, accountType, bankName, accountNumber, accountHolder, coaAccountId, unitId || null, status, notes, openingBalanceDate, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Rekening tidak ditemukan.' });
    await logAudit(req, 'UPDATE_FINANCIAL_ACCOUNT', 'financial_account', req.params.id, `Memperbarui rekening ${result.rows[0].name}`);
    res.json({ success: true, financialAccount: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/financial-accounts/:id/adjust-balance', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const { targetBalance, date, description } = req.body;
  if (targetBalance === undefined || targetBalance === null) {
    return res.status(400).json({ error: 'Saldo target wajib diisi.' });
  }
  try {
    const result = await withTransaction(async (client) => {
      const accounts = await getFinancialAccountsWithBalance();
      const account = accounts.find((a: any) => a.id === req.params.id);
      if (!account) throw new Error('Rekening tidak ditemukan.');
      const current = Number(account.balance);
      const target = Number(targetBalance);
      const difference = Math.round((target - current) * 100) / 100;
      if (Math.abs(difference) < 0.01) throw new Error('Saldo target sama dengan saldo berjalan, tidak perlu penyesuaian.');
      const adjustmentAcc = await client.query(
        `SELECT id FROM accounts WHERE code = '3999' OR (account_type = 'net_asset' AND is_header = FALSE) ORDER BY code LIMIT 1`
      );
      if (adjustmentAcc.rows.length === 0) throw new Error('Akun penyesuaian saldo (3999) tidak ditemukan.');
      const adjId = adjustmentAcc.rows[0].id;
      const lines = difference > 0
        ? [
            { account_id: account.coaAccountId, financial_account_id: account.id, unit_id: account.unitId, debit: difference, credit: 0, memo: 'Penyesuaian saldo naik' },
            { account_id: adjId, debit: 0, credit: difference, memo: 'Penyesuaian saldo rekening' },
          ]
        : [
            { account_id: adjId, debit: -difference, credit: 0, memo: 'Penyesuaian saldo rekening' },
            { account_id: account.coaAccountId, financial_account_id: account.id, unit_id: account.unitId, debit: 0, credit: -difference, memo: 'Penyesuaian saldo turun' },
          ];
      const journal = await createJournal(client, {
        journal_date: toDateOnly(date),
        journal_type: 'adjustment',
        description: description || `Penyesuaian saldo ${account.name} dari ${current} menjadi ${target}`,
        lines,
        actor: actorFrom(req),
      });
      await writeAudit(
        client,
        actorFrom(req),
        'ADJUST_BALANCE',
        'financial_account',
        account.id,
        `Penyesuaian saldo ${account.name}: ${current} -> ${target} (${journal.journal_number})`
      );
      return journal;
    });
    res.json({ success: true, journal: result });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ---------- Fiscal years ----------
masterRouter.get('/fiscal-years', async (_req: Request, res: Response) => {
  try {
    const result = await query('SELECT * FROM fiscal_years ORDER BY start_date DESC');
    res.json(result.rows.map((f: any) => ({
      id: f.id, yearLabel: f.year_label, startDate: f.start_date, endDate: f.end_date,
      isActive: f.is_active, isClosed: f.is_closed,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/fiscal-years', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { yearLabel, startDate, endDate, isActive } = req.body;
  if (!yearLabel || !startDate || !endDate) return res.status(400).json({ error: 'Label dan rentang tanggal wajib diisi.' });
  try {
    if (isActive) await query('UPDATE fiscal_years SET is_active = FALSE');
    const result = await query(
      `INSERT INTO fiscal_years (year_label, start_date, end_date, is_active) VALUES ($1,$2,$3,$4) RETURNING *`,
      [yearLabel, startDate, endDate, !!isActive]
    );
    await logAudit(req, 'CREATE_FISCAL_YEAR', 'fiscal_year', result.rows[0].id, `Menambah tahun buku ${yearLabel}`);
    res.json({ success: true, fiscalYear: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/fiscal-years/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { yearLabel, startDate, endDate, isActive, isClosed } = req.body;
  try {
    if (isActive) await query('UPDATE fiscal_years SET is_active = FALSE');
    const result = await query(
      `UPDATE fiscal_years SET year_label = COALESCE($1, year_label), start_date = COALESCE($2, start_date),
        end_date = COALESCE($3, end_date), is_active = COALESCE($4, is_active), is_closed = COALESCE($5, is_closed)
       WHERE id = $6 RETURNING *`,
      [yearLabel, startDate, endDate, isActive, isClosed, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Tahun buku tidak ditemukan.' });
    res.json({ success: true, fiscalYear: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Profiles / users & access ----------
masterRouter.get('/profiles', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT p.id, p.username, p.full_name, p.title, p.email, p.phone, p.status, p.avatar_color,
              p.avatar_initials, p.is_first_login, p.last_login, p.failed_attempts, p.created_at,
              r.id AS role_id, r.code AS role_code, r.name AS role_name,
              u.id AS unit_id, u.name AS unit_name
       FROM profiles p
       LEFT JOIN roles r ON r.id = p.role_id
       LEFT JOIN organizational_units u ON u.id = p.unit_id
       ORDER BY r.name, p.full_name`
    );
    res.json(result.rows.map((p: any) => ({
      id: p.id, username: p.username, fullName: p.full_name, title: p.title, email: p.email, phone: p.phone,
      status: p.status, avatarColor: p.avatar_color, avatarInitials: p.avatar_initials,
      isFirstLogin: p.is_first_login, lastLogin: p.last_login, createdBy: p.created_at,
      roleId: p.role_id, roleCode: p.role_code, roleName: p.role_name, unitId: p.unit_id, unitName: p.unit_name,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/profiles', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { username, password, fullName, title, roleCode, unitId, email, phone, status } = req.body;
  if (!username || !password || !fullName || !roleCode) {
    return res.status(400).json({ error: 'Username, password, nama lengkap, dan role wajib diisi.' });
  }
  try {
    const roleRes = await query('SELECT id FROM roles WHERE code = $1', [roleCode]);
    if (roleRes.rows.length === 0) return res.status(400).json({ error: 'Role tidak ditemukan.' });
    const initials = fullName.split(' ').map((s: string) => s[0]).slice(0, 2).join('').toUpperCase();
    const result = await query(
      `INSERT INTO profiles (username, password_hash, full_name, title, role_id, unit_id, email, phone, status, avatar_initials)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [username, hashPassword(password), fullName, title || roleCode, roleRes.rows[0].id, unitId || null, email || null, phone || null, status || 'Aktif', initials]
    );
    await query('INSERT INTO user_roles (profile_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [result.rows[0].id, roleRes.rows[0].id]);
    await logAudit(req, 'CREATE_USER', 'profile', result.rows[0].id, `Menambah pengguna ${username} (${fullName})`);
    res.json({ success: true, profile: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/profiles/:id', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { fullName, title, roleCode, unitId, email, phone, status, password } = req.body;
  try {
    let roleId: string | null = null;
    if (roleCode) {
      const roleRes = await query('SELECT id FROM roles WHERE code = $1', [roleCode]);
      if (roleRes.rows.length === 0) return res.status(400).json({ error: 'Role tidak ditemukan.' });
      roleId = roleRes.rows[0].id;
    }
    if (password) {
      await query('UPDATE profiles SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hashPassword(password), req.params.id]);
    }
    const result = await query(
      `UPDATE profiles SET
        full_name = COALESCE($1, full_name), title = COALESCE($2, title), role_id = COALESCE($3, role_id),
        unit_id = $4, email = COALESCE($5, email), phone = COALESCE($6, phone), status = COALESCE($7, status),
        updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [fullName, title, roleId, unitId || null, email, phone, status, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    if (roleId) {
      await query('DELETE FROM user_roles WHERE profile_id = $1', [req.params.id]);
      await query('INSERT INTO user_roles (profile_id, role_id) VALUES ($1, $2)', [req.params.id, roleId]);
    }
    await logAudit(req, 'UPDATE_USER', 'profile', req.params.id, `Memperbarui pengguna ${result.rows[0].username}`);
    res.json({ success: true, profile: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.get('/access/roles', async (_req: Request, res: Response) => {
  try {
    const roles = await query('SELECT * FROM roles ORDER BY name');
    const perms = await query('SELECT * FROM permissions ORDER BY module, code');
    const rolePerms = await query(
      `SELECT rp.role_id, p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id`
    );
    const mapping: Record<string, string[]> = {};
    rolePerms.rows.forEach((rp: any) => {
      if (!mapping[rp.role_id]) mapping[rp.role_id] = [];
      mapping[rp.role_id].push(rp.code);
    });
    res.json({
      roles: roles.rows.map((r: any) => ({
        id: r.id, code: r.code, name: r.name, description: r.description,
        permissions: mapping[r.id] || [],
      })),
      permissions: perms.rows.map((p: any) => ({ id: p.id, code: p.code, name: p.name, module: p.module })),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/access/roles/:roleId/permissions', requireRoles('super_admin'), async (req: Request, res: Response) => {
  const { permissionCodes } = req.body;
  if (!Array.isArray(permissionCodes)) return res.status(400).json({ error: 'permissionCodes harus berupa array.' });
  try {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM role_permissions WHERE role_id = $1', [req.params.roleId]);
      if (permissionCodes.length > 0) {
        const perms = await client.query('SELECT id, code FROM permissions WHERE code = ANY($1::text[])', [permissionCodes]);
        for (const p of perms.rows) {
          await client.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.roleId, p.id]);
        }
      }
      await writeAudit(client, actorFrom(req), 'UPDATE_ROLE_PERMISSIONS', 'role', req.params.roleId, `Memperbarui hak akses role (${permissionCodes.length} izin).`);
    });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Settings ----------
masterRouter.get('/settings', async (_req: Request, res: Response) => {
  try {
    const result = await query('SELECT key, value, updated_at FROM system_settings ORDER BY key');
    const map: Record<string, any> = {};
    result.rows.forEach((r: any) => (map[r.key] = r.value));
    res.json(map);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.get('/settings/:key', async (req: Request, res: Response) => {
  try {
    const result = await query('SELECT value FROM system_settings WHERE key = $1', [req.params.key]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Pengaturan tidak ditemukan.' });
    res.json(result.rows[0].value);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.put('/settings/:key', requireRoles('super_admin'), async (req: Request, res: Response) => {
  try {
    await query(
      `INSERT INTO system_settings (key, value, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [req.params.key, JSON.stringify(req.body)]
    );
    await logAudit(req, 'UPDATE_SETTING', 'setting', req.params.key, `Memperbarui pengaturan ${req.params.key}`);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Attachments / documents ----------
masterRouter.get('/attachments', async (req: Request, res: Response) => {
  try {
    const transactionId = typeof req.query.transaction_id === 'string' ? req.query.transaction_id : null;
    const params: any[] = [];
    let where = '';
    if (transactionId) {
      params.push(transactionId);
      where = `WHERE a.transaction_id = $1`;
    }
    const result = await query(
      `SELECT a.id, a.transaction_id, a.asset_id, a.file_name, a.mime_type, a.file_size, a.created_at,
              t.transaction_number, t.description AS transaction_description, p.full_name AS uploaded_by_name,
              LEFT(a.data_url, 200) AS data_preview
       FROM attachments a
       LEFT JOIN transactions t ON t.id = a.transaction_id
       LEFT JOIN profiles p ON p.id = a.uploaded_by
       ${where}
       ORDER BY a.created_at DESC`,
      params
    );
    res.json(result.rows.map((a: any) => ({
      id: a.id, transactionId: a.transaction_id, assetId: a.asset_id, fileName: a.file_name,
      mimeType: a.mime_type, fileSize: a.file_size, createdAt: a.created_at,
      transactionNumber: a.transaction_number, transactionDescription: a.transaction_description,
      uploadedByName: a.uploaded_by_name, dataPreview: a.data_preview,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.get('/attachments/:id', async (req: Request, res: Response) => {
  try {
    const result = await query('SELECT * FROM attachments WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
    const a = result.rows[0];
    res.json({
      id: a.id, transactionId: a.transaction_id, fileName: a.file_name, mimeType: a.mime_type,
      fileSize: a.file_size, dataUrl: a.data_url, createdAt: a.created_at,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.post('/attachments', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  const { transactionId, assetId, fileName, mimeType, fileSize, dataUrl } = req.body;
  if (!fileName || !dataUrl) return res.status(400).json({ error: 'Nama file dan data lampiran wajib diisi.' });
  if (typeof dataUrl === 'string' && dataUrl.length > 6_000_000) {
    return res.status(413).json({ error: 'Ukuran lampiran melebihi batas 4MB.' });
  }
  try {
    const result = await query(
      `INSERT INTO attachments (transaction_id, asset_id, file_name, mime_type, file_size, data_url, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [transactionId || null, assetId || null, fileName, mimeType || 'application/octet-stream', Number(fileSize || 0), dataUrl, actorFrom(req).id]
    );
    await logAudit(req, 'UPLOAD_ATTACHMENT', 'attachment', result.rows[0].id, `Mengunggah lampiran ${fileName}`);
    res.json({ success: true, id: result.rows[0].id });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

masterRouter.delete('/attachments/:id', requireRoles('super_admin', 'bendahara'), async (req: Request, res: Response) => {
  try {
    const result = await query('DELETE FROM attachments WHERE id = $1 RETURNING file_name', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
    await logAudit(req, 'DELETE_ATTACHMENT', 'attachment', req.params.id, `Menghapus lampiran ${result.rows[0].file_name}`);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default masterRouter;
