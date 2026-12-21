import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock, CheckCircle2, XCircle, RefreshCw, Inbox, ArrowRight, History, ShieldCheck,
} from 'lucide-react';
import { financeApi } from '../api';
import { FinanceUser } from '../types';
import {
  formatRupiah, formatDate, formatDateTime, STATUS_META, TYPE_META, canApprove,
} from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, Loader, EmptyState, StatCard, SectionHeader, Tabs,
} from '../ui';

export function ApprovalsView({
  user, onToast, onChanged,
}: {
  user: FinanceUser;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [pending, setPending] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending');
  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectNotes, setRejectNotes] = useState('');

  const canDecide = canApprove(user);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.getApprovals();
      setPending(res.pending);
      setHistory(res.history);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat persetujuan.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { load(); }, [load]);

  const approve = async (item: any) => {
    if (!window.confirm(`Setujui transaksi ${item.transactionNumber} sebesar ${formatRupiah(item.amount)}? Jurnal akan diposting otomatis.`)) return;
    setActingId(item.id);
    try {
      const res = await financeApi.approveTransaction(item.id);
      onToast(`Transaksi ${item.transactionNumber} disetujui dan diposting ke jurnal ${res.journalNumber}.`);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyetujui transaksi.');
    } finally {
      setActingId(null);
    }
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    setActingId(rejectTarget.id);
    try {
      await financeApi.rejectTransaction(rejectTarget.id, rejectNotes || 'Ditolak oleh ' + user.name);
      onToast(`Transaksi ${rejectTarget.transactionNumber} ditolak.`);
      setRejectTarget(null);
      setRejectNotes('');
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menolak transaksi.');
    } finally {
      setActingId(null);
    }
  };

  const approvedCount = history.filter((h: any) => h.status === 'approved').length;
  const rejectedCount = history.filter((h: any) => h.status === 'rejected').length;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Persetujuan Transaksi"
        subtitle="Opsional — aktif bila wajib persetujuan dinyalakan di Pengaturan Sistem. Alur: Bendahara membuat transaksi Draft → mengajukan → Admin memeriksa → disetujui dan jurnal otomatis diposting."
        actions={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Menunggu Persetujuan" value={`${pending.length} transaksi`} icon={Clock} tone="amber" />
        <StatCard compact label="Total Nilai Antrean" value={formatRupiah(pending.reduce((s, p) => s + p.amount, 0))} tone="gold" />
        <StatCard compact label="Disetujui (Riwayat)" value={`${approvedCount} transaksi`} icon={CheckCircle2} tone="emerald" />
        <StatCard compact label="Ditolak (Riwayat)" value={`${rejectedCount} transaksi`} icon={XCircle} tone="rose" />
      </div>

      {!canDecide && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          Peran Anda ({user.roleName}) hanya dapat melihat antrean persetujuan. Keputusan persetujuan dilakukan oleh Super Admin.
        </div>
      )}

      <div className="flex items-center justify-between">
        <Tabs
          tabs={[
            { id: 'pending', label: 'Menunggu Persetujuan', count: pending.length },
            { id: 'history', label: 'Riwayat Keputusan', count: history.length },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'pending' && (
        <Card className="overflow-hidden">
          {loading ? <Loader /> : pending.length === 0 ? (
            <EmptyState title="Tidak ada transaksi menunggu persetujuan" description="Semua transaksi telah diperiksa dan diproses." icon={Inbox} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Transaksi</th>
                    <th className="px-4 py-3 font-semibold">Jenis</th>
                    <th className="px-4 py-3 font-semibold">Kategori / Unit</th>
                    <th className="px-4 py-3 font-semibold">Rekening</th>
                    <th className="px-4 py-3 font-semibold">Pengaju</th>
                    <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                    <th className="px-4 py-3 text-right font-semibold">Keputusan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pending.map((p) => (
                    <tr key={p.id} className="hover:bg-amber-50/20">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-800">{p.transactionNumber}</p>
                        <p className="text-[10px] text-slate-400">{formatDate(p.transactionDate)}</p>
                        <p className="mt-1 max-w-[240px] text-[11px] text-slate-600">{p.description || p.partyName || '-'}</p>
                      </td>
                      <td className="px-4 py-3"><Badge className={TYPE_META[p.transactionType]?.cls}>{TYPE_META[p.transactionType]?.label || p.transactionType}</Badge></td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-700">{p.categoryName || 'Transfer Antar Rekening'}</p>
                        <p className="text-[10px] text-slate-400">{p.unitName || '-'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.financialAccountName || '-'}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-700">{p.createdByName || '-'}</p>
                        <p className="text-[10px] text-slate-400">{formatDateTime(p.submittedAt)}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap text-slate-900">{formatRupiah(p.amount)}</td>
                      <td className="px-4 py-3">
                        {canDecide ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button size="xs" variant="danger" icon={XCircle} disabled={actingId === p.id} onClick={() => { setRejectTarget(p); setRejectNotes(''); }}>Tolak</Button>
                            <Button size="xs" variant="primary" icon={CheckCircle2} loading={actingId === p.id} onClick={() => approve(p)}>Setujui</Button>
                          </div>
                        ) : (
                          <span className="block text-right text-[11px] text-slate-400">Menunggu pejabat berwenang</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'history' && (
        <Card className="overflow-hidden">
          {loading ? <Loader /> : history.length === 0 ? (
            <EmptyState title="Belum ada riwayat keputusan" description="Keputusan persetujuan transaksi akan tampil di sini." icon={History} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Transaksi</th>
                    <th className="px-4 py-3 font-semibold">Jenis</th>
                    <th className="px-4 py-3 font-semibold">Uraian</th>
                    <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                    <th className="px-4 py-3 font-semibold">Keputusan</th>
                    <th className="px-4 py-3 font-semibold">Pejabat</th>
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-slate-700">{h.transactionNumber}</p>
                        <p className="text-[10px] text-slate-400">{formatDate(h.transactionDate)}</p>
                      </td>
                      <td className="px-4 py-2.5"><Badge className={TYPE_META[h.transactionType]?.cls}>{TYPE_META[h.transactionType]?.label || h.transactionType}</Badge></td>
                      <td className="px-4 py-2.5 max-w-[260px]">
                        <p className="truncate text-slate-600">{h.description || '-'}</p>
                        {h.notes && <p className="text-[10px] text-slate-400">Catatan: {h.notes}</p>}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap text-slate-800">{formatRupiah(h.amount)}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={h.status === 'approved' ? 'emerald' : 'rose'}>{h.status === 'approved' ? 'Disetujui' : 'Ditolak'}</Badge>
                        {h.transactionStatus === 'reversed' && <Badge tone="purple" className="ml-1">Dibalik</Badge>}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-700">{h.approverName || '-'}</td>
                      <td className="px-4 py-2.5 text-[10px] text-slate-400 whitespace-nowrap">{formatDateTime(h.decidedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Tolak Transaksi"
        subtitle={rejectTarget ? `${rejectTarget.transactionNumber} — ${formatRupiah(rejectTarget.amount)}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Batal</Button>
            <Button variant="danger" icon={XCircle} loading={actingId === rejectTarget?.id} onClick={submitReject}>Tolak Transaksi</Button>
          </>
        }
      >
        <Field label="Alasan Penolakan">
          <textarea rows={3} value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} placeholder="Contoh: Bukti kuitansi belum lengkap" className={inputCls} />
        </Field>
        <p className="mt-2 text-[11px] text-slate-500">Transaksi yang ditolak tidak diposting ke jurnal dan dapat diperbaiki oleh Bendahara.</p>
      </Modal>
    </div>
  );
}

export default ApprovalsView;
