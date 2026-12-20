import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen, Plus, Search, RefreshCw, Eye, RotateCcw, CheckCircle2, AlertTriangle, Scale, Trash2,
} from 'lucide-react';
import { financeApi } from '../api';
import { JournalSummary, MasterData, FinanceUser, TransactionLine } from '../types';
import {
  formatRupiah, formatDate, formatDateTime, todayISO, monthStartISO, JOURNAL_TYPE_LABELS,
  hasPermission, downloadFile,
} from '../format';
import {
  Card, Button, Badge, Modal, Drawer, Field, inputCls, selectCls, Loader, EmptyState, StatCard, SectionHeader,
} from '../ui';

interface ManualLine {
  key: string;
  accountId: string;
  financialAccountId: string;
  debit: string;
  credit: string;
  memo: string;
}

const emptyLine = (): ManualLine => ({
  key: Math.random().toString(36).slice(2), accountId: '', financialAccountId: '', debit: '', credit: '', memo: '',
});

export function JournalView({
  user, master, onToast, onChanged,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [list, setList] = useState<JournalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ journal: JournalSummary; entries: TransactionLine[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState(todayISO());
  const [manualDesc, setManualDesc] = useState('');
  const [manualType, setManualType] = useState('manual');
  const [manualLines, setManualLines] = useState<ManualLine[]>([emptyLine(), emptyLine()]);
  const [saving, setSaving] = useState(false);

  const canCreateJournal = hasPermission(user.permissions, 'journals.create', user.roleCode);
  const canReverseJournal = ['super_admin', 'bendahara'].includes(user.roleCode);
  const postingAccounts = useMemo(
    () => master.accounts.filter((a) => !a.isHeader && a.isActive),
    [master.accounts]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.listJournals({ from, to, status, type, search });
      setList(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat jurnal.');
    } finally {
      setLoading(false);
    }
  }, [from, to, status, type, search, onToast]);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (id: string) => {
    setDetailId(id);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await financeApi.getJournal(id);
      setDetail(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat detail jurnal.');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!detailId) return;
    const res = await financeApi.getJournal(detailId);
    setDetail(res);
    await load();
    onChanged?.();
  };

  const handleReverse = async (journal: JournalSummary) => {
    if (!window.confirm(`Buat jurnal pembalik untuk ${journal.journalNumber}? Jurnal asli tetap tersimpan sebagai jejak audit.`)) return;
    setActing(true);
    try {
      const res = await financeApi.reverseJournal(journal.id);
      onToast(`Jurnal pembalik ${res.journalNumber} berhasil dibuat.`);
      if (detailId === journal.id) await refreshDetail();
      else { await load(); onChanged?.(); }
    } catch (e: any) {
      onToast(e.message || 'Gagal membalik jurnal.');
    } finally {
      setActing(false);
    }
  };

  const stats = useMemo(() => {
    const posted = list.filter((j) => j.status === 'posted' || j.status === 'reversed');
    return {
      count: posted.length,
      totalDebit: posted.reduce((s, j) => s + j.totalDebit, 0),
      reversed: list.filter((j) => j.status === 'reversed').length,
      manual: list.filter((j) => j.journalType !== 'automatic').length,
    };
  }, [list]);

  const manualTotals = useMemo(() => {
    const debit = manualLines.reduce((s, l) => s + Number(l.debit || 0), 0);
    const credit = manualLines.reduce((s, l) => s + Number(l.credit || 0), 0);
    return { debit, credit, balanced: Math.abs(debit - credit) < 0.001 && debit > 0 };
  }, [manualLines]);

  const openManual = () => {
    setManualDate(todayISO());
    setManualDesc('');
    setManualType('manual');
    setManualLines([emptyLine(), emptyLine()]);
    setManualOpen(true);
  };

  const submitManual = async () => {
    if (!manualDesc.trim()) { onToast('Deskripsi jurnal wajib diisi.'); return; }
    if (!manualTotals.balanced) { onToast('Total debit dan kredit harus seimbang dan lebih dari nol.'); return; }
    for (let i = 0; i < manualLines.length; i++) {
      const l = manualLines[i];
      if (!l.accountId) { onToast(`Baris ${i + 1}: akun COA wajib dipilih.`); return; }
      if (Number(l.debit || 0) > 0 && Number(l.credit || 0) > 0) {
        onToast(`Baris ${i + 1}: debit dan kredit tidak boleh diisi bersamaan.`); return;
      }
    }
    setSaving(true);
    try {
      const res = await financeApi.createJournal({
        journalDate: manualDate,
        description: manualDesc,
        journalType: manualType,
        lines: manualLines.map((l) => ({
          accountId: l.accountId,
          financialAccountId: l.financialAccountId || null,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          memo: l.memo || manualDesc,
        })),
      });
      onToast(`Jurnal manual ${res.journal.journal_number} berhasil diposting.`);
      setManualOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal membuat jurnal manual.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Jurnal Umum"
        subtitle="Seluruh jurnal debit dan kredit yang diposting. Jurnal tidak seimbang tidak dapat disimpan dan jurnal posted dikoreksi melalui jurnal pembalik."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            {canCreateJournal && <Button size="sm" icon={Plus} onClick={openManual}>Jurnal Manual</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Jurnal Periode" value={`${stats.count} jurnal`} icon={BookOpen} tone="emerald" />
        <StatCard compact label="Total Debit = Kredit" value={formatRupiah(stats.totalDebit)} icon={Scale} tone="sky" />
        <StatCard compact label="Jurnal Manual / Penyesuaian" value={`${stats.manual} jurnal`} icon={Plus} tone="gold" />
        <StatCard compact label="Jurnal Dibalik" value={`${stats.reversed} jurnal`} icon={RotateCcw} tone="purple" />
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nomor jurnal, uraian, no transaksi..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' text-xs'} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' text-xs'} />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Status</option>
            <option value="posted">Diposting</option>
            <option value="reversed">Dibalik</option>
          </select>
          <select value={type} onChange={(e) => setType(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Tipe</option>
            <option value="automatic">Otomatis</option>
            <option value="manual">Manual</option>
            <option value="adjustment">Penyesuaian</option>
            <option value="reversal">Pembalik</option>
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : list.length === 0 ? (
          <EmptyState title="Belum ada jurnal" description="Jurnal dibuat otomatis ketika transaksi disetujui dan diposting." icon={BookOpen} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tanggal / Jurnal</th>
                  <th className="px-4 py-3 font-semibold">Tipe</th>
                  <th className="px-4 py-3 font-semibold">Uraian</th>
                  <th className="px-4 py-3 font-semibold">Transaksi</th>
                  <th className="px-4 py-3 text-right font-semibold">Debit</th>
                  <th className="px-4 py-3 text-right font-semibold">Kredit</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((j) => (
                  <tr key={j.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-700">{formatDate(j.journalDate)}</p>
                      <p className="text-[10px] text-slate-400">{j.journalNumber}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={j.journalType === 'automatic' ? 'emerald' : j.journalType === 'reversal' ? 'purple' : 'amber'}>
                        {JOURNAL_TYPE_LABELS[j.journalType] || j.journalType}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 max-w-[280px]">
                      <p className="truncate text-slate-700">{j.description || '-'}</p>
                      <p className="text-[10px] text-slate-400">{j.entryCount} baris • {j.createdByName || '-'}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{j.transactionNumber || '-'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-800 whitespace-nowrap">{formatRupiah(j.totalDebit)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-800 whitespace-nowrap">{formatRupiah(j.totalCredit)}</td>
                    <td className="px-4 py-2.5">
                      {j.status === 'reversed' ? (
                        <Badge tone="purple">Dibalik{j.reversedByNumber ? ` → ${j.reversedByNumber}` : ''}</Badge>
                      ) : j.reversalOfNumber ? (
                        <Badge tone="sky">Pembalik {j.reversalOfNumber}</Badge>
                      ) : (
                        <Badge tone="emerald">Diposting</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="xs" variant="ghost" icon={Eye} onClick={() => openDetail(j.id)}>Detail</Button>
                        {canReverseJournal && j.status === 'posted' && !j.reversedByJournalId && j.journalType !== 'reversal' && (
                          <Button size="xs" variant="ghost" icon={RotateCcw} loading={acting} onClick={() => handleReverse(j)}>Balik</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Journal detail drawer */}
      <Drawer
        open={!!detailId}
        onClose={() => { setDetailId(null); setDetail(null); }}
        title={detail ? `Jurnal ${detail.journal.journalNumber}` : 'Detail Jurnal'}
        subtitle={detail ? `${formatDate(detail.journal.journalDate)} • ${JOURNAL_TYPE_LABELS[detail.journal.journalType] || detail.journal.journalType}` : undefined}
        width="max-w-2xl"
        footer={detail && canReverseJournal && detail.journal.status === 'posted' && !detail.journal.reversedByJournalId && detail.journal.journalType !== 'reversal' ? (
          <Button size="sm" variant="secondary" icon={RotateCcw} loading={acting} onClick={() => handleReverse(detail.journal)}>
            Buat Jurnal Pembalik
          </Button>
        ) : undefined}
      >
        {detailLoading || !detail ? <Loader /> : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Uraian</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-800">{detail.journal.description || '-'}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {detail.journal.transactionNumber ? `Transaksi ${detail.journal.transactionNumber} • ` : ''}Dibuat oleh {detail.journal.createdByName || '-'}
                  </p>
                </div>
                <div className="text-right">
                  {detail.journal.status === 'reversed' && <Badge tone="purple">Dibalik {detail.journal.reversedByNumber || ''}</Badge>}
                  {detail.journal.status === 'posted' && <Badge tone="emerald">Diposting</Badge>}
                  <p className="mt-1 text-[10px] text-slate-400">{formatDateTime(detail.journal.postedAt)}</p>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Kode Akun</th>
                    <th className="px-3 py-2">Nama Akun</th>
                    <th className="px-3 py-2">Rekening / Unit</th>
                    <th className="px-3 py-2">Memo</th>
                    <th className="px-3 py-2 text-right">Debit</th>
                    <th className="px-3 py-2 text-right">Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.entries.map((e: any) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2 text-slate-400">{e.lineNo}</td>
                      <td className="px-3 py-2 font-semibold text-slate-700">{e.accountCode}</td>
                      <td className="px-3 py-2 text-slate-700">{e.accountName}</td>
                      <td className="px-3 py-2 text-slate-500">
                        {e.financialAccountName || '-'}
                        {e.unitName ? ` • ${e.unitName}` : ''}
                      </td>
                      <td className="px-3 py-2 text-slate-500">{e.memo || '-'}</td>
                      <td className="px-3 py-2 text-right font-semibold">{e.debit > 0 ? formatRupiah(e.debit, false) : '-'}</td>
                      <td className="px-3 py-2 text-right font-semibold">{e.credit > 0 ? formatRupiah(e.credit, false) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold">
                  <tr>
                    <td className="px-3 py-2" colSpan={5}>Total</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(detail.journal.totalDebit, false)}</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(detail.journal.totalCredit, false)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Jurnal seimbang: total debit sama dengan total kredit.
            </div>
          </div>
        )}
      </Drawer>

      {/* Manual journal modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Buat Jurnal Manual"
        subtitle="Jurnal manual hanya untuk pengguna berwenang. Total debit dan kredit wajib seimbang."
        size="xl"
        footer={
          <>
            <div className="mr-auto flex items-center gap-3 text-xs">
              <span className="text-slate-500">Debit: <b className="text-slate-800">{formatRupiah(manualTotals.debit)}</b></span>
              <span className="text-slate-500">Kredit: <b className="text-slate-800">{formatRupiah(manualTotals.credit)}</b></span>
              {manualTotals.balanced
                ? <Badge tone="emerald"><CheckCircle2 className="h-3 w-3" /> Seimbang</Badge>
                : <Badge tone="rose"><AlertTriangle className="h-3 w-3" /> Belum seimbang</Badge>}
            </div>
            <Button variant="secondary" onClick={() => setManualOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} disabled={!manualTotals.balanced} onClick={submitManual}>Posting Jurnal</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Tanggal Jurnal" required>
              <input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Tipe Jurnal">
              <select value={manualType} onChange={(e) => setManualType(e.target.value)} className={selectCls}>
                <option value="manual">Jurnal Manual</option>
                <option value="adjustment">Jurnal Penyesuaian</option>
              </select>
            </Field>
            <Field label="Deskripsi" required className="sm:col-span-1">
              <input value={manualDesc} onChange={(e) => setManualDesc(e.target.value)} placeholder="Contoh: Koreksi pencatatan biaya listrik" className={inputCls} />
            </Field>
          </div>

          <div className="space-y-2">
            {manualLines.map((line, idx) => (
              <div key={line.key} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                <div className="col-span-12 sm:col-span-4">
                  <Field label={`Akun COA (Baris ${idx + 1})`} required>
                    <select
                      value={line.accountId}
                      onChange={(e) => setManualLines(manualLines.map((l) => l.key === line.key ? { ...l, accountId: e.target.value } : l))}
                      className={selectCls + ' text-xs'}
                    >
                      <option value="">Pilih Akun</option>
                      {postingAccounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="col-span-12 sm:col-span-3">
                  <Field label="Rekening Kas/Bank (opsional)">
                    <select
                      value={line.financialAccountId}
                      onChange={(e) => setManualLines(manualLines.map((l) => l.key === line.key ? { ...l, financialAccountId: e.target.value } : l))}
                      className={selectCls + ' text-xs'}
                    >
                      <option value="">Tidak terkait rekening</option>
                      {master.financialAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="col-span-6 sm:col-span-2">
                  <Field label="Debit">
                    <input
                      type="number" min={0} value={line.debit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setManualLines(manualLines.map((l) => l.key === line.key ? { ...l, debit: val, credit: val ? '' : l.credit } : l));
                      }}
                      className={inputCls + ' text-xs'}
                    />
                  </Field>
                </div>
                <div className="col-span-6 sm:col-span-2">
                  <Field label="Kredit">
                    <input
                      type="number" min={0} value={line.credit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setManualLines(manualLines.map((l) => l.key === line.key ? { ...l, credit: val, debit: val ? '' : l.debit } : l));
                      }}
                      className={inputCls + ' text-xs'}
                    />
                  </Field>
                </div>
                <div className="col-span-12 flex justify-end sm:col-span-1">
                  {manualLines.length > 2 && (
                    <button type="button" onClick={() => setManualLines(manualLines.filter((l) => l.key !== line.key))} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="col-span-12">
                  <input value={line.memo} onChange={(e) => setManualLines(manualLines.map((l) => l.key === line.key ? { ...l, memo: e.target.value } : l))} placeholder="Memo baris (opsional)" className={inputCls + ' text-xs py-1.5'} />
                </div>
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setManualLines([...manualLines, emptyLine()])}>Tambah Baris</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default JournalView;
