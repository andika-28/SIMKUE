import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Paperclip, Search, RefreshCw, Eye, Trash2, Upload, FileText, Download, ShieldCheck,
  Settings, Building2, CalendarRange, Save, CheckCircle2, Plus, Power, Lock,
} from 'lucide-react';
import { financeApi } from '../api';
import {
  AttachmentMeta, AuditLogRecord, MasterData, FinanceUser, TransactionRecord, FiscalYear,
} from '../types';
import {
  formatDateTime, formatDate, formatNumber, todayISO, fileToDataUrl, hasPermission, downloadFile, csvEscape,
} from '../format';
import {
  Card, Button, Badge, Modal, Field, inputCls, selectCls, Loader, EmptyState,
  StatCard, SectionHeader, Tabs,
} from '../ui';

// ==========================================
// ATTACHMENTS / DOKUMEN & LAMPIRAN
// ==========================================
export function AttachmentsView({
  user, onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [list, setList] = useState<AttachmentMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [form, setForm] = useState({ transactionId: '', file: null as File | null });
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const canManage = hasPermission(user.permissions, 'attachments.manage', user.roleCode);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await financeApi.listAttachments());
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat dokumen.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => `${a.fileName} ${a.transactionNumber || ''} ${a.transactionDescription || ''} ${a.uploadedByName || ''}`.toLowerCase().includes(q));
  }, [list, search]);

  const openUpload = async () => {
    setForm({ transactionId: '', file: null });
    setModalOpen(true);
    try {
      const txs = await financeApi.listTransactions({ limit: 150 });
      setTransactions(txs);
    } catch {
      setTransactions([]);
    }
  };

  const submitUpload = async () => {
    if (!form.transactionId) { onToast('Pilih transaksi terkait dokumen.'); return; }
    if (!form.file) { onToast('Pilih file yang akan diunggah.'); return; }
    if (form.file.size > 4 * 1024 * 1024) { onToast('Ukuran file melebihi batas 4MB.'); return; }
    setSaving(true);
    try {
      const data = await fileToDataUrl(form.file);
      await financeApi.createAttachment({ transactionId: form.transactionId, ...data });
      onToast(`Dokumen ${form.file.name} berhasil diunggah.`);
      setModalOpen(false);
      await load();
    } catch (e: any) {
      onToast(e.message || 'Gagal mengunggah dokumen.');
    } finally {
      setSaving(false);
    }
  };

  const openAttachment = async (att: AttachmentMeta) => {
    setActingId(att.id);
    try {
      const res = await financeApi.getAttachment(att.id);
      if (res.dataUrl.startsWith('data:image') || res.mimeType === 'application/pdf') {
        const w = window.open('', '_blank');
        if (w) {
          w.document.write(`<title>${res.fileName}</title><iframe src="${res.dataUrl}" style="border:0;width:100%;height:100vh"></iframe>`);
          w.document.close();
        }
      } else {
        const a = document.createElement('a');
        a.href = res.dataUrl;
        a.download = res.fileName;
        a.click();
      }
    } catch (e: any) {
      onToast(e.message || 'Gagal membuka dokumen.');
    } finally {
      setActingId(null);
    }
  };

  const handleDelete = async (att: AttachmentMeta) => {
    if (!window.confirm(`Hapus dokumen ${att.fileName}?`)) return;
    try {
      await financeApi.deleteAttachment(att.id);
      onToast('Dokumen berhasil dihapus.');
      await load();
    } catch (e: any) {
      onToast(e.message || 'Gagal menghapus dokumen.');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Dokumen dan Lampiran"
        subtitle="Seluruh bukti pendukung transaksi (kuitansi, bukti transfer, nota) tersimpan privat dan dapat ditelusuri sampai transaksi sumbernya."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            {canManage && <Button size="sm" icon={Upload} onClick={openUpload}>Unggah Dokumen</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Dokumen" value={`${list.length} file`} icon={Paperclip} tone="emerald" />
        <StatCard compact label="Transaksi Terdokumentasi" value={`${new Set(list.map((a) => a.transactionId).filter(Boolean)).size} transaksi`} icon={FileText} tone="sky" />
        <StatCard compact label="Total Ukuran" value={`${formatNumber(list.reduce((s, a) => s + (a.fileSize || 0), 0) / 1024, 1)} KB`} icon={Upload} tone="slate" />
        <StatCard compact label="Dokumen Bulan Ini" value={`${list.filter((a) => new Date(a.createdAt || '').getMonth() === new Date().getMonth()).length} file`} icon={ShieldCheck} tone="emerald" />
      </div>

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama file, transaksi, deskripsi, pengunggah..." className={inputCls + ' pl-8 text-xs'} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : filtered.length === 0 ? (
          <EmptyState title="Belum ada dokumen" description="Lampiran bukti yang diunggah pada transaksi akan tampil di sini." icon={Paperclip} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nama File</th>
                  <th className="px-4 py-3 font-semibold">Transaksi</th>
                  <th className="px-4 py-3 font-semibold">Tipe / Ukuran</th>
                  <th className="px-4 py-3 font-semibold">Diunggah Oleh</th>
                  <th className="px-4 py-3 font-semibold">Waktu</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((att) => (
                  <tr key={att.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <p className="font-semibold text-slate-800">{att.fileName}</p>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-700">{att.transactionNumber || '-'}</p>
                      <p className="max-w-[220px] truncate text-[10px] text-slate-400">{att.transactionDescription || '-'}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      <p>{att.mimeType || 'file'}</p>
                      <p className="text-[10px] text-slate-400">{formatNumber((att.fileSize || 0) / 1024, 1)} KB</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{att.uploadedByName || '-'}</td>
                    <td className="px-4 py-2.5 text-[10px] text-slate-500 whitespace-nowrap">{formatDateTime(att.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="xs" variant="ghost" icon={Eye} loading={actingId === att.id} onClick={() => openAttachment(att)}>Buka</Button>
                        {canManage && <Button size="xs" variant="ghost" icon={Trash2} onClick={() => handleDelete(att)}>Hapus</Button>}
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
        title="Unggah Dokumen Bukti"
        subtitle="File disimpan privat dan terhubung ke transaksi asal untuk kebutuhan audit."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button icon={Upload} loading={saving} onClick={submitUpload}>Unggah</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Transaksi Terkait" required>
            <select value={form.transactionId} onChange={(e) => setForm({ ...form, transactionId: e.target.value })} className={selectCls}>
              <option value="">Pilih Transaksi</option>
              {transactions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.transactionNumber} — {formatDate(t.transactionDate)} — {t.description || t.categoryName || t.transactionType}
                </option>
              ))}
            </select>
          </Field>
          <Field label="File Bukti (maks 4MB)" required>
            <input
              type="file"
              onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
              className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border file:border-emerald-200 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
            />
            {form.file && <p className="mt-1 text-[11px] text-slate-500">{form.file.name} • {formatNumber(form.file.size / 1024, 1)} KB</p>}
          </Field>
        </div>
      </Modal>
    </div>
  );
}

// ==========================================
// AUDIT TRAIL
// ==========================================
const AUDIT_ACTIONS = [
  'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'CHANGE_PASSWORD',
  'CREATE_TRANSACTION', 'UPDATE_TRANSACTION', 'SUBMIT_TRANSACTION', 'APPROVE_TRANSACTION',
  'REJECT_TRANSACTION', 'POST_TRANSACTION', 'REVERSE_TRANSACTION', 'DELETE_TRANSACTION',
  'CREATE_MANUAL_JOURNAL', 'REVERSE_JOURNAL', 'ADJUST_BALANCE', 'BANK_RECONCILIATION',
  'CREATE_BUDGET', 'UPDATE_BUDGET', 'CREATE_ASSET', 'UPDATE_ASSET', 'DEPRECIATE_ASSET',
  'CREATE_CATEGORY', 'UPDATE_CATEGORY', 'CREATE_FINANCIAL_ACCOUNT', 'UPDATE_FINANCIAL_ACCOUNT',
  'UPDATE_ROLE_PERMISSIONS', 'UPDATE_SETTING', 'CREATE_USER', 'UPDATE_USER', 'UPLOAD_ATTACHMENT',
];

export function AuditTrailView({
  onToast,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
}) {
  const [list, setList] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.listAuditLogs({ search, action, from, to, limit: 300 });
      setList(res);
    } catch (e: any) {
      setError(e.message || 'Gagal memuat audit trail.');
      setList([]);
    } finally {
      setLoading(false);
    }
  }, [search, action, from, to]);

  useEffect(() => { load(); }, [load]);

  const actionTone = (act: string) => {
    if (act.includes('LOGIN_FAILED') || act.includes('REJECT') || act.includes('DELETE')) return 'rose';
    if (act.includes('APPROVE') || act.includes('POST') || act.includes('LOGIN_SUCCESS')) return 'emerald';
    if (act.includes('REVERSE')) return 'purple';
    if (act.includes('UPDATE')) return 'amber';
    return 'sky';
  };

  const exportCsv = () => {
    const header = 'waktu,pengguna,username,aksi,entitas,entity_id,detail,ip\n';
    const lines = list.map((l) => [formatDateTime(l.createdAt), l.userName || '', l.username || '', l.action, l.entityType || '', l.entityId || '', l.details || '', l.ipAddress || ''].map(csvEscape).join(','));
    downloadFile(`audit-trail-${todayISO()}.csv`, '\uFEFF' + header + lines.join('\n'), 'text/csv;charset=utf-8');
    onToast('Audit trail diekspor ke CSV.');
  };

  if (error) {
    return (
      <Card className="p-8 text-center">
        <Lock className="mx-auto mb-2 h-7 w-7 text-slate-400" />
        <h3 className="text-sm font-bold text-slate-700">Akses Audit Trail Terbatas</h3>
        <p className="mt-1 text-xs text-slate-500">{error}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Audit Trail"
        subtitle="Semua aktivitas penting tercatat: login, pembuatan dan perubahan transaksi, persetujuan, jurnal, pengaturan, dan pengguna. Audit trail tidak dapat diubah atau dihapus."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Muat ulang</Button>
            <Button size="sm" variant="secondary" icon={Download} onClick={exportCsv}>Ekspor CSV</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Log Ditampilkan" value={`${list.length} entri`} icon={FileText} tone="slate" />
        <StatCard compact label="Transaksi & Persetujuan" value={`${list.filter((l) => /TRANSACTION/.test(l.action)).length} entri`} icon={ShieldCheck} tone="emerald" />
        <StatCard compact label="Jurnal & Penyesuaian" value={`${list.filter((l) => /JOURNAL|BALANCE|RECONCILIATION/.test(l.action)).length} entri`} icon={Settings} tone="sky" />
        <StatCard compact label="Login & Keamanan" value={`${list.filter((l) => /LOGIN|PASSWORD|LOGOUT/.test(l.action)).length} entri`} icon={Lock} tone="amber" />
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Cari aksi, detail, pengguna, entitas..." className={inputCls + ' pl-8 text-xs'} />
          </div>
          <select value={action} onChange={(e) => setAction(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Aksi</option>
            {Array.from(new Set([...AUDIT_ACTIONS, ...list.map((l) => l.action)])).sort().map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' text-xs'} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' text-xs'} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? <Loader /> : list.length === 0 ? (
          <EmptyState title="Tidak ada log audit" description="Aktivitas pengguna akan tercatat di sini secara otomatis." icon={ShieldCheck} />
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Waktu</th>
                  <th className="px-4 py-3 font-semibold">Pengguna</th>
                  <th className="px-4 py-3 font-semibold">Aksi</th>
                  <th className="px-4 py-3 font-semibold">Entitas</th>
                  <th className="px-4 py-3 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 whitespace-nowrap text-[10px] text-slate-500">{formatDateTime(l.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-700">{l.userName || 'Sistem'}</p>
                      {l.username && <p className="text-[10px] text-slate-400">@{l.username}</p>}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={actionTone(l.action) as any}>{l.action}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      <p>{l.entityType || '-'}</p>
                      {l.entityId && <p className="max-w-[120px] truncate text-[10px] text-slate-400">{l.entityId}</p>}
                    </td>
                    <td className="px-4 py-2.5 max-w-[420px] text-slate-600">{l.details || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// ==========================================
// SETTINGS
// ==========================================
export function SettingsView({
  user, master, onToast, onChanged,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [tab, setTab] = useState('institution');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [institution, setInstitution] = useState<any>(master.settings?.institution || {});
  const [config, setConfig] = useState<any>(master.settings?.finance_config || {});
  const [fiscalForm, setFiscalForm] = useState({ yearLabel: '', startDate: '', endDate: '', isActive: false });
  const [fiscalSaving, setFiscalSaving] = useState(false);

  const canManage = user.roleCode === 'super_admin' || hasPermission(user.permissions, 'settings.manage', user.roleCode);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.getSettings();
      if (res.institution) setInstitution(res.institution);
      if (res.finance_config) setConfig(res.finance_config);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat pengaturan.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { loadSettings(); }, [loadSettings]);

  const saveInstitution = async () => {
    if (!institution.name) { onToast('Nama pesantren wajib diisi.'); return; }
    setSaving(true);
    try {
      await financeApi.updateSetting('institution', institution);
      onToast('Identitas pesantren berhasil disimpan.');
      await onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan identitas.');
    } finally {
      setSaving(false);
    }
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      await financeApi.updateSetting('finance_config', {
        approval_required: !!config.approval_required,
        low_balance_threshold: Number(config.low_balance_threshold || 1000000),
        budget_warning_threshold: Number(config.budget_warning_threshold || 80),
        fiscal_year: config.fiscal_year || '2026/2027',
      });
      onToast('Parameter sistem berhasil disimpan.');
      await onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan parameter.');
    } finally {
      setSaving(false);
    }
  };

  const addFiscalYear = async () => {
    if (!fiscalForm.yearLabel || !fiscalForm.startDate || !fiscalForm.endDate) {
      onToast('Label dan rentang tanggal tahun buku wajib diisi.'); return;
    }
    setFiscalSaving(true);
    try {
      await financeApi.createFiscalYear(fiscalForm);
      onToast(`Tahun buku ${fiscalForm.yearLabel} berhasil ditambahkan.`);
      setFiscalForm({ yearLabel: '', startDate: '', endDate: '', isActive: false });
      await onChanged?.();
      await loadSettings();
    } catch (e: any) {
      onToast(e.message || 'Gagal menambah tahun buku.');
    } finally {
      setFiscalSaving(false);
    }
  };

  const updateFiscal = async (fy: FiscalYear, patch: any) => {
    try {
      await financeApi.updateFiscalYear(fy.id, patch);
      onToast(`Tahun buku ${fy.yearLabel} berhasil diperbarui.`);
      await onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal memperbarui tahun buku.');
    }
  };

  if (loading) return <Loader />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pengaturan Sistem"
        subtitle="Konfigurasi identitas pesantren, tahun buku, alur persetujuan transaksi, dan ambang peringatan keuangan."
      />

      {!canManage && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <Lock className="h-4 w-4 text-slate-400" />
          Hanya Super Admin yang dapat mengubah pengaturan sistem. Anda melihat dalam mode baca.
        </div>
      )}

      <Tabs
        tabs={[
          { id: 'institution', label: 'Identitas Pesantren' },
          { id: 'fiscal', label: 'Tahun Buku', count: master.fiscalYears.length },
          { id: 'config', label: 'Alur Persetujuan & Parameter' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'institution' && (
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">Identitas Pesantren</h3>
            <Badge tone="slate">Tampil di kop laporan</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nama Lengkap Pesantren" required>
              <input disabled={!canManage} value={institution.name || ''} onChange={(e) => setInstitution({ ...institution, name: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nama Singkat">
              <input disabled={!canManage} value={institution.shortName || ''} onChange={(e) => setInstitution({ ...institution, shortName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Alamat" className="sm:col-span-2">
              <textarea disabled={!canManage} rows={2} value={institution.address || ''} onChange={(e) => setInstitution({ ...institution, address: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Telepon">
              <input disabled={!canManage} value={institution.phone || ''} onChange={(e) => setInstitution({ ...institution, phone: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Email">
              <input disabled={!canManage} value={institution.email || ''} onChange={(e) => setInstitution({ ...institution, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Website">
              <input disabled={!canManage} value={institution.website || ''} onChange={(e) => setInstitution({ ...institution, website: e.target.value })} className={inputCls} />
            </Field>
            <Field label="URL Logo">
              <input disabled={!canManage} value={institution.logoUrl || ''} onChange={(e) => setInstitution({ ...institution, logoUrl: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nama Pimpinan">
              <input disabled={!canManage} value={institution.leaderName || ''} onChange={(e) => setInstitution({ ...institution, leaderName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nama Bendahara">
              <input disabled={!canManage} value={institution.treasurerName || ''} onChange={(e) => setInstitution({ ...institution, treasurerName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="NSM">
              <input disabled={!canManage} value={institution.nsm || ''} onChange={(e) => setInstitution({ ...institution, nsm: e.target.value })} className={inputCls} />
            </Field>
            <Field label="NPSN">
              <input disabled={!canManage} value={institution.npsn || ''} onChange={(e) => setInstitution({ ...institution, npsn: e.target.value })} className={inputCls} />
            </Field>
            <Field label="SK Kemenag" className="sm:col-span-2">
              <input disabled={!canManage} value={institution.kemenagSk || ''} onChange={(e) => setInstitution({ ...institution, kemenagSk: e.target.value })} className={inputCls} />
            </Field>
          </div>
          {canManage && (
            <div className="mt-4 flex justify-end">
              <Button icon={Save} loading={saving} onClick={saveInstitution}>Simpan Identitas</Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'fiscal' && (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Tahun Buku</h3>
              <p className="text-[11px] text-slate-500">Hanya satu tahun buku yang dapat aktif pada satu waktu.</p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Tahun Buku</th>
                  <th className="px-4 py-2.5 font-semibold">Mulai</th>
                  <th className="px-4 py-2.5 font-semibold">Selesai</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  {canManage && <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {master.fiscalYears.map((fy) => (
                  <tr key={fy.id}>
                    <td className="px-4 py-2.5 font-bold text-slate-800">{fy.yearLabel}</td>
                    <td className="px-4 py-2.5 text-slate-600">{formatDate(fy.startDate)}</td>
                    <td className="px-4 py-2.5 text-slate-600">{formatDate(fy.endDate)}</td>
                    <td className="px-4 py-2.5 flex flex-wrap gap-1">
                      {fy.isActive && <Badge tone="emerald">Aktif</Badge>}
                      {fy.isClosed && <Badge tone="rose">Ditutup</Badge>}
                      {!fy.isActive && !fy.isClosed && <Badge tone="slate">Nonaktif</Badge>}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        {!fy.isActive && <Button size="xs" variant="secondary" icon={Power} onClick={() => updateFiscal(fy, { isActive: true, isClosed: false })}>Aktifkan</Button>}
                        {fy.isActive && <Button size="xs" variant="ghost" icon={Lock} onClick={() => updateFiscal(fy, { isClosed: true })}>Tutup Buku</Button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {canManage && (
            <Card className="p-4">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Tambah Tahun Buku</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <Field label="Label Tahun Buku" required>
                  <input value={fiscalForm.yearLabel} onChange={(e) => setFiscalForm({ ...fiscalForm, yearLabel: e.target.value })} placeholder="2027/2028" className={inputCls} />
                </Field>
                <Field label="Tanggal Mulai" required>
                  <input type="date" value={fiscalForm.startDate} onChange={(e) => setFiscalForm({ ...fiscalForm, startDate: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Tanggal Selesai" required>
                  <input type="date" value={fiscalForm.endDate} onChange={(e) => setFiscalForm({ ...fiscalForm, endDate: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Status">
                  <select value={fiscalForm.isActive ? 'aktif' : 'nonaktif'} onChange={(e) => setFiscalForm({ ...fiscalForm, isActive: e.target.value === 'aktif' })} className={selectCls}>
                    <option value="nonaktif">Nonaktif</option>
                    <option value="aktif">Aktifkan</option>
                  </select>
                </Field>
              </div>
              <div className="mt-3 flex justify-end">
                <Button icon={Plus} loading={fiscalSaving} onClick={addFiscalYear}>Tambah Tahun Buku</Button>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'config' && (
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Settings className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">Alur Persetujuan & Parameter Keuangan</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={config.approval_required !== false}
                  onChange={(e) => setConfig({ ...config, approval_required: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-800">Wajibkan Alur Persetujuan Transaksi</span>
                  <span className="block text-[11px] text-slate-500">
                    Bila aktif: Bendahara membuat transaksi Draft → mengajukan → Pimpinan/Direktur menyetujui → jurnal diposting otomatis.
                    Bila nonaktif: transaksi baru langsung diposting ke jurnal (tidak disarankan untuk operasional normal).
                  </span>
                </span>
              </label>
            </div>
            <Field label="Ambang Peringatan Saldo Rendah (Rp)" hint="Rekening dengan saldo di bawah nilai ini akan ditandai di dashboard">
              <input type="number" min={0} disabled={!canManage} value={config.low_balance_threshold ?? 1000000} onChange={(e) => setConfig({ ...config, low_balance_threshold: Number(e.target.value) })} className={inputCls} />
            </Field>
            <Field label="Ambang Peringatan Anggaran (%)" hint="Anggaran dengan penyerapan di atas nilai ini akan muncul sebagai peringatan">
              <input type="number" min={0} max={100} disabled={!canManage} value={config.budget_warning_threshold ?? 80} onChange={(e) => setConfig({ ...config, budget_warning_threshold: Number(e.target.value) })} className={inputCls} />
            </Field>
            <Field label="Tahun Buku Berjalan (Label)">
              <input disabled={!canManage} value={config.fiscal_year ?? '2026/2027'} onChange={(e) => setConfig({ ...config, fiscal_year: e.target.value })} className={inputCls} />
            </Field>
          </div>
          {canManage && (
            <div className="mt-4 flex justify-end">
              <Button icon={Save} loading={saving} onClick={saveConfig}>Simpan Parameter</Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
