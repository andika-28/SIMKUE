import { Router, Request, Response } from 'express';
import { query, withTransaction } from '../db';
import { ActorLike, actorOf, requireRoles } from '../auth';
import {
  createJournal,
  getFinancialAccountsWithBalance,
  nextNumber,
  toDateOnly,
  writeAudit,
} from '../accounting';
import { computeAccountBalances } from './journals';

export const operationsRouter = Router();

const actorFrom = (req: Request): ActorLike => {
  const a = actorOf(req);
  return { id: a.id, name: a.name, roleCode: a.roleCode };
};

const logAudit = (req: Request, action: string, entityType: string, entityId: string | null, details: string) =>
  writeAudit(null, actorFrom(req), action, entityType, entityId, details);

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${names[(m || 1) - 1]} ${String(y).slice(2)}`;
}

function monthEnd(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

function lastMonths(count: number, endDate: string): string[] {
  const end = new Date(`${endDate}T00:00:00Z`);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

// ==========================================
// BUDGET REALIZATION HELPER
// ==========================================
export async function getBudgetsWithRealization(unitFilter?: string) {
  const budgetsRes = await query(
    `SELECT b.*, fy.year_label, fy.start_date, fy.end_date, u.name AS unit_name
     FROM budgets b
     LEFT JOIN fiscal_years fy ON fy.id = b.fiscal_year_id
     LEFT JOIN organizational_units u ON u.id = b.unit_id
     ORDER BY b.created_at DESC`
  );
  const detailsRes = await query(
    `SELECT bd.*, c.name AS category_name, c.code AS category_code
     FROM budget_details bd
     LEFT JOIN transaction_categories c ON c.id = bd.category_id
     ORDER BY bd.created_at ASC`
  );
  const catsRes = await query('SELECT id, parent_id FROM transaction_categories');
  const expRes = await query(
    `SELECT t.category_id, t.unit_id, t.amount, t.transaction_date
     FROM transactions t
     WHERE t.status = 'posted' AND t.transaction_type = 'expense'`
  );

  const childrenMap: Record<string, string[]> = {};
  for (const c of catsRes.rows) {
    if (c.parent_id) {
      if (!childrenMap[c.parent_id]) childrenMap[c.parent_id] = [];
      childrenMap[c.parent_id].push(c.id);
    }
  }
  const collectDescendants = (id: string): string[] => {
    const out: string[] = [id];
    const stack = [...(childrenMap[id] || [])];
    while (stack.length) {
      const next = stack.pop()!;
      out.push(next);
      stack.push(...(childrenMap[next] || []));
    }
    return out;
  };

  const budgets = budgetsRes.rows
    .filter((b: any) => !unitFilter || unitFilter === 'all' || b.unit_id === unitFilter)
    .map((b: any) => {
      const start = b.start_date ? String(b.start_date).slice(0, 10) : '2000-01-01';
      const end = b.end_date ? String(b.end_date).slice(0, 10) : '2100-12-31';
      const details = detailsRes.rows
        .filter((d: any) => d.budget_id === b.id)
        .map((d: any) => {
          const descendants = d.category_id ? collectDescendants(d.category_id) : [];
          const realization = expRes.rows
            .filter((e: any) => {
              const date = String(e.transaction_date).slice(0, 10);
              if (date < start || date > end) return false;
              if (b.unit_id && e.unit_id !== b.unit_id) return false;
              return d.category_id && descendants.includes(e.category_id);
            })
            .reduce((s: number, e: any) => s + Number(e.amount), 0);
          return {
            id: d.id,
            categoryId: d.category_id,
            categoryName: d.category_name,
            categoryCode: d.category_code,
            programName: d.program_name,
            amount: Number(d.amount),
            realization,
            remaining: Number(d.amount) - realization,
            percentage: Number(d.amount) > 0 ? (realization / Number(d.amount)) * 100 : 0,
            notes: d.notes,
          };
        });
      const total = Number(b.total_amount || 0);
      const realization = details.reduce((s: number, d: any) => s + d.realization, 0);
      return {
        id: b.id,
        budgetNumber: b.budget_number,
        name: b.name,
        fiscalYearId: b.fiscal_year_id,
        fiscalYearLabel: b.year_label,
        unitId: b.unit_id,
        unitName: b.unit_name,
        totalAmount: total,
        realization,
        remaining: total - realization,
        percentage: total > 0 ? (realization / total) * 100 : 0,
        status: b.status,
        notes: b.notes,
        details,
        createdAt: b.created_at,
      };
    });
  return budgets;
}

async function getFinanceConfig() {
  const res = await query("SELECT value FROM system_settings WHERE key = 'finance_config'");
  const cfg = res.rows[0]?.value || {};
  return {
    approvalRequired: cfg.approval_required !== false,
    lowBalanceThreshold: Number(cfg.low_balance_threshold || 1000000),
    budgetWarningThreshold: Number(cfg.budget_warning_threshold || 80),
    fiscalYear: cfg.fiscal_year || '2026/2027',
  };
}

// ==========================================
// DASHBOARD
// ==========================================
operationsRouter.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const q = req.query as Record<string, string>;
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const from = q.from || monthStart;
    const to = q.to || now.toISOString().slice(0, 10);
    const unitId = q.unit_id && q.unit_id !== 'all' ? q.unit_id : undefined;
    const accountId = q.account_id && q.account_id !== 'all' ? q.account_id : undefined;
    const config = await getFinanceConfig();

    const [allAccounts, txTotals, balancesAll, budgetsAll, recentRes, pendingRes, unitsRes, categories, expensesByCategory] =
      await Promise.all([
        getFinancialAccountsWithBalance(to),
        query(
          `SELECT t.transaction_type, COALESCE(SUM(t.amount), 0) AS total
           FROM transactions t
           WHERE t.status = 'posted' AND t.transaction_type IN ('income','expense')
             AND t.transaction_date BETWEEN $1::date AND $2::date
             ${unitId ? 'AND t.unit_id = $3' : ''}
             ${accountId ? `AND t.financial_account_id = $${unitId ? 4 : 3}` : ''}
           GROUP BY t.transaction_type`,
          [from, to, ...(unitId ? [unitId] : []), ...(accountId ? [accountId] : [])]
        ),
        getFinancialAccountsWithBalance(to),
        getBudgetsWithRealization(unitId),
        query(
          `SELECT t.*, u.name AS unit_name, c.name AS category_name, p.name AS category_parent_name,
                  fa.name AS financial_account_name, df.name AS destination_account_name
           FROM transactions t
           LEFT JOIN organizational_units u ON u.id = t.unit_id
           LEFT JOIN transaction_categories c ON c.id = t.category_id
           LEFT JOIN transaction_categories p ON p.id = c.parent_id
           LEFT JOIN financial_accounts fa ON fa.id = t.financial_account_id
           LEFT JOIN financial_accounts df ON df.id = t.destination_financial_account_id
           WHERE 1=1
             ${unitId ? 'AND t.unit_id = $1' : ''}
             ${accountId ? `AND (t.financial_account_id = $${unitId ? 2 : 1} OR t.destination_financial_account_id = $${unitId ? 2 : 1})` : ''}
           ORDER BY t.created_at DESC LIMIT 8`,
          [...(unitId ? [unitId] : []), ...(accountId ? [accountId] : [])]
        ),
        query(
          `SELECT t.*, u.name AS unit_name, c.name AS category_name, p.full_name AS created_by_name
           FROM transactions t
           LEFT JOIN organizational_units u ON u.id = t.unit_id
           LEFT JOIN transaction_categories c ON c.id = t.category_id
           LEFT JOIN profiles p ON p.id = t.created_by
           WHERE t.status = 'submitted' ${unitId ? 'AND t.unit_id = $1' : ''}
           ORDER BY t.submitted_at DESC NULLS LAST, t.created_at DESC LIMIT 20`,
          unitId ? [unitId] : []
        ),
        query('SELECT * FROM organizational_units ORDER BY code'),
        query('SELECT id, name, parent_id, category_type FROM transaction_categories'),
        query('SELECT id, name FROM transaction_categories'),
      ]);

    const filteredAccounts = allAccounts.filter((a: any) => a.status === 'Aktif')
      .filter((a: any) => (!unitId || a.unitId === unitId) && (!accountId || a.id === accountId));
    const totalBalance = filteredAccounts.reduce((s: number, a: any) => s + a.balance, 0);
    const cashBalance = filteredAccounts.filter((a: any) => a.accountType === 'cash').reduce((s: number, a: any) => s + a.balance, 0);
    const bankBalance = filteredAccounts.filter((a: any) => a.accountType === 'bank').reduce((s: number, a: any) => s + a.balance, 0);

    const income = Number(txTotals.rows.find((r: any) => r.transaction_type === 'income')?.total || 0);
    const expense = Number(txTotals.rows.find((r: any) => r.transaction_type === 'expense')?.total || 0);

    // Cumulative balances for receivable & liability cards (as of `to`)
    const cumBalances = await computeAccountBalances({ from: '1999-01-01', to, unitId });
    const totalReceivable = cumBalances
      .filter((a: any) => a.accountType === 'asset' && /^12/.test(a.code))
      .reduce((s: number, a: any) => s + a.closing, 0);
    const totalLiability = cumBalances
      .filter((a: any) => a.accountType === 'liability')
      .reduce((s: number, a: any) => s + a.closing, 0);

    // Monthly charts: 6 months up to `to`
    const months = lastMonths(6, to);
    const monthlyRes = await query(
      `SELECT to_char(t.transaction_date, 'YYYY-MM') AS ym, t.transaction_type, COALESCE(SUM(t.amount),0) AS total
       FROM transactions t
       WHERE t.status = 'posted' AND t.transaction_type IN ('income','expense')
         AND t.transaction_date >= $1::date AND t.transaction_date <= $2::date
         ${unitId ? 'AND t.unit_id = $3' : ''}
         ${accountId ? `AND t.financial_account_id = $${unitId ? 4 : 3}` : ''}
       GROUP BY 1, 2 ORDER BY 1`,
      [`${months[0]}-01`, to, ...(unitId ? [unitId] : []), ...(accountId ? [accountId] : [])]
    );
    const monthly = months.map((ym) => {
      const inc = Number(monthlyRes.rows.find((r: any) => r.ym === ym && r.transaction_type === 'income')?.total || 0);
      const exp = Number(monthlyRes.rows.find((r: any) => r.ym === ym && r.transaction_type === 'expense')?.total || 0);
      return { month: ym, label: monthLabel(ym), income: inc, expense: exp, surplus: inc - exp };
    });

    // Balance trend at each month end
    const trendBalances = await Promise.all(months.map((ym) => getFinancialAccountsWithBalance(monthEnd(ym))));
    const balanceTrend = months.map((ym, idx) => {
      const filtered = trendBalances[idx].filter((a: any) => a.status === 'Aktif')
        .filter((a: any) => (!unitId || a.unitId === unitId) && (!accountId || a.id === accountId));
      return { month: ym, label: monthLabel(ym), balance: filtered.reduce((s: number, a: any) => s + a.balance, 0) };
    });

    // Category composition
    const compRes = await query(
      `SELECT t.transaction_type,
              COALESCE(parent.name, c.name, 'Tanpa Kategori') AS category_name,
              COALESCE(SUM(t.amount), 0) AS total
       FROM transactions t
       LEFT JOIN transaction_categories c ON c.id = t.category_id
       LEFT JOIN transaction_categories parent ON parent.id = c.parent_id
       WHERE t.status = 'posted' AND t.transaction_type IN ('income','expense')
         AND t.transaction_date BETWEEN $1::date AND $2::date
         ${unitId ? 'AND t.unit_id = $3' : ''}
         ${accountId ? `AND t.financial_account_id = $${unitId ? 4 : 3}` : ''}
       GROUP BY 1, 2 ORDER BY total DESC`,
      [from, to, ...(unitId ? [unitId] : []), ...(accountId ? [accountId] : [])]
    );
    const makeComposition = (type: string) => {
      const rows = compRes.rows.filter((r: any) => r.transaction_type === type);
      const total = rows.reduce((s: number, r: any) => s + Number(r.total), 0);
      return rows.map((r: any) => ({
        name: r.category_name,
        amount: Number(r.total),
        percentage: total > 0 ? (Number(r.total) / total) * 100 : 0,
      }));
    };
    const incomeComposition = makeComposition('income');
    const expenseComposition = makeComposition('expense');

    const budgetComparison = budgetsAll.map((b: any) => ({
      id: b.id, name: b.name, unitName: b.unitName, total: b.totalAmount,
      realization: b.realization, percentage: b.percentage, remaining: b.remaining,
    }));

    const recentTransactions = recentRes.rows.map((t: any) => ({
      id: t.id,
      transactionNumber: t.transaction_number,
      transactionType: t.transaction_type,
      transactionDate: t.transaction_date ? String(t.transaction_date).slice(0, 10) : null,
      description: t.description,
      categoryName: t.category_parent_name ? `${t.category_parent_name} / ${t.category_name}` : t.category_name,
      unitName: t.unit_name,
      financialAccountName: t.transaction_type === 'transfer' ? `${t.financial_account_name} → ${t.destination_account_name}` : t.financial_account_name,
      amount: Number(t.amount),
      status: t.status,
    }));

    const pendingApprovals = pendingRes.rows.map((t: any) => ({
      id: t.id,
      transactionNumber: t.transaction_number,
      transactionType: t.transaction_type,
      transactionDate: t.transaction_date ? String(t.transaction_date).slice(0, 10) : null,
      description: t.description,
      categoryName: t.category_name,
      unitName: t.unit_name,
      amount: Number(t.amount),
      createdByName: t.created_by_name,
      submittedAt: t.submitted_at,
    }));

    const lowBalanceAccounts = filteredAccounts
      .filter((a: any) => a.balance < config.lowBalanceThreshold)
      .sort((a: any, b: any) => a.balance - b.balance)
      .map((a: any) => ({ id: a.id, name: a.name, code: a.code, accountType: a.accountType, balance: a.balance }));

    const budgetAlerts = budgetsAll
      .filter((b: any) => b.totalAmount > 0 && b.percentage >= config.budgetWarningThreshold)
      .sort((a: any, b: any) => b.percentage - a.percentage)
      .map((b: any) => ({
        id: b.id, name: b.name, unitName: b.unitName, totalAmount: b.totalAmount,
        realization: b.realization, remaining: b.remaining, percentage: b.percentage,
      }));

    const topAccounts = [...filteredAccounts]
      .sort((a: any, b: any) => b.balance - a.balance)
      .slice(0, 6)
      .map((a: any) => ({ id: a.id, name: a.name, code: a.code, accountType: a.accountType, bankName: a.bankName, balance: a.balance }));

    // Unit recap
    const unitTotalsRes = await query(
      `SELECT t.unit_id, t.transaction_type, COALESCE(SUM(t.amount),0) AS total
       FROM transactions t
       WHERE t.status = 'posted' AND t.transaction_type IN ('income','expense')
         AND t.transaction_date BETWEEN $1::date AND $2::date
         ${unitId ? 'AND t.unit_id = $3' : ''}
       GROUP BY 1, 2`,
      [from, to, ...(unitId ? [unitId] : [])]
    );
    const creditRes = await query(
      `SELECT je.unit_id, COALESCE(SUM(je.debit - je.credit),0) AS net
       FROM journal_entries je JOIN journals j ON j.id = je.journal_id
       WHERE j.status IN ('posted','reversed') AND j.journal_date <= $1::date
         ${unitId ? 'AND je.unit_id = $2' : ''}
       GROUP BY 1`,
      [to, ...(unitId ? [unitId] : [])]
    );
    const unitRecap = unitsRes.rows
      .filter((u: any) => !unitId || u.id === unitId)
      .map((u: any) => {
        const inc = Number(unitTotalsRes.rows.find((r: any) => r.unit_id === u.id && r.transaction_type === 'income')?.total || 0);
        const exp = Number(unitTotalsRes.rows.find((r: any) => r.unit_id === u.id && r.transaction_type === 'expense')?.total || 0);
        const net = Number(creditRes.rows.find((r: any) => r.unit_id === u.id)?.net || 0);
        const accountBalance = filteredAccounts.filter((a: any) => a.unitId === u.id).reduce((s: number, a: any) => s + a.balance, 0);
        return { unitId: u.id, unitCode: u.code, unitName: u.name, income: inc, expense: exp, surplus: inc - exp, cashBalance: accountBalance, journalNet: net };
      });

    void balancesAll;
    void expensesByCategory;
    void categories;

    res.json({
      period: { from, to },
      filters: { unitId: unitId || null, accountId: accountId || null },
      summary: {
        totalBalance,
        totalIncome: income,
        totalExpense: expense,
        surplus: income - expense,
        cashBalance,
        bankBalance,
        totalReceivable,
        totalLiability,
        activeAccountCount: filteredAccounts.length,
        pendingApprovalsCount: pendingApprovals.length,
      },
      charts: { monthly, balanceTrend, incomeComposition, expenseComposition, budgetComparison },
      recentTransactions,
      pendingApprovals,
      lowBalanceAccounts,
      budgetAlerts,
      topAccounts,
      unitRecap,
      thresholds: { lowBalance: config.lowBalanceThreshold, budgetWarning: config.budgetWarningThreshold },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// APPROVALS LIST
// ==========================================
operationsRouter.get('/approvals', async (req: Request, res: Response) => {
  try {
    const pending = await query(
      `SELECT t.id, t.transaction_number, t.transaction_type, t.transaction_date, t.amount, t.description,
              t.party_name, t.submitted_at, u.name AS unit_name, c.name AS category_name,
              fa.name AS financial_account_name, p.full_name AS created_by_name, ap.id AS approval_id, ap.notes
       FROM transactions t
       LEFT JOIN organizational_units u ON u.id = t.unit_id
       LEFT JOIN transaction_categories c ON c.id = t.category_id
       LEFT JOIN financial_accounts fa ON fa.id = t.financial_account_id
       LEFT JOIN profiles p ON p.id = t.created_by
       LEFT JOIN approvals ap ON ap.transaction_id = t.id AND ap.status = 'pending'
       WHERE t.status = 'submitted'
       ORDER BY t.submitted_at ASC NULLS LAST, t.created_at ASC`
    );
    const history = await query(
      `SELECT ap.id, ap.status, ap.notes, ap.decided_at, ap.created_at,
              p.full_name AS approver_name, t.id AS transaction_id, t.transaction_number,
              t.transaction_type, t.amount, t.description, t.transaction_date, t.status AS transaction_status
       FROM approvals ap
       JOIN transactions t ON t.id = ap.transaction_id
       LEFT JOIN profiles p ON p.id = ap.approver_id
       WHERE ap.status <> 'pending'
       ORDER BY ap.decided_at DESC NULLS LAST LIMIT 100`
    );
    res.json({
      pending: pending.rows.map((t: any) => ({
        id: t.id, transactionNumber: t.transaction_number, transactionType: t.transaction_type,
        transactionDate: t.transaction_date ? String(t.transaction_date).slice(0, 10) : null,
        amount: Number(t.amount), description: t.description, partyName: t.party_name,
        submittedAt: t.submitted_at, unitName: t.unit_name, categoryName: t.category_name,
        financialAccountName: t.financial_account_name, createdByName: t.created_by_name,
        approvalId: t.approval_id, notes: t.notes,
      })),
      history: history.rows.map((h: any) => ({
        id: h.id, status: h.status, notes: h.notes, decidedAt: h.decided_at, createdAt: h.created_at,
        approverName: h.approver_name, transactionId: h.transaction_id, transactionNumber: h.transaction_number,
        transactionType: h.transaction_type, amount: Number(h.amount), description: h.description,
        transactionDate: h.transaction_date ? String(h.transaction_date).slice(0, 10) : null,
        transactionStatus: h.transaction_status,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// BUDGETS
// ==========================================
operationsRouter.get('/budgets', async (req: Request, res: Response) => {
  try {
    const unitId = typeof req.query.unit_id === 'string' && req.query.unit_id !== 'all' ? req.query.unit_id : undefined;
    res.json(await getBudgetsWithRealization(unitId));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

operationsRouter.post(
  '/budgets',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const { name, fiscalYearId, unitId, notes, details } = req.body;
    if (!name) return res.status(400).json({ error: 'Nama anggaran wajib diisi.' });
    const items: any[] = Array.isArray(details) ? details : [];
    try {
      const id = await withTransaction(async (client) => {
        const number = await nextNumber(client, 'budget', 'BUD');
        const total = items.reduce((s: number, d: any) => s + Number(d.amount || 0), 0);
        const res1 = await client.query(
          `INSERT INTO budgets (budget_number, name, fiscal_year_id, unit_id, total_amount, status, notes, created_by)
           VALUES ($1,$2,$3,$4,$5,'Aktif',$6,$7) RETURNING id`,
          [number, name, fiscalYearId || null, unitId || null, total, notes || '', actorFrom(req).id]
        );
        const budgetId = res1.rows[0].id;
        for (const d of items) {
          await client.query(
            `INSERT INTO budget_details (budget_id, category_id, program_name, amount, notes)
             VALUES ($1,$2,$3,$4,$5)`,
            [budgetId, d.categoryId || null, d.programName || name, Number(d.amount || 0), d.notes || '']
          );
        }
        await writeAudit(client, actorFrom(req), 'CREATE_BUDGET', 'budget', budgetId, `Membuat anggaran ${name} total ${total}.`);
        return budgetId;
      });
      res.json({ success: true, id });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

operationsRouter.put(
  '/budgets/:id',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const { name, fiscalYearId, unitId, notes, status, details } = req.body;
    try {
      await withTransaction(async (client) => {
        const items: any[] = Array.isArray(details) ? details : [];
        const total = items.reduce((s: number, d: any) => s + Number(d.amount || 0), 0);
        const cur = await client.query('SELECT * FROM budgets WHERE id = $1', [req.params.id]);
        if (cur.rows.length === 0) throw new Error('Anggaran tidak ditemukan.');
        await client.query(
          `UPDATE budgets SET name = COALESCE($1, name), fiscal_year_id = COALESCE($2, fiscal_year_id),
             unit_id = $3, total_amount = $4, status = COALESCE($5, status), notes = COALESCE($6, notes),
             updated_at = NOW()
           WHERE id = $7`,
          [name, fiscalYearId || null, unitId !== undefined ? unitId || null : cur.rows[0].unit_id,
            details ? total : Number(cur.rows[0].total_amount), status, notes, req.params.id]
        );
        if (details) {
          await client.query('DELETE FROM budget_details WHERE budget_id = $1', [req.params.id]);
          for (const d of items) {
            await client.query(
              `INSERT INTO budget_details (budget_id, category_id, program_name, amount, notes) VALUES ($1,$2,$3,$4,$5)`,
              [req.params.id, d.categoryId || null, d.programName || name || cur.rows[0].name, Number(d.amount || 0), d.notes || '']
            );
          }
        }
        await writeAudit(client, actorFrom(req), 'UPDATE_BUDGET', 'budget', req.params.id, `Memperbarui anggaran ${name || cur.rows[0].name}.`);
      });
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ==========================================
// ASSETS
// ==========================================
function computeDepreciationSchedule(asset: any, asOfDate?: string) {
  const cost = Number(asset.acquisition_cost || 0);
  const salvage = Number(asset.salvage_value || 0);
  const life = Number(asset.useful_life_years || 0);
  const accum = Number(asset.accumulated_depreciation || 0);
  const monthly = life > 0 ? Math.max(0, (cost - salvage) / (life * 12)) : 0;
  const acq = asset.acquisition_date ? new Date(String(asset.acquisition_date).slice(0, 10) + 'T00:00:00Z') : new Date();
  const asOf = asOfDate ? new Date(toDateOnly(asOfDate) + 'T00:00:00Z') : new Date();
  let months = 0;
  if (asset.depreciation_enabled && asOf > acq) {
    months = (asOf.getUTCFullYear() - acq.getUTCFullYear()) * 12 + (asOf.getUTCMonth() - acq.getUTCMonth());
    if (months < 0) months = 0;
  }
  const suggestedAccumulation = Math.min(cost - salvage, monthly * months);
  return {
    monthlyDepreciation: monthly,
    suggestedAccumulated: Math.max(accum, suggestedAccumulation),
    bookValue: cost - accum,
  };
}

operationsRouter.get('/assets', async (_req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT a.*, f.name AS funding_source_name, u.name AS unit_name
       FROM assets a
       LEFT JOIN funding_sources f ON f.id = a.funding_source_id
       LEFT JOIN organizational_units u ON u.id = a.unit_id
       ORDER BY a.acquisition_date DESC NULLS LAST, a.created_at DESC`
    );
    res.json(result.rows.map((a: any) => {
      const dep = computeDepreciationSchedule(a);
      return {
        id: a.id, assetCode: a.asset_code, name: a.name, category: a.category,
        acquisitionDate: a.acquisition_date ? String(a.acquisition_date).slice(0, 10) : null,
        acquisitionCost: Number(a.acquisition_cost), fundingSourceId: a.funding_source_id,
        fundingSourceName: a.funding_source_name, unitId: a.unit_id, unitName: a.unit_name,
        location: a.location, condition: a.condition, usefulLifeYears: a.useful_life_years,
        salvageValue: Number(a.salvage_value), accumulatedDepreciation: Number(a.accumulated_depreciation),
        depreciationEnabled: a.depreciation_enabled, status: a.status, notes: a.notes,
        monthlyDepreciation: dep.monthlyDepreciation, suggestedAccumulated: dep.suggestedAccumulated,
        bookValue: dep.bookValue, createdAt: a.created_at,
      };
    }));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

operationsRouter.post(
  '/assets',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const b = req.body;
    if (!b.name) return res.status(400).json({ error: 'Nama aset wajib diisi.' });
    try {
      const code = b.assetCode || (await withTransaction(async (client) => nextNumber(client, 'asset', 'AST')));
      const result = await query(
        `INSERT INTO assets (asset_code, name, category, acquisition_date, acquisition_cost, funding_source_id, unit_id,
            location, condition, useful_life_years, salvage_value, accumulated_depreciation, depreciation_enabled, status, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        [
          code, b.name, b.category || null, b.acquisitionDate ? toDateOnly(b.acquisitionDate) : null,
          Number(b.acquisitionCost || 0), b.fundingSourceId || null, b.unitId || null, b.location || null,
          b.condition || 'Baik', Number(b.usefulLifeYears || 5), Number(b.salvageValue || 0),
          Number(b.accumulatedDepreciation || 0), !!b.depreciationEnabled, b.status || 'Aktif', b.notes || '',
          actorFrom(req).id,
        ]
      );
      await logAudit(req, 'CREATE_ASSET', 'asset', result.rows[0].id, `Menambah aset ${code} - ${b.name}`);
      res.json({ success: true, asset: result.rows[0] });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

operationsRouter.put(
  '/assets/:id',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const b = req.body;
    try {
      const result = await query(
        `UPDATE assets SET
          name = COALESCE($1, name), category = COALESCE($2, category),
          acquisition_date = COALESCE($3, acquisition_date), acquisition_cost = COALESCE($4, acquisition_cost),
          funding_source_id = $5, unit_id = $6, location = COALESCE($7, location),
          condition = COALESCE($8, condition), useful_life_years = COALESCE($9, useful_life_years),
          salvage_value = COALESCE($10, salvage_value), accumulated_depreciation = COALESCE($11, accumulated_depreciation),
          depreciation_enabled = COALESCE($12, depreciation_enabled), status = COALESCE($13, status),
          notes = COALESCE($14, notes), updated_at = NOW()
         WHERE id = $15 RETURNING *`,
        [
          b.name, b.category, b.acquisitionDate ? toDateOnly(b.acquisitionDate) : null,
          b.acquisitionCost !== undefined ? Number(b.acquisitionCost) : null,
          b.fundingSourceId || null, b.unitId || null, b.location, b.condition,
          b.usefulLifeYears !== undefined ? Number(b.usefulLifeYears) : null,
          b.salvageValue !== undefined ? Number(b.salvageValue) : null,
          b.accumulatedDepreciation !== undefined ? Number(b.accumulatedDepreciation) : null,
          b.depreciationEnabled, b.status, b.notes, req.params.id,
        ]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
      await logAudit(req, 'UPDATE_ASSET', 'asset', req.params.id, `Memperbarui aset ${result.rows[0].asset_code}`);
      res.json({ success: true, asset: result.rows[0] });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

operationsRouter.post(
  '/assets/:id/depreciate',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    try {
      const result = await withTransaction(async (client) => {
        const assetRes = await client.query('SELECT * FROM assets WHERE id = $1', [req.params.id]);
        if (assetRes.rows.length === 0) throw new Error('Aset tidak ditemukan.');
        const asset = assetRes.rows[0];
        if (!asset.depreciation_enabled) throw new Error('Penyusutan tidak diaktifkan untuk aset ini.');
        const dep = computeDepreciationSchedule(asset, req.body.asOfDate);
        const target = Math.round(dep.suggestedAccumulated * 100) / 100;
        const current = Number(asset.accumulated_depreciation || 0);
        const delta = Math.round((target - current) * 100) / 100;
        if (delta <= 0) throw new Error('Tidak ada tambahan penyusutan untuk periode ini.');
        const accRes = await client.query(
          `SELECT id FROM accounts WHERE code = '1309' OR (name ILIKE '%Akumulasi Penyusutan%') ORDER BY code LIMIT 1`
        );
        const expRes = await client.query(
          `SELECT id FROM accounts WHERE name ILIKE '%Penyusutan%' AND account_type = 'expense' ORDER BY code LIMIT 1`
        );
        if (accRes.rows.length === 0 || expRes.rows.length === 0) {
          throw new Error('Akun COA penyusutan belum tersedia (1309 / Beban Penyusutan).');
        }
        await client.query('UPDATE assets SET accumulated_depreciation = $1, updated_at = NOW() WHERE id = $2', [target, asset.id]);
        const journal = await createJournal(client, {
          journal_date: toDateOnly(req.body.asOfDate),
          journal_type: 'adjustment',
          description: `Penyusutan aset ${asset.asset_code} - ${asset.name}`,
          actor: actorFrom(req),
          lines: [
            { account_id: expRes.rows[0].id, debit: delta, credit: 0, memo: `Beban penyusutan ${asset.name}` },
            { account_id: accRes.rows[0].id, debit: 0, credit: delta, memo: `Akumulasi penyusutan ${asset.name}` },
          ],
        });
        await writeAudit(client, actorFrom(req), 'DEPRECIATE_ASSET', 'asset', asset.id, `Penyusutan aset ${asset.asset_code}: tambahan ${delta} (${journal.journal_number}).`);
        return { accumulatedDepreciation: target, journalNumber: journal.journal_number };
      });
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ==========================================
// BANK RECONCILIATIONS
// ==========================================
operationsRouter.get('/reconciliations', async (req: Request, res: Response) => {
  try {
    const accountId = typeof req.query.account_id === 'string' ? req.query.account_id : null;
    const result = await query(
      `SELECT r.*, fa.name AS account_name, fa.bank_name, fa.account_number, p.full_name AS created_by_name
       FROM bank_reconciliations r
       JOIN financial_accounts fa ON fa.id = r.financial_account_id
       LEFT JOIN profiles p ON p.id = r.created_by
       ${accountId ? 'WHERE r.financial_account_id = $1' : ''}
       ORDER BY r.period_end DESC, r.created_at DESC LIMIT 100`,
      accountId ? [accountId] : []
    );
    res.json(result.rows.map((r: any) => ({
      id: r.id, financialAccountId: r.financial_account_id, accountName: r.account_name,
      bankName: r.bank_name, accountNumber: r.account_number, periodStart: String(r.period_start).slice(0, 10),
      periodEnd: String(r.period_end).slice(0, 10), statementBalance: Number(r.statement_balance),
      bookBalance: Number(r.book_balance), difference: Number(r.difference), status: r.status,
      notes: r.notes, createdByName: r.created_by_name, createdAt: r.created_at,
    })));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

operationsRouter.post(
  '/reconciliations',
  requireRoles('super_admin', 'bendahara'),
  async (req: Request, res: Response) => {
    const { financialAccountId, periodStart, periodEnd, statementBalance, notes } = req.body;
    if (!financialAccountId || !periodStart || !periodEnd) {
      return res.status(400).json({ error: 'Rekening dan periode rekonsiliasi wajib diisi.' });
    }
    try {
      const accounts = await getFinancialAccountsWithBalance(toDateOnly(periodEnd));
      const account = accounts.find((a: any) => a.id === financialAccountId);
      if (!account) return res.status(404).json({ error: 'Rekening tidak ditemukan.' });
      const book = account.balance;
      const statement = Number(statementBalance || 0);
      const difference = Math.round((statement - book) * 100) / 100;
      const status = Math.abs(difference) < 0.01 ? 'Cocok' : 'Selisih';
      const result = await query(
        `INSERT INTO bank_reconciliations (financial_account_id, period_start, period_end, statement_balance, book_balance, difference, status, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [financialAccountId, toDateOnly(periodStart), toDateOnly(periodEnd), statement, book, difference, status, notes || '', actorFrom(req).id]
      );
      await logAudit(req, 'BANK_RECONCILIATION', 'bank_reconciliation', result.rows[0].id, `Rekonsiliasi ${account.name} periode ${periodStart} s.d. ${periodEnd}: selisih ${difference}.`);
      res.json({
        success: true,
        reconciliation: {
          id: result.rows[0].id, bookBalance: book, statementBalance: statement,
          difference, status, periodEnd: toDateOnly(periodEnd),
        },
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
);

// ==========================================
// AUDIT TRAIL
// ==========================================
operationsRouter.get(
  '/audit-logs',
  requireRoles('super_admin', 'auditor', 'pimpinan', 'direktur'),
  async (req: Request, res: Response) => {
    try {
      const { search, action, user, from, to, limit } = req.query as Record<string, string>;
      const where: string[] = [];
      const params: any[] = [];
      const add = (sql: string, value: any) => {
        params.push(value);
        where.push(sql.replace('?', `$${params.length}`));
      };
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        where.push(`(l.action ILIKE $${idx} OR l.details ILIKE $${idx} OR l.user_name ILIKE $${idx} OR l.entity_type ILIKE $${idx})`);
      }
      if (action && action !== 'all') add('l.action = ?', action);
      if (user && user !== 'all') add('l.user_id = ?', user);
      if (from) add('l.created_at >= ?::date', from);
      if (to) add("l.created_at < (?::date + INTERVAL '1 day')", to);
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      params.push(Math.min(Number(limit) || 200, 1000));
      const result = await query(
        `SELECT l.*, p.username FROM audit_logs l LEFT JOIN profiles p ON p.id = l.user_id
         ${whereSql} ORDER BY l.created_at DESC LIMIT $${params.length}`,
        params
      );
      res.json(result.rows.map((l: any) => ({
        id: l.id, userId: l.user_id, username: l.username, userName: l.user_name, action: l.action,
        entityType: l.entity_type, entityId: l.entity_id, details: l.details, ipAddress: l.ip_address,
        createdAt: l.created_at,
      })));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

export default operationsRouter;
