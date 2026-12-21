import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { query } from '../db';
import { withTransaction } from '../db';
import { actorOf, requireRoles } from '../auth';
import {
  ActorLike,
  buildLinesForTransaction,
  createReversalJournal,
  getTransactionContext,
  nextNumber,
  postTransaction,
  saveTransactionLines,
  toDateOnly,
  writeAudit,
} from '../accounting';

export const transactionsRouter = Router();

const actorFrom = (req: Request): ActorLike => {
  const a = actorOf(req);
  return { id: a.id, name: a.name, roleCode: a.roleCode };
};

const SELECT_TX = `
  SELECT t.*,
         u.name AS unit_name,
         eu.name AS expense_user_name, eu.code AS expense_user_code, eu.user_type AS expense_user_type,
         c.name AS category_name, c.code AS category_code, p.name AS category_parent_name,
         fs.name AS funding_source_name,
         fa.name AS financial_account_name, df.name AS destination_account_name,
         j.journal_number,
         cu.full_name AS created_by_name, su.full_name AS submitted_by_name, au.full_name AS approved_by_name,
         (SELECT COUNT(*)::int FROM attachments at WHERE at.transaction_id = t.id) AS attachment_count
  FROM transactions t
  LEFT JOIN organizational_units u ON u.id = t.unit_id
  LEFT JOIN expense_users eu ON eu.id = t.expense_user_id
  LEFT JOIN transaction_categories c ON c.id = t.category_id
  LEFT JOIN transaction_categories p ON p.id = c.parent_id
  LEFT JOIN funding_sources fs ON fs.id = t.funding_source_id
  LEFT JOIN financial_accounts fa ON fa.id = t.financial_account_id
  LEFT JOIN financial_accounts df ON df.id = t.destination_financial_account_id
  LEFT JOIN journals j ON j.id = t.journal_id
  LEFT JOIN profiles cu ON cu.id = t.created_by
  LEFT JOIN profiles su ON su.id = t.submitted_by
  LEFT JOIN profiles au ON au.id = t.approved_by
`;

function mapTx(t: any) {
  return {
    id: t.id,
    transactionNumber: t.transaction_number,
    transactionType: t.transaction_type,
    transactionDate: t.transaction_date ? String(t.transaction_date).slice(0, 10) : null,
    unitId: t.unit_id,
    unitName: t.unit_name,
    expenseUserId: t.expense_user_id,
    expenseUserName: t.expense_user_name,
    expenseUserCode: t.expense_user_code,
    expenseUserType: t.expense_user_type,
    categoryId: t.category_id,
    categoryName: t.category_name,
    categoryCode: t.category_code,
    categoryParentName: t.category_parent_name,
    fundingSourceId: t.funding_source_id,
    fundingSourceName: t.funding_source_name,
    financialAccountId: t.financial_account_id,
    financialAccountName: t.financial_account_name,
    destinationFinancialAccountId: t.destination_financial_account_id,
    destinationFinancialAccountName: t.destination_account_name,
    amount: Number(t.amount),
    partyName: t.party_name,
    referenceNumber: t.reference_number,
    description: t.description,
    receiptNumber: t.receipt_number,
    status: t.status,
    journalId: t.journal_id,
    journalNumber: t.journal_number,
    reversedByJournalId: t.reversed_by_journal_id,
    importBatch: t.import_batch,
    idempotencyKey: t.idempotency_key,
    createdBy: t.created_by,
    createdByName: t.created_by_name,
    submittedBy: t.submitted_by,
    submittedByName: t.submitted_by_name,
    submittedAt: t.submitted_at,
    approvedBy: t.approved_by,
    approvedByName: t.approved_by_name,
    approvedAt: t.approved_at,
    postedAt: t.posted_at,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    attachmentCount: t.attachment_count || 0,
  };
}

async function getApprovalRequired() {
  const res = await query("SELECT value FROM system_settings WHERE key = 'finance_config'");
  if (res.rows.length === 0) return true;
  const cfg = res.rows[0].value || {};
  return cfg.approval_required !== false;
}

// ---------- List ----------
transactionsRouter.get('/transactions', async (req: Request, res: Response) => {
  try {
    const {
      type, status, from, to, unit_id, expense_user_id, category_id, funding_source_id, account_id,
      search, limit, include_reversed,
    } = req.query as Record<string, string>;

    const where: string[] = [];
    const params: any[] = [];
    const add = (sql: string, value: any) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };

    if (type && type !== 'all') add('t.transaction_type = ?', type);
    if (status && status !== 'all') add('t.status = ?', status);
    if (from) add('t.transaction_date >= ?::date', from);
    if (to) add('t.transaction_date <= ?::date', to);
    if (unit_id && unit_id !== 'all') add('t.unit_id = ?', unit_id);
    if (expense_user_id && expense_user_id !== 'all') add('t.expense_user_id = ?', expense_user_id);
    if (category_id && category_id !== 'all') add('t.category_id = ?', category_id);
    if (funding_source_id && funding_source_id !== 'all') add('t.funding_source_id = ?', funding_source_id);
    if (account_id && account_id !== 'all') {
      params.push(account_id);
      where.push(`(t.financial_account_id = $${params.length} OR t.destination_financial_account_id = $${params.length})`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      where.push(`(t.transaction_number ILIKE $${idx} OR t.description ILIKE $${idx} OR t.party_name ILIKE $${idx} OR t.reference_number ILIKE $${idx} OR t.receipt_number ILIKE $${idx} OR eu.name ILIKE $${idx} OR eu.code ILIKE $${idx})`);
    }
    (void include_reversed);

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(Math.min(Number(limit) || 200, 1000));
    const result = await query(
      `${SELECT_TX} ${whereSql} ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT $${params.length}`,
      params
    );
    res.json(result.rows.map(mapTx));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Detail ----------
transactionsRouter.get('/transactions/:id', async (req: Request, res: Response) => {
  try {
    const txRes = await query(`${SELECT_TX} WHERE t.id = $1`, [req.params.id]);
    if (txRes.rows.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    const transaction = mapTx(txRes.rows[0]);

    const linesRes = await query(
      `SELECT tl.*, a.code AS account_code, a.name AS account_name, fa.name AS financial_account_name
       FROM transaction_lines tl
       LEFT JOIN accounts a ON a.id = tl.account_id
       LEFT JOIN financial_accounts fa ON fa.id = tl.financial_account_id
       WHERE tl.transaction_id = $1 ORDER BY tl.line_no`,
      [req.params.id]
    );
    const lines = linesRes.rows.map((l: any) => ({
      id: l.id, lineNo: l.line_no, accountId: l.account_id, accountCode: l.account_code,
      accountName: l.account_name, financialAccountId: l.financial_account_id,
      financialAccountName: l.financial_account_name, debit: Number(l.debit), credit: Number(l.credit), memo: l.memo,
    }));

    let journal = null;
    let entries: any[] = [];
    if (transaction.journalId) {
      const jRes = await query(
        `SELECT j.*, p.full_name AS created_by_name FROM journals j LEFT JOIN profiles p ON p.id = j.created_by WHERE j.id = $1`,
        [transaction.journalId]
      );
      if (jRes.rows.length > 0) {
        const j = jRes.rows[0];
        journal = {
          id: j.id, journalNumber: j.journal_number, journalDate: String(j.journal_date).slice(0, 10),
          journalType: j.journal_type, description: j.description, totalDebit: Number(j.total_debit),
          totalCredit: Number(j.total_credit), status: j.status, createdByName: j.created_by_name,
          reversedByJournalId: j.reversed_by_journal_id, postedAt: j.posted_at,
        };
      }
      const eRes = await query(
        `SELECT je.*, a.code AS account_code, a.name AS account_name, fa.name AS financial_account_name, u.name AS unit_name
         FROM journal_entries je
         LEFT JOIN accounts a ON a.id = je.account_id
         LEFT JOIN financial_accounts fa ON fa.id = je.financial_account_id
         LEFT JOIN organizational_units u ON u.id = je.unit_id
         WHERE je.journal_id = $1 ORDER BY je.line_no`,
        [transaction.journalId]
      );
      entries = eRes.rows.map((e: any) => ({
        id: e.id, lineNo: e.line_no, accountCode: e.account_code, accountName: e.account_name,
        financialAccountName: e.financial_account_name, unitName: e.unit_name,
        debit: Number(e.debit), credit: Number(e.credit), memo: e.memo,
      }));
    }

    const attachRes = await query(
      `SELECT a.id, a.file_name, a.mime_type, a.file_size, a.created_at, p.full_name AS uploaded_by_name
       FROM attachments a LEFT JOIN profiles p ON p.id = a.uploaded_by
       WHERE a.transaction_id = $1 ORDER BY a.created_at DESC`,
      [req.params.id]
    );
    const attachments = attachRes.rows.map((a: any) => ({
      id: a.id, fileName: a.file_name, mimeType: a.mime_type, fileSize: a.file_size,
      createdAt: a.created_at, uploadedByName: a.uploaded_by_name,
    }));

    const appRes = await query(
      `SELECT ap.*, p.full_name AS approver_name FROM approvals ap LEFT JOIN profiles p ON p.id = ap.approver_id
       WHERE ap.transaction_id = $1 ORDER BY ap.created_at DESC`,
      [req.params.id]
    );
    const approvals = appRes.rows.map((a: any) => ({
      id: a.id, step: a.step, status: a.status, notes: a.notes, approverName: a.approver_name,
      decidedAt: a.decided_at, createdAt: a.created_at,
    }));

    res.json({ transaction, lines, journal, entries, attachments, approvals });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Create (income / expense / transfer) ----------
interface CreateTxInput {
  transactionType?: string;
  type?: string;
  transactionDate?: string;
  date?: string;
  unitId?: string | null;
  expenseUserId?: string | null;
  categoryId?: string;
  fundingSourceId?: string;
  financialAccountId?: string;
  destinationFinancialAccountId?: string;
  amount?: number | string;
  partyName?: string;
  referenceNumber?: string;
  reference?: string;
  description?: string;
  receiptNumber?: string;
  receipt?: string;
  idempotencyKey?: string;
  attachments?: { fileName: string; mimeType?: string; fileSize?: number; dataUrl: string }[];
  importBatch?: string;
}

async function createTransactionInternal(
  client: any,
  input: CreateTxInput,
  actor: ActorLike,
  requireApproval: boolean
) {
  const type = input.transactionType || input.type || 'income';
  if (!['income', 'expense', 'transfer'].includes(type)) throw new Error('Jenis transaksi tidak valid.');
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal harus berupa angka lebih besar dari nol.');
  if (!input.financialAccountId) throw new Error('Rekening keuangan wajib dipilih.');
  if (type !== 'transfer' && !input.categoryId) throw new Error('Kategori wajib dipilih.');
  if (type === 'transfer' && !input.destinationFinancialAccountId) throw new Error('Rekening tujuan transfer wajib dipilih.');

  // Validate category type & COA mapping
  let category: any = null;
  if (type !== 'transfer') {
    const catRes = await client.query(
      `SELECT * FROM transaction_categories WHERE id = $1`,
      [input.categoryId]
    );
    if (catRes.rows.length === 0) throw new Error('Kategori tidak ditemukan.');
    category = catRes.rows[0];
    if (category.category_type !== type) throw new Error('Jenis kategori tidak sesuai dengan jenis transaksi.');
    if (!category.is_active) throw new Error('Kategori sudah dinonaktifkan.');
    if (!category.coa_account_id) throw new Error('Kategori belum terhubung ke akun COA.');
  }

  const faRes = await client.query('SELECT * FROM financial_accounts WHERE id = $1', [input.financialAccountId]);
  if (faRes.rows.length === 0) throw new Error('Rekening keuangan tidak ditemukan.');
  if (faRes.rows[0].status !== 'Aktif') throw new Error('Rekening keuangan tidak aktif.');

  const expenseUserId = type === 'expense' && input.expenseUserId ? input.expenseUserId : null;
  if (expenseUserId) {
    const euRes = await client.query('SELECT id, is_active FROM expense_users WHERE id = $1', [expenseUserId]);
    if (euRes.rows.length === 0) throw new Error('Unit pengguna dana tidak ditemukan.');
    if (!euRes.rows[0].is_active) throw new Error('Unit pengguna dana sudah dinonaktifkan.');
  }
  if (type === 'transfer') {
    const destRes = await client.query('SELECT * FROM financial_accounts WHERE id = $1', [input.destinationFinancialAccountId]);
    if (destRes.rows.length === 0) throw new Error('Rekening tujuan tidak ditemukan.');
    if (destRes.rows[0].status !== 'Aktif') throw new Error('Rekening tujuan tidak aktif.');
  }

  const idemKey = input.idempotencyKey || null;
  if (idemKey) {
    const dup = await client.query('SELECT id, transaction_number FROM transactions WHERE idempotency_key = $1', [idemKey]);
    if (dup.rows.length > 0) {
      return { duplicate: true, id: dup.rows[0].id, transactionNumber: dup.rows[0].transaction_number, status: 'duplicate' };
    }
  }

  const prefix = type === 'income' ? 'TRX-IN' : type === 'expense' ? 'TRX-EX' : 'TRF';
  const txNumber = await nextNumber(client, `tx-${type}`, prefix);
  const txDate = toDateOnly(input.transactionDate || input.date);
  const description = input.description || '';

  const insertRes = await client.query(
    `INSERT INTO transactions (
      transaction_number, transaction_type, transaction_date, unit_id, expense_user_id, category_id, funding_source_id,
      financial_account_id, destination_financial_account_id, amount, party_name, reference_number,
      description, receipt_number, status, idempotency_key, import_batch, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'draft',$15,$16,$17)
    RETURNING *`,
    [
      txNumber, type, txDate, input.unitId || null, expenseUserId, input.categoryId || null, input.fundingSourceId || null,
      input.financialAccountId, input.destinationFinancialAccountId || null, amount,
      input.partyName || null, input.referenceNumber || input.reference || null, description,
      input.receiptNumber || input.receipt || null, idemKey, input.importBatch || null, actor.id,
    ]
  );
  const txId = insertRes.rows[0].id;

  const context = await getTransactionContext(client, txId);
  const lines = await buildLinesForTransaction(client, context);
  await saveTransactionLines(client, txId, lines);

  let finalStatus = 'draft';
  let journalId: string | null = null;

  if (!requireApproval) {
    const journal = await postTransaction(client, txId, actor);
    finalStatus = 'posted';
    journalId = journal.id;
  }

  if (Array.isArray(input.attachments)) {
    for (const att of input.attachments) {
      if (!att.fileName || !att.dataUrl) continue;
      if (att.dataUrl.length > 6_000_000) throw new Error('Ukuran lampiran melebihi batas 4MB.');
      await client.query(
        `INSERT INTO attachments (transaction_id, file_name, mime_type, file_size, data_url, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [txId, att.fileName, att.mimeType || 'application/octet-stream', Number(att.fileSize || 0), att.dataUrl, actor.id]
      );
    }
  }

  await writeAudit(
    client,
    actor,
    'CREATE_TRANSACTION',
    'transaction',
    txId,
    `Membuat ${type === 'income' ? 'pemasukan' : type === 'expense' ? 'pengeluaran' : 'transfer'} ${txNumber} nominal ${amount}.`
  );

  return { duplicate: false, id: txId, transactionNumber: txNumber, status: finalStatus, journalId };
}

transactionsRouter.post(
  '/transactions',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const requireApproval = await getApprovalRequired();
      const result = await withTransaction(async (client) =>
        createTransactionInternal(client, req.body, actorFrom(req), requireApproval)
      );
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Batch (multiple entries in one session) ----------
transactionsRouter.post(
  '/transactions/bulk',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const items: CreateTxInput[] = req.body.transactions || req.body.items;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Daftar transaksi tidak boleh kosong.' });
    }
    try {
      const requireApproval = await getApprovalRequired();
      const results = await withTransaction(async (client) => {
        const out: any[] = [];
        for (let i = 0; i < items.length; i++) {
          try {
            const r = await createTransactionInternal(client, items[i], actorFrom(req), requireApproval);
            out.push({ row: i + 1, success: true, ...r });
          } catch (err: any) {
            throw new Error(`Baris ${i + 1}: ${err.message}`);
          }
        }
        return out;
      });
      res.json({ success: true, count: results.length, results });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Import rekap (CSV/Excel rows from client) ----------
transactionsRouter.post(
  '/transactions/import',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const rows = req.body.rows;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Data import tidak boleh kosong.' });
    }
    const batch = req.body.batch || `IMP-${Date.now()}`;
    const requireApproval = await getApprovalRequired();

    try {
      const summary = await withTransaction(async (client) => {
        const imported: any[] = [];
        const duplicates: any[] = [];
        const errors: any[] = [];

        // Resolve reference maps once
        const cats = (await client.query('SELECT id, code, name, category_type FROM transaction_categories')).rows;
        const units = (await client.query('SELECT id, code, name FROM organizational_units')).rows;
        const expUsers = (await client.query('SELECT id, code, name FROM expense_users')).rows;
        const funds = (await client.query('SELECT id, code, name FROM funding_sources')).rows;
        const fins = (await client.query('SELECT id, code, name FROM financial_accounts')).rows;
        const findByIdOrCode = (list: any[], code: any, id: any) =>
          list.find((x) => {
            if (id && x.id === id) return true;
            if (!code) return false;
            const q = String(code).trim().toLowerCase();
            return String(x.code || '').toLowerCase() === q || String(x.name || '').toLowerCase() === q;
          });

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const type = row.transactionType || row.type || 'income';
          const date = row.transactionDate || row.date;
          const amount = Number(row.amount || row.nominal || 0);
          const cat = findByIdOrCode(cats, row.categoryCode || row.kode_kategori || row.category, row.categoryId);
          const unit = findByIdOrCode(units, row.unitCode || row.unit || row.kode_unit, row.unitId);
          const expUser = type === 'expense'
            ? findByIdOrCode(expUsers, row.expenseUserCode || row.expenseUser || row.unit_pengguna || row.pengguna_dana || row.panitia || row.kode_pengguna_dana, row.expenseUserId)
            : null;
          const fund = findByIdOrCode(funds, row.fundingSourceCode || row.sumber_dana || row.funding || row.kode_sumber_dana, row.fundingSourceId);
          const fin = findByIdOrCode(fins, row.accountCode || row.rekening || row.account || row.kode_rekening, row.financialAccountId);
          const party = row.partyName || row.pihak || row.party || '';
          const reference = row.referenceNumber || row.referensi || row.reference || '';
          const receipt = row.receiptNumber || row.kuitansi || row.receipt || null;

          if (!date) { errors.push({ row: i + 1, error: 'Tanggal wajib diisi.' }); continue; }
          if (!(amount > 0)) { errors.push({ row: i + 1, error: 'Nominal tidak valid.' }); continue; }
          if (!cat) { errors.push({ row: i + 1, error: 'Kategori tidak ditemukan.' }); continue; }
          if (!fin) { errors.push({ row: i + 1, error: 'Rekening tidak ditemukan.' }); continue; }

          const normalized = [type, toDateOnly(date), cat.id, fin.id, amount.toFixed(2), party, reference].join('|');
          const idemKey = row.idempotencyKey || `imp:${crypto.createHash('sha256').update(normalized).digest('hex')}`;
          const existing = await client.query('SELECT id, transaction_number FROM transactions WHERE idempotency_key = $1', [idemKey]);
          if (existing.rows.length > 0) {
            duplicates.push({ row: i + 1, transactionNumber: existing.rows[0].transaction_number });
            continue;
          }

          try {
            const result = await createTransactionInternal(
              client,
              {
                transactionType: type,
                transactionDate: toDateOnly(date),
                categoryId: cat.id,
                unitId: unit?.id,
                expenseUserId: expUser?.id || null,
                fundingSourceId: fund?.id,
                financialAccountId: fin.id,
                amount,
                partyName: party || null,
                referenceNumber: reference || null,
                description: row.description || row.deskripsi || '',
                receiptNumber: receipt,
                idempotencyKey: idemKey,
                importBatch: batch,
              },
              actorFrom(req),
              requireApproval
            );
            imported.push({ row: i + 1, ...result });
          } catch (err: any) {
            errors.push({ row: i + 1, error: err.message });
          }
        }
        return { total: rows.length, imported: imported.length, duplicate: duplicates.length, errorCount: errors.length, importedRows: imported, duplicates, errors, batch };
      });
      res.json({ success: true, ...summary });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Update draft / rejected transaction ----------
transactionsRouter.put(
  '/transactions/:id',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const result = await withTransaction(async (client) => {
        const curRes = await client.query('SELECT * FROM transactions WHERE id = $1', [req.params.id]);
        if (curRes.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
        const cur = curRes.rows[0];
        if (!['draft', 'rejected'].includes(cur.status)) {
          throw new Error('Hanya transaksi berstatus Draft atau Ditolak yang dapat diubah. Gunakan jurnal pembalik untuk transaksi posted.');
        }
        const b = req.body;
        const nextExpenseUserId = cur.transaction_type === 'expense'
          ? (b.expenseUserId !== undefined ? b.expenseUserId || null : cur.expense_user_id)
          : null;
        if (nextExpenseUserId) {
          const euRes = await client.query('SELECT id FROM expense_users WHERE id = $1', [nextExpenseUserId]);
          if (euRes.rows.length === 0) throw new Error('Unit pengguna dana tidak ditemukan.');
        }
        await client.query(
          `UPDATE transactions SET
            transaction_date = COALESCE($1, transaction_date),
            unit_id = $2, expense_user_id = $3, category_id = COALESCE($4, category_id), funding_source_id = $5,
            financial_account_id = COALESCE($6, financial_account_id),
            destination_financial_account_id = $7,
            amount = COALESCE($8, amount), party_name = COALESCE($9, party_name),
            reference_number = COALESCE($10, reference_number), description = COALESCE($11, description),
            receipt_number = COALESCE($12, receipt_number), status = 'draft',
            updated_by = $13, updated_at = NOW()
           WHERE id = $14`,
          [
            b.transactionDate ? toDateOnly(b.transactionDate) : null,
            b.unitId !== undefined ? b.unitId || null : cur.unit_id,
            nextExpenseUserId,
            b.categoryId || null,
            b.fundingSourceId !== undefined ? b.fundingSourceId || null : cur.funding_source_id,
            b.financialAccountId || null,
            b.destinationFinancialAccountId !== undefined ? b.destinationFinancialAccountId || null : cur.destination_financial_account_id,
            b.amount !== undefined ? Number(b.amount) : null,
            b.partyName, b.referenceNumber, b.description, b.receiptNumber,
            actorFrom(req).id, req.params.id,
          ]
        );
        const context = await getTransactionContext(client, req.params.id);
        const lines = await buildLinesForTransaction(client, context);
        await saveTransactionLines(client, req.params.id, lines);
        await writeAudit(client, actorFrom(req), 'UPDATE_TRANSACTION', 'transaction', req.params.id, `Memperbarui transaksi draft ${context.transaction_number}.`);
        return context;
      });
      res.json({ success: true, transactionNumber: result.transaction_number });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Submit for approval ----------
transactionsRouter.post(
  '/transactions/:id/submit',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      await withTransaction(async (client) => {
        const txRes = await client.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [req.params.id]);
        if (txRes.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
        const tx = txRes.rows[0];
        if (tx.status !== 'draft') throw new Error('Hanya transaksi Draft yang dapat diajukan.');
        const linesRes = await client.query('SELECT debit, credit FROM transaction_lines WHERE transaction_id = $1', [req.params.id]);
        const totalD = linesRes.rows.reduce((s: number, l: any) => s + Number(l.debit), 0);
        const totalC = linesRes.rows.reduce((s: number, l: any) => s + Number(l.credit), 0);
        if (linesRes.rows.length < 2 || Math.abs(totalD - totalC) > 0.001) throw new Error('Jurnal transaksi tidak seimbang; periksa kembali data transaksi.');
        await client.query(
          `UPDATE transactions SET status = 'submitted', submitted_by = $1, submitted_at = NOW(), updated_by = $1, updated_at = NOW() WHERE id = $2`,
          [actorFrom(req).id, req.params.id]
        );
        const existing = await client.query("SELECT id FROM approvals WHERE transaction_id = $1 AND status = 'pending'", [req.params.id]);
        if (existing.rows.length === 0) {
          await client.query(`INSERT INTO approvals (transaction_id, step, status) VALUES ($1, 1, 'pending')`, [req.params.id]);
        }
        await writeAudit(client, actorFrom(req), 'SUBMIT_TRANSACTION', 'transaction', req.params.id, `Mengajukan transaksi ${tx.transaction_number} untuk persetujuan.`);
      });
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Approve -> post journal ----------
transactionsRouter.post(
  '/transactions/:id/approve',
  requireRoles('super_admin'),
  async (req: Request, res: Response) => {
    try {
      const result = await withTransaction(async (client) => {
        const txRes = await client.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [req.params.id]);
        if (txRes.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
        const tx = txRes.rows[0];
        if (tx.status !== 'submitted') throw new Error('Hanya transaksi berstatus Diajukan yang dapat disetujui.');
        await client.query(
          `UPDATE transactions SET status = 'approved', approved_by = $1, approved_at = NOW(), updated_by = $1, updated_at = NOW() WHERE id = $2`,
          [actorFrom(req).id, req.params.id]
        );
        const pending = await client.query("SELECT id FROM approvals WHERE transaction_id = $1 AND status = 'pending'", [req.params.id]);
        if (pending.rows.length === 0) {
          await client.query(
            `INSERT INTO approvals (transaction_id, step, approver_id, status, notes, decided_at)
             VALUES ($1, 1, $2, 'approved', $3, NOW())`,
            [req.params.id, actorFrom(req).id, req.body.notes || null]
          );
        } else {
          for (const p of pending.rows) {
            await client.query(
              `UPDATE approvals SET status = 'approved', approver_id = $1, notes = $2, decided_at = NOW() WHERE id = $3`,
              [actorFrom(req).id, req.body.notes || null, p.id]
            );
          }
        }
        const journal = await postTransaction(client, req.params.id, actorFrom(req));
        await writeAudit(
          client, actorFrom(req), 'APPROVE_TRANSACTION', 'transaction', req.params.id,
          `Menyetujui transaksi ${tx.transaction_number} dan memposting jurnal ${journal.journal_number}.`
        );
        return { journalNumber: journal.journal_number, journalId: journal.id };
      });
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Reject ----------
transactionsRouter.post(
  '/transactions/:id/reject',
  requireRoles('super_admin'),
  async (req: Request, res: Response) => {
    try {
      await withTransaction(async (client) => {
        const txRes = await client.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [req.params.id]);
        if (txRes.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
        const tx = txRes.rows[0];
        if (tx.status !== 'submitted') throw new Error('Hanya transaksi berstatus Diajukan yang dapat ditolak.');
        await client.query(
          `UPDATE transactions SET status = 'rejected', updated_by = $1, updated_at = NOW() WHERE id = $2`,
          [actorFrom(req).id, req.params.id]
        );
        const pending = await client.query("SELECT id FROM approvals WHERE transaction_id = $1 AND status = 'pending'", [req.params.id]);
        if (pending.rows.length === 0) {
          await client.query(
            `INSERT INTO approvals (transaction_id, step, approver_id, status, notes, decided_at)
             VALUES ($1, 1, $2, 'rejected', $3, NOW())`,
            [req.params.id, actorFrom(req).id, req.body.notes || null]
          );
        } else {
          for (const p of pending.rows) {
            await client.query(
              `UPDATE approvals SET status = 'rejected', approver_id = $1, notes = $2, decided_at = NOW() WHERE id = $3`,
              [actorFrom(req).id, req.body.notes || null, p.id]
            );
          }
        }
        await writeAudit(client, actorFrom(req), 'REJECT_TRANSACTION', 'transaction', req.params.id, `Menolak transaksi ${tx.transaction_number}.`);
      });
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Reverse posted transaction ----------
transactionsRouter.post(
  '/transactions/:id/reverse',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const result = await withTransaction(async (client) => {
        const txRes = await client.query('SELECT * FROM transactions WHERE id = $1', [req.params.id]);
        if (txRes.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
        const tx = txRes.rows[0];
        if (tx.status !== 'posted') throw new Error('Hanya transaksi berstatus Posted yang dapat dibalik.');
        if (!tx.journal_id) throw new Error('Transaksi belum memiliki jurnal.');
        if (tx.reversed_by_journal_id) throw new Error('Transaksi ini sudah pernah dibalik.');
        const reversal = await createReversalJournal(client, tx.journal_id, actorFrom(req), toDateOnly(req.body.date));
        await writeAudit(client, actorFrom(req), 'REVERSE_TRANSACTION', 'transaction', req.params.id, `Membuat jurnal pembalik ${reversal.journal_number} untuk transaksi ${tx.transaction_number}.`);
        return reversal;
      });
      res.json({ success: true, journalNumber: result.journal_number, journalId: result.id });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Delete (draft/rejected only) ----------
transactionsRouter.delete(
  '/transactions/:id',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const result = await query('SELECT id, status, transaction_number FROM transactions WHERE id = $1', [req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
      const tx = result.rows[0];
      if (!['draft', 'rejected'].includes(tx.status)) {
        return res.status(400).json({
          error: 'Transaksi yang sudah diajukan atau diposting tidak dapat dihapus. Gunakan jurnal pembalik.',
        });
      }
      await query('DELETE FROM transactions WHERE id = $1', [req.params.id]);
      await writeAudit(null, actorFrom(req), 'DELETE_TRANSACTION', 'transaction', req.params.id, `Menghapus transaksi ${tx.transaction_number} (${tx.status}).`);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

export default transactionsRouter;
