import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck, Plus, Pencil, RefreshCw, CheckCircle2, Users, Lock, Save, KeyRound, UserCheck,
} from 'lucide-react';
import { financeApi } from '../api';
import { ProfileRecord, RoleRecord, PermissionRecord, MasterData, FinanceUser } from '../types';
import { formatDateTime, hasPermission } from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, Loader, EmptyState,
  SectionHeader, Tabs,
} from '../ui';

export function UsersView({
  user, master, onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('users');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProfileRecord | null>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);

  const [selectedRoleCode, setSelectedRoleCode] = useState('');
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const canManageUsers = user.roleCode === 'super_admin' || hasPermission(user.permissions, 'users.manage', user.roleCode);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [profileRes, accessRes] = await Promise.all([financeApi.getProfiles(), financeApi.getAccess()]);
      setProfiles(profileRes);
      setRoles(accessRes.roles);
      setPermissions(accessRes.permissions);
      if (!selectedRoleCode && accessRes.roles.length > 0) {
        setSelectedRoleCode(accessRes.roles[0].code);
        setDraftPerms(accessRes.roles[0].permissions);
      } else if (selectedRoleCode) {
        const found = accessRes.roles.find((r) => r.code === selectedRoleCode);
        if (found) setDraftPerms(found.permissions);
      }
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat data pengguna.');
    } finally {
      setLoading(false);
    }
  }, [onToast, selectedRoleCode]);

  useEffect(() => { load(); }, [load]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => `${p.fullName} ${p.username} ${p.email || ''} ${p.roleName || ''} ${p.unitName || ''}`.toLowerCase().includes(q));
  }, [profiles, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      username: '', password: '', fullName: '', title: '', roleCode: 'bendahara', unitId: '',
      email: '', phone: '', status: 'Aktif',
    });
    setModalOpen(true);
  };

  const openEdit = (p: ProfileRecord) => {
    setEditing(p);
    setForm({
      username: p.username, fullName: p.fullName, title: p.title || '', roleCode: p.roleCode || 'bendahara',
      unitId: p.unitId || '', email: p.email || '', phone: p.phone || '', status: p.status, password: '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (!form.fullName || !form.roleCode) { onToast('Nama lengkap dan role wajib diisi.'); return; }
    if (!editing && (!form.username || !form.password)) { onToast('Username dan password wajib diisi.'); return; }
    if (form.password && form.password.length < 6) { onToast('Password minimal 6 karakter.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await financeApi.updateProfile(editing.id, {
          fullName: form.fullName, title: form.title || form.roleCode, roleCode: form.roleCode,
          unitId: form.unitId || null, email: form.email || null, phone: form.phone || null,
          status: form.status, password: form.password || undefined,
        });
        onToast(`Pengguna ${form.fullName} berhasil diperbarui.`);
      } else {
        await financeApi.createProfile({
          username: form.username, password: form.password, fullName: form.fullName,
          title: form.title || form.roleCode, roleCode: form.roleCode, unitId: form.unitId || null,
          email: form.email || null, phone: form.phone || null, status: form.status,
        });
        onToast(`Pengguna ${form.fullName} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await load();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan pengguna.');
    } finally {
      setSaving(false);
    }
  };

  const selectRole = (code: string) => {
    setSelectedRoleCode(code);
    const found = roles.find((r) => r.code === code);
    setDraftPerms(found?.permissions || []);
  };

  const togglePerm = (code: string) => {
    setDraftPerms((prev) => prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]);
  };

  const savePermissions = async () => {
    const role = roles.find((r) => r.code === selectedRoleCode);
    if (!role) return;
    setSavingPerms(true);
    try {
      await financeApi.updateRolePermissions(role.id, draftPerms);
      onToast(`Hak akses role ${role.name} berhasil disimpan.`);
      const accessRes = await financeApi.getAccess();
      setRoles(accessRes.roles);
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan hak akses.');
    } finally {
      setSavingPerms(false);
    }
  };

  const currentRole = roles.find((r) => r.code === selectedRoleCode);
  const modules = useMemo(() => {
    const map: Record<string, PermissionRecord[]> = {};
    for (const p of permissions) {
      if (!map[p.module]) map[p.module] = [];
      map[p.module].push(p);
    }
    return map;
  }, [permissions]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pengguna dan Hak Akses"
        subtitle="Manajemen pengguna, role-based access control, dan kombinasi pembatasan unit. Password tidak disimpan secara manual (di-hash dengan scrypt)."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            {canManageUsers && tab === 'users' && <Button size="sm" icon={Plus} onClick={openCreate}>Tambah Pengguna</Button>}
          </>
        }
      />

      <div className="flex items-center justify-between">
        <Tabs
          tabs={[
            { id: 'users', label: 'Daftar Pengguna', count: profiles.length },
            { id: 'roles', label: 'Role & Hak Akses', count: roles.length },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {!canManageUsers && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <Lock className="h-4 w-4 text-slate-400" />
          Hanya Super Admin yang dapat mengelola pengguna dan hak akses. Anda dapat melihat daftar ini dalam mode baca.
        </div>
      )}

      {tab === 'users' && (
        <>
          <Card className="p-4">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, username, email, role, unit..." className={inputCls + ' max-w-lg text-xs'} />
          </Card>
          <Card className="overflow-hidden">
            {loading ? <Loader /> : filteredProfiles.length === 0 ? (
              <EmptyState title="Pengguna tidak ditemukan" icon={Users} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Pengguna</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Unit</th>
                      <th className="px-4 py-3 font-semibold">Kontak</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Login Terakhir</th>
                      {canManageUsers && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProfiles.map((p) => (
                      <tr key={p.id} className="hover:bg-emerald-50/30">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className={`flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-bold ${p.avatarColor}`}>{p.avatarInitials}</div>
                            <div>
                              <p className="font-bold text-slate-800">{p.fullName}</p>
                              <p className="text-[10px] text-slate-400">@{p.username} • {p.title || '-'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge tone={p.roleCode === 'super_admin' ? 'amber' : p.roleCode === 'pimpinan' || p.roleCode === 'direktur' ? 'purple' : p.roleCode === 'auditor' ? 'slate' : 'sky'}>
                            {p.roleName || p.roleCode}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{p.unitName || 'Semua Unit'}</td>
                        <td className="px-4 py-2.5">
                          <p className="text-slate-600">{p.email || '-'}</p>
                          <p className="text-[10px] text-slate-400">{p.phone || '-'}</p>
                        </td>
                        <td className="px-4 py-2.5"><Badge tone={p.status === 'Aktif' ? 'emerald' : 'rose'}>{p.status}</Badge></td>
                        <td className="px-4 py-2.5 text-[10px] text-slate-500">{p.lastLogin || '-'}</td>
                        {canManageUsers && (
                          <td className="px-4 py-2.5 text-right">
                            <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(p)}>Edit</Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[280px_1fr]">
          <Card className="h-fit p-3">
            <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Role Sistem</p>
            <div className="space-y-1">
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRole(r.code)}
                  className={`w-full rounded-lg px-3 py-2.5 text-left transition ${
                    selectedRoleCode === r.code ? 'bg-emerald-800 text-white' : 'hover:bg-emerald-50'
                  }`}
                >
                  <p className={`text-xs font-bold ${selectedRoleCode === r.code ? 'text-white' : 'text-slate-800'}`}>{r.name}</p>
                  <p className={`text-[10px] ${selectedRoleCode === r.code ? 'text-emerald-100' : 'text-slate-500'}`}>{r.code} • {r.permissions.length} izin</p>
                </button>
              ))}
            </div>
            {currentRole && <p className="mt-3 border-t border-slate-100 px-2 pt-2 text-[11px] text-slate-500">{currentRole.description}</p>}
          </Card>

          <Card className="p-4">
            {currentRole && (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Matriks Hak Akses — {currentRole.name}</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">{draftPerms.length} dari {permissions.length} izin dipilih</p>
                  </div>
                  {canManageUsers && (
                    <Button size="sm" icon={Save} loading={savingPerms} onClick={savePermissions}>Simpan Hak Akses</Button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {Object.entries(modules).map(([moduleName, perms]) => (
                    <div key={moduleName} className="rounded-xl border border-slate-200 p-3">
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-emerald-700">{moduleName}</p>
                      <div className="space-y-1.5">
                        {perms.map((p) => (
                          <label key={p.code} className="flex cursor-pointer items-start gap-2 text-[11px]">
                            <input
                              type="checkbox"
                              checked={draftPerms.includes(p.code)}
                              disabled={!canManageUsers}
                              onChange={() => togglePerm(p.code)}
                              className="mt-0.5 h-3.5 w-3.5 accent-emerald-700"
                            />
                            <span className="text-slate-700">{p.name}<span className="block text-[9px] text-slate-400">{p.code}</span></span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                {!canManageUsers && (
                  <p className="mt-3 text-[11px] text-slate-500">Perubahan hak akses hanya dapat dilakukan oleh Super Admin.</p>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Pengguna — ${editing.fullName}` : 'Tambah Pengguna Baru'}
        subtitle="Role dan pembatasan unit menentukan kewenangan pengguna dalam mengakses data keuangan."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={saving} onClick={submit}>Simpan Pengguna</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Username" required>
            <input value={form.username || ''} onChange={(e) => setForm({ ...form, username: e.target.value })} disabled={!!editing} placeholder="bendahara3" className={inputCls} />
          </Field>
          <Field label={editing ? 'Reset Password (Opsional)' : 'Password'} required={!editing} hint="Minimal 6 karakter; akan di-hash otomatis">
            <input type="password" value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={editing ? 'Kosongkan jika tidak diubah' : '••••••'} className={inputCls} />
          </Field>
          <Field label="Nama Lengkap" required>
            <input value={form.fullName || ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Jabatan / Title">
            <input value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Bendahara Pengeluaran" className={inputCls} />
          </Field>
          <Field label="Role" required>
            <select value={form.roleCode || 'bendahara'} onChange={(e) => setForm({ ...form, roleCode: e.target.value })} className={selectCls}>
              {roles.map((r) => <option key={r.id} value={r.code}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Pembatasan Unit (Opsional)" hint="Kosongkan untuk akses semua unit">
            <select value={form.unitId || ''} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
              <option value="">Semua Unit</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Email">
            <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Nomor Telepon">
            <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Status Akun">
            <select value={form.status || 'Aktif'} onChange={(e) => setForm({ ...form, status: e.target.value })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
        </div>
        <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-800">
          <KeyRound className="mr-1 inline h-3.5 w-3.5" />
          Keamanan: password di-hash dengan scrypt + salt unik; sesi menggunakan token HMAC bertanda tangan.
        </div>
      </Modal>
    </div>
  );
}

export default UsersView;
