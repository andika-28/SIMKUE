import React, { useMemo, useState } from 'react';
import {
  Tags, Plus, Search, Pencil, CheckCircle2, Layers, Building2, Wallet, BookOpen, Power,
} from 'lucide-react';
import { financeApi } from '../api';
import { Category, FundingSource, Unit, CoaAccount, MasterData, FinanceUser } from '../types';
import { ACCOUNT_TYPE_LABELS, hasPermission } from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, EmptyState, SectionHeader, Tabs,
} from '../ui';

interface CommonProps {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged: () => Promise<void> | void;
}

// ==========================================
// CATEGORIES
// ==========================================
export function CategoriesView({ user, master, onToast, onChanged }: CommonProps) {
  const [tab, setTab] = useState<'income' | 'expense'>('income');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const canManage = hasPermission(user.permissions, 'categories.manage', user.roleCode);

  const byType = master.categories.filter((c) => c.categoryType === tab);
  const parents = byType.filter((c) => !c.parentId);
  const q = search.trim().toLowerCase();

  const childrenOf = (parentId: string) =>
    byType.filter((c) => c.parentId === parentId && (!q || `${c.code} ${c.name}`.toLowerCase().includes(q)));

  const coaOptions = useMemo(() => {
    if (tab === 'income') return master.accounts.filter((a) => !a.isHeader && a.isActive && a.accountType === 'revenue');
    return master.accounts.filter((a) => !a.isHeader && a.isActive && ['expense', 'asset'].includes(a.accountType));
  }, [master.accounts, tab]);

  const openCreate = (parent?: Category) => {
    setEditing(null);
    setForm({
      code: '', name: '', categoryType: tab, parentId: parent ? parent.id : '', coaAccountId: '',
      description: '', isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setForm({
      code: cat.code, name: cat.name, categoryType: cat.categoryType, parentId: cat.parentId || '',
      coaAccountId: cat.coaAccountId || '', description: cat.description || '', isActive: cat.isActive,
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (!form.name || !form.categoryType) { onToast('Nama dan jenis kategori wajib diisi.'); return; }
    if (!form.parentId && !editing) {
      // parent category (no COA required)
    }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateCategory(editing.id, {
          code: form.code, name: form.name, categoryType: form.categoryType,
          parentId: form.parentId || null, coaAccountId: form.coaAccountId || null,
          description: form.description, isActive: form.isActive,
        });
        onToast(`Kategori ${form.name} berhasil diperbarui.`);
      } else {
        await financeApi.createCategory({
          code: form.code || undefined, name: form.name, categoryType: form.categoryType,
          parentId: form.parentId || null, coaAccountId: form.coaAccountId || null,
          description: form.description, isActive: form.isActive,
        });
        onToast(`Kategori ${form.name} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan kategori.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (cat: Category) => {
    try {
      await financeApi.updateCategory(cat.id, {
        code: cat.code, name: cat.name, categoryType: cat.categoryType,
        parentId: cat.parentId || null, coaAccountId: cat.coaAccountId || null,
        description: cat.description || '', isActive: !cat.isActive,
      });
      onToast(`Kategori ${cat.name} ${!cat.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal mengubah status kategori.');
    }
  };

  const visibleParents = parents.filter((p) => !q || `${p.code} ${p.name}`.toLowerCase().includes(q) || childrenOf(p.id).length > 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Kategori Keuangan"
        subtitle="Kelola kategori dan subkategori pemasukan dan pengeluaran beserta pemetaan akun COA-nya."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={() => openCreate()}>Tambah Kategori</Button> : undefined}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs tabs={[{ id: 'income', label: 'Kategori Pemasukan', count: master.categories.filter((c) => c.categoryType === 'income').length }, { id: 'expense', label: 'Kategori Pengeluaran', count: master.categories.filter((c) => c.categoryType === 'expense').length }]} active={tab} onChange={(v) => setTab(v as 'income' | 'expense')} />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kategori..." className={inputCls + ' pl-8 text-xs'} />
        </div>
      </div>

      {visibleParents.length === 0 ? (
        <Card><EmptyState title="Belum ada kategori" description="Tambahkan kategori untuk mulai mencatat transaksi." icon={Tags} /></Card>
      ) : (
        <div className="space-y-4">
          {visibleParents.map((parent) => {
            const children = childrenOf(parent.id);
            return (
              <Card key={parent.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-800">{parent.name}</p>
                      <p className="text-[10px] text-slate-400">{parent.code} • {children.length} subkategori</p>
                    </div>
                    {!parent.isActive && <Badge tone="slate">Nonaktif</Badge>}
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button size="xs" variant="secondary" icon={Plus} onClick={() => openCreate(parent)}>Subkategori</Button>
                      <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(parent)}>Edit</Button>
                      <Button size="xs" variant="ghost" icon={Power} onClick={() => toggleActive(parent)}>{parent.isActive ? 'Nonaktifkan' : 'Aktifkan'}</Button>
                    </div>
                  )}
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-white text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Kode</th>
                      <th className="px-4 py-2.5 font-semibold">Subkategori</th>
                      <th className="px-4 py-2.5 font-semibold">Akun COA Pemetaan</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      {canManage && <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {children.length === 0 ? (
                      <tr><td colSpan={canManage ? 5 : 4} className="px-4 py-4 text-center text-[11px] text-slate-400">Belum ada subkategori.</td></tr>
                    ) : children.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-2.5 font-semibold text-slate-600">{c.code}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{c.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{c.coaCode ? `${c.coaCode} — ${c.coaName}` : <span className="text-amber-600">Belum dipetakan</span>}</td>
                        <td className="px-4 py-2.5"><Badge tone={c.isActive ? 'emerald' : 'slate'}>{c.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                        {canManage && (
                          <td className="px-4 py-2.5 text-right">
                            <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(c)}>Edit</Button>
                            <Button size="xs" variant="ghost" icon={Power} onClick={() => toggleActive(c)}>{c.isActive ? 'Nonaktifkan' : 'Aktifkan'}</Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Kategori Keuangan' : form.parentId ? 'Tambah Subkategori' : 'Tambah Kategori Utama'}
        subtitle="Kategori yang terhubung ke akun COA akan menghasilkan jurnal otomatis saat transaksi diposting."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Kategori</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode Kategori">
            <input value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Otomatis jika kosong" className={inputCls} />
          </Field>
          <Field label="Jenis Kategori" required>
            <select value={form.categoryType || tab} onChange={(e) => setForm({ ...form, categoryType: e.target.value })} className={selectCls}>
              <option value="income">Pemasukan</option>
              <option value="expense">Pengeluaran</option>
            </select>
          </Field>
          <Field label="Nama Kategori" required className="sm:col-span-2">
            <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: SPP / Buku pelajaran" className={inputCls} />
          </Field>
          <Field label="Kategori Induk (Opsional)" hint="Kosongkan untuk membuat kategori utama">
            <select value={form.parentId || ''} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className={selectCls}>
              <option value="">— Kategori Utama —</option>
              {master.categories.filter((c) => !c.parentId && c.categoryType === (form.categoryType || tab) && c.id !== editing?.id).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Akun COA Pemetaan" hint="Wajib untuk subkategori yang dipakai transaksi">
            <select value={form.coaAccountId || ''} onChange={(e) => setForm({ ...form, coaAccountId: e.target.value })} className={selectCls}>
              <option value="">— Pilih Akun COA —</option>
              {((form.categoryType || tab) === 'income'
                ? master.accounts.filter((a) => !a.isHeader && a.isActive && a.accountType === 'revenue')
                : master.accounts.filter((a) => !a.isHeader && a.isActive && ['expense', 'asset'].includes(a.accountType))
              ).map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name} ({ACCOUNT_TYPE_LABELS[a.accountType]})</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.isActive !== false ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
        </div>
        {mappedHint(form, master, coaOptions)}
      </Modal>
    </div>
  );
}

function mappedHint(form: any, master: MasterData, _opts: CoaAccount[]) {
  if (!form.coaAccountId) return null;
  const acc = master.accounts.find((a) => a.id === form.coaAccountId);
  if (!acc) return null;
  return (
    <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-800">
      Jurnal otomatis akan menggunakan akun <b>{acc.code} — {acc.name}</b> ({ACCOUNT_TYPE_LABELS[acc.accountType]}).
    </div>
  );
}

// ==========================================
// FUNDING SOURCES
// ==========================================
export function FundingSourcesView({ user, master, onToast, onChanged }: CommonProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FundingSource | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const canManage = hasPermission(user.permissions, 'funding_sources.manage', user.roleCode);
  const q = search.trim().toLowerCase();
  const list = master.fundingSources.filter((f) => !q || `${f.code} ${f.name}`.toLowerCase().includes(q));

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', description: '', isActive: true });
    setModalOpen(true);
  };
  const openEdit = (f: FundingSource) => {
    setEditing(f);
    setForm({ code: f.code, name: f.name, description: f.description || '', isActive: f.isActive });
    setModalOpen(true);
  };
  const submit = async () => {
    if (!form.code || !form.name) { onToast('Kode dan nama sumber dana wajib diisi.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateFundingSource(editing.id, form);
        onToast(`Sumber dana ${form.name} berhasil diperbarui.`);
      } else {
        await financeApi.createFundingSource(form);
        onToast(`Sumber dana ${form.name} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan sumber dana.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Sumber Dana"
        subtitle="Kelola asal dana penerimaan dan sumber anggaran pengeluaran agar arus dana dapat ditelusuri."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Sumber Dana</Button> : undefined}
      />
      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode atau nama sumber dana..." className={inputCls + ' pl-8 text-xs'} />
        </div>
      </Card>
      <Card className="overflow-hidden">
        {list.length === 0 ? <EmptyState title="Belum ada sumber dana" icon={Wallet} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Nama Sumber Dana</th>
                  <th className="px-4 py-3 font-semibold">Deskripsi</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  {canManage && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((f) => (
                  <tr key={f.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-2.5 font-bold text-slate-700">{f.code}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{f.name}</td>
                    <td className="px-4 py-2.5 text-slate-500 max-w-md">{f.description || '-'}</td>
                    <td className="px-4 py-2.5"><Badge tone={f.isActive ? 'emerald' : 'slate'}>{f.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(f)}>Edit</Button>
                      </td>
                    )}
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
        title={editing ? 'Edit Sumber Dana' : 'Tambah Sumber Dana'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode" required>
            <input value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="FS-09" className={inputCls} />
          </Field>
          <Field label="Nama Sumber Dana" required>
            <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dana BOS" className={inputCls} />
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Status">
            <select value={form.isActive !== false ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}

// ==========================================
// ORGANIZATIONAL UNITS
// ==========================================
export function UnitsView({ user, master, onToast, onChanged }: CommonProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const canManage = hasPermission(user.permissions, 'units.manage', user.roleCode);
  const q = search.trim().toLowerCase();
  const list = master.units.filter((u) => !q || `${u.code} ${u.name}`.toLowerCase().includes(q));

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', unitType: 'unit', parentId: '', isActive: true });
    setModalOpen(true);
  };
  const openEdit = (u: Unit) => {
    setEditing(u);
    setForm({ code: u.code, name: u.name, unitType: u.unitType, parentId: u.parentId || '', isActive: u.isActive });
    setModalOpen(true);
  };
  const submit = async () => {
    if (!form.code || !form.name) { onToast('Kode dan nama unit wajib diisi.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateUnit(editing.id, { ...form, parentId: form.parentId || null });
        onToast(`Unit ${form.name} berhasil diperbarui.`);
      } else {
        await financeApi.createUnit({ ...form, parentId: form.parentId || null });
        onToast(`Unit ${form.name} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan unit.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Unit Organisasi"
        subtitle="Struktur unit keuangan pesantren bersifat fleksibel; unit tambahan dapat dibuat tanpa mengubah struktur database."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Unit</Button> : undefined}
      />
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
        <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Unit saat ini mencakup Pesantren, Madrasah Tsanawiyah (MTs), dan Madrasah Aliyah (MA). Laporan dan anggaran dapat difilter per unit.</p>
      </div>
      <Card className="p-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari unit..." className={inputCls + ' max-w-md text-xs'} />
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((u) => {
          const parent = master.units.find((p) => p.id === u.parentId);
          const txCount = 0;
          void txCount;
          return (
            <Card key={u.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{u.name}</p>
                    <p className="text-[10px] text-slate-500">Kode {u.code} • {u.unitType}</p>
                  </div>
                </div>
                <Badge tone={u.isActive ? 'emerald' : 'slate'}>{u.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
              </div>
              <p className="mt-3 text-xs text-slate-500">Unit induk: <b className="text-slate-700">{parent ? parent.name : '—'}</b></p>
              {canManage && (
                <div className="mt-3 flex gap-1.5">
                  <Button size="xs" variant="secondary" icon={Pencil} onClick={() => openEdit(u)}>Edit Unit</Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Unit Organisasi' : 'Tambah Unit Organisasi'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Unit</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode Unit" required>
            <input value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="unit / MA / MTS" className={inputCls} />
          </Field>
          <Field label="Nama Unit" required>
            <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Tipe Unit">
            <select value={form.unitType || 'unit'} onChange={(e) => setForm({ ...form, unitType: e.target.value })} className={selectCls}>
              <option value="unit">Unit</option>
              <option value="induk">Unit Induk</option>
            </select>
          </Field>
          <Field label="Unit Induk">
            <select value={form.parentId || ''} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className={selectCls}>
              <option value="">— Tidak Ada —</option>
              {master.units.filter((u) => u.id !== editing?.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.isActive !== false ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}

// ==========================================
// CHART OF ACCOUNTS (COA)
// ==========================================
export function CoaView({ user, master, onToast, onChanged }: CommonProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CoaAccount | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const canManage = hasPermission(user.permissions, 'accounts.manage', user.roleCode);

  const q = search.trim().toLowerCase();
  const list = master.accounts.filter((a) => {
    if (typeFilter !== 'all' && a.accountType !== typeFilter) return false;
    if (q && !`${a.code} ${a.name} ${a.parentName || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', accountType: 'asset', normalBalance: 'debit', parentId: '', isHeader: false, isActive: true, description: '' });
    setModalOpen(true);
  };
  const openEdit = (a: CoaAccount) => {
    setEditing(a);
    setForm({
      code: a.code, name: a.name, accountType: a.accountType, normalBalance: a.normalBalance,
      parentId: a.parentId || '', isHeader: a.isHeader, isActive: a.isActive, description: a.description || '',
    });
    setModalOpen(true);
  };
  const submit = async () => {
    if (!form.code || !form.name) { onToast('Kode dan nama akun wajib diisi.'); return; }
    setSaving(true);
    try {
      const payload = { ...form, parentId: form.parentId || null };
      if (editing) {
        await financeApi.updateAccount(editing.id, payload);
        onToast(`Akun COA ${form.code} berhasil diperbarui.`);
      } else {
        await financeApi.createAccount(payload);
        onToast(`Akun COA ${form.code} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan akun COA.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Chart of Accounts (COA)"
        subtitle="Struktur akun akuntansi yang dapat dikonfigurasi: Aset, Kewajiban, Aset Neto, Pendapatan, Beban Program, Beban Operasional, dan Beban Lainnya."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Akun COA</Button> : undefined}
      />
      <Card className="p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode atau nama akun..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={selectCls + ' w-48 text-xs'}>
            <option value="all">Semua Kelompok</option>
            <option value="asset">Aset (1000)</option>
            <option value="liability">Kewajiban (2000)</option>
            <option value="net_asset">Aset Neto (3000)</option>
            <option value="revenue">Pendapatan (4000)</option>
            <option value="expense">Beban (5000/6000/7000)</option>
          </select>
          <span className="ml-auto self-center text-[11px] text-slate-400">{list.length} akun</span>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode</th>
                <th className="px-4 py-3 font-semibold">Nama Akun</th>
                <th className="px-4 py-3 font-semibold">Kelompok</th>
                <th className="px-4 py-3 font-semibold">Saldo Normal</th>
                <th className="px-4 py-3 font-semibold">Induk</th>
                <th className="px-4 py-3 font-semibold">Tipe</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {canManage && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((a) => (
                <tr key={a.id} className={`${a.isHeader ? 'bg-slate-50/70 font-bold' : ''} hover:bg-emerald-50/30`}>
                  <td className="px-4 py-2.5 font-bold text-slate-700">{a.code}</td>
                  <td className={`px-4 py-2.5 ${a.isHeader ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{a.parentCode ? <span className="mr-2 text-slate-300">└</span> : null}{a.name}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={a.accountType === 'asset' ? 'emerald' : a.accountType === 'liability' ? 'purple' : a.accountType === 'revenue' ? 'sky' : a.accountType === 'expense' ? 'rose' : 'amber'}>
                      {ACCOUNT_TYPE_LABELS[a.accountType] || a.accountType}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{a.normalBalance === 'debit' ? 'Debit' : 'Kredit'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{a.parentCode || '-'}</td>
                  <td className="px-4 py-2.5">{a.isHeader ? <Badge tone="slate">Header</Badge> : <Badge tone="emerald">Posting</Badge>}</td>
                  <td className="px-4 py-2.5"><Badge tone={a.isActive ? 'emerald' : 'slate'}>{a.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                  {canManage && (
                    <td className="px-4 py-2.5 text-right">
                      <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(a)}>Edit</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Akun COA' : 'Tambah Akun COA'}
        subtitle="Akun header digunakan untuk pengelompokan laporan dan tidak dapat diposting jurnal."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Akun</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode Akun" required>
            <input value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="8100" className={inputCls} />
          </Field>
          <Field label="Kelompok Akun" required>
            <select
              value={form.accountType || 'asset'}
              onChange={(e) => {
                const t = e.target.value;
                setForm({ ...form, accountType: t, normalBalance: ['asset', 'expense'].includes(t) ? 'debit' : 'credit' });
              }}
              className={selectCls}
            >
              <option value="asset">Aset</option>
              <option value="liability">Kewajiban</option>
              <option value="net_asset">Aset Neto</option>
              <option value="revenue">Pendapatan</option>
              <option value="expense">Beban</option>
            </select>
          </Field>
          <Field label="Nama Akun" required className="sm:col-span-2">
            <input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Saldo Normal">
            <select value={form.normalBalance || 'debit'} onChange={(e) => setForm({ ...form, normalBalance: e.target.value })} className={selectCls}>
              <option value="debit">Debit</option>
              <option value="credit">Kredit</option>
            </select>
          </Field>
          <Field label="Akun Induk">
            <select value={form.parentId || ''} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className={selectCls}>
              <option value="">— Tidak Ada —</option>
              {master.accounts.filter((a) => a.isHeader && a.id !== editing?.id).map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Tipe Akun">
            <select value={form.isHeader ? 'header' : 'posting'} onChange={(e) => setForm({ ...form, isHeader: e.target.value === 'header' })} className={selectCls}>
              <option value="posting">Akun Posting</option>
              <option value="header">Akun Header</option>
            </select>
          </Field>
          <Field label="Status">
            <select value={form.isActive !== false ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export default CategoriesView;
