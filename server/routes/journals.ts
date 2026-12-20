import { Router, Request, Response } from 'express';
import { query } from '../db';
import { withTransaction } from '../db';
import { ActorLike, actorOf, requireRoles } from '../auth';
import { createJournal, createReversalJournal, toDateOnly, writeAudit } from '../accounting';

export const journalsRouter = Router();

const actorFrom = (req: Request): ActorLike => {
  const a = actorOf(req);
  return { id: a.id, name: a.name, roleCode: a.roleCode };
};

function defaultRange(from?: string, to?: string) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return {
    from: from || start.toISOString().slice(0, 10),
    to: to || today.toISOString().slice(0, 10),
  };
}

export async function computeAccountBalances(opts: { from: string; to: string; unitId?: string }) {
  const params: any[] = [opts.from, opts.to];
  let unitClause = '';
  if (opts.unitId && opts.unitId !== 'all') {
    params.push(opts.unitId);
    unitClause = `AND je.unit_id = $${params.length}`;
  }
  const sql = `
    WITH opening_cash AS (
      SELECT COALESCE(SUM(opening_balance), 0) AS total FROM financial_accounts
    ),
    movements AS (
      SELECT je.account_id,
        COALESCE(SUM(CASE WHEN j.journal_date < $1::date THEN je.debit - je.credit ELSE 0 END), 0) AS prior_net,
        COALESCE(SUM(CASE WHEN j.journal_date >= $1::date AND j.journal_date <= $2::date THEN je.debit ELSE 0 END), 0) AS period_debit,
        COALESCE(SUM(CASE WHEN j.journal_date >= $1::date AND j.journal_date <= $2::date THEN je.credit ELSE 0 END), 0) AS period_credit
      FROM journal_entries je
      JOIN journals j ON j.id = je.journal_id
      WHERE j.status IN ('posted','reversed') AND j.journal_date <= $2::date ${unitClause}
      GROUP BY je.account_id
    ),
    openings AS (
      SELECT fa.coa_account_id AS account_id, SUM(fa.opening_balance) AS opening
      FROM financial_accounts fa GROUP BY fa.coa_account_id
    )
    SELECT a.id, a.code, a.name, a.account_type, a.normal_balance, a.is_header, a.is_active,
           COALESCE(m.prior_net, 0) AS prior_net,
           COALESCE(m.period_debit, 0) AS period_debit,
           COALESCE(m.period_credit, 0) AS period_credit,
           COALESCE(o.opening, 0) AS fin_opening,
           oc.total AS opening_cash
    FROM accounts a
    LEFT JOIN movements m ON m.account_id = a.id
    LEFT JOIN openings o ON o.account_id = a.id
    CROSS JOIN opening_cash oc
    WHERE a.is_header = FALSE
    ORDER BY a.code
  `;
  const res = await query(sql, params);
  return res.rows.map((r: any) => {
    const normal = r.normal_balance as 'debit' | 'credit';
    const baseOpening = Number(r.fin_opening) + (r.code === '3001' ? Number(r.opening_cash) : 0);
    const priorNet = Number(r.prior_net);
    const periodDebit = Number(r.period_debit);
    const periodCredit = Number(r.period_credit);
    let openingSigned: number;
    let closingSigned: number;
    if (normal === 'debit') {
      openingSigned = baseOpening + priorNet;
      closingSigned = openingSigned + periodDebit - periodCredit;
    } else {
      openingSigned = baseOpening - priorNet;
      closingSigned = openingSigned + periodCredit - periodDebit;
    }
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      accountType: r.account_type,
      normalBalance: normal,
      isHeader: r.is_header,
      isActive: r.is_active,
      opening: openingSigned,
      openingDebit: normal === 'debit' && openingSigned > 0 ? openingSigned : 0,
      openingCredit: normal === 'credit' && openingSigned > 0 ? openingSigned : 0,
      debit: periodDebit,
      credit: periodCredit,
      closing: closingSigned,
      closingDebit: normal === 'debit' && closingSigned > 0 ? closingSigned : 0,
      closingCredit: normal === 'credit' && closingSigned > 0 ? closingSigned : 0,
    };
  });
}

// ---------- Journals list ----------
journalsRouter.get('/journals', async (req: Request, res: Response) => {
  try {
    const { from, to, status, type, search, limit } = req.query as Record<string, string>;
    const where: string[] = [];
    const params: any[] = [];
    const add = (sql: string, value: any) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (from) add('j.journal_date >= ?::date', from);
    if (to) add('j.journal_date <= ?::date', to);
    if (status && status !== 'all') add('j.status = ?', status);
    if (type && type !== 'all') add('j.journal_type = ?', type);
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      where.push(`(j.journal_number ILIKE $${idx} OR j.description ILIKE $${idx} OR t.transaction_number ILIKE $${idx})`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(Math.min(Number(limit) || 300, 1000));
    const result = await query(
      `SELECT j.*, p.full_name AS created_by_name, t.transaction_number, t.transaction_type,
              r.journal_number AS reversed_by_number, rj.journal_number AS reversal_of_number,
              (SELECT COUNT(*)::int FROM journal_entries je WHERE je.journal_id = j.id) AS entry_count
       FROM journals j
       LEFT JOIN profiles p ON p.id = j.created_by
       LEFT JOIN transactions t ON t.id = j.transaction_id
       LEFT JOIN journals r ON r.id = j.reversed_by_journal_id
       LEFT JOIN journals rj ON rj.reversed_by_journal_id = j.id
       ${whereSql}
       ORDER BY j.journal_date DESC, j.created_at DESC
       LIMIT $${params.length}`,
      params
    );
    res.json(result.rows.map((j: any) => ({
      id: j.id,
      journalNumber: j.journal_number,
      journalDate: j.journal_date ? String(j.journal_date).slice(0, 10) : null,
      journalType: j.journal_type,
      transactionId: j.transaction_id,
      transactionNumber: j.transaction_number,
      transactionType: j.transaction_type,
      description: j.description,
      totalDebit: Number(j.total_debit),
      totalCredit: Number(j.total_credit),
      status: j.status,
      createdByName: j.created_by_name,
      createdAt: j.created_at,
      postedAt: j.posted_at,
      reversedByJournalId: j.reversed_by_journal_id,
      reversedByNumber: j.reversed_by_number,
      reversalOfNumber: j.reversal_of_number,
      entryCount: j.entry_count || 0,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

journalsRouter.get('/journals/:id', async (req: Request, res: Response) => {
  try {
    const jRes = await query(
      `SELECT j.*, p.full_name AS created_by_name, t.transaction_number, t.transaction_type,
              r.journal_number AS reversed_by_number
       FROM journals j
       LEFT JOIN profiles p ON p.id = j.created_by
       LEFT JOIN transactions t ON t.id = j.transaction_id
       LEFT JOIN journals r ON r.id = j.reversed_by_journal_id
       WHERE j.id = $1`,
      [req.params.id]
    );
    if (jRes.rows.length === 0) return res.status(404).json({ error: 'Jurnal tidak ditemukan.' });
    const j = jRes.rows[0];
    const entriesRes = await query(
      `SELECT je.*, a.code AS account_code, a.name AS account_name, fa.name AS financial_account_name, u.name AS unit_name
       FROM journal_entries je
       LEFT JOIN accounts a ON a.id = je.account_id
       LEFT JOIN financial_accounts fa ON fa.id = je.financial_account_id
       LEFT JOIN organizational_units u ON u.id = je.unit_id
       WHERE je.journal_id = $1 ORDER BY je.line_no`,
      [req.params.id]
    );
    res.json({
      journal: {
        id: j.id, journalNumber: j.journal_number, journalDate: String(j.journal_date).slice(0, 10),
        journalType: j.journal_type, transactionId: j.transaction_id, transactionNumber: j.transaction_number,
        transactionType: j.transaction_type, description: j.description, totalDebit: Number(j.total_debit),
        totalCredit: Number(j.total_credit), status: j.status, createdByName: j.created_by_name,
        createdAt: j.created_at, postedAt: j.posted_at, reversedByJournalId: j.reversed_by_journal_id,
        reversedByNumber: j.reversed_by_number,
      },
      entries: entriesRes.rows.map((e: any) => ({
        id: e.id, lineNo: e.line_no, accountId: e.account_id, accountCode: e.account_code,
        accountName: e.account_name, financialAccountName: e.financial_account_name, unitName: e.unit_name,
        debit: Number(e.debit), credit: Number(e.credit), memo: e.memo,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Manual journal ----------
journalsRouter.post(
  '/journals',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const { journalDate, description, lines, journalType } = req.body;
    if (!description) return res.status(400).json({ error: 'Deskripsi jurnal wajib diisi.' });
    if (!Array.isArray(lines) || lines.length < 2) return res.status(400).json({ error: 'Jurnal membutuhkan minimal dua baris.' });
    try {
      const mapped = lines.map((l: any) => ({
        account_id: l.accountId || l.account_id,
        financial_account_id: l.financialAccountId || null,
        unit_id: l.unitId || null,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        memo: l.memo || description,
      }));
      const journal = await withTransaction(async (client) =>
        createJournal(client, {
          journal_date: toDateOnly(journalDate),
          journal_type: journalType === 'adjustment' ? 'adjustment' : 'manual',
          description,
          lines: mapped,
          actor: actorFrom(req),
        })
      );
      await writeAudit(null, actorFrom(req), 'CREATE_MANUAL_JOURNAL', 'journal', journal.id, `Membuat jurnal manual ${journal.journal_number}.`);
      res.json({ success: true, journal });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

journalsRouter.post(
  '/journals/:id/reverse',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const reversal = await withTransaction(async (client) =>
        createReversalJournal(client, req.params.id, actorFrom(req), toDateOnly(req.body.date))
      );
      res.json({ success: true, journalNumber: reversal.journal_number, journalId: reversal.id });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ---------- Buku Besar ----------
journalsRouter.get('/ledger', async (req: Request, res: Response) => {
  try {
    const { from, to, account_id, unit_id } = req.query as Record<string, string>;
    const range = defaultRange(from, to);
    const rows = await computeAccountBalances({ from: range.from, to: range.to, unitId: unit_id });
    const filtered = rows.filter((r: any) => {
      if (account_id && account_id !== 'all' && r.id !== account_id) return false;
      return true;
    });
    res.json({
      from: range.from,
      to: range.to,
      accounts: filtered,
      totals: {
        openingDebit: filtered.reduce((s: number, r: any) => s + r.openingDebit, 0),
        openingCredit: filtered.reduce((s: number, r: any) => s + r.openingCredit, 0),
        debit: filtered.reduce((s: number, r: any) => s + r.debit, 0),
        credit: filtered.reduce((s: number, r: any) => s + r.credit, 0),
        closingDebit: filtered.reduce((s: number, r: any) => s + r.closingDebit, 0),
        closingCredit: filtered.reduce((s: number, r: any) => s + r.closingCredit, 0),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

journalsRouter.get('/ledger/:accountId', async (req: Request, res: Response) => {
  try {
    const { from, to, unit_id } = req.query as Record<string, string>;
    const range = defaultRange(from, to);
    const balances = await computeAccountBalances({ from: range.from, to: range.to, unitId: unit_id });
    const account = balances.find((a: any) => a.id === req.params.accountId);
    if (!account) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

    const params: any[] = [req.params.accountId, range.to];
    let unitClause = '';
    if (unit_id && unit_id !== 'all') {
      params.push(unit_id);
      unitClause = `AND je.unit_id = $${params.length}`;
    }
    params.push(range.from);
    const fromIdx = params.length;
    const entriesRes = await query(
      `SELECT j.id AS journal_id, j.journal_number, j.journal_date, j.description AS journal_description,
              j.journal_type, je.debit, je.credit, je.memo, t.transaction_number, t.transaction_type,
              fa.name AS financial_account_name, u.name AS unit_name
       FROM journal_entries je
       JOIN journals j ON j.id = je.journal_id
       LEFT JOIN transactions t ON t.id = j.transaction_id
       LEFT JOIN financial_accounts fa ON fa.id = je.financial_account_id
       LEFT JOIN organizational_units u ON u.id = je.unit_id
       WHERE je.account_id = $1 AND j.status IN ('posted','reversed')
         AND j.journal_date <= $2::date AND j.journal_date >= $${fromIdx}::date ${unitClause}
       ORDER BY j.journal_date ASC, j.created_at ASC, je.line_no ASC`,
      params
    );

    let running = Number(account.opening);
    const entries = entriesRes.rows.map((e: any) => {
      const debit = Number(e.debit);
      const credit = Number(e.credit);
      running += account.normalBalance === 'debit' ? debit - credit : credit - debit;
      return {
        journalId: e.journal_id,
        journalNumber: e.journal_number,
        journalDate: String(e.journal_date).slice(0, 10),
        journalType: e.journal_type,
        journalDescription: e.journal_description,
        transactionNumber: e.transaction_number,
        transactionType: e.transaction_type,
        memo: e.memo,
        financialAccountName: e.financial_account_name,
        unitName: e.unit_name,
        debit,
        credit,
        balance: running,
      };
    });
    res.json({ account, from: range.from, to: range.to, entries });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ---------- Neraca Saldo ----------
journalsRouter.get('/trial-balance', async (req: Request, res: Response) => {
  try {
    const { from, to, unit_id, account_id } = req.query as Record<string, string>;
    const range = defaultRange(from, to);
    const balances = await computeAccountBalances({ from: range.from, to: range.to, unitId: unit_id });
    const rows = balances.filter((a: any) => {
      if (account_id && account_id !== 'all' && a.id !== account_id) return false;
      return Math.abs(a.opening) > 0.005 || a.debit > 0.005 || a.credit > 0.005 || Math.abs(a.closing) > 0.005;
    });
    const totals = rows.reduce(
      (acc: any, r: any) => ({
        openingDebit: acc.openingDebit + r.openingDebit,
        openingCredit: acc.openingCredit + r.openingCredit,
        debit: acc.debit + r.debit,
        credit: acc.credit + r.credit,
        closingDebit: acc.closingDebit + r.closingDebit,
        closingCredit: acc.closingCredit + r.closingCredit,
      }),
      { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 }
    );
    res.json({ from: range.from, to: range.to, rows, totals });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default journalsRouter;
