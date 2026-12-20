import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight, Plus, RefreshCw, Send, CheckCircle2, XCircle, RotateCcw, Search, Info,
} from 'lucide-react';
import { financeApi } from '../api';
import { TransactionRecord, MasterData, FinanceUser } from '../types';
import {
  formatRupiah, formatDate, todayISO, monthStartISO, STATUS_META, canApprove, canCreateTx, hasPermission,
} from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, Loader, EmptyState, StatCard, SectionHeader,
} from '../ui';

export function TransferView({
  user, master, onToast, onChanged,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [list, setList] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    transactionDate: todayISO(), unitId: '', financialAccountId: '', destinationFinancialAccountId: '',
    amount: '', referenceNumber: '', description: '',
  });

  const canWrite = canCreateTx(user);
  const canApproveTx = canApprove(user);
  const canReverse = hasPermission(user.permissions, 'transactions.reverse', user.roleCode);
  const activeAccounts = useMemo(() => master.financialAccounts.filter((a) => a.status === 'Aktif'), [master.financialAccounts]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.listTransactions({ type: 'transfer', status, from, to, search });
      setList(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat data transfer.');
    } finally {
      setLoading(false);
    }
  }, [status, from, to, search, onToast]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const posted = list.filter((t) => t.status === 'posted');
    return {
      total: posted.reduce((s, t) => s + t.amount, 0),
      count: posted.length,
      pending: list.filter((t) => t.status === 'submitted').length,
      draft: list.filter((t) => t.status === 'draft').length,
    };
  }, [list]);

  const openCreate = () => {
    setForm({
      transactionDate: todayISO(), unitId: '', financialAccountId: '', destinationFinancialAccountId: '',
      amount: '', referenceNumber: '', description: '',
    });
    setModalOpen(true);
  };

  const submitCreate = async () => {
    if (!form.financialAccountId || !form.destinationFinancialAccountId) {
      onToast('Rekening sumber dan rekening tujuan wajib dipilih.'); return;
    }
    if (form.financialAccountId === form.destinationFinancialAccountId) {
      onToast('Rekening sumber dan tujuan tidak boleh sama.'); return;
    }
    if (!(Number(form.amount) > 0)) {
      onToast('Nominal transfer harus lebih besar dari nol.'); return;
    }
    setSaving(true);
    try {
      const res = await financeApi.createTransaction({
        transactionType: 'transfer',
        transactionDate: form.transactionDate,
        unitId: form.unitId || null,
        financialAccountId: form.financialAccountId,
        destinationFinancialAccountId: form.destinationFinancialAccountId,
        amount: Number(form.amount),
        referenceNumber: form.referenceNumber || null,
        description: form.description || 'Transfer antar rekening',
      });
      onToast(`Transfer ${res.transactionNumber} tersimpan sebagai Draft.`);
      setModalOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal membuat transfer.');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (id: string, label: string, fn: () => Promise<any>) => {
    setActingId(id);
    try {
      await fn();
      onToast(label);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Aksi gagal.');
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Transfer Antar Rekening"
        subtitle="Perpindahan saldo antar rekening kas/bank. Transfer tidak dianggap sebagai pemasukan atau pengeluaran lembaga."
        actions={canWrite ? <Button size="sm" icon={Plus} onClick={openCreate}>Buat Transfer</Button> : undefined}
      />

      <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Setiap transfer yang diposting menghasilkan jurnal <b>Debit Rekening Tujuan / Kredit Rekening Sumber</b> sehingga total aset kas dan bank tidak berubah.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Transfer (Posted)" value={formatRupiah(stats.total)} icon={ArrowLeftRight} tone="sky" />
        <StatCard compact label="Transfer Diposting" value={`${stats.count} transaksi`} tone="emerald" />
        <StatCard compact label="Menunggu Persetujuan" value={`${stats.pending} transaksi`} tone="amber" />
        <StatCard compact label="Draft" value={`${stats.draft} transaksi`} tone="slate" />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nomor, deskripsi, referensi..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls + ' w-48 text-xs'}>
            <option value="all">Semua Status</option>
            <option value="draft">Draft</option>
            <option value="submitted">Menunggu Persetujuan</option>
            <option value="posted">Diposting</option>
            <option value="rejected">Ditolak</option>
            <option value="reversed">Dibalik</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' w-36 text-xs'} />
          <span className="text-xs text-slate-400">s.d.</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' w-36 text-xs'} />
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : list.length === 0 ? (
          <EmptyState title="Belum ada transfer" description="Buat transfer antar rekening untuk memindahkan saldo kas atau bank." icon={ArrowLeftRight} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tanggal / Nomor</th>
                  <th className="px-4 py-3 font-semibold">Rekening Sumber</th>
                  <th className="px-4 py-3 font-semibold">Rekening Tujuan</th>
                  <th className="px-4 py-3 font-semibold">Unit</th>
                  <th className="px-4 py-3 font-semibold">Deskripsi</th>
                  <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((t) => (
                  <tr key={t.id} className="hover:bg-sky-50/30">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-700">{formatDate(t.transactionDate)}</p>
                      <p className="text-[10px] text-slate-400">{t.transactionNumber}</p>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-rose-700">{t.financialAccountName || '-'}</td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-700">{t.destinationFinancialAccountName || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{t.unitName || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <p className="max-w-[200px] truncate">{t.description || '-'}</p>
                      {t.referenceNumber && <p className="text-[10px] text-slate-400">{t.referenceNumber}</p>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-slate-800">{formatRupiah(t.amount)}</td>
                    <td className="px-4 py-2.5"><Badge className={STATUS_META[t.status]?.cls}>{STATUS_META[t.status]?.label || t.status}</Badge></td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        {t.status === 'draft' && canWrite && (
                          <Button size="xs" variant="secondary" icon={Send} loading={actingId === t.id} onClick={() => runAction(t.id, 'Transfer diajukan untuk persetujuan.', () => financeApi.submitTransaction(t.id))}>Ajukan</Button>
                        )}
                        {t.status === 'submitted' && canApproveTx && (
                          <>
                            <Button size="xs" variant="danger" icon={XCircle} loading={actingId === t.id} onClick={() => runAction(t.id, 'Transfer ditolak.', () => financeApi.rejectTransaction(t.id, 'Ditolak oleh ' + user.name))}>Tolak</Button>
                            <Button size="xs" variant="gold" icon={CheckCircle2} loading={actingId === t.id} onClick={() => runAction(t.id, 'Transfer disetujui dan diposting.', () => financeApi.approveTransaction(t.id))}>Setujui</Button>
                          </>
                        )}
                        {t.status === 'posted' && canReverse && (
                          <Button size="xs" variant="ghost" icon={RotateCcw} loading={actingId === t.id} onClick={() => {
                            if (window.confirm(`Buat jurnal pembalik untuk transfer ${t.transactionNumber}?`)) {
                              runAction(t.id, 'Jurnal pembalik transfer dibuat.', () => financeApi.reverseTransaction(t.id));
                            }
                          }}>Koreksi</Button>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Transfer Antar Rekening"
        subtitle="Transfer akan menghasilkan jurnal debit pada rekening tujuan dan kredit pada rekening sumber."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={ArrowLeftRight} loading={saving} onClick={submitCreate}>Simpan Transfer</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tanggal Transfer" required>
            <input type="date" value={form.transactionDate} onChange={(e) => setForm({ ...form, transactionDate: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Unit Organisasi">
            <select value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
              <option value="">Pilih Unit</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Rekening Sumber" required>
            <select value={form.financialAccountId} onChange={(e) => setForm({ ...form, financialAccountId: e.target.value })} className={selectCls}>
              <option value="">Pilih Rekening Sumber</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatRupiah(a.balance)}</option>)}
            </select>
          </Field>
          <Field label="Rekening Tujuan" required>
            <select value={form.destinationFinancialAccountId} onChange={(e) => setForm({ ...form, destinationFinancialAccountId: e.target.value })} className={selectCls}>
              <option value="">Pilih Rekening Tujuan</option>
              {activeAccounts.filter((a) => a.id !== form.financialAccountId).map((a) => <option key={a.id} value={a.id}>{a.name} — {formatRupiah(a.balance)}</option>)}
            </select>
          </Field>
          <Field label="Nominal (Rp)" required>
            <input type="number" min={0} step={100} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" className={inputCls} />
          </Field>
          <Field label="Nomor Referensi (Opsional)">
            <input value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} placeholder="TRF-20261211" className={inputCls} />
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Contoh: Penarikan tunai untuk kas operasional" className={inputCls} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export default TransferView;
