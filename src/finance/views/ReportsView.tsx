import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText, RefreshCw, Download, Printer, FileSpreadsheet, Filter, BookOpen, Landmark,
  Scale, PiggyBank, Building2, Package, AlertCircle, CheckCircle2, CalendarDays, ChevronRight,
} from 'lucide-react';
import { financeApi } from '../api';
import { MasterData, FinanceUser, ReportResponse, ReportColumn } from '../types';
import {
  formatRupiah, formatNumber, formatPercent, formatDate, formatDateTime, todayISO, monthStartISO,
  downloadFile, csvEscape,
} from '../format';
import {
  Card, Button, Badge, Loader, EmptyState, SectionHeader, inputCls, selectCls,
} from '../ui';

interface ReportDef {
  key: string;
  label: string;
  group: string;
  desc: string;
}

const REPORTS: ReportDef[] = [
  { key: 'buku_kas_umum', label: 'Buku Kas Umum', group: 'Kas & Bank', desc: 'Mutasi kas masuk, keluar, dan saldo berjalan' },
  { key: 'buku_kas_masuk', label: 'Buku Kas Masuk', group: 'Kas & Bank', desc: 'Rincian penerimaan periode' },
  { key: 'buku_kas_keluar', label: 'Buku Kas Keluar', group: 'Kas & Bank', desc: 'Rincian pengeluaran periode' },
  { key: 'buku_bank', label: 'Buku Bank', group: 'Kas & Bank', desc: 'Mutasi rekening bank dengan saldo berjalan' },
  { key: 'jurnal_umum', label: 'Jurnal Umum', group: 'Akuntansi', desc: 'Seluruh jurnal debit dan kredit posted' },
  { key: 'buku_besar', label: 'Buku Besar', group: 'Akuntansi', desc: 'Saldo awal, mutasi, dan saldo akhir per akun' },
  { key: 'neraca_saldo', label: 'Neraca Saldo', group: 'Akuntansi', desc: 'Saldo awal, mutasi, dan saldo akhir debit-kredit' },
  { key: 'posisi_keuangan', label: 'Laporan Posisi Keuangan', group: 'Akuntansi', desc: 'Aset, kewajiban, dan aset neto' },
  { key: 'aktivitas', label: 'Laporan Aktivitas', group: 'Akuntansi', desc: 'Pendapatan, beban, dan surplus/defisit' },
  { key: 'arus_kas', label: 'Laporan Arus Kas', group: 'Akuntansi', desc: 'Arus kas operasi, investasi, dan pendanaan' },
  { key: 'anggaran_realisasi', label: 'Anggaran dan Realisasi', group: 'Manajemen', desc: 'Perbandingan anggaran dengan realisasi' },
  { key: 'per_unit', label: 'Laporan Per Unit', group: 'Manajemen', desc: 'Ringkasan keuangan per unit organisasi' },
  { key: 'per_kategori', label: 'Laporan Per Kategori', group: 'Manajemen', desc: 'Komposisi transaksi per kategori dan subkategori' },
  { key: 'per_sumber_dana', label: 'Laporan Per Sumber Dana', group: 'Manajemen', desc: 'Pemasukan dan pengeluaran per sumber dana' },
  { key: 'piutang', label: 'Laporan Piutang', group: 'Saldo & Aset', desc: 'Saldo akun piutang' },
  { key: 'kewajiban', label: 'Laporan Kewajiban', group: 'Saldo & Aset', desc: 'Saldo akun kewajiban' },
  { key: 'aset', label: 'Laporan Aset', group: 'Saldo & Aset', desc: 'Daftar aset, penyusutan, dan nilai buku' },
];

const GROUPS = ['Kas & Bank', 'Akuntansi', 'Manajemen', 'Saldo & Aset'];

function prettyKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (s) => s.toUpperCase())
    .replace(/\bAset Neto\b/g, 'Aset Neto');
}

function formatSummaryValue(key: string, value: any): string {
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
  if (value === null || value === undefined) return '-';
  if (typeof value === 'number') {
    if (/persentase|percentage/i.test(key)) return formatPercent(value);
    if (/jumlah|count|akun|transaksi|item|saldoAwal|saldoAkhir/i.test(key) && !/rupiah/i.test(key)) {
      if (/saldoAwal|saldoAkhir/i.test(key)) return formatRupiah(value);
      return formatNumber(value);
    }
    return formatRupiah(value);
  }
  return String(value);
}

function escapeHtml(input: any): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function displayCell(col: ReportColumn, value: any): string {
  if (value === null || value === undefined || value === '') return '-';
  if (col.format === 'date') return formatDate(value);
  if (col.format === 'number') return formatRupiah(Number(value));
  if (col.format === 'percent') return formatPercent(Number(value));
  return String(value);
}

function rawCell(col: ReportColumn, value: any): any {
  if (value === null || value === undefined) return '';
  if (col.format === 'date') return formatDate(value);
  if (col.format === 'number' || col.format === 'percent') return Number(value);
  return value;
}

function ReportTable({ report }: { report: ReportResponse }) {
  if (report.rows.length === 0) {
    return <EmptyState title="Tidak ada data untuk laporan ini" description="Coba ubah filter periode, unit, rekening, atau kategori." icon={FileText} />;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[11px]">
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            {report.columns.map((col) => (
              <th key={col.key} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''}`}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {report.rows.map((row, idx) => {
            if (row._section) {
              return (
                <tr key={`sec-${idx}`} className="bg-emerald-50/70">
                  <td colSpan={report.columns.length} className="px-3 py-2 text-[11px] font-extrabold uppercase tracking-wide text-emerald-900">
                    {row._section}
                  </td>
                </tr>
              );
            }
            return (
              <tr key={idx} className={`${row._bold ? 'bg-slate-50 font-bold' : 'hover:bg-emerald-50/20'}`}>
                {report.columns.map((col) => (
                  <td key={col.key} className={`px-3 py-2 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''} ${row._bold ? 'text-slate-900' : 'text-slate-700'}`}>
                    {displayCell(col, row[col.key])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
        {report.totals && (
          <tfoot className="bg-slate-100 font-extrabold text-slate-900">
            <tr>
              {report.columns.map((col, idx) => {
                const hasTotal = report.totals && Object.prototype.hasOwnProperty.call(report.totals, col.key);
                return (
                  <td key={col.key} className={`px-3 py-2.5 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''}`}>
                    {idx === 0 ? 'TOTAL' : hasTotal ? displayCell(col, report.totals![col.key]) : ''}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function ReportsView({
  user, master, onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [reportType, setReportType] = useState('buku_kas_umum');
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [unitId, setUnitId] = useState('all');
  const [accountId, setAccountId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [fundingSourceId, setFundingSourceId] = useState('all');
  const [coaAccountId, setCoaAccountId] = useState('all');
  const [applied, setApplied] = useState({
    from: monthStartISO(), to: todayISO(), unit_id: 'all', account_id: 'all',
    category_id: 'all', funding_source_id: 'all', coa_account_id: 'all',
  });
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (type: string, f: typeof applied) => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.getReport(type, {
        from: f.from, to: f.to, unit_id: f.unit_id, account_id: f.account_id,
        category_id: f.category_id, funding_source_id: f.funding_source_id, coa_account_id: f.coa_account_id,
      });
      setReport(res);
    } catch (e: any) {
      setError(e.message || 'Gagal memuat laporan.');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(reportType, applied); }, [reportType, applied, load]);

  const applyFilter = () => {
    setApplied({
      from, to, unit_id: unitId, account_id: accountId, category_id: categoryId,
      funding_source_id: fundingSourceId, coa_account_id: coaAccountId,
    });
  };

  const showCoaFilter = ['buku_besar', 'neraca_saldo', 'jurnal_umum'].includes(reportType);
  const currentDef = useMemo(() => REPORTS.find((r) => r.key === reportType) || REPORTS[0], [reportType]);

  const exportCsv = () => {
    if (!report) return;
    const header = report.columns.map((c) => csvEscape(c.label)).join(',');
    const lines = report.rows.map((row) => {
      if (row._section) return report.columns.map((c, i) => i === 0 ? csvEscape(`SECTION: ${row._section}`) : '').join(',');
      return report.columns.map((c) => csvEscape(rawCell(c, row[c.key]))).join(',');
    });
    if (report.totals) {
      lines.push(report.columns.map((c, i) => i === 0 ? 'TOTAL' : Object.prototype.hasOwnProperty.call(report.totals, c.key) ? rawCell(c, report.totals[c.key]) : '').join(','));
    }
    const meta = [
      `"${report.meta.institutionName}"`,
      `"${report.title}"`,
      `"Periode: ${formatDate(report.period.from)} - ${formatDate(report.period.to)}"`,
      `"Dibuat: ${formatDateTime(report.meta.generatedAt)} oleh ${report.meta.preparedBy}"`,
      '',
    ];
    downloadFile(`laporan-${report.type}-${report.period.from}-${report.period.to}.csv`, '\uFEFF' + [...meta, header, ...lines].join('\n'), 'text/csv;charset=utf-8');
    onToast('Laporan diekspor ke CSV.');
  };

  const exportExcel = () => {
    if (!report) return;
    const headHtml = report.columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');
    const bodyHtml = report.rows.map((row) => {
      if (row._section) {
        return `<tr><td colspan="${report.columns.length}" style="background:#ecfdf5;font-weight:bold;text-transform:uppercase">${escapeHtml(row._section)}</td></tr>`;
      }
      const cells = report.columns.map((c) => {
        const val = row[c.key];
        const numeric = c.format === 'number' || c.format === 'percent';
        const display = numeric ? Number(val || 0) : displayCell(c, val);
        return `<td style="mso-number-format:'${c.format === 'percent' ? '0.00' : numeric ? '#,##0' : '@'}'">${typeof display === 'number' ? display : escapeHtml(display)}</td>`;
      }).join('');
      return `<tr style="${row._bold ? 'font-weight:bold;background:#f8fafc' : ''}">${cells}</tr>`;
    }).join('');
    const totalsHtml = report.totals
      ? `<tr style="font-weight:bold;background:#f1f5f9">${report.columns.map((c, i) => {
          const has = Object.prototype.hasOwnProperty.call(report.totals, c.key);
          const v = i === 0 ? 'TOTAL' : has ? (c.format === 'number' || c.format === 'percent' ? Number(report.totals![c.key]) : displayCell(c, report.totals![c.key])) : '';
          return `<td>${typeof v === 'number' ? v : escapeHtml(v)}</td>`;
        }).join('')}</tr>`
      : '';
    const summaryHtml = Object.entries(report.summary || {})
      .map(([k, v]) => `<tr><td>${escapeHtml(prettyKey(k))}</td><td>${escapeHtml(formatSummaryValue(k, v))}</td></tr>`)
      .join('');
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta charset="UTF-8"></head><body>
<table>
<tr><td colspan="8" style="font-size:16px;font-weight:bold">${escapeHtml(report.meta.institutionName)}</td></tr>
<tr><td colspan="8" style="font-size:14px;font-weight:bold">${escapeHtml(report.title)}</td></tr>
<tr><td colspan="8">Periode: ${escapeHtml(formatDate(report.period.from))} s.d. ${escapeHtml(formatDate(report.period.to))}</td></tr>
<tr><td colspan="8">Dibuat: ${escapeHtml(formatDateTime(report.meta.generatedAt))} oleh ${escapeHtml(report.meta.preparedBy)}</td></tr>
<tr><td colspan="8"></td></tr>
${summaryHtml ? `<tr><td style="font-weight:bold">Ringkasan</td><td style="font-weight:bold">Nilai</td></tr>${summaryHtml}<tr><td colspan="8"></td></tr>` : ''}
</table>
<table border="1" cellspacing="0" cellpadding="4">
<thead><tr>${headHtml}</tr></thead>
<tbody>${bodyHtml}</tbody>
${totalsHtml ? `<tfoot>${totalsHtml}</tfoot>` : ''}
</table>
</body></html>`;
    downloadFile(`laporan-${report.type}-${report.period.from}-${report.period.to}.xls`, '\uFEFF' + html, 'application/vnd.ms-excel;charset=utf-8');
    onToast('Laporan diekspor ke Excel.');
  };

  const exportPdf = () => {
    if (!report) return;
    const w = window.open('', '_blank', 'width=1100,height=800');
    if (!w) { onToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.'); return; }
    const headHtml = report.columns.map((c) => `<th style="text-align:${c.align === 'right' ? 'right' : 'left'}">${escapeHtml(c.label)}</th>`).join('');
    const bodyHtml = report.rows.map((row) => {
      if (row._section) return `<tr class="section"><td colspan="${report.columns.length}">${escapeHtml(row._section)}</td></tr>`;
      return `<tr class="${row._bold ? 'bold' : ''}">${report.columns.map((c) => `<td style="text-align:${c.align === 'right' ? 'right' : 'left'}">${escapeHtml(displayCell(c, row[c.key]))}</td>`).join('')}</tr>`;
    }).join('');
    const totalsHtml = report.totals
      ? `<tr class="bold total">${report.columns.map((c, i) => {
          const has = Object.prototype.hasOwnProperty.call(report.totals, c.key);
          const v = i === 0 ? 'TOTAL' : has ? displayCell(c, report.totals![c.key]) : '';
          return `<td style="text-align:${c.align === 'right' ? 'right' : 'left'}">${escapeHtml(v)}</td>`;
        }).join('')}</tr>`
      : '';
    const summaryHtml = Object.entries(report.summary || {})
      .map(([k, v]) => `<div class="sum-item"><span>${escapeHtml(prettyKey(k))}</span><b>${escapeHtml(formatSummaryValue(k, v))}</b></div>`)
      .join('');
    w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title>
<style>
  *{box-sizing:border-box} body{font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;margin:28px;font-size:11px}
  .header{display:flex;justify-content:space-between;border-bottom:2px solid #065f46;padding-bottom:12px;margin-bottom:14px}
  .inst{font-size:15px;font-weight:800;color:#065f46} .sub{font-size:10px;color:#64748b}
  h1{font-size:16px;margin:2px 0 0} .period{font-size:11px;color:#334155}
  .summary{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}
  .sum-item{border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;display:flex;justify-content:space-between;gap:8px}
  .sum-item span{color:#64748b} .sum-item b{color:#065f46}
  table{width:100%;border-collapse:collapse;font-size:9.5px}
  th{background:#065f46;color:#fff;padding:5px 5px;border:1px solid #065f46;font-weight:700}
  td{padding:4px 5px;border:1px solid #e2e8f0;vertical-align:top}
  tr:nth-child(even) td{background:#f8fafc}
  tr.section td{background:#ecfdf5;font-weight:800;color:#064e3b;text-transform:uppercase;letter-spacing:.4px}
  tr.bold td{font-weight:700;background:#f1f5f9}
  tr.total td{font-weight:800;background:#e2e8f0}
  .footer{margin-top:16px;display:flex;justify-content:space-between;font-size:9.5px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px}
  @media print{@page{size:A4 landscape;margin:12mm} body{margin:0}}
</style></head><body>
<div class="header">
  <div><div class="inst">${escapeHtml(report.meta.institutionName)}</div><h1>${escapeHtml(report.title)}</h1><div class="period">Periode ${escapeHtml(formatDate(report.period.from))} s.d. ${escapeHtml(formatDate(report.period.to))}</div></div>
  <div class="sub" style="text-align:right">Sistem Informasi Keuangan Pesantren<br>Laporan dibuat otomatis dari jurnal posted</div>
</div>
${summaryHtml ? `<div class="summary">${summaryHtml}</div>` : ''}
<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}${totalsHtml}</tbody></table>
<div class="footer"><span>Dibuat: ${escapeHtml(formatDateTime(report.meta.generatedAt))} • Disusun oleh: ${escapeHtml(report.meta.preparedBy)}</span><span>Dicetak oleh: ${escapeHtml(user.name)} (${escapeHtml(user.roleName)})</span></div>
</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => {
      try { w.print(); } catch { /* ignore */ }
    }, 400);
    onToast('Menyiapkan tampilan cetak PDF.');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Laporan Keuangan"
        subtitle="17 laporan wajib yang dihasilkan otomatis dari jurnal posted, lengkap dengan filter periode, unit, rekening, kategori, dan ekspor PDF/Excel/CSV."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={loading} onClick={() => load(reportType, applied)}>Muat ulang</Button>
            <Button size="sm" variant="secondary" icon={Download} disabled={!report} onClick={exportCsv}>CSV</Button>
            <Button size="sm" variant="secondary" icon={FileSpreadsheet} disabled={!report} onClick={exportExcel}>Excel</Button>
            <Button size="sm" icon={Printer} disabled={!report} onClick={exportPdf}>PDF / Cetak</Button>
          </>
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-7">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 xl:col-span-7">
            <Filter className="h-3.5 w-3.5" /> Filter Laporan
          </div>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Dari Tanggal</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' text-xs'} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Sampai Tanggal</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' text-xs'} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Unit</span>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={selectCls + ' text-xs'}>
              <option value="all">Semua Unit</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Rekening</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectCls + ' text-xs'}>
              <option value="all">Semua Rekening</option>
              {master.financialAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Kategori</span>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectCls + ' text-xs'}>
              <option value="all">Semua Kategori</option>
              {master.categories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? '— ' : ''}{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Sumber Dana</span>
            <select value={fundingSourceId} onChange={(e) => setFundingSourceId(e.target.value)} className={selectCls + ' text-xs'}>
              <option value="all">Semua Sumber Dana</option>
              {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          {showCoaFilter ? (
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Akun COA</span>
              <select value={coaAccountId} onChange={(e) => setCoaAccountId(e.target.value)} className={selectCls + ' text-xs'}>
                <option value="all">Semua Akun COA</option>
                {master.accounts.filter((a) => !a.isHeader).map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </label>
          ) : <div />}
          <div className="flex items-end gap-2 xl:col-span-1">
            <Button size="sm" className="w-full" onClick={applyFilter}>Tampilkan Laporan</Button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[250px_1fr]">
        {/* Report list */}
        <Card className="h-fit p-3 xl:sticky xl:top-4">
          <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Daftar Laporan</p>
          {GROUPS.map((group) => (
            <div key={group} className="mb-3">
              <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">{group}</p>
              <div className="space-y-0.5">
                {REPORTS.filter((r) => r.group === group).map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setReportType(r.key)}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                      reportType === r.key ? 'bg-emerald-800 text-white shadow-sm' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                    }`}
                  >
                    <span className="truncate">{r.label}</span>
                    {reportType === r.key && <ChevronRight className="h-3 w-3 shrink-0 text-emerald-200" />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Card>

        {/* Report content */}
        <div className="space-y-4">
          {loading && !report ? <Card><Loader label="Menyusun laporan..." /></Card> : error ? (
            <Card className="border-rose-200 p-5 text-center">
              <AlertCircle className="mx-auto mb-2 h-6 w-6 text-rose-500" />
              <p className="text-sm font-bold text-rose-700">Gagal memuat laporan</p>
              <p className="mt-1 text-xs text-slate-500">{error}</p>
              <Button size="sm" className="mt-3" onClick={() => load(reportType, applied)}>Coba lagi</Button>
            </Card>
          ) : report && (
            <>
              <Card className="p-4">
                <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">{report.meta.institutionName}</p>
                    <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900">{report.title}</h3>
                    <p className="mt-1 text-xs text-slate-500">{currentDef.desc}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" /> Periode <b className="text-slate-700">{formatDate(report.period.from)}</b> s.d. <b className="text-slate-700">{formatDate(report.period.to)}</b></span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-right text-[10px] text-slate-500">
                    <p>Tanggal pembuatan: <b className="text-slate-700">{formatDateTime(report.meta.generatedAt)}</b></p>
                    <p className="mt-0.5">Disusun oleh: <b className="text-slate-700">{report.meta.preparedBy}</b></p>
                    <p className="mt-0.5">Pencetak: <b className="text-slate-700">{user.name} ({user.roleName})</b></p>
                  </div>
                </div>

                {report.summary && Object.keys(report.summary).length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
                    {Object.entries(report.summary).map(([key, value]) => (
                      <div key={key} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{prettyKey(key)}</p>
                        <p className={`mt-0.5 text-xs font-extrabold ${typeof value === 'boolean' ? (value ? 'text-emerald-700' : 'text-rose-700') : 'text-slate-800'}`}>
                          {formatSummaryValue(key, value)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="overflow-hidden">
                {loading && <div className="border-b border-slate-100 px-4 py-2 text-[11px] text-emerald-700">Memuat ulang laporan...</div>}
                <ReportTable report={report} />
              </Card>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-400">
                <span>Laporan ini dibuat otomatis oleh Sistem Informasi Keuangan Pesantren Modern Raudhatussalam Mahato.</span>
                <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Sumber: jurnal posted & transaksi posted</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default ReportsView;
