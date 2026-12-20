import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  LineChart, Line, PieChart, Pie, Cell,
} from 'recharts';
import {
  Wallet, TrendingUp, TrendingDown, Scale, Banknote, Landmark, ReceiptText, CreditCard,
  RefreshCw, CalendarDays, AlertTriangle, Clock, ArrowRight, Building2, Activity,
  ChevronRight, CircleDollarSign, PiggyBank,
} from 'lucide-react';
import { financeApi } from '../api';
import { DashboardData, FinanceUser, MasterData } from '../types';
import {
  formatRupiah, formatDate, formatDateTime, todayISO, monthStartISO, weekStartISO, yearStartISO,
  STATUS_META, TYPE_META, formatPercent,
} from '../format';
import { Card, StatCard, Button, Loader, Badge, ProgressBar, EmptyState, selectCls, inputCls } from '../ui';

const CHART_COLORS = ['#047857', '#0EA5E9', '#D97706', '#7C3AED', '#E11D48', '#0891B2', '#65A30D', '#9333EA', '#F59E0B', '#475569'];
const COMPOSITION_COLORS = ['#059669', '#10B981', '#34D399', '#6EE7B7', '#F59E0B', '#D97706', '#0EA5E9', '#6366F1', '#E11D48', '#94A3B8'];

export function DashboardView({
  user, master, onNavigate,
}: {
  user: FinanceUser;
  master: MasterData;
  onNavigate: (nav: string) => void;
}) {
  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [unitId, setUnitId] = useState('all');
  const [accountId, setAccountId] = useState('all');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (p: typeof preset) => {
    setPreset(p);
    const today = todayISO();
    if (p === 'today') { setFrom(today); setTo(today); }
    else if (p === 'week') { setFrom(weekStartISO()); setTo(today); }
    else if (p === 'month') { setFrom(monthStartISO()); setTo(today); }
    else if (p === 'year') { setFrom(yearStartISO()); setTo(today); }
    else if (p === 'custom') { /* keep current values */ }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.getDashboard({ from, to, unit_id: unitId, account_id: accountId });
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Gagal memuat dashboard.');
    } finally {
      setLoading(false);
    }
  }, [from, to, unitId, accountId]);

  useEffect(() => { load(); }, [load]);

  const compactAccounts = useMemo(() => master.financialAccounts.filter((a) => a.status === 'Aktif'), [master.financialAccounts]);

  if (loading && !data) return <Loader label="Memuat dashboard keuangan..." />;

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['today', 'Hari ini'],
              ['week', 'Minggu ini'],
              ['month', 'Bulan ini'],
              ['year', 'Tahun ini'],
              ['custom', 'Rentang khusus'],
            ] as [typeof preset, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                  preset === key ? 'bg-emerald-800 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Dari Tanggal</span>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} className={inputCls + ' py-1.5 text-xs w-36'} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Sampai Tanggal</span>
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} className={inputCls + ' py-1.5 text-xs w-36'} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Unit Organisasi</span>
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={selectCls + ' py-1.5 text-xs w-44'}>
                <option value="all">Semua Unit</option>
                {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Rekening</span>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectCls + ' py-1.5 text-xs w-44'}>
                <option value="all">Semua Rekening</option>
                {compactAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={load} disabled={loading}>
              {loading ? 'Memuat...' : 'Terapkan'}
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <span>{error}</span>
          <Button size="xs" variant="secondary" onClick={load}>Coba lagi</Button>
        </div>
      )}

      {data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-emerald-700" />
              Periode <b className="text-slate-700">{formatDate(data.period.from)}</b> s.d. <b className="text-slate-700">{formatDate(data.period.to)}</b>
            </span>
            <span>
              {user.roleName} • {formatDateTime(new Date().toISOString())}
            </span>
          </div>

          {/* 8 Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Saldo Seluruh Rekening" value={formatRupiah(data.summary.totalBalance)} sub={`${data.summary.activeAccountCount} rekening aktif`} icon={Wallet} tone="emerald" onClick={() => onNavigate('Kas dan Bank')} />
            <StatCard label="Pemasukan Periode Berjalan" value={formatRupiah(data.summary.totalIncome)} sub="Transaksi posted" icon={TrendingUp} tone="emerald" onClick={() => onNavigate('Pemasukan')} />
            <StatCard label="Pengeluaran Periode Berjalan" value={formatRupiah(data.summary.totalExpense)} sub="Transaksi posted" icon={TrendingDown} tone="rose" onClick={() => onNavigate('Pengeluaran')} />
            <StatCard label="Surplus / Defisit Periode" value={formatRupiah(data.summary.surplus)} sub={data.summary.surplus >= 0 ? 'Surplus' : 'Defisit'} icon={Scale} tone={data.summary.surplus >= 0 ? 'emerald' : 'rose'} />
            <StatCard label="Total Saldo Kas Tunai" value={formatRupiah(data.summary.cashBalance)} sub="Kas fisik" icon={Banknote} tone="gold" onClick={() => onNavigate('Kas dan Bank')} />
            <StatCard label="Total Saldo Bank" value={formatRupiah(data.summary.bankBalance)} sub="Rekening bank" icon={Landmark} tone="sky" onClick={() => onNavigate('Kas dan Bank')} />
            <StatCard label="Total Piutang" value={formatRupiah(data.summary.totalReceivable)} sub="Saldo akun piutang" icon={ReceiptText} tone="amber" onClick={() => onNavigate('Laporan Keuangan')} />
            <StatCard label="Total Kewajiban" value={formatRupiah(data.summary.totalLiability)} sub="Saldo akun kewajiban" icon={CreditCard} tone="purple" onClick={() => onNavigate('Laporan Keuangan')} />
          </div>

          {/* Pending & alerts strip */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Menunggu Persetujuan</p>
                  <p className="text-lg font-extrabold text-amber-800">{data.summary.pendingApprovalsCount} transaksi</p>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('Persetujuan')}>Lihat <ArrowRight className="h-3 w-3" /></Button>
            </Card>
            <Card className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${data.lowBalanceAccounts.length ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Peringatan Saldo Rendah</p>
                  <p className="text-lg font-extrabold text-slate-800">{data.lowBalanceAccounts.length} rekening</p>
                </div>
              </div>
              <span className="text-[10px] text-slate-400">Ambang {formatRupiah(data.thresholds.lowBalance)}</span>
            </Card>
            <Card className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${data.budgetAlerts.length ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  <PiggyBank className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Anggaran Hampir Habis</p>
                  <p className="text-lg font-extrabold text-slate-800">{data.budgetAlerts.length} anggaran</p>
                </div>
              </div>
              <span className="text-[10px] text-slate-400">≥ {data.thresholds.budgetWarning}% terpakai</span>
            </Card>
          </div>

          {/* Charts row 1: monthly + trend */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Grafik Pemasukan dan Pengeluaran Bulanan</h3>
                  <p className="text-[11px] text-slate-500">6 bulan terakhir hingga periode berjalan</p>
                </div>
                <Badge tone="emerald">Rupiah</Badge>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.monthly} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `${(Number(v) / 1000000).toFixed(0)}jt`} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} width={42} />
                    <Tooltip formatter={(v: any) => formatRupiah(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#E2E8F0' }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="income" name="Pemasukan" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="expense" name="Pengeluaran" fill="#E11D48" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Grafik Tren Saldo</h3>
                  <p className="text-[11px] text-slate-500">Posisi saldo akhir bulan seluruh rekening</p>
                </div>
                <Badge tone="sky">Tren</Badge>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.charts.balanceTrend} margin={{ top: 5, right: 15, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `${(Number(v) / 1000000).toFixed(0)}jt`} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} width={42} />
                    <Tooltip formatter={(v: any) => formatRupiah(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#E2E8F0' }} />
                    <Line type="monotone" dataKey="balance" name="Saldo" stroke="#047857" strokeWidth={2.5} dot={{ r: 3, fill: '#047857' }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Charts row 2: composition donuts */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <CompositionCard title="Komposisi Pemasukan Berdasarkan Kategori" subtitle="Periode berjalan" data={data.charts.incomeComposition} emptyText="Belum ada pemasukan pada periode ini." />
            <CompositionCard title="Komposisi Pengeluaran Berdasarkan Kategori" subtitle="Periode berjalan" data={data.charts.expenseComposition} emptyText="Belum ada pengeluaran pada periode ini." />
          </div>

          {/* Budget comparison + top accounts */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Perbandingan Anggaran dan Realisasi</h3>
                  <p className="text-[11px] text-slate-500">Persentase penyerapan anggaran aktif</p>
                </div>
                <Button size="xs" variant="ghost" onClick={() => onNavigate('Anggaran')}>Kelola <ChevronRight className="h-3 w-3" /></Button>
              </div>
              {data.charts.budgetComparison.length === 0 ? (
                <EmptyState title="Belum ada anggaran" description="Buat anggaran tahunan untuk memantau realisasi." icon={PiggyBank} />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.budgetComparison} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis type="number" tickFormatter={(v) => `${(Number(v) / 1000000).toFixed(0)}jt`} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 10, fill: '#334155' }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: any) => formatRupiah(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#E2E8F0' }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="total" name="Anggaran" fill="#CBD5E1" radius={[0, 4, 4, 0]} maxBarSize={16} />
                      <Bar dataKey="realization" name="Realisasi" fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <div className="space-y-4">
              <Card className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Rekening dengan Saldo Terbesar</h3>
                  <Button size="xs" variant="ghost" onClick={() => onNavigate('Kas dan Bank')}>Detail <ChevronRight className="h-3 w-3" /></Button>
                </div>
                {data.topAccounts.length === 0 ? (
                  <EmptyState title="Belum ada rekening" icon={Landmark} />
                ) : (
                  <div className="space-y-2">
                    {data.topAccounts.map((acc) => (
                      <div key={acc.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-800">{acc.name}</p>
                          <p className="text-[10px] text-slate-500">{acc.code} • {acc.accountType === 'cash' ? 'Kas Tunai' : acc.bankName || 'Bank'}</p>
                        </div>
                        <span className="shrink-0 text-xs font-extrabold text-emerald-800">{formatRupiah(acc.balance)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {data.lowBalanceAccounts.length > 0 && (
                <Card className="border-rose-200 p-4">
                  <div className="mb-2 flex items-center gap-2 text-rose-700">
                    <AlertTriangle className="h-4 w-4" />
                    <h3 className="text-sm font-bold">Peringatan Saldo Rendah</h3>
                  </div>
                  <div className="space-y-1.5">
                    {data.lowBalanceAccounts.map((a) => (
                      <div key={a.id} className="flex items-center justify-between text-xs">
                        <span className="text-slate-600">{a.name}</span>
                        <span className="font-bold text-rose-700">{formatRupiah(a.balance)}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>

          {/* Recent transactions + pending approvals */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="overflow-hidden xl:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Aktivitas Transaksi Terbaru</h3>
                  <p className="text-[11px] text-slate-500">8 transaksi terakhir berdasarkan tanggal input</p>
                </div>
                <Button size="xs" variant="ghost" onClick={() => onNavigate('Jurnal Umum')}>Lihat semua <ChevronRight className="h-3 w-3" /></Button>
              </div>
              {data.recentTransactions.length === 0 ? (
                <EmptyState title="Belum ada transaksi" description="Transaksi pemasukan dan pengeluaran akan tampil di sini." icon={Activity} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Tanggal</th>
                        <th className="px-4 py-2.5 font-semibold">Transaksi</th>
                        <th className="px-4 py-2.5 font-semibold">Kategori</th>
                        <th className="px-4 py-2.5 font-semibold">Unit</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Nominal</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recentTransactions.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatDate(t.transactionDate)}</td>
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-slate-800">{t.transactionNumber}</p>
                            <p className="max-w-[220px] truncate text-[10px] text-slate-500">{t.description || '-'}</p>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{t.categoryName || (t.transactionType === 'transfer' ? 'Transfer Antar Rekening' : '-')}</td>
                          <td className="px-4 py-2.5 text-slate-600">{t.unitName || '-'}</td>
                          <td className={`px-4 py-2.5 text-right font-bold whitespace-nowrap ${t.transactionType === 'income' ? 'text-emerald-700' : t.transactionType === 'expense' ? 'text-rose-700' : 'text-sky-700'}`}>
                            {t.transactionType === 'income' ? '+' : t.transactionType === 'expense' ? '-' : ''}{formatRupiah(t.amount)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge className={STATUS_META[t.status]?.cls}>{STATUS_META[t.status]?.label || t.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Transaksi Menunggu Persetujuan</h3>
                  <p className="text-[11px] text-slate-500">{data.pendingApprovals.length} transaksi submitted</p>
                </div>
                <Button size="xs" variant="gold" onClick={() => onNavigate('Persetujuan')}>Proses</Button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {data.pendingApprovals.length === 0 ? (
                  <EmptyState title="Tidak ada antrean" description="Semua transaksi telah diproses." icon={Clock} />
                ) : (
                  <div className="space-y-2">
                    {data.pendingApprovals.map((p) => (
                      <div key={p.id} className="rounded-xl border border-amber-100 bg-amber-50/40 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800">{p.transactionNumber}</p>
                            <p className="truncate text-[10px] text-slate-500">{p.description || p.categoryName || '-'}</p>
                          </div>
                          <span className="shrink-0 text-xs font-extrabold text-amber-800">{formatRupiah(p.amount)}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                          <Badge className={TYPE_META[p.transactionType]?.cls}>{TYPE_META[p.transactionType]?.label}</Badge>
                          <span>{p.unitName || '-'}</span>
                          <span>•</span>
                          <span>{p.createdByName || '-'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Budget alerts + unit recap */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Anggaran Hampir Habis</h3>
                <Badge tone={data.budgetAlerts.length ? 'amber' : 'emerald'}>{data.budgetAlerts.length} item</Badge>
              </div>
              {data.budgetAlerts.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">Semua anggaran masih dalam batas aman.</p>
              ) : (
                <div className="space-y-3">
                  {data.budgetAlerts.map((b) => (
                    <div key={b.id}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 truncate">{b.name}</span>
                        <span className="font-bold text-amber-700">{formatPercent(b.percentage)}</span>
                      </div>
                      <ProgressBar value={b.percentage} tone={b.percentage >= 90 ? 'rose' : 'amber'} />
                      <p className="mt-1 text-[10px] text-slate-500">
                        Realisasi {formatRupiah(b.realization)} dari {formatRupiah(b.totalAmount)} • sisa {formatRupiah(b.remaining)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="overflow-hidden xl:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Rekap Per Unit Organisasi</h3>
                  <p className="text-[11px] text-slate-500">Ringkasan pemasukan, pengeluaran, dan saldo rekening per unit</p>
                </div>
                <Button size="xs" variant="ghost" onClick={() => onNavigate('Unit Organisasi')}>Kelola <ChevronRight className="h-3 w-3" /></Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Unit</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Pemasukan</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Pengeluaran</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Surplus</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Saldo Rekening</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.unitRecap.map((u) => (
                      <tr key={u.unitId} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <Building2 className="h-3.5 w-3.5 text-emerald-700" />
                            <div>
                              <p className="font-semibold text-slate-800">{u.unitName}</p>
                              <p className="text-[10px] text-slate-400">{u.unitCode}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">{formatRupiah(u.income)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-rose-700">{formatRupiah(u.expense)}</td>
                        <td className={`px-4 py-2.5 text-right font-bold ${u.surplus >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>{formatRupiah(u.surplus)}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-800">{formatRupiah(u.cashBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function CompositionCard({
  title, subtitle, data, emptyText,
}: {
  title: string;
  subtitle: string;
  data: { name: string; amount: number; percentage: number }[];
  emptyText: string;
}) {
  const total = data.reduce((s, d) => s + d.amount, 0);
  return (
    <Card className="p-4">
      <div className="mb-2">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
      {data.length === 0 ? (
        <EmptyState title={emptyText} icon={CircleDollarSign} />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="h-52 w-full sm:w-1/2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="amount" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={78} paddingAngle={2}>
                  {data.map((entry, idx) => (
                    <Cell key={entry.name} fill={COMPOSITION_COLORS[idx % COMPOSITION_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => formatRupiah(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10, borderColor: '#E2E8F0' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="w-full flex-1 space-y-1.5">
            {data.slice(0, 7).map((d, idx) => (
              <div key={d.name} className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: COMPOSITION_COLORS[idx % COMPOSITION_COLORS.length] }} />
                  <span className="truncate text-slate-600">{d.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold text-slate-800">{formatRupiah(d.amount)}</span>
                  <span className="w-10 text-right text-[10px] text-slate-400">{formatPercent(d.percentage)}</span>
                </div>
              </div>
            ))}
            <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
              <span className="font-semibold text-slate-500">Total</span>
              <span className="font-extrabold text-slate-800">{formatRupiah(total)}</span>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

export default DashboardView;
