import { DbClient, query as dbQuery } from './db';

export interface LineInput {
  account_id: string;
  financial_account_id?: string | null;
  unit_id?: string | null;
  debit?: number;
  credit?: number;
  memo?: string;
}

export interface ActorLike {
  id: string | null;
  name: string;
  roleCode?: string;
}

export async function nextNumber(client: DbClient, key: string, prefix: string): Promise<string> {
  const res = await client.query(
    `INSERT INTO document_sequences (key, last_number)
     VALUES ($1, 1)
     ON CONFLICT (key) DO UPDATE SET last_number = document_sequences.last_number + 1
     RETURNING last_number`,
    [key]
  );
  const num = parseInt(res.rows[0].last_number, 10);
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(num).padStart(5, '0')}`;
}

export async function writeAudit(
  client: DbClient | null,
  actor: ActorLike,
  action: string,
  entityType: string,
  entityId: string | null,
  details: string
) {
  const sql = `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details)
               VALUES ($1, $2, $3, $4, $5, $6)`;
  const params = [actor.id, actor.name, action, entityType, entityId, details];
  try {
    if (client) {
      await client.query(sql, params);
    } else {
      await dbQuery(sql, params);
    }
  } catch {
    // Audit logging must never break the business transaction
  }
}

export function assertBalanced(lines: LineInput[]) {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error('Jurnal harus memiliki minimal dua baris (debit dan kredit).');
  }
  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    const d = Number(line.debit || 0);
    const c = Number(line.credit || 0);
    if (d < 0 || c < 0) throw new Error('Nilai debit/kredit tidak boleh negatif.');
    if (d > 0 && c > 0) throw new Error('Satu baris jurnal tidak boleh memiliki debit dan kredit sekaligus.');
    if (d === 0 && c === 0) throw new Error('Baris jurnal harus memiliki nominal debit atau kredit.');
    if (!line.account_id) throw new Error('Akun COA wajib dipilih untuk setiap baris jurnal.');
    debit += d;
    credit += c;
  }
  if (Math.abs(debit - credit) > 0.001) {
    throw new Error(`Jurnal tidak seimbang. Total debit ${debit} tidak sama dengan total kredit ${credit}.`);
  }
  return { debit, credit };
}

export async function getTransactionContext(client: DbClient, transactionId: string) {
  const res = await client.query(
    `SELECT t.*, c.coa_account_id AS category_coa, c.category_type AS category_type,
            c.name AS category_name, c.parent_id AS category_parent_id
     FROM transactions t
     LEFT JOIN transaction_categories c ON c.id = t.category_id
     WHERE t.id = $1`,
    [transactionId]
  );
  if (res.rows.length === 0) throw new Error('Transaksi tidak ditemukan.');
  return res.rows[0];
}

export async function buildLinesForTransaction(
  client: DbClient,
  trx: any
): Promise<LineInput[]> {
  const amount = Number(trx.amount);
  if (!(amount > 0)) throw new Error('Nominal transaksi harus lebih besar dari nol.');

  if (trx.transaction_type === 'transfer') {
    if (!trx.financial_account_id || !trx.destination_financial_account_id) {
      throw new Error('Rekening sumber dan rekening tujuan wajib dipilih untuk transfer.');
    }
    if (trx.financial_account_id === trx.destination_financial_account_id) {
      throw new Error('Rekening sumber dan tujuan tidak boleh sama.');
    }
    const accRes = await client.query(
      'SELECT id, name, coa_account_id FROM financial_accounts WHERE id = ANY($1::uuid[])',
      [[trx.financial_account_id, trx.destination_financial_account_id]]
    );
    const source = accRes.rows.find((a: any) => a.id === trx.financial_account_id);
    const dest = accRes.rows.find((a: any) => a.id === trx.destination_financial_account_id);
    if (!source || !dest) throw new Error('Rekening keuangan tidak ditemukan.');
    return [
      {
        account_id: dest.coa_account_id,
        financial_account_id: dest.id,
        unit_id: trx.unit_id,
        debit: amount,
        credit: 0,
        memo: `Transfer masuk dari ${source.name}`,
      },
      {
        account_id: source.coa_account_id,
        financial_account_id: source.id,
        unit_id: trx.unit_id,
        debit: 0,
        credit: amount,
        memo: `Transfer keluar ke ${dest.name}`,
      },
    ];
  }

  if (!trx.financial_account_id) throw new Error('Rekening keuangan wajib dipilih.');
  if (!trx.category_coa) {
    throw new Error('Kategori transaksi belum terhubung ke akun COA. Lengkapi konfigurasi kategori.');
  }
  const accRes = await client.query(
    'SELECT id, name, coa_account_id FROM financial_accounts WHERE id = $1',
    [trx.financial_account_id]
  );
  if (accRes.rows.length === 0) throw new Error('Rekening keuangan tidak ditemukan.');
  const fin = accRes.rows[0];
  const memo = trx.description || trx.party_name || trx.transaction_number || '';

  if (trx.transaction_type === 'income') {
    return [
      {
        account_id: fin.coa_account_id,
        financial_account_id: fin.id,
        unit_id: trx.unit_id,
        debit: amount,
        credit: 0,
        memo: `Penerimaan: ${memo}`,
      },
      {
        account_id: trx.category_coa,
        financial_account_id: null,
        unit_id: trx.unit_id,
        debit: 0,
        credit: amount,
        memo: `Pendapatan: ${memo}`,
      },
    ];
  }

  if (trx.transaction_type === 'expense') {
    return [
      {
        account_id: trx.category_coa,
        financial_account_id: null,
        unit_id: trx.unit_id,
        debit: amount,
        credit: 0,
        memo: `Beban: ${memo}`,
      },
      {
        account_id: fin.coa_account_id,
        financial_account_id: fin.id,
        unit_id: trx.unit_id,
        debit: 0,
        credit: amount,
        memo: `Pengeluaran: ${memo}`,
      },
    ];
  }

  throw new Error(`Jenis transaksi tidak dikenal: ${trx.transaction_type}`);
}

export async function saveTransactionLines(client: DbClient, transactionId: string, lines: LineInput[]) {
  assertBalanced(lines);
  await client.query('DELETE FROM transaction_lines WHERE transaction_id = $1', [transactionId]);
  let lineNo = 1;
  for (const line of lines) {
    await client.query(
      `INSERT INTO transaction_lines (transaction_id, line_no, account_id, financial_account_id, debit, credit, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        transactionId,
        lineNo++,
        line.account_id,
        line.financial_account_id || null,
        Number(line.debit || 0),
        Number(line.credit || 0),
        line.memo || '',
      ]
    );
  }
}

export async function createJournal(
  client: DbClient,
  input: {
    journal_date: string;
    journal_type: 'automatic' | 'manual' | 'adjustment' | 'reversal';
    description: string;
    lines: LineInput[];
    transaction_id?: string | null;
    actor: ActorLike;
  }
) {
  const totals = assertBalanced(input.lines);
  const accountIds = Array.from(new Set(input.lines.map((l) => l.account_id)));
  const accCheck = await client.query('SELECT id, is_active, is_header FROM accounts WHERE id = ANY($1::uuid[])', [
    accountIds,
  ]);
  if (accCheck.rows.length !== accountIds.length) throw new Error('Salah satu akun COA tidak ditemukan.');
  if (accCheck.rows.some((a: any) => a.is_header)) {
    throw new Error('Akun header tidak dapat dipakai sebagai akun posting jurnal.');
  }
  const journalNumber = await nextNumber(client, 'journal', 'JRN');
  const journalRes = await client.query(
    `INSERT INTO journals (journal_number, journal_date, journal_type, transaction_id, description, total_debit, total_credit, status, created_by, posted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'posted', $8, NOW())
     RETURNING *`,
    [
      journalNumber,
      input.journal_date,
      input.journal_type,
      input.transaction_id || null,
      input.description,
      totals.debit,
      totals.credit,
      input.actor.id,
    ]
  );
  const journal = journalRes.rows[0];
  let lineNo = 1;
  for (const line of input.lines) {
    await client.query(
      `INSERT INTO journal_entries (journal_id, line_no, account_id, financial_account_id, unit_id, debit, credit, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        journal.id,
        lineNo++,
        line.account_id,
        line.financial_account_id || null,
        line.unit_id || null,
        Number(line.debit || 0),
        Number(line.credit || 0),
        line.memo || '',
      ]
    );
  }
  return journal;
}

export async function postTransaction(client: DbClient, transactionId: string, actor: ActorLike) {
  const trx = await getTransactionContext(client, transactionId);
  if (trx.status === 'posted') throw new Error('Transaksi sudah diposting.');
  if (trx.status === 'reversed') throw new Error('Transaksi sudah dibalik dan tidak dapat diposting ulang.');
  if (trx.status === 'rejected') throw new Error('Transaksi yang ditolak tidak dapat diposting.');

  const linesRes = await client.query(
    `SELECT tl.account_id, tl.financial_account_id, tl.debit, tl.credit, tl.memo, t.unit_id
     FROM transaction_lines tl JOIN transactions t ON t.id = tl.transaction_id
     WHERE tl.transaction_id = $1 ORDER BY tl.line_no`,
    [transactionId]
  );
  let lines: LineInput[];
  if (linesRes.rows.length >= 2) {
    lines = linesRes.rows.map((l: any) => ({
      account_id: l.account_id,
      financial_account_id: l.financial_account_id,
      unit_id: l.unit_id,
      debit: Number(l.debit),
      credit: Number(l.credit),
      memo: l.memo,
    }));
  } else {
    lines = await buildLinesForTransaction(client, trx);
    await saveTransactionLines(client, transactionId, lines);
  }
  assertBalanced(lines);

  const journal = await createJournal(client, {
    journal_date: toDateOnly(trx.transaction_date),
    journal_type: 'automatic',
    description: `${labelType(trx.transaction_type)} ${trx.transaction_number} — ${trx.description || trx.party_name || ''}`,
    lines,
    transaction_id: transactionId,
    actor,
  });

  await client.query(
    `UPDATE transactions SET status = 'posted', journal_id = $1, posted_at = NOW(), updated_by = $2, updated_at = NOW()
     WHERE id = $3`,
    [journal.id, actor.id, transactionId]
  );
  await writeAudit(client, actor, 'POST_TRANSACTION', 'transaction', transactionId, `Transaksi ${trx.transaction_number} diposting ke jurnal ${journal.journal_number}.`);
  return journal;
}

export function labelType(type: string): string {
  if (type === 'income') return 'Pemasukan';
  if (type === 'expense') return 'Pengeluaran';
  if (type === 'transfer') return 'Transfer';
  return 'Transaksi';
}

export function toDateOnly(value: any): string {
  if (!value) return new Date().toISOString().slice(0, 10);
  if (typeof value === 'string') return value.slice(0, 10);
  const d = new Date(value);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export async function createReversalJournal(
  client: DbClient,
  journalId: string,
  actor: ActorLike,
  reversalDate?: string
) {
  const jRes = await client.query('SELECT * FROM journals WHERE id = $1', [journalId]);
  if (jRes.rows.length === 0) throw new Error('Jurnal tidak ditemukan.');
  const original = jRes.rows[0];
  if (original.reversed_by_journal_id) throw new Error('Jurnal ini sudah pernah dibalik.');
  if (original.journal_type === 'reversal') throw new Error('Jurnal pembalik tidak dapat dibalik kembali.');
  if (original.status !== 'posted') throw new Error('Hanya jurnal berstatus posted yang dapat dibalik.');

  const entriesRes = await client.query(
    'SELECT account_id, financial_account_id, unit_id, debit, credit, memo FROM journal_entries WHERE journal_id = $1 ORDER BY line_no',
    [journalId]
  );
  const reversedLines: LineInput[] = entriesRes.rows.map((e: any) => ({
    account_id: e.account_id,
    financial_account_id: e.financial_account_id,
    unit_id: e.unit_id,
    debit: Number(e.credit),
    credit: Number(e.debit),
    memo: `Pembalik: ${e.memo || ''}`,
  }));
  const reversal = await createJournal(client, {
    journal_date: reversalDate || new Date().toISOString().slice(0, 10),
    journal_type: 'reversal',
    description: `Jurnal pembalik untuk ${original.journal_number}`,
    lines: reversedLines,
    transaction_id: original.transaction_id,
    actor,
  });
  await client.query("UPDATE journals SET reversed_by_journal_id = $1, status = 'reversed' WHERE id = $2", [
    reversal.id,
    journalId,
  ]);

  if (original.transaction_id) {
    await client.query(
      `UPDATE transactions SET status = 'reversed', reversed_by_journal_id = $1, updated_by = $2, updated_at = NOW()
       WHERE id = $3 AND status = 'posted'`,
      [reversal.id, actor.id, original.transaction_id]
    );
  }
  await writeAudit(client, actor, 'REVERSE_JOURNAL', 'journal', journalId, `Jurnal ${original.journal_number} dibalik dengan ${reversal.journal_number}.`);
  return reversal;
}

export async function getFinancialAccountsWithBalance(asOf?: string) {
  const params: any[] = [];
  let asOfClause = '';
  if (asOf) {
    params.push(asOf);
    asOfClause = `AND j.journal_date <= $${params.length}::date`;
  }
  const res = await (await import('./db')).query(
    `SELECT fa.*, u.name AS unit_name, a.code AS coa_code, a.name AS coa_name,
            fa.opening_balance + COALESCE((
              SELECT SUM(je.debit - je.credit)
              FROM journal_entries je JOIN journals j ON j.id = je.journal_id
              WHERE je.financial_account_id = fa.id AND j.status IN ('posted','reversed') ${asOfClause}
            ), 0) AS balance
     FROM financial_accounts fa
     LEFT JOIN organizational_units u ON u.id = fa.unit_id
     LEFT JOIN accounts a ON a.id = fa.coa_account_id
     ORDER BY fa.code`,
    params
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    accountType: r.account_type,
    bankName: r.bank_name,
    accountNumber: r.account_number,
    accountHolder: r.account_holder,
    coaAccountId: r.coa_account_id,
    coaCode: r.coa_code,
    coaName: r.coa_name,
    openingBalance: Number(r.opening_balance || 0),
    openingBalanceDate: r.opening_balance_date,
    unitId: r.unit_id,
    unitName: r.unit_name,
    status: r.status,
    notes: r.notes,
    balance: Number(r.balance || 0),
  }));
}
