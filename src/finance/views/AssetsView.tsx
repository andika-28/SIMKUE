import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Package, Plus, Pencil, RefreshCw, CheckCircle2, TrendingDown, ShieldCheck, MapPin,
} from 'lucide-react';
import { financeApi } from '../api';
import { AssetRecord, MasterData, FinanceUser } from '../types';
import { formatRupiah, formatDate, todayISO, hasPermission } from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, Loader, EmptyState, StatCard,
  SectionHeader,
} from '../ui';

export function AssetsView({
  user, master, onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [list, setList] = useState<AssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AssetRecord | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [depreciatingId, setDepreciatingId] = useState<string | null>(null);

  const canManage = hasPermission(user.permissions, 'assets.manage', user.roleCode);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await financeApi.listAssets());
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat aset.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => ({
    count: list.length,
    cost: list.reduce((s, a) => s + a.acquisitionCost, 0),
    accumulated: list.reduce((s, a) => s + a.accumulatedDepreciation, 0),
    book: list.reduce((s, a) => s + a.bookValue, 0),
  }), [list]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => `${a.assetCode} ${a.name} ${a.category || ''} ${a.location || ''} ${a.unitName || ''}`.toLowerCase().includes(q));
  }, [list, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      assetCode: '', name: '', category: '', acquisitionDate: todayISO(), acquisitionCost: '',
      fundingSourceId: '', unitId: '', location: '', condition: 'Baik', usefulLifeYears: 5,
      salvageValue: 0, depreciationEnabled: false, status: 'Aktif', notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: AssetRecord) => {
    setEditing(a);
    setForm({
      assetCode: a.assetCode, name: a.name, category: a.category || '', acquisitionDate: a.acquisitionDate || todayISO(),
      acquisitionCost: String(a.acquisitionCost), fundingSourceId: a.fundingSourceId || '',
      unitId: a.unitId || '', location: a.location || '', condition: a.condition,
      usefulLifeYears: a.usefulLifeYears, salvageValue: String(a.salvageValue),
      accumulatedDepreciation: String(a.accumulatedDepreciation),
      depreciationEnabled: a.depreciationEnabled, status: a.status, notes: a.notes || '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (!form.name) { onToast('Nama aset wajib diisi.'); return; }
    if (!(Number(form.acquisitionCost) >= 0)) { onToast('Nilai perolehan tidak valid.'); return; }
    setSaving(true);
    try {
      const payload = {
        assetCode: form.assetCode || undefined, name: form.name, category: form.category || null,
        acquisitionDate: form.acquisitionDate || null, acquisitionCost: Number(form.acquisitionCost || 0),
        fundingSourceId: form.fundingSourceId || null, unitId: form.unitId || null,
        location: form.location || null, condition: form.condition || 'Baik',
        usefulLifeYears: Number(form.usefulLifeYears || 5), salvageValue: Number(form.salvageValue || 0),
        accumulatedDepreciation: Number(form.accumulatedDepreciation || 0),
        depreciationEnabled: !!form.depreciationEnabled, status: form.status || 'Aktif', notes: form.notes || '',
      };
      if (editing) {
        await financeApi.updateAsset(editing.id, payload);
        onToast(`Aset ${editing.assetCode} berhasil diperbarui.`);
      } else {
        const res: any = await financeApi.createAsset(payload);
        onToast(`Aset ${res?.asset?.asset_code || form.name} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await load();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan aset.');
    } finally {
      setSaving(false);
    }
  };

  const depreciate = async (a: AssetRecord) => {
    const additional = Math.max(0, a.suggestedAccumulated - a.accumulatedDepreciation);
    if (additional < 0.01) {
      onToast('Tidak ada tambahan penyusutan untuk periode ini.');
      return;
    }
    if (!window.confirm(`Posting penyusutan aset ${a.assetCode} sebesar ${formatRupiah(additional)} per ${formatDate(todayISO())}?`)) return;
    setDepreciatingId(a.id);
    try {
      const res = await financeApi.depreciateAsset(a.id, todayISO());
      onToast(`Penyusutan diposting melalui jurnal ${res.journalNumber} (akumulasi ${formatRupiah(res.accumulatedDepreciation)}).`);
      await load();
    } catch (e: any) {
      onToast(e.message || 'Gagal memposting penyusutan.');
    } finally {
      setDepreciatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Aset dan Inventaris"
        subtitle="Pencatatan aset tetap pesantren, kondisi, lokasi, sumber dana, dan penyusutan opsional sesuai kebijakan akuntansi."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            {canManage && <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Aset</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Jumlah Aset" value={`${stats.count} unit`} icon={Package} tone="emerald" />
        <StatCard compact label="Total Nilai Perolehan" value={formatRupiah(stats.cost)} tone="sky" />
        <StatCard compact label="Akumulasi Penyusutan" value={formatRupiah(stats.accumulated)} icon={TrendingDown} tone="amber" />
        <StatCard compact label="Total Nilai Buku" value={formatRupiah(stats.book)} icon={ShieldCheck} tone="emerald" />
      </div>

      <Card className="p-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode, nama aset, kategori, lokasi, unit..." className={inputCls + ' max-w-lg text-xs'} />
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : filtered.length === 0 ? (
          <EmptyState title="Belum ada aset tercatat" description="Tambahkan aset tetap dan inventaris pesantren." icon={Package} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode / Nama Aset</th>
                  <th className="px-4 py-3 font-semibold">Kategori</th>
                  <th className="px-4 py-3 font-semibold">Perolehan</th>
                  <th className="px-4 py-3 font-semibold">Unit / Lokasi</th>
                  <th className="px-4 py-3 text-right font-semibold">Nilai Perolehan</th>
                  <th className="px-4 py-3 text-right font-semibold">Penyusutan</th>
                  <th className="px-4 py-3 text-right font-semibold">Nilai Buku</th>
                  <th className="px-4 py-3 font-semibold">Kondisi</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800">{a.name}</p>
                      <p className="text-[10px] text-slate-400">{a.assetCode} • {a.fundingSourceName || '-'}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{a.category || '-'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{a.acquisitionDate ? formatDate(a.acquisitionDate) : '-'}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-700">{a.unitName || '-'}</p>
                      <p className="flex items-center gap-1 text-[10px] text-slate-400"><MapPin className="h-3 w-3" />{a.location || '-'}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-slate-800">{formatRupiah(a.acquisitionCost)}</td>
                    <td className="px-4 py-3 text-right">
                      <p className="font-semibold whitespace-nowrap text-amber-700">{formatRupiah(a.accumulatedDepreciation)}</p>
                      {a.depreciationEnabled ? (
                        <p className="text-[10px] text-slate-400">{formatRupiah(a.monthlyDepreciation, false)}/bln</p>
                      ) : <Badge tone="slate">Nonaktif</Badge>}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap text-emerald-800">{formatRupiah(a.bookValue)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={a.condition === 'Baik' ? 'emerald' : a.condition === 'Rusak' ? 'rose' : 'amber'}>{a.condition}</Badge>
                      <p className="mt-1 text-[10px] text-slate-400">{a.status}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {canManage && (
                          <>
                            <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(a)}>Edit</Button>
                            {a.depreciationEnabled && (
                              <Button size="xs" variant="ghost" icon={TrendingDown} loading={depreciatingId === a.id} onClick={() => depreciate(a)}>Susutkan</Button>
                            )}
                          </>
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
        title={editing ? `Edit Aset — ${editing.assetCode}` : 'Tambah Aset / Inventaris'}
        subtitle="Penyusutan dihitung metode garis lurus berdasarkan masa manfaat dan nilai residu."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Aset</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode Aset">
            <input value={form.assetCode || ''} onChange={(e) => setForm({ ...form, assetCode: e.target.value })} disabled={!!editing} placeholder="Otomatis jika kosong" className={inputCls} />
          </Field>
          <Field label="Nama Aset" required>
            <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Komputer Lab 8 Unit" className={inputCls} />
          </Field>
          <Field label="Kategori Aset">
            <input value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Komputer / Meja dan kursi / Kendaraan" list="asset-categories" className={inputCls} />
            <datalist id="asset-categories">
              {['Komputer', 'Meja dan kursi', 'Peralatan', 'Kendaraan', 'Perlengkapan lainnya'].map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
          <Field label="Tanggal Perolehan">
            <input type="date" value={form.acquisitionDate || ''} onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Nilai Perolehan (Rp)" required>
            <input type="number" min={0} value={form.acquisitionCost || ''} onChange={(e) => setForm({ ...form, acquisitionCost: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Sumber Dana">
            <select value={form.fundingSourceId || ''} onChange={(e) => setForm({ ...form, fundingSourceId: e.target.value })} className={selectCls}>
              <option value="">Pilih Sumber Dana</option>
              {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </Field>
          <Field label="Unit Pengguna">
            <select value={form.unitId || ''} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
              <option value="">Pilih Unit</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Lokasi">
            <input value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Lab Komputer MA" className={inputCls} />
          </Field>
          <Field label="Kondisi">
            <select value={form.condition || 'Baik'} onChange={(e) => setForm({ ...form, condition: e.target.value })} className={selectCls}>
              <option value="Baik">Baik</option>
              <option value="Rusak Ringan">Rusak Ringan</option>
              <option value="Rusak Berat">Rusak Berat</option>
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status || 'Aktif'} onChange={(e) => setForm({ ...form, status: e.target.value })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Dihapuskan">Dihapuskan</option>
              <option value="Hibah">Dihibahkan</option>
            </select>
          </Field>
          <Field label="Masa Manfaat (Tahun)">
            <input type="number" min={0} value={form.usefulLifeYears ?? 5} onChange={(e) => setForm({ ...form, usefulLifeYears: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Nilai Residu (Rp)">
            <input type="number" min={0} value={form.salvageValue ?? 0} onChange={(e) => setForm({ ...form, salvageValue: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Penyusutan">
            <select value={form.depreciationEnabled ? 'ya' : 'tidak'} onChange={(e) => setForm({ ...form, depreciationEnabled: e.target.value === 'ya' })} className={selectCls}>
              <option value="tidak">Tidak Diaktifkan</option>
              <option value="ya">Aktifkan Penyusutan</option>
            </select>
          </Field>
          {editing && (
            <Field label="Akumulasi Penyusutan Saat Ini (Rp)">
              <input type="number" min={0} value={form.accumulatedDepreciation ?? '0'} onChange={(e) => setForm({ ...form, accumulatedDepreciation: e.target.value })} className={inputCls} />
            </Field>
          )}
          <Field label="Catatan" className="sm:col-span-2">
            <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export default AssetsView;
