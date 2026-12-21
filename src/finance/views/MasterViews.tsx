import React, { useMemo, useState } from 'react';
import {
  Tags, Plus, Search, Pencil, CheckCircle2, Layers, Building2, Wallet, BookOpen, Power, Trash2, Lock, AlertTriangle, Users,
} from 'lucide-react';
import { financeApi } from '../api';
import { Category, FundingSource, ExpenseUser, ExpenseUserType, Unit, CoaAccount, MasterData, FinanceUser } from '../types';
import { ACCOUNT_TYPE_LABELS, hasPermission } from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, EmptyState, SectionHeader, Tabs, StatCard,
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FundingSource | null>(null);
  const [form, setForm] = useState<{ code: string; name: string; description: string; isActive: boolean }>({
    code: '', name: '', description: '', isActive: true,
  });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FundingSource | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const canManage = hasPermission(user.permissions, 'funding_sources.manage', user.roleCode);
  const q = search.trim().toLowerCase();
  const list = master.fundingSources.filter((f) => {
    if (statusFilter === 'active' && !f.isActive) return false;
    if (statusFilter === 'inactive' && f.isActive) return false;
    if (q && !`${f.code} ${f.name} ${f.description || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const totalCount = master.fundingSources.length;
  const activeCount = master.fundingSources.filter((f) => f.isActive).length;
  const inactiveCount = totalCount - activeCount;
  const usedCount = master.fundingSources.filter((f) => (f.transactionCount || 0) + (f.assetCount || 0) > 0).length;

  const usageLabel = (f: FundingSource) => {
    const parts: string[] = [];
    if (f.transactionCount) parts.push(`${f.transactionCount} transaksi`);
    if (f.assetCount) parts.push(`${f.assetCount} aset`);
    return parts.join(', ');
  };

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
    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      isActive: form.isActive,
    };
    if (!payload.code || !payload.name) { onToast('Kode dan nama sumber dana wajib diisi.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateFundingSource(editing.id, payload);
        onToast(`Sumber dana ${payload.name} berhasil diperbarui.`);
      } else {
        await financeApi.createFundingSource(payload);
        onToast(`Sumber dana ${payload.name} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan sumber dana.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (f: FundingSource) => {
    setTogglingId(f.id);
    try {
      await financeApi.updateFundingSource(f.id, { isActive: !f.isActive });
      onToast(`Sumber dana ${f.name} ${!f.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      setDeleteTarget((cur) => (cur && cur.id === f.id ? null : cur));
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal mengubah status sumber dana.');
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeApi.deleteFundingSource(deleteTarget.id);
      onToast(`Sumber dana ${deleteTarget.name} berhasil dihapus.`);
      setDeleteTarget(null);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menghapus sumber dana.');
    } finally {
      setDeleting(false);
    }
  };

  const deleteUsage = deleteTarget ? (deleteTarget.transactionCount || 0) + (deleteTarget.assetCount || 0) : 0;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Sumber Dana"
        subtitle="Kelola asal dana penerimaan dan sumber anggaran pengeluaran agar arus dana dapat ditelusuri."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Sumber Dana</Button> : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Sumber Dana" value={`${totalCount} data`} icon={Wallet} tone="emerald" />
        <StatCard compact label="Aktif" value={`${activeCount} data`} tone="sky" />
        <StatCard compact label="Nonaktif" value={`${inactiveCount} data`} tone="slate" />
        <StatCard compact label="Digunakan di Transaksi/Aset" value={`${usedCount} data`} tone="amber" />
      </div>

      {!canManage && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" />
          Hanya Super Admin yang dapat menambah, mengubah, atau menghapus sumber dana. Anda melihat dalam mode baca.
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode, nama, atau deskripsi sumber dana..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')} className={selectCls + ' w-40 text-xs'}>
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
          <span className="ml-auto text-[11px] text-slate-400">{list.length} sumber dana</span>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <EmptyState
            title="Tidak ada sumber dana"
            description={totalCount === 0 ? 'Tambahkan sumber dana untuk mulai mengelompokkan transaksi.' : 'Tidak ada data yang sesuai dengan pencarian atau filter.'}
            icon={Wallet}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Nama Sumber Dana</th>
                  <th className="px-4 py-3 font-semibold">Deskripsi</th>
                  <th className="px-4 py-3 font-semibold">Penggunaan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  {canManage && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((f) => {
                  const used = usageLabel(f);
                  return (
                    <tr key={f.id} className="hover:bg-emerald-50/30">
                      <td className="px-4 py-2.5 font-bold whitespace-nowrap text-slate-700">{f.code}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{f.name}</td>
                      <td className="px-4 py-2.5 max-w-md text-slate-500">{f.description || '-'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                        {used ? <Badge tone="amber">{used}</Badge> : <span className="text-slate-400">Belum dipakai</span>}
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={f.isActive ? 'emerald' : 'slate'}>{f.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                      {canManage && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(f)}>Edit</Button>
                            <Button size="xs" variant="ghost" icon={Power} loading={togglingId === f.id} onClick={() => toggleActive(f)}>
                              {f.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            <Button size="xs" variant="ghost" icon={Trash2} onClick={() => setDeleteTarget(f)} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                              Hapus
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Sumber Dana — ${editing.code}` : 'Tambah Sumber Dana'}
        subtitle="Sumber dana membantu melacak asal penerimaan dan peruntukan anggaran."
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
            <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="FS-09" className={inputCls} />
          </Field>
          <Field label="Nama Sumber Dana" required>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dana BOS" className={inputCls} />
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Keterangan singkat asal atau peruntukan dana" className={inputCls} />
          </Field>
          <Field label="Status">
            <select value={form.isActive ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Sumber Dana"
        subtitle={deleteTarget ? `${deleteTarget.code} — ${deleteTarget.name}` : undefined}
        size="sm"
        footer={
          deleteTarget && deleteUsage > 0 ? (
            <>
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Tutup</Button>
              {deleteTarget.isActive && (
                <Button icon={Power} loading={togglingId === deleteTarget.id} onClick={() => toggleActive(deleteTarget)}>
                  Nonaktifkan Saja
                </Button>
              )}
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
              <Button variant="danger" icon={Trash2} loading={deleting} onClick={confirmDelete}>Hapus Permanen</Button>
            </>
          )
        }
      >
        {deleteTarget && deleteUsage > 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Sumber dana <b>{deleteTarget.name}</b> masih digunakan oleh <b>{usageLabel(deleteTarget)}</b> sehingga tidak dapat dihapus agar riwayat laporan tetap akurat.
              {deleteTarget.isActive ? ' Anda dapat menonaktifkannya agar tidak dipilih pada transaksi baru.' : ' Statusnya saat ini sudah nonaktif.'}
            </p>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-slate-600">
            Anda yakin ingin menghapus sumber dana <b>{deleteTarget?.name}</b> ({deleteTarget?.code})? Tindakan ini tidak dapat dibatalkan.
          </p>
        )}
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
// EXPENSE USERS (UNIT PENGGUNA DANA - KHUSUS PENGELUARAN)
// ==========================================
const EXPENSE_USER_TYPE_META: Record<ExpenseUserType, { label: string; tone: 'purple' | 'sky' | 'emerald' | 'slate' }> = {
  panitia: { label: 'Panitia', tone: 'purple' },
  instansi: { label: 'Instansi', tone: 'sky' },
  bagian: { label: 'Bagian', tone: 'emerald' },
  lainnya: { label: 'Lainnya', tone: 'slate' },
};

export function ExpenseUsersView({ user, master, onToast, onChanged }: CommonProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ExpenseUserType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseUser | null>(null);
  const [form, setForm] = useState<{
    code: string; name: string; userType: ExpenseUserType; unitId: string; description: string; isActive: boolean;
  }>({
    code: '', name: '', userType: 'panitia', unitId: '', description: '', isActive: true,
  });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const canManage = ['super_admin', 'bendahara'].includes(user.roleCode) || hasPermission(user.permissions, 'expense_users.manage', user.roleCode);
  const allItems = master.expenseUsers || [];
  const q = search.trim().toLowerCase();
  const list = allItems.filter((item) => {
    if (typeFilter !== 'all' && item.userType !== typeFilter) return false;
    if (statusFilter === 'active' && !item.isActive) return false;
    if (statusFilter === 'inactive' && item.isActive) return false;
    if (q && !`${item.code} ${item.name} ${item.description || ''} ${item.unitName || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const panitiaCount = allItems.filter((i) => i.userType === 'panitia').length;
  const instansiBagianCount = allItems.filter((i) => i.userType === 'instansi' || i.userType === 'bagian').length;
  const usedCount = allItems.filter((i) => (i.transactionCount || 0) > 0).length;

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', userType: 'panitia', unitId: '', description: '', isActive: true });
    setModalOpen(true);
  };

  const openEdit = (item: ExpenseUser) => {
    setEditing(item);
    setForm({
      code: item.code, name: item.name, userType: item.userType,
      unitId: item.unitId || '', description: item.description || '', isActive: item.isActive,
    });
    setModalOpen(true);
  };

  const submit = async () => {
    const payload = {
      code: form.code.trim() || undefined,
      name: form.name.trim(),
      userType: form.userType,
      unitId: form.unitId || null,
      description: form.description.trim(),
      isActive: form.isActive,
    };
    if (!payload.name) { onToast('Nama unit pengguna dana wajib diisi.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateExpenseUser(editing.id, { ...payload, code: form.code.trim() });
        onToast(`Unit pengguna "${payload.name}" berhasil diperbarui.`);
      } else {
        await financeApi.createExpenseUser(payload);
        onToast(`Unit pengguna "${payload.name}" berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan unit pengguna dana.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: ExpenseUser) => {
    setTogglingId(item.id);
    try {
      await financeApi.updateExpenseUser(item.id, { isActive: !item.isActive });
      onToast(`Unit pengguna "${item.name}" ${!item.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      setDeleteTarget((cur) => (cur && cur.id === item.id ? null : cur));
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal mengubah status unit pengguna dana.');
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeApi.deleteExpenseUser(deleteTarget.id);
      onToast(`Unit pengguna "${deleteTarget.name}" berhasil dihapus.`);
      setDeleteTarget(null);
      await onChanged();
    } catch (e: any) {
      onToast(e.message || 'Gagal menghapus unit pengguna dana.');
    } finally {
      setDeleting(false);
    }
  };

  const deleteUsage = deleteTarget?.transactionCount || 0;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Unit Pengguna Dana"
        subtitle="Master data khusus pencatatan Pengeluaran untuk mencatat panitia, instansi, atau bagian yang menggunakan dana."
        actions={canManage ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Pengguna Dana</Button> : undefined}
      />

      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
        <Users className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Saat mencatat <b>Pengeluaran</b>, Anda dapat memilih <b>Unit / Bagian</b> (mis. MTs / Pesantren) sekaligus <b>Pengguna Dana / Panitia</b> (mis. Panitia Haflah / Instansi tertentu) sehingga kedua data tersimpan dan dapat difilter maupun diekspor terpisah.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Pengguna Dana" value={`${allItems.length} data`} icon={Users} tone="emerald" />
        <StatCard compact label="Panitia" value={`${panitiaCount} data`} tone="purple" />
        <StatCard compact label="Instansi / Bagian" value={`${instansiBagianCount} data`} tone="sky" />
        <StatCard compact label="Dipakai di Pengeluaran" value={`${usedCount} data`} tone="amber" />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode, nama panitia/instansi, unit induk..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | ExpenseUserType)} className={selectCls + ' w-36 text-xs'}>
            <option value="all">Semua Tipe</option>
            <option value="panitia">Panitia</option>
            <option value="instansi">Instansi</option>
            <option value="bagian">Bagian</option>
            <option value="lainnya">Lainnya</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')} className={selectCls + ' w-36 text-xs'}>
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
          <span className="ml-auto text-[11px] text-slate-400">{list.length} data</span>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <EmptyState
            title="Belum ada unit pengguna dana"
            description={allItems.length === 0 ? 'Tambahkan panitia, instansi, atau bagian yang sering menggunakan dana pengeluaran.' : 'Tidak ada data yang sesuai dengan pencarian atau filter.'}
            icon={Users}
            action={canManage && allItems.length === 0 ? <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Pengguna Dana</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Nama Pengguna Dana</th>
                  <th className="px-4 py-3 font-semibold">Tipe</th>
                  <th className="px-4 py-3 font-semibold">Unit / Bagian Induk</th>
                  <th className="px-4 py-3 font-semibold">Deskripsi</th>
                  <th className="px-4 py-3 font-semibold">Penggunaan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  {canManage && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((item) => {
                  const meta = EXPENSE_USER_TYPE_META[item.userType] || EXPENSE_USER_TYPE_META.lainnya;
                  return (
                    <tr key={item.id} className="hover:bg-emerald-50/30">
                      <td className="px-4 py-2.5 font-bold whitespace-nowrap text-slate-700">{item.code}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{item.name}</td>
                      <td className="px-4 py-2.5"><Badge tone={meta.tone}>{meta.label}</Badge></td>
                      <td className="px-4 py-2.5 text-slate-600">{item.unitName || '-'}</td>
                      <td className="px-4 py-2.5 max-w-xs text-slate-500">{item.description || '-'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {item.transactionCount ? <Badge tone="amber">{item.transactionCount} transaksi</Badge> : <span className="text-slate-400">Belum dipakai</span>}
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={item.isActive ? 'emerald' : 'slate'}>{item.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                      {canManage && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(item)}>Edit</Button>
                            <Button size="xs" variant="ghost" icon={Power} loading={togglingId === item.id} onClick={() => toggleActive(item)}>
                              {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            <Button size="xs" variant="ghost" icon={Trash2} onClick={() => setDeleteTarget(item)} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                              Hapus
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Pengguna Dana — ${editing.code}` : 'Tambah Unit Pengguna Dana'}
        subtitle="Dipakai khusus pada form pencatatan Pengeluaran (tidak memengaruhi Pemasukan)."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode" hint="Kosongkan agar dibuat otomatis">
            <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="UP-01" className={inputCls} />
          </Field>
          <Field label="Tipe" required>
            <select value={form.userType} onChange={(e) => setForm({ ...form, userType: e.target.value as ExpenseUserType })} className={selectCls}>
              <option value="panitia">Panitia</option>
              <option value="instansi">Instansi</option>
              <option value="bagian">Bagian</option>
              <option value="lainnya">Lainnya</option>
            </select>
          </Field>
          <Field label="Nama Pengguna Dana" required className="sm:col-span-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Panitia Haflah / Bagian Dapur / Dinas Kesehatan" className={inputCls} />
          </Field>
          <Field label="Unit / Bagian Induk (Opsional)" hint="Otomatis terisi sebagai default saat dipilih di Pengeluaran">
            <select value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
              <option value="">— Semua / Tidak Terikat —</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.isActive ? 'Aktif' : 'Nonaktif'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'Aktif' })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
          <Field label="Deskripsi" className="sm:col-span-2">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Catatan singkat mengenai panitia, instansi, atau bagian ini" className={inputCls} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Unit Pengguna Dana"
        subtitle={deleteTarget ? `${deleteTarget.code} — ${deleteTarget.name}` : undefined}
        size="sm"
        footer={
          deleteTarget && deleteUsage > 0 ? (
            <>
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Tutup</Button>
              {deleteTarget.isActive && (
                <Button icon={Power} loading={togglingId === deleteTarget.id} onClick={() => toggleActive(deleteTarget)}>
                  Nonaktifkan Saja
                </Button>
              )}
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
              <Button variant="danger" icon={Trash2} loading={deleting} onClick={confirmDelete}>Hapus Permanen</Button>
            </>
          )
        }
      >
        {deleteTarget && deleteUsage > 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Unit pengguna <b>{deleteTarget.name}</b> masih digunakan oleh <b>{deleteUsage} transaksi pengeluaran</b> sehingga tidak dapat dihapus agar riwayat pengeluaran tetap utuh.
              {deleteTarget.isActive ? ' Anda dapat menonaktifkannya agar tidak dipilih pada transaksi baru.' : ' Statusnya saat ini sudah nonaktif.'}
            </p>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-slate-600">
            Anda yakin ingin menghapus unit pengguna dana <b>{deleteTarget?.name}</b> ({deleteTarget?.code})? Tindakan ini tidak dapat dibatalkan.
          </p>
        )}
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
