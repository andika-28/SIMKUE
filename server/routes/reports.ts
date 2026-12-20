import { Router, Request, Response } from 'express';
import { query } from '../db';
import { getFinancialAccountsWithBalance } from '../accounting';
import { computeAccountBalances } from './journals';
import { getBudgetsWithRealization } from './operations';

export const reportsRouter = Router();

const TITLES: Record<string, string> = {
  buku_kas_umum: 'Buku Kas Umum',
  buku_kas_masuk: 'Buku Kas Masuk',
  buku_kas_keluar: 'Buku Kas Keluar',
  buku_bank: 'Buku Bank',
  jurnal_umum: 'Jurnal Umum',
  buku_besar: 'Buku Besar',
  neraca_saldo: 'Neraca Saldo',
  posisi_keuangan: 'Laporan Posisi Keuangan',
  aktivitas: 'Laporan Aktivitas',
  arus_kas: 'Laporan Arus Kas',
  anggaran_realisasi: 'Laporan Anggaran dan Realisasi',
  per_unit: 'Laporan Per Unit',
  per_kategori: 'Laporan Per Kategori',
  per_sumber_dana: 'Laporan Per Sumber Dana',
  piutang: 'Laporan Piutang',
  kewajiban: 'Laporan Kewajiban',
  aset: 'Laporan Aset',
};

const ALIASES: Record<string, string> = {
  bku: 'buku_kas_umum',
  kas_umum: 'buku_kas_umum',
  kas_masuk: 'buku_kas_masuk',
  kas_keluar: 'buku_kas_keluar',
  buku_bank: 'buku_bank',
  neraca: 'posisi_keuangan',
  balance_sheet: 'posisi_keuangan',
  laporan_aktivitas: 'aktivitas',
  income_statement: 'aktivitas',
  cash_flow: 'arus_kas',
  anggaran: 'anggaran_realisasi',
  realisasi_anggaran: 'anggaran_realisasi',
};

interface Filters {
  from: string;
  to: string;
  unitId?: string;
  finAccountId?: string;
  categoryId?: string;
  fundingSourceId?: string;
  coaAccountId?: string;
}

function parseFilters(q: Record<string, string>): Filters {
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  return {
    from: q.from || monthStart,
    to: q.to || now.toISOString().slice(0, 10),
    unitId: q.unit_id && q.unit_id !== 'all' ? q.unit_id : undefined,
    finAccountId: q.account_id && q.account_id !== 'all' ? q.account_id : undefined,
    categoryId: q.category_id && q.category_id !== 'all' ? q.category_id : undefined,
    fundingSourceId: q.funding_source_id && q.funding_source_id !== 'all' ? q.funding_source_id : undefined,
    coaAccountId: q.coa_account_id && q.coa_account_id !== 'all' ? q.coa_account_id : undefined,
  };
}

function dayBefore(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function loadRefs() {
  const [cats, units, funds, fins, inst] = await Promise.all([
    query('SELECT id, code, name, parent_id, category_type FROM transaction_categories ORDER BY code'),
    query('SELECT id, code, name FROM organizational_units ORDER BY code'),
    query('SELECT id, code, name FROM funding_sources ORDER BY code'),
    query('SELECT id, code, name FROM financial_accounts ORDER BY code'),
    query("SELECT value FROM system_settings WHERE key = 'institution'"),
  ]);
  const categoryMap: Record<string, any> = {};
  cats.rows.forEach((c: any) => (categoryMap[c.id] = c));
  const childrenMap: Record<string, string[]> = {};
  for (const c of cats.rows) {
    if (c.parent_id) {
      if (!childrenMap[c.parent_id]) childrenMap[c.parent_id] = [];
      childrenMap[c.parent_id].push(c.id);
    }
  }
  const descendantsOf = (id: string): string[] => {
    const out: string[] = [id];
    const stack = [...(childrenMap[id] || [])];
    while (stack.length) {
      const next = stack.pop()!;
      out.push(next);
      stack.push(...(childrenMap[next] || []));
    }
    return out;
  };
  return {
    categories: cats.rows,
    categoryMap,
    descendantsOf,
    units: units.rows,
    funds: funds.rows,
    fins: fins.rows,
    institutionName: inst.rows[0]?.value?.name || 'Pesantren Modern Raudhatussalam Mahato',
  };
}

const TX_SELECT = `
  SELECT t.*, u.name AS unit_name,
         c.name AS category_name, p.name AS parent_category_name,
         fs.name AS funding_source_name,
         fa.name AS financial_account_name, df.name AS destination_account_name
  FROM transactions t
  LEFT JOIN organizational_units u ON u.id = t.unit_id
  LEFT JOIN transaction_categories c ON c.id = t.category_id
  LEFT JOIN transaction_categories p ON p.id = c.parent_id
  LEFT JOIN funding_sources fs ON fs.id = t.funding_source_id
  LEFT JOIN financial_accounts fa ON fa.id = t.financial_account_id
  LEFT JOIN financial_accounts df ON df.id = t.destination_financial_account_id
`;

async function fetchPostedTx(
  f: Filters,
  types: string[],
  refs: Awaited<ReturnType<typeof loadRefs>>,
  opts?: { ignoreCategory?: boolean; ignoreFunding?: boolean }
) {
  const params: any[] = [f.from, f.to, types];
  const conds: string[] = [
    `t.status = 'posted'`,
    `t.transaction_date BETWEEN $1::date AND $2::date`,
    `t.transaction_type = ANY($3::text[])`,
  ];
  const push = (sqlWithIdx: (idx: number) => string, value: any) => {
    params.push(value);
    conds.push(sqlWithIdx(params.length));
  };
  if (f.unitId) push((i) => `t.unit_id = $${i}`, f.unitId);
  if (f.finAccountId) push((i) => `t.financial_account_id = $${i}`, f.finAccountId);
  if (f.categoryId && !opts?.ignoreCategory) {
    push((i) => `t.category_id = ANY($${i}::uuid[])`, refs.descendantsOf(f.categoryId!));
  }
  if (f.fundingSourceId && !opts?.ignoreFunding) push((i) => `t.funding_source_id = $${i}`, f.fundingSourceId);
  const res = await query(`${TX_SELECT} WHERE ${conds.join(' AND ')} ORDER BY t.transaction_date ASC, t.created_at ASC`, params);
  return res.rows.map((t: any) => ({
    id: t.id,
    transactionNumber: t.transaction_number,
    transactionType: t.transaction_type,
    transactionDate: String(t.transaction_date).slice(0, 10),
    unitId: t.unit_id,
    unitName: t.unit_name || '-',
    categoryId: t.category_id,
    categoryName: t.category_name || '-',
    parentCategoryName: t.parent_category_name || t.category_name || '-',
    fundingSourceId: t.funding_source_id,
    fundingSourceName: t.funding_source_name || '-',
    financialAccountId: t.financial_account_id,
    financialAccountName: t.financial_account_name || '-',
    destinationAccountName: t.destination_account_name || '-',
    amount: Number(t.amount),
    partyName: t.party_name || '-',
    referenceNumber: t.reference_number || '-',
    description: t.description || '',
    receiptNumber: t.receipt_number || '-',
    createdByName: null as string | null,
  }));
}

function filterAccounts(
  accounts: any[],
  f: Filters,
  opts?: { bankOnly?: boolean }
) {
  return accounts.filter((a: any) => {
    if (opts?.bankOnly) {
      if (f.finAccountId) return a.id === f.finAccountId;
      if (a.accountType !== 'bank') return false;
    }
    if (f.finAccountId && a.id !== f.finAccountId) return false;
    if (f.unitId && a.unitId !== f.unitId) return false;
    return a.status === 'Aktif';
  });
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// ==========================================
// REPORT DISPATCHER
// ==========================================
reportsRouter.get('/reports/:type', async (req: Request, res: Response) => {
  const rawType = req.params.type;
  const type = ALIASES[rawType] || rawType;
  if (!TITLES[type]) {
    return res.status(404).json({
      error: `Jenis laporan tidak dikenal: ${rawType}`,
      available: Object.keys(TITLES),
    });
  }
  try {
    const f = parseFilters(req.query as Record<string, string>);
    const refs = await loadRefs();
    const base = {
      type,
      title: TITLES[type],
      period: { from: f.from, to: f.to },
      filters: {
        unitId: f.unitId || null,
        accountId: f.finAccountId || null,
        categoryId: f.categoryId || null,
        fundingSourceId: f.fundingSourceId || null,
        coaAccountId: f.coaAccountId || null,
      },
      meta: {
        generatedAt: new Date().toISOString(),
        preparedBy: req.actor?.name || 'Sistem',
        institutionName: refs.institutionName,
      },
    };

    let columns: { key: string; label: string; align?: string; format?: string }[] = [];
    let rows: any[] = [];
    let summary: Record<string, any> = {};
    let totals: Record<string, number> | undefined;

    // ---------- 1. BUKU KAS UMUM ----------
    if (type === 'buku_kas_umum') {
      const tx = await fetchPostedTx(f, ['income', 'expense'], refs);
      const accs = filterAccounts(await getFinancialAccountsWithBalance(dayBefore(f.from)), f);
      const opening = accs.reduce((s: number, a: any) => s + a.balance, 0);
      let running = opening;
      rows = tx.map((t) => {
        const masuk = t.transactionType === 'income' ? t.amount : 0;
        const keluar = t.transactionType === 'expense' ? t.amount : 0;
        running = round2(running + masuk - keluar);
        return {
          tanggal: t.transactionDate,
          nomor: t.transactionNumber,
          uraian: t.description || t.partyName || '-',
          kategori: t.parentCategoryName !== '-' ? `${t.parentCategoryName} / ${t.categoryName}` : t.categoryName,
          unit: t.unitName,
          sumberDana: t.fundingSourceName,
          rekening: t.financialAccountName,
          pemasukan: masuk,
          pengeluaran: keluar,
          saldo: running,
        };
      });
      columns = [
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nomor', label: 'Nomor' },
        { key: 'uraian', label: 'Uraian' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'unit', label: 'Unit' },
        { key: 'sumberDana', label: 'Sumber Dana' },
        { key: 'rekening', label: 'Rekening' },
        { key: 'pemasukan', label: 'Pemasukan', align: 'right', format: 'number' },
        { key: 'pengeluaran', label: 'Pengeluaran', align: 'right', format: 'number' },
        { key: 'saldo', label: 'Saldo', align: 'right', format: 'number' },
      ];
      const totalMasuk = tx.filter((t) => t.transactionType === 'income').reduce((s, t) => s + t.amount, 0);
      const totalKeluar = tx.filter((t) => t.transactionType === 'expense').reduce((s, t) => s + t.amount, 0);
      summary = { saldoAwal: round2(opening), totalPemasukan: round2(totalMasuk), totalPengeluaran: round2(totalKeluar), saldoAkhir: round2(opening + totalMasuk - totalKeluar) };
      totals = { pemasukan: totalMasuk, pengeluaran: totalKeluar, saldo: summary.saldoAkhir };
    }

    // ---------- 2. BUKU KAS MASUK ----------
    else if (type === 'buku_kas_masuk') {
      const tx = await fetchPostedTx(f, ['income'], refs);
      rows = tx.map((t) => ({
        tanggal: t.transactionDate, nomor: t.transactionNumber, kategori: t.parentCategoryName,
        subkategori: t.categoryName, unit: t.unitName, sumberDana: t.fundingSourceName,
        rekening: t.financialAccountName, pihak: t.partyName, referensi: t.referenceNumber,
        deskripsi: t.description, nominal: t.amount,
      }));
      columns = [
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nomor', label: 'Nomor' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'subkategori', label: 'Subkategori' },
        { key: 'unit', label: 'Unit' },
        { key: 'sumberDana', label: 'Sumber Dana' },
        { key: 'rekening', label: 'Rekening Tujuan' },
        { key: 'pihak', label: 'Pihak Penyetor' },
        { key: 'referensi', label: 'Referensi' },
        { key: 'nominal', label: 'Nominal', align: 'right', format: 'number' },
      ];
      const total = tx.reduce((s, t) => s + t.amount, 0);
      summary = { totalPemasukan: round2(total), jumlahTransaksi: tx.length };
      totals = { nominal: total };
    }

    // ---------- 3. BUKU KAS KELUAR ----------
    else if (type === 'buku_kas_keluar') {
      const tx = await fetchPostedTx(f, ['expense'], refs);
      rows = tx.map((t) => ({
        tanggal: t.transactionDate, nomor: t.transactionNumber, kategori: t.parentCategoryName,
        subkategori: t.categoryName, unit: t.unitName, sumberDana: t.fundingSourceName,
        rekening: t.financialAccountName, penerima: t.partyName, kuitansi: t.receiptNumber,
        referensi: t.referenceNumber, deskripsi: t.description, nominal: t.amount,
      }));
      columns = [
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nomor', label: 'Nomor' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'subkategori', label: 'Subkategori' },
        { key: 'unit', label: 'Unit' },
        { key: 'sumberDana', label: 'Sumber Dana' },
        { key: 'rekening', label: 'Rekening Asal' },
        { key: 'penerima', label: 'Penerima' },
        { key: 'kuitansi', label: 'Kuitansi' },
        { key: 'nominal', label: 'Nominal', align: 'right', format: 'number' },
      ];
      const total = tx.reduce((s, t) => s + t.amount, 0);
      summary = { totalPengeluaran: round2(total), jumlahTransaksi: tx.length };
      totals = { nominal: total };
    }

    // ---------- 4. BUKU BANK ----------
    else if (type === 'buku_bank') {
      const accountsAsOf = await getFinancialAccountsWithBalance(dayBefore(f.from));
      const selected = filterAccounts(accountsAsOf, f, { bankOnly: true });
      const accountIds = selected.map((a: any) => a.id);
      const opening = selected.reduce((s: number, a: any) => s + a.balance, 0);
      const params: any[] = [f.from, f.to, accountIds.length ? accountIds : ['00000000-0000-0000-0000-000000000000']];
      const conds: string[] = [
        `j.status IN ('posted','reversed')`,
        `j.journal_date BETWEEN $1::date AND $2::date`,
        `je.financial_account_id = ANY($3::uuid[])`,
      ];
      if (f.unitId) {
        params.push(f.unitId);
        conds.push(`COALESCE(je.unit_id, t.unit_id) = $${params.length}`);
      }
      const entries = await query(
        `SELECT j.journal_number, j.journal_date, j.journal_type, j.description, t.transaction_number,
                t.transaction_type, fa.name AS account_name, fa.bank_name, je.debit, je.credit, je.memo
         FROM journal_entries je
         JOIN journals j ON j.id = je.journal_id
         JOIN financial_accounts fa ON fa.id = je.financial_account_id
         LEFT JOIN transactions t ON t.id = j.transaction_id
         WHERE ${conds.join(' AND ')}
         ORDER BY j.journal_date ASC, j.created_at ASC, je.line_no ASC`,
        params
      );
      let running = opening;
      rows = entries.rows.map((e: any) => {
        const debit = Number(e.debit);
        const credit = Number(e.credit);
        running = round2(running + debit - credit);
        return {
          tanggal: String(e.journal_date).slice(0, 10),
          jurnal: e.journal_number,
          nomorTransaksi: e.transaction_number || '-',
          uraian: e.description || e.memo || '-',
          rekening: e.account_name,
          bank: e.bank_name || '-',
          debit,
          kredit: credit,
          saldo: running,
        };
      });
      columns = [
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'jurnal', label: 'No. Jurnal' },
        { key: 'nomorTransaksi', label: 'No. Transaksi' },
        { key: 'uraian', label: 'Uraian' },
        { key: 'rekening', label: 'Rekening' },
        { key: 'bank', label: 'Bank' },
        { key: 'debit', label: 'Debit (Masuk)', align: 'right', format: 'number' },
        { key: 'kredit', label: 'Kredit (Keluar)', align: 'right', format: 'number' },
        { key: 'saldo', label: 'Saldo', align: 'right', format: 'number' },
      ];
      const totalDebit = entries.rows.reduce((s: number, e: any) => s + Number(e.debit), 0);
      const totalCredit = entries.rows.reduce((s: number, e: any) => s + Number(e.credit), 0);
      summary = { saldoAwal: round2(opening), totalDebit: round2(totalDebit), totalKredit: round2(totalCredit), saldoAkhir: round2(opening + totalDebit - totalCredit) };
      totals = { debit: totalDebit, kredit: totalCredit, saldo: summary.saldoAkhir };
    }

    // ---------- 5. JURNAL UMUM ----------
    else if (type === 'jurnal_umum') {
      const params: any[] = [f.from, f.to];
      const conds: string[] = [
        `j.journal_date BETWEEN $1::date AND $2::date`,
        `j.status IN ('posted','reversed')`,
      ];
      const push = (sql: string, value: any) => {
        params.push(value);
        conds.push(sql.replace('?', `$${params.length}`));
      };
      if (f.unitId) push(`COALESCE(je.unit_id, t.unit_id) = ?`, f.unitId);
      if (f.finAccountId) push(`je.financial_account_id = ?`, f.finAccountId);
      if (f.coaAccountId) push(`je.account_id = ?`, f.coaAccountId);
      if (f.categoryId) push(`t.category_id = ANY(?::uuid[])`, refs.descendantsOf(f.categoryId));
      if (f.fundingSourceId) push(`t.funding_source_id = ?`, f.fundingSourceId);
      const result = await query(
        `SELECT j.id AS journal_id, j.journal_number, j.journal_date, j.journal_type, j.description AS journal_description,
                t.transaction_number, t.transaction_type, a.code AS account_code, a.name AS account_name,
                je.debit, je.credit, je.memo, u.name AS unit_name, fa.name AS financial_account_name
         FROM journals j
         JOIN journal_entries je ON je.journal_id = j.id
         JOIN accounts a ON a.id = je.account_id
         LEFT JOIN transactions t ON t.id = j.transaction_id
         LEFT JOIN organizational_units u ON u.id = COALESCE(je.unit_id, t.unit_id)
         LEFT JOIN financial_accounts fa ON fa.id = je.financial_account_id
         WHERE ${conds.join(' AND ')}
         ORDER BY j.journal_date ASC, j.created_at ASC, j.journal_number ASC, je.line_no ASC`,
        params
      );
      rows = result.rows.map((e: any) => ({
        tanggal: String(e.journal_date).slice(0, 10),
        nomorJurnal: e.journal_number,
        tipe: e.journal_type,
        uraian: e.journal_description || e.memo || '-',
        nomorTransaksi: e.transaction_number || '-',
        kodeAkun: e.account_code,
        namaAkun: e.account_name,
        unit: e.unit_name || '-',
        rekening: e.financial_account_name || '-',
        debit: Number(e.debit),
        kredit: Number(e.credit),
      }));
      columns = [
        { key: 'tanggal', label: 'Tanggal', format: 'date' },
        { key: 'nomorJurnal', label: 'No. Jurnal' },
        { key: 'tipe', label: 'Tipe' },
        { key: 'uraian', label: 'Uraian' },
        { key: 'nomorTransaksi', label: 'No. Transaksi' },
        { key: 'kodeAkun', label: 'Kode Akun' },
        { key: 'namaAkun', label: 'Nama Akun' },
        { key: 'rekening', label: 'Rekening' },
        { key: 'debit', label: 'Debit', align: 'right', format: 'number' },
        { key: 'kredit', label: 'Kredit', align: 'right', format: 'number' },
      ];
      const totalDebit = result.rows.reduce((s: number, e: any) => s + Number(e.debit), 0);
      const totalCredit = result.rows.reduce((s: number, e: any) => s + Number(e.credit), 0);
      summary = { totalDebit: round2(totalDebit), totalKredit: round2(totalCredit), seimbang: Math.abs(totalDebit - totalCredit) < 0.01 };
      totals = { debit: totalDebit, kredit: totalCredit };
    }

    // ---------- 6. BUKU BESAR ----------
    else if (type === 'buku_besar') {
      const balances = await computeAccountBalances({ from: f.from, to: f.to, unitId: f.unitId });
      const filtered = balances.filter((a: any) => {
        if (f.coaAccountId && a.id !== f.coaAccountId) return false;
        return Math.abs(a.opening) > 0.005 || a.debit > 0.005 || a.credit > 0.005 || Math.abs(a.closing) > 0.005;
      });
      rows = filtered.map((a: any) => ({
        kode: a.code, akun: a.name, saldoAwal: round2(a.opening), mutasiDebit: round2(a.debit),
        mutasiKredit: round2(a.credit), saldoAkhir: round2(a.closing),
      }));
      columns = [
        { key: 'kode', label: 'Kode Akun' },
        { key: 'akun', label: 'Nama Akun' },
        { key: 'saldoAwal', label: 'Saldo Awal', align: 'right', format: 'number' },
        { key: 'mutasiDebit', label: 'Mutasi Debit', align: 'right', format: 'number' },
        { key: 'mutasiKredit', label: 'Mutasi Kredit', align: 'right', format: 'number' },
        { key: 'saldoAkhir', label: 'Saldo Akhir', align: 'right', format: 'number' },
      ];
      summary = {
        jumlahAkun: filtered.length,
        totalDebit: round2(filtered.reduce((s: number, a: any) => s + a.debit, 0)),
        totalKredit: round2(filtered.reduce((s: number, a: any) => s + a.credit, 0)),
      };
      totals = {
        saldoAwal: round2(filtered.reduce((s: number, a: any) => s + a.opening, 0)),
        mutasiDebit: summary.totalDebit,
        mutasiKredit: summary.totalKredit,
        saldoAkhir: round2(filtered.reduce((s: number, a: any) => s + a.closing, 0)),
      };
    }

    // ---------- 7. NERACA SALDO ----------
    else if (type === 'neraca_saldo') {
      const balances = await computeAccountBalances({ from: f.from, to: f.to, unitId: f.unitId });
      const filtered = balances.filter((a: any) => {
        if (f.coaAccountId && a.id !== f.coaAccountId) return false;
        return Math.abs(a.opening) > 0.005 || a.debit > 0.005 || a.credit > 0.005 || Math.abs(a.closing) > 0.005;
      });
      rows = filtered.map((a: any) => ({
        kode: a.code, akun: a.name,
        awalDebit: round2(a.openingDebit), awalKredit: round2(a.openingCredit),
        mutasiDebit: round2(a.debit), mutasiKredit: round2(a.credit),
        akhirDebit: round2(a.closingDebit), akhirKredit: round2(a.closingCredit),
      }));
      columns = [
        { key: 'kode', label: 'Kode Akun' },
        { key: 'akun', label: 'Nama Akun' },
        { key: 'awalDebit', label: 'Saldo Awal Debit', align: 'right', format: 'number' },
        { key: 'awalKredit', label: 'Saldo Awal Kredit', align: 'right', format: 'number' },
        { key: 'mutasiDebit', label: 'Mutasi Debit', align: 'right', format: 'number' },
        { key: 'mutasiKredit', label: 'Mutasi Kredit', align: 'right', format: 'number' },
        { key: 'akhirDebit', label: 'Saldo Akhir Debit', align: 'right', format: 'number' },
        { key: 'akhirKredit', label: 'Saldo Akhir Kredit', align: 'right', format: 'number' },
      ];
      const sum = (k: string) => round2(filtered.reduce((s: number, a: any) => s + Number(a[k]), 0));
      summary = {
        totalAwalDebit: sum('openingDebit'), totalAwalKredit: sum('openingCredit'),
        totalMutasiDebit: sum('debit'), totalMutasiKredit: sum('credit'),
        totalAkhirDebit: sum('closingDebit'), totalAkhirKredit: sum('closingCredit'),
      };
      summary.seimbang = Math.abs(summary.totalAkhirDebit - summary.totalAkhirKredit) < 0.01;
      totals = {
        awalDebit: summary.totalAwalDebit, awalKredit: summary.totalAwalKredit,
        mutasiDebit: summary.totalMutasiDebit, mutasiKredit: summary.totalMutasiKredit,
        akhirDebit: summary.totalAkhirDebit, akhirKredit: summary.totalAkhirKredit,
      };
    }

    // ---------- 8. LAPORAN POSISI KEUANGAN ----------
    else if (type === 'posisi_keuangan') {
      const balances = await computeAccountBalances({ from: '1999-01-01', to: f.to, unitId: f.unitId });
      const assetRows = balances.filter((a: any) => a.accountType === 'asset' && Math.abs(a.closing) > 0.005);
      const liabRows = balances.filter((a: any) => a.accountType === 'liability' && Math.abs(a.closing) > 0.005);
      const netRows = balances.filter((a: any) => a.accountType === 'net_asset' && Math.abs(a.closing) > 0.005);
      const revenueTotal = balances.filter((a: any) => a.accountType === 'revenue').reduce((s: number, a: any) => s + a.closing, 0);
      const expenseTotal = balances.filter((a: any) => a.accountType === 'expense').reduce((s: number, a: any) => s + a.closing, 0);
      const currentSurplus = revenueTotal - expenseTotal;

      const out: any[] = [];
      out.push({ _section: 'ASET' });
      let totalAssets = 0;
      assetRows.forEach((a: any) => {
        const amount = a.normalBalance === 'debit' ? a.closing : -a.closing;
        totalAssets += amount;
        out.push({ kode: a.code, uraian: a.name, jumlah: round2(amount) });
      });
      out.push({ kode: '', uraian: 'TOTAL ASET', jumlah: round2(totalAssets), _bold: true });

      out.push({ _section: 'KEWAJIBAN' });
      let totalLiab = 0;
      liabRows.forEach((a: any) => {
        totalLiab += a.closing;
        out.push({ kode: a.code, uraian: a.name, jumlah: round2(a.closing) });
      });
      out.push({ kode: '', uraian: 'TOTAL KEWAJIBAN', jumlah: round2(totalLiab), _bold: true });

      out.push({ _section: 'ASET NETO' });
      let totalNet = 0;
      netRows.forEach((a: any) => {
        totalNet += a.closing;
        out.push({ kode: a.code, uraian: a.name, jumlah: round2(a.closing) });
      });
      totalNet += currentSurplus;
      out.push({ kode: '', uraian: 'Surplus (Defisit) Periode Berjalan (Belum Ditutup)', jumlah: round2(currentSurplus), _bold: false });
      out.push({ kode: '', uraian: 'TOTAL ASET NETO', jumlah: round2(totalNet), _bold: true });
      out.push({ kode: '', uraian: 'TOTAL KEWAJIBAN DAN ASET NETO', jumlah: round2(totalLiab + totalNet), _bold: true });

      rows = out;
      columns = [
        { key: 'kode', label: 'Kode' },
        { key: 'uraian', label: 'Uraian' },
        { key: 'jumlah', label: 'Jumlah', align: 'right', format: 'number' },
      ];
      summary = {
        totalAset: round2(totalAssets),
        totalKewajiban: round2(totalLiab),
        totalAsetNeto: round2(totalNet),
        totalKewajibanDanAsetNeto: round2(totalLiab + totalNet),
        seimbang: Math.abs(totalAssets - (totalLiab + totalNet)) < 0.01,
      };
    }

    // ---------- 9. LAPORAN AKTIVITAS ----------
    else if (type === 'aktivitas') {
      const balances = await computeAccountBalances({ from: f.from, to: f.to, unitId: f.unitId });
      const revenues = balances.filter((a: any) => a.accountType === 'revenue' && Math.abs(a.closing - a.opening) > 0.005);
      const expenses = balances.filter((a: any) => a.accountType === 'expense' && Math.abs(a.closing - a.opening) > 0.005);
      const out: any[] = [];
      out.push({ _section: 'PENDAPATAN' });
      let totalRev = 0;
      revenues.forEach((a: any) => {
        const amount = a.closing - a.opening;
        totalRev += amount;
        out.push({ kode: a.code, uraian: a.name, jumlah: round2(amount) });
      });
      out.push({ kode: '', uraian: 'TOTAL PENDAPATAN', jumlah: round2(totalRev), _bold: true });
      out.push({ _section: 'BEBAN' });
      let totalExp = 0;
      expenses.forEach((a: any) => {
        const amount = a.closing - a.opening;
        totalExp += amount;
        out.push({ kode: a.code, uraian: a.name, jumlah: round2(amount) });
      });
      out.push({ kode: '', uraian: 'TOTAL BEBAN', jumlah: round2(totalExp), _bold: true });
      const surplus = totalRev - totalExp;
      out.push({ _section: 'HASIL' });
      out.push({ kode: '', uraian: surplus >= 0 ? 'SURPLUS PERIODE BERJALAN' : 'DEFISIT PERIODE BERJALAN', jumlah: round2(surplus), _bold: true });

      rows = out;
      columns = [
        { key: 'kode', label: 'Kode' },
        { key: 'uraian', label: 'Uraian' },
        { key: 'jumlah', label: 'Jumlah', align: 'right', format: 'number' },
      ];
      summary = { totalPendapatan: round2(totalRev), totalBeban: round2(totalExp), surplusDefisit: round2(surplus) };
    }

    // ---------- 10. LAPORAN ARUS KAS ----------
    else if (type === 'arus_kas') {
      const tx = await fetchPostedTx(f, ['income', 'expense'], refs);
      const accs = filterAccounts(await getFinancialAccountsWithBalance(dayBefore(f.from)), f);
      const opening = accs.reduce((s: number, a: any) => s + a.balance, 0);

      const groupByParent = (items: any[]) => {
        const map: Record<string, number> = {};
        for (const t of items) {
          const key = t.parentCategoryName && t.parentCategoryName !== '-' ? t.parentCategoryName : t.categoryName;
          map[key] = (map[key] || 0) + t.amount;
        }
        return Object.entries(map).sort((a, b) => b[1] - a[1]);
      };
      const operatingIncome = tx.filter((t) => t.transactionType === 'income');
      const operatingExpense = tx.filter((t) => t.transactionType === 'expense' && t.parentCategoryName !== 'Aset');
      const investingExpense = tx.filter((t) => t.transactionType === 'expense' && t.parentCategoryName === 'Aset');

      const out: any[] = [];
      out.push({ _section: 'ARUS KAS DARI AKTIVITAS OPERASI' });
      let totalOperating = 0;
      groupByParent(operatingIncome).forEach(([label, amount]) => {
        totalOperating += amount;
        out.push({ uraian: `Penerimaan - ${label}`, jumlah: round2(amount) });
      });
      groupByParent(operatingExpense).forEach(([label, amount]) => {
        totalOperating -= amount;
        out.push({ uraian: `Pengeluaran - ${label}`, jumlah: round2(-amount) });
      });
      out.push({ uraian: 'Arus Kas Bersih dari Aktivitas Operasi', jumlah: round2(totalOperating), _bold: true });

      out.push({ _section: 'ARUS KAS DARI AKTIVITAS INVESTASI' });
      let totalInvesting = 0;
      groupByParent(investingExpense).forEach(([label, amount]) => {
        totalInvesting -= amount;
        out.push({ uraian: `Perolehan Aset - ${label}`, jumlah: round2(-amount) });
      });
      out.push({ uraian: 'Arus Kas Bersih dari Aktivitas Investasi', jumlah: round2(totalInvesting), _bold: true });

      out.push({ _section: 'ARUS KAS DARI AKTIVITAS PENDANAAN' });
      out.push({ uraian: 'Arus Kas Bersih dari Aktivitas Pendanaan', jumlah: 0, _bold: true });

      const netChange = totalOperating + totalInvesting;
      out.push({ _section: 'RINGKASAN KAS' });
      out.push({ uraian: 'Kenaikan (Penurunan) Kas Bersih', jumlah: round2(netChange), _bold: true });
      out.push({ uraian: 'Saldo Kas dan Bank Awal Periode', jumlah: round2(opening) });
      out.push({ uraian: 'Saldo Kas dan Bank Akhir Periode', jumlah: round2(opening + netChange), _bold: true });

      rows = out;
      columns = [
        { key: 'uraian', label: 'Uraian' },
        { key: 'jumlah', label: 'Jumlah', align: 'right', format: 'number' },
      ];
      summary = {
        arusKasOperasi: round2(totalOperating), arusKasInvestasi: round2(totalInvesting),
        arusKasPendanaan: 0, perubahanKasBersih: round2(netChange),
        saldoAwal: round2(opening), saldoAkhir: round2(opening + netChange),
      };
    }

    // ---------- 11. ANGGARAN DAN REALISASI ----------
    else if (type === 'anggaran_realisasi') {
      const budgets = await getBudgetsWithRealization(f.unitId);
      const out: any[] = [];
      let totalBudget = 0;
      let totalReal = 0;
      for (const b of budgets) {
        const details = b.details.length > 0 ? b.details : [{
          categoryId: null as string | null, categoryName: '-', programName: b.name, amount: b.totalAmount,
          realization: b.realization, remaining: b.remaining, percentage: b.percentage,
        }];
        for (const d of details) {
          if (f.categoryId) {
            // filtered by category descendants at report level
            const allowed = refs.descendantsOf(f.categoryId);
            if (d.categoryId && !allowed.includes(d.categoryId)) continue;
          }
          totalBudget += d.amount;
          totalReal += d.realization;
          out.push({
            nomorAnggaran: b.budgetNumber, namaAnggaran: b.name, unit: b.unitName || '-',
            kategori: d.categoryName || '-', program: d.programName || '-',
            anggaran: round2(d.amount), realisasi: round2(d.realization),
            sisa: round2(d.remaining), persentase: round2(d.percentage),
          });
        }
      }
      rows = out;
      columns = [
        { key: 'nomorAnggaran', label: 'No. Anggaran' },
        { key: 'namaAnggaran', label: 'Nama Anggaran' },
        { key: 'unit', label: 'Unit' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'program', label: 'Program' },
        { key: 'anggaran', label: 'Anggaran', align: 'right', format: 'number' },
        { key: 'realisasi', label: 'Realisasi', align: 'right', format: 'number' },
        { key: 'sisa', label: 'Sisa', align: 'right', format: 'number' },
        { key: 'persentase', label: 'Penyerapan (%)', align: 'right', format: 'percent' },
      ];
      summary = {
        totalAnggaran: round2(totalBudget), totalRealisasi: round2(totalReal),
        totalSisa: round2(totalBudget - totalReal),
        persentase: totalBudget > 0 ? round2((totalReal / totalBudget) * 100) : 0,
      };
      totals = { anggaran: totalBudget, realisasi: totalReal, sisa: round2(totalBudget - totalReal) };
    }

    // ---------- 12. LAPORAN PER UNIT ----------
    else if (type === 'per_unit') {
      const tx = await fetchPostedTx(f, ['income', 'expense'], refs, { ignoreCategory: false });
      const accounts = await getFinancialAccountsWithBalance(f.to);
      const units = refs.units.filter((u: any) => !f.unitId || u.id === f.unitId);
      rows = units.map((u: any) => {
        const ut = tx.filter((t) => t.unitId === u.id);
        const income = ut.filter((t) => t.transactionType === 'income').reduce((s, t) => s + t.amount, 0);
        const expense = ut.filter((t) => t.transactionType === 'expense').reduce((s, t) => s + t.amount, 0);
        const balance = accounts.filter((a: any) => a.unitId === u.id && a.status === 'Aktif').reduce((s: number, a: any) => s + a.balance, 0);
        return {
          unit: u.name, kode: u.code, pemasukan: round2(income), pengeluaran: round2(expense),
          surplus: round2(income - expense), jumlahTransaksi: ut.length, saldoRekening: round2(balance),
        };
      });
      columns = [
        { key: 'kode', label: 'Kode Unit' },
        { key: 'unit', label: 'Unit Organisasi' },
        { key: 'pemasukan', label: 'Pemasukan', align: 'right', format: 'number' },
        { key: 'pengeluaran', label: 'Pengeluaran', align: 'right', format: 'number' },
        { key: 'surplus', label: 'Surplus / Defisit', align: 'right', format: 'number' },
        { key: 'jumlahTransaksi', label: 'Jumlah Transaksi', align: 'right' },
        { key: 'saldoRekening', label: 'Saldo Rekening', align: 'right', format: 'number' },
      ];
      const sumBy = (k: string) => round2(rows.reduce((s, r) => s + Number(r[k]), 0));
      summary = { totalPemasukan: sumBy('pemasukan'), totalPengeluaran: sumBy('pengeluaran'), totalSurplus: sumBy('surplus'), totalSaldoRekening: sumBy('saldoRekening') };
      totals = { pemasukan: summary.totalPemasukan, pengeluaran: summary.totalPengeluaran, surplus: summary.totalSurplus, saldoRekening: summary.totalSaldoRekening };
    }

    // ---------- 13. LAPORAN PER KATEGORI ----------
    else if (type === 'per_kategori') {
      const tx = await fetchPostedTx(f, ['income', 'expense'], refs);
      const map: Record<string, any> = {};
      for (const t of tx) {
        const key = `${t.transactionType}|${t.parentCategoryName}|${t.categoryName}`;
        if (!map[key]) {
          map[key] = {
            jenis: t.transactionType === 'income' ? 'Pemasukan' : 'Pengeluaran',
            kategori: t.parentCategoryName || '-', subkategori: t.categoryName || '-',
            jumlahTransaksi: 0, total: 0,
          };
        }
        map[key].jumlahTransaksi += 1;
        map[key].total += t.amount;
      }
      rows = Object.values(map).sort((a: any, b: any) => {
        if (a.jenis !== b.jenis) return a.jenis === 'Pemasukan' ? -1 : 1;
        return b.total - a.total;
      });
      const grandTotal = rows.reduce((s: number, r: any) => s + r.total, 0);
      rows.forEach((r: any) => {
        r.persentase = grandTotal > 0 ? round2((r.total / grandTotal) * 100) : 0;
        r.total = round2(r.total);
      });
      columns = [
        { key: 'jenis', label: 'Jenis' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'subkategori', label: 'Subkategori' },
        { key: 'jumlahTransaksi', label: 'Jumlah Transaksi', align: 'right' },
        { key: 'total', label: 'Total', align: 'right', format: 'number' },
        { key: 'persentase', label: 'Persentase (%)', align: 'right', format: 'percent' },
      ];
      summary = {
        totalPemasukan: round2(rows.filter((r: any) => r.jenis === 'Pemasukan').reduce((s: number, r: any) => s + r.total, 0)),
        totalPengeluaran: round2(rows.filter((r: any) => r.jenis === 'Pengeluaran').reduce((s: number, r: any) => s + r.total, 0)),
        grandTotal: round2(grandTotal),
      };
      totals = { total: grandTotal };
    }

    // ---------- 14. LAPORAN PER SUMBER DANA ----------
    else if (type === 'per_sumber_dana') {
      const tx = await fetchPostedTx(f, ['income', 'expense'], refs);
      const map: Record<string, any> = {};
      for (const t of tx) {
        const key = t.fundingSourceName || '-';
        if (!map[key]) map[key] = { sumberDana: key, pemasukan: 0, pengeluaran: 0, jumlahTransaksi: 0 };
        if (t.transactionType === 'income') map[key].pemasukan += t.amount;
        else map[key].pengeluaran += t.amount;
        map[key].jumlahTransaksi += 1;
      }
      rows = Object.values(map).map((r: any) => ({
        ...r, pemasukan: round2(r.pemasukan), pengeluaran: round2(r.pengeluaran),
        surplus: round2(r.pemasukan - r.pengeluaran),
      }));
      columns = [
        { key: 'sumberDana', label: 'Sumber Dana' },
        { key: 'pemasukan', label: 'Pemasukan', align: 'right', format: 'number' },
        { key: 'pengeluaran', label: 'Pengeluaran', align: 'right', format: 'number' },
        { key: 'surplus', label: 'Surplus / Defisit', align: 'right', format: 'number' },
        { key: 'jumlahTransaksi', label: 'Jumlah Transaksi', align: 'right' },
      ];
      const sumBy = (k: string) => round2(rows.reduce((s: number, r: any) => s + r[k], 0));
      summary = { totalPemasukan: sumBy('pemasukan'), totalPengeluaran: sumBy('pengeluaran'), totalSurplus: sumBy('surplus') };
      totals = { pemasukan: summary.totalPemasukan, pengeluaran: summary.totalPengeluaran, surplus: summary.totalSurplus };
    }

    // ---------- 15. LAPORAN PIUTANG ----------
    else if (type === 'piutang') {
      const balances = await computeAccountBalances({ from: '1999-01-01', to: f.to, unitId: f.unitId });
      const rowsAcc = balances.filter((a: any) => a.accountType === 'asset' && /^12/.test(a.code) && Math.abs(a.closing) > 0.005);
      rows = rowsAcc.map((a: any) => ({ kode: a.code, akun: a.name, saldo: round2(a.closing) }));
      columns = [
        { key: 'kode', label: 'Kode Akun' },
        { key: 'akun', label: 'Akun Piutang' },
        { key: 'saldo', label: 'Saldo Piutang', align: 'right', format: 'number' },
      ];
      const total = rowsAcc.reduce((s: number, a: any) => s + a.closing, 0);
      summary = { totalPiutang: round2(total), jumlahAkun: rowsAcc.length };
      totals = { saldo: total };
    }

    // ---------- 16. LAPORAN KEWAJIBAN ----------
    else if (type === 'kewajiban') {
      const balances = await computeAccountBalances({ from: '1999-01-01', to: f.to, unitId: f.unitId });
      const rowsAcc = balances.filter((a: any) => a.accountType === 'liability' && Math.abs(a.closing) > 0.005);
      rows = rowsAcc.map((a: any) => ({ kode: a.code, akun: a.name, saldo: round2(a.closing) }));
      columns = [
        { key: 'kode', label: 'Kode Akun' },
        { key: 'akun', label: 'Akun Kewajiban' },
        { key: 'saldo', label: 'Saldo Kewajiban', align: 'right', format: 'number' },
      ];
      const total = rowsAcc.reduce((s: number, a: any) => s + a.closing, 0);
      summary = { totalKewajiban: round2(total), jumlahAkun: rowsAcc.length };
      totals = { saldo: total };
    }

    // ---------- 17. LAPORAN ASET ----------
    else if (type === 'aset') {
      const assetRes = await query(
        `SELECT a.*, u.name AS unit_name, fs.name AS funding_source_name
         FROM assets a
         LEFT JOIN organizational_units u ON u.id = a.unit_id
         LEFT JOIN funding_sources fs ON fs.id = a.funding_source_id
         WHERE 1=1
           ${f.unitId ? 'AND a.unit_id = $1' : ''}
           ${f.fundingSourceId ? `AND a.funding_source_id = $${f.unitId ? 2 : 1}` : ''}
         ORDER BY a.acquisition_date ASC NULLS LAST`,
        [...(f.unitId ? [f.unitId] : []), ...(f.fundingSourceId ? [f.fundingSourceId] : [])]
      );
      rows = assetRes.rows.map((a: any) => {
        const cost = Number(a.acquisition_cost || 0);
        const accum = Number(a.accumulated_depreciation || 0);
        return {
          kode: a.asset_code, nama: a.name, kategori: a.category || '-', unit: a.unit_name || '-',
          tanggalPerolehan: a.acquisition_date ? String(a.acquisition_date).slice(0, 10) : '-',
          nilaiPerolehan: round2(cost), penyusutan: round2(accum), nilaiBuku: round2(cost - accum),
          lokasi: a.location || '-', kondisi: a.condition || '-', sumberDana: a.funding_source_name || '-',
          status: a.status || '-',
        };
      });
      columns = [
        { key: 'kode', label: 'Kode Aset' },
        { key: 'nama', label: 'Nama Aset' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'unit', label: 'Unit' },
        { key: 'tanggalPerolehan', label: 'Tanggal Perolehan', format: 'date' },
        { key: 'nilaiPerolehan', label: 'Nilai Perolehan', align: 'right', format: 'number' },
        { key: 'penyusutan', label: 'Akumulasi Penyusutan', align: 'right', format: 'number' },
        { key: 'nilaiBuku', label: 'Nilai Buku', align: 'right', format: 'number' },
        { key: 'lokasi', label: 'Lokasi' },
        { key: 'kondisi', label: 'Kondisi' },
        { key: 'status', label: 'Status' },
      ];
      const sumBy = (k: string) => round2(rows.reduce((s: number, r: any) => s + Number(r[k]), 0));
      summary = { jumlahAset: rows.length, totalNilaiPerolehan: sumBy('nilaiPerolehan'), totalPenyusutan: sumBy('penyusutan'), totalNilaiBuku: sumBy('nilaiBuku') };
      totals = { nilaiPerolehan: summary.totalNilaiPerolehan, penyusutan: summary.totalPenyusutan, nilaiBuku: summary.totalNilaiBuku };
    }

    res.json({ ...base, columns, rows, summary, totals });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default reportsRouter;
