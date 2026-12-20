import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen, RefreshCw, Eye, Search, Scale, Landmark, ArrowUpRight, ArrowDownRight,
} from 'lucide-react';
import { financeApi } from '../api';
import {
  LedgerResponse, LedgerDetailEntry, LedgerAccountRow, MasterData, FinanceUser,
} from '../types';
import { formatRupiah, formatDate, monthStartISO, todayISO, ACCOUNT_TYPE_LABELS } from '../format';
import {
  Card, Button, Badge, Drawer, inputCls, selectCls, Loader, EmptyState, StatCard, SectionHeader,
} from '../ui';

export function LedgerView({
  user, master, onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [unitId, setUnitId] = useState('all');
  const [accountId, setAccountId] = useState('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<LedgerAccountRow | null>(null);
  const [detail, setDetail] = useState<{ account: LedgerAccountRow; from: string; to: string; entries: LedgerDetailEntry[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.getLedger({ from, to, unit_id: unitId, account_id: accountId });
      setData(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat buku besar.');
    } finally {
      setLoading(false);
    }
  }, [from, to, unitId, accountId, onToast]);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (account: LedgerAccountRow) => {
    setSelected(account);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await financeApi.getLedgerDetail(account.id, { from, to, unit_id: unitId });
      setDetail(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat mutasi akun.');
    } finally {
      setDetailLoading(false);
    }
  };

  const rows = useMemo(() => {
    const accounts = data?.accounts || [];
    if (!search.trim()) return accounts;
    const q = search.toLowerCase();
    return accounts.filter((a) => `${a.code} ${a.name}`.toLowerCase().includes(q));
  }, [data, search]);

  const totalBalanceDebit = useMemo(
    () => (data?.accounts || []).reduce((s, a) => s + (a.closingDebit || 0), 0),
    [data]
  );
  const totalBalanceCredit = useMemo(
    () => (data?.accounts || []).reduce((s, a) => s + (a.closingCredit || 0), 0),
    [data]
  );

  void user;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Buku Besar"
        subtitle="Daftar seluruh akun COA dengan saldo awal, mutasi debit, mutasi kredit, saldo akhir, dan detail transaksi sumber."
        actions={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Akun Dengan Aktivitas" value={`${data?.accounts?.length || 0} akun`} icon={BookOpen} tone="emerald" />
        <StatCard compact label="Total Mutasi Debit" value={formatRupiah(data?.totals.debit || 0)} icon={ArrowUpRight} tone="sky" />
        <StatCard compact label="Total Mutasi Kredit" value={formatRupiah(data?.totals.credit || 0)} icon={ArrowDownRight} tone="rose" />
        <StatCard compact label="Keseimbangan Saldo Akhir" value={Math.abs(totalBalanceDebit - totalBalanceCredit) < 0.01 ? 'Seimbang' : 'Tidak Seimbang'} icon={Scale} tone={Math.abs(totalBalanceDebit - totalBalanceCredit) < 0.01 ? 'emerald' : 'rose'} sub={`D: ${formatRupiah(totalBalanceDebit)} | K: ${formatRupiah(totalBalanceCredit)}`} />
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode atau nama akun..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' text-xs'} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' text-xs'} />
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Unit</option>
            {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Akun COA</option>
            {master.accounts.filter((a) => !a.isHeader).map((a) => (
              <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : rows.length === 0 ? (
          <EmptyState title="Tidak ada data buku besar" description="Pilih periode atau akun lain untuk melihat mutasi." icon={BookOpen} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Nama Akun</th>
                  <th className="px-4 py-3 font-semibold">Kelompok</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo Awal</th>
                  <th className="px-4 py-3 text-right font-semibold">Mutasi Debit</th>
                  <th className="px-4 py-3 text-right font-semibold">Mutasi Kredit</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo Akhir</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-2.5 font-bold text-slate-700">{a.code}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-700">{a.name}</p>
                      <p className="text-[10px] text-slate-400">Saldo normal: {a.normalBalance === 'debit' ? 'Debit' : 'Kredit'}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={a.accountType === 'asset' ? 'emerald' : a.accountType === 'liability' ? 'purple' : a.accountType === 'revenue' ? 'sky' : a.accountType === 'expense' ? 'rose' : 'amber'}>
                        {ACCOUNT_TYPE_LABELS[a.accountType] || a.accountType}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-slate-700">{formatRupiah(a.opening)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap font-semibold text-emerald-700">{formatRupiah(a.debit)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap font-semibold text-rose-700">{formatRupiah(a.credit)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap font-extrabold text-slate-900">{formatRupiah(a.closing)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="xs" variant="ghost" icon={Eye} onClick={() => openDetail(a)}>Mutasi</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 text-xs font-bold">
                <tr>
                  <td className="px-4 py-2.5" colSpan={4}>Total</td>
                  <td className="px-4 py-2.5 text-right text-emerald-800">{formatRupiah(data?.totals.debit || 0)}</td>
                  <td className="px-4 py-2.5 text-right text-rose-800">{formatRupiah(data?.totals.credit || 0)}</td>
                  <td className="px-4 py-2.5" colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      <Drawer
        open={!!selected}
        onClose={() => { setSelected(null); setDetail(null); }}
        title={selected ? `${selected.code} — ${selected.name}` : 'Mutasi Akun'}
        subtitle={selected ? `${ACCOUNT_TYPE_LABELS[selected.accountType] || selected.accountType} • Saldo normal ${selected.normalBalance === 'debit' ? 'Debit' : 'Kredit'}` : undefined}
        width="max-w-3xl"
      >
        {detailLoading || !detail ? <Loader /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SummaryBox label="Saldo Awal" value={formatRupiah(detail.account.opening)} icon={Landmark} />
              <SummaryBox label="Mutasi Debit" value={formatRupiah(detail.account.debit)} icon={ArrowUpRight} tone="emerald" />
              <SummaryBox label="Mutasi Kredit" value={formatRupiah(detail.account.credit)} icon={ArrowDownRight} tone="rose" />
              <SummaryBox label="Saldo Akhir" value={formatRupiah(detail.account.closing)} tone="sky" />
            </div>
            <p className="text-[11px] text-slate-500">
              Periode {formatDate(detail.from)} s.d. {formatDate(detail.to)}
            </p>

            {detail.entries.length === 0 ? (
              <EmptyState title="Tidak ada mutasi pada periode ini" description="Saldo awal dibawa dari periode sebelumnya." icon={BookOpen} />
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Tanggal</th>
                      <th className="px-3 py-2">Jurnal / Transaksi</th>
                      <th className="px-3 py-2">Uraian</th>
                      <th className="px-3 py-2 text-right">Debit</th>
                      <th className="px-3 py-2 text-right">Kredit</th>
                      <th className="px-3 py-2 text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.entries.map((e, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">{formatDate(e.journalDate)}</td>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-700">{e.journalNumber}</p>
                          <p className="text-[10px] text-slate-400">{e.transactionNumber || e.journalType}</p>
                        </td>
                        <td className="px-3 py-2 max-w-[220px]">
                          <p className="truncate text-slate-600" title={e.journalDescription}>{e.journalDescription || '-'}</p>
                          {e.memo && <p className="truncate text-[10px] text-slate-400">{e.memo}</p>}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">{e.debit > 0 ? formatRupiah(e.debit, false) : '-'}</td>
                        <td className="px-3 py-2 text-right font-semibold text-rose-700">{e.credit > 0 ? formatRupiah(e.credit, false) : '-'}</td>
                        <td className="px-3 py-2 text-right font-bold text-slate-800 whitespace-nowrap">{formatRupiah(e.balance, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function SummaryBox({ label, value, icon: Icon, tone = 'slate' }: {
  label: string; value: string; icon?: React.ComponentType<{ className?: string }>; tone?: 'slate' | 'emerald' | 'rose' | 'sky';
}) {
  const tones: Record<string, string> = {
    slate: 'text-slate-800', emerald: 'text-emerald-700', rose: 'text-rose-700', sky: 'text-sky-700',
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {Icon && <Icon className="h-3 w-3" />}
        {label}
      </div>
      <p className={`mt-1 text-sm font-extrabold ${tones[tone]}`}>{value}</p>
    </div>
  );
}

export default LedgerView;
