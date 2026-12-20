import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PiggyBank, Plus, Pencil, RefreshCw, CheckCircle2, AlertTriangle, CalendarRange, Layers, Trash2,
} from 'lucide-react';
import { financeApi } from '../api';
import { BudgetRecord, MasterData, FinanceUser } from '../types';
import { formatRupiah, formatPercent, hasPermission } from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, Loader, EmptyState, StatCard,
  SectionHeader, ProgressBar,
} from '../ui';

interface DetailForm {
  key: string;
  categoryId: string;
  programName: string;
  amount: string;
  notes: string;
}

const newDetail = (): DetailForm => ({
  key: Math.random().toString(36).slice(2), categoryId: '', programName: '', amount: '', notes: '',
});

export function BudgetView({
  user, master, onToast, onChanged,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [list, setList] = useState<BudgetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [unitFilter, setUnitFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetRecord | null>(null);
  const [name, setName] = useState('');
  const [fiscalYearId, setFiscalYearId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [notes, setNotes] = useState('');
  const [details, setDetails] = useState<DetailForm[]>([newDetail()]);
  const [saving, setSaving] = useState(false);

  const canManage = hasPermission(user.permissions, 'budgets.manage', user.roleCode);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.listBudgets({ unit_id: unitFilter });
      setList(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat anggaran.');
    } finally {
      setLoading(false);
    }
  }, [unitFilter, onToast]);

  useEffect(() => { load(); }, [load]);

  const budgetCategories = useMemo(
    () => master.categories.filter((c) => c.categoryType === 'expense' && c.isActive && !c.parentId),
    [master.categories]
  );

  const stats = useMemo(() => {
    const total = list.reduce((s, b) => s + b.totalAmount, 0);
    const realization = list.reduce((s, b) => s + b.realization, 0);
    return {
      total,
      realization,
      remaining: total - realization,
      percentage: total > 0 ? (realization / total) * 100 : 0,
      nearLimit: list.filter((b) => b.percentage >= 80).length,
    };
  }, [list]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setFiscalYearId(master.fiscalYears.find((f) => f.isActive)?.id || master.fiscalYears[0]?.id || '');
    setUnitId('');
    setNotes('');
    setDetails([newDetail()]);
    setModalOpen(true);
  };

  const openEdit = (b: BudgetRecord) => {
    setEditing(b);
    setName(b.name);
    setFiscalYearId(b.fiscalYearId || '');
    setUnitId(b.unitId || '');
    setNotes(b.notes || '');
    setDetails(
      b.details.length > 0
        ? b.details.map((d) => ({
            key: Math.random().toString(36).slice(2),
            categoryId: d.categoryId || '',
            programName: d.programName || '',
            amount: String(d.amount || ''),
            notes: d.notes || '',
          }))
        : [newDetail()]
    );
    setModalOpen(true);
  };

  const submit = async () => {
    if (!name.trim()) { onToast('Nama anggaran wajib diisi.'); return; }
    for (let i = 0; i < details.length; i++) {
      if (!details[i].categoryId) { onToast(`Baris ${i + 1}: kategori wajib dipilih.`); return; }
      if (!(Number(details[i].amount) > 0)) { onToast(`Baris ${i + 1}: nominal anggaran harus lebih dari nol.`); return; }
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(), fiscalYearId: fiscalYearId || null, unitId: unitId || null, notes,
        details: details.map((d) => ({
          categoryId: d.categoryId, programName: d.programName || d.categoryId, amount: Number(d.amount), notes: d.notes,
        })),
      };
      if (editing) {
        await financeApi.updateBudget(editing.id, payload);
        onToast(`Anggaran ${name} berhasil diperbarui.`);
      } else {
        await financeApi.createBudget(payload);
        onToast(`Anggaran ${name} berhasil dibuat.`);
      }
      setModalOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan anggaran.');
    } finally {
      setSaving(false);
    }
  };

  const activeFiscalLabel = master.fiscalYears.find((f) => f.isActive)?.yearLabel || master.fiscalYears[0]?.yearLabel || '-';

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Anggaran"
        subtitle={`Pembuatan anggaran tahunan per unit, kategori, dan program beserta monitoring realisasi. Tahun buku aktif: ${activeFiscalLabel}.`}
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            {canManage && <Button size="sm" icon={Plus} onClick={openCreate}>Buat Anggaran</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard compact label="Total Anggaran" value={formatRupiah(stats.total)} icon={PiggyBank} tone="emerald" />
        <StatCard compact label="Realisasi" value={formatRupiah(stats.realization)} icon={Layers} tone="sky" />
        <StatCard compact label="Sisa Anggaran" value={formatRupiah(stats.remaining)} icon={CalendarRange} tone="gold" />
        <StatCard compact label="Rata-rata Penyerapan" value={formatPercent(stats.percentage)} tone={stats.percentage >= 80 ? 'amber' : 'emerald'} />
        <StatCard compact label="Anggaran Mendekati Batas" value={`${stats.nearLimit} anggaran`} icon={AlertTriangle} tone={stats.nearLimit ? 'rose' : 'emerald'} sub="≥ 80% realisasi" />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)} className={selectCls + ' w-56 text-xs'}>
            <option value="all">Semua Unit Organisasi</option>
            {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <span className="ml-auto text-[11px] text-slate-400">{list.length} anggaran</span>
        </div>
      </Card>

      {loading ? <Loader /> : list.length === 0 ? (
        <Card><EmptyState title="Belum ada anggaran" description="Buat anggaran tahunan berdasarkan unit, kategori, dan program." icon={PiggyBank} action={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Buat Anggaran</Button> : undefined} /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {list.map((b) => (
            <Card key={b.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-bold text-slate-900">{b.name}</h3>
                    <Badge tone="slate">{b.budgetNumber}</Badge>
                    {b.percentage >= 90 ? <Badge tone="rose">Kritis</Badge> : b.percentage >= 80 ? <Badge tone="amber">Mendekati Batas</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {b.unitName || 'Semua Unit'} • Tahun Buku {b.fiscalYearLabel || '-'}
                  </p>
                </div>
                {canManage && (
                  <Button size="xs" variant="secondary" icon={Pencil} onClick={() => openEdit(b)}>Edit</Button>
                )}
              </div>

              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">Realisasi {formatRupiah(b.realization)}</span>
                  <span className={`font-extrabold ${b.percentage >= 90 ? 'text-rose-700' : b.percentage >= 80 ? 'text-amber-700' : 'text-emerald-700'}`}>{formatPercent(b.percentage)}</span>
                </div>
                <ProgressBar value={b.percentage} />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Anggaran {formatRupiah(b.totalAmount)}</span>
                  <span>Sisa <b className="text-slate-700">{formatRupiah(b.remaining)}</b></span>
                </div>
              </div>

              {b.details.length > 0 && (
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Kategori / Program</th>
                        <th className="px-3 py-2 text-right">Anggaran</th>
                        <th className="px-3 py-2 text-right">Realisasi</th>
                        <th className="px-3 py-2 text-right">Sisa</th>
                        <th className="px-3 py-2 text-right">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {b.details.map((d, idx) => (
                        <tr key={d.id || idx}>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-700">{d.categoryName || '-'}</p>
                            <p className="text-[10px] text-slate-400">{d.programName || '-'}</p>
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700">{formatRupiah(d.amount, false)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-sky-700">{formatRupiah(d.realization || 0, false)}</td>
                          <td className="px-3 py-2 text-right text-slate-600">{formatRupiah(d.remaining || 0, false)}</td>
                          <td className={`px-3 py-2 text-right font-bold ${(d.percentage || 0) >= 90 ? 'text-rose-700' : (d.percentage || 0) >= 80 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {formatPercent(d.percentage || 0, 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {b.notes && <p className="mt-2 text-[11px] text-slate-500">Catatan: {b.notes}</p>}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Anggaran — ${editing.budgetNumber}` : 'Buat Anggaran Tahunan'}
        subtitle="Rinci anggaran per kategori/program. Realisasi dihitung otomatis dari transaksi pengeluaran posted."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Anggaran</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nama Anggaran" required className="sm:col-span-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Anggaran Pesantren 2026/2027" className={inputCls} />
            </Field>
            <Field label="Tahun Buku">
              <select value={fiscalYearId} onChange={(e) => setFiscalYearId(e.target.value)} className={selectCls}>
                <option value="">Pilih Tahun Buku</option>
                {master.fiscalYears.map((f) => (
                  <option key={f.id} value={f.id}>{f.yearLabel} {f.isActive ? '(Aktif)' : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Unit Organisasi">
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={selectCls}>
                <option value="">Semua Unit</option>
                {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            <Field label="Catatan" className="sm:col-span-2">
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Rincian Anggaran</h4>
              <span className="text-xs text-slate-500">Total: <b className="text-slate-800">{formatRupiah(details.reduce((s, d) => s + Number(d.amount || 0), 0))}</b></span>
            </div>
            {details.map((d, idx) => (
              <div key={d.key} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                <div className="col-span-12 sm:col-span-3">
                  <Field label={`Kategori (Baris ${idx + 1})`} required>
                    <select value={d.categoryId} onChange={(e) => setDetails(details.map((x) => x.key === d.key ? { ...x, categoryId: e.target.value } : x))} className={selectCls + ' text-xs'}>
                      <option value="">Pilih Kategori</option>
                      {budgetCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="col-span-12 sm:col-span-4">
                  <Field label="Program / Uraian">
                    <input value={d.programName} onChange={(e) => setDetails(details.map((x) => x.key === d.key ? { ...x, programName: e.target.value } : x))} placeholder="Contoh: Program Operasional Pesantren" className={inputCls + ' text-xs'} />
                  </Field>
                </div>
                <div className="col-span-8 sm:col-span-3">
                  <Field label="Nominal (Rp)" required>
                    <input type="number" min={0} step={1000} value={d.amount} onChange={(e) => setDetails(details.map((x) => x.key === d.key ? { ...x, amount: e.target.value } : x))} className={inputCls + ' text-xs'} />
                  </Field>
                </div>
                <div className="col-span-4 flex justify-end sm:col-span-1">
                  {details.length > 1 && (
                    <button type="button" onClick={() => setDetails(details.filter((x) => x.key !== d.key))} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="col-span-12">
                  <input value={d.notes} onChange={(e) => setDetails(details.map((x) => x.key === d.key ? { ...x, notes: e.target.value } : x))} placeholder="Catatan baris (opsional)" className={inputCls + ' py-1.5 text-xs'} />
                </div>
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setDetails([...details, newDetail()])}>Tambah Rincian</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default BudgetView;
