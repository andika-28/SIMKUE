import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Landmark, Banknote, Wallet, Plus, Pencil, RefreshCw, Scale, Eye, CheckCircle2,
  AlertTriangle, ArrowLeftRight, Percent, History, FileCheck2, Settings2,
} from 'lucide-react';
import { financeApi } from '../api';
import { FinancialAccount, MasterData, FinanceUser, ReconciliationRecord, ReportResponse } from '../types';
import {
  formatRupiah, formatDate, formatDateTime, todayISO, monthStartISO,
  hasPermission, downloadFile,
} from '../format';
import {
  Card, Button, Badge, Modal, Drawer, Field, inputCls, selectCls, Loader, EmptyState,
  StatCard, SectionHeader, Tabs, ProgressBar,
} from '../ui';

export function CashBankView({
  user, master, onToast, onChanged,
}: {
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const [tab, setTab] = useState('accounts');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(null);
  const [accountForm, setAccountForm] = useState<any>({});
  const [savingAccount, setSavingAccount] = useState(false);

  const [mutasiAccount, setMutasiAccount] = useState<FinancialAccount | null>(null);
  const [mutasiReport, setMutasiReport] = useState<ReportResponse | null>(null);
  const [mutasiLoading, setMutasiLoading] = useState(false);
  const [mutasiFrom, setMutasiFrom] = useState(monthStartISO());
  const [mutasiTo, setMutasiTo] = useState(todayISO());

  const [adjustAccount, setAdjustAccount] = useState<FinancialAccount | null>(null);
  const [adjustForm, setAdjustForm] = useState({ targetBalance: '', date: todayISO(), description: '' });
  const [adjusting, setAdjusting] = useState(false);

  const [recons, setRecons] = useState<ReconciliationRecord[]>([]);
  const [reconsLoading, setReconsLoading] = useState(false);
  const [reconModalOpen, setReconModalOpen] = useState(false);
  const [reconForm, setReconForm] = useState({
    financialAccountId: '', periodStart: monthStartISO(), periodEnd: todayISO(),
    statementBalance: '', notes: '',
  });
  const [reconSaving, setReconSaving] = useState(false);

  const canManage = hasPermission(user.permissions, 'cashbank.manage', user.roleCode);
  const canReconcile = hasPermission(user.permissions, 'reconciliation.manage', user.roleCode);

  const accounts = master.financialAccounts;
  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      `${a.code} ${a.name} ${a.bankName || ''} ${a.accountNumber || ''} ${a.accountHolder || ''}`.toLowerCase().includes(q)
    );
  }, [accounts, search]);

  const totalBalance = accounts.filter((a) => a.status === 'Aktif').reduce((s, a) => s + a.balance, 0);
  const totalCash = accounts.filter((a) => a.status === 'Aktif' && a.accountType === 'cash').reduce((s, a) => s + a.balance, 0);
  const totalBank = accounts.filter((a) => a.status === 'Aktif' && a.accountType === 'bank').reduce((s, a) => s + a.balance, 0);
  const openingTotal = accounts.reduce((s, a) => s + a.openingBalance, 0);

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await onChanged?.();
    } finally {
      setRefreshing(false);
    }
  };

  // ---------- Mutasi Rekening ----------
  const loadMutasi = useCallback(async (acc: FinancialAccount, from: string, to: string) => {
    setMutasiLoading(true);
    try {
      const report = await financeApi.getReport('buku_bank', { from, to, account_id: acc.id });
      setMutasiReport(report);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat mutasi rekening.');
    } finally {
      setMutasiLoading(false);
    }
  }, [onToast]);

  const openMutasi = (acc: FinancialAccount) => {
    setMutasiAccount(acc);
    setMutasiReport(null);
    loadMutasi(acc, mutasiFrom, mutasiTo);
  };

  // ---------- Reconciliations ----------
  const loadRecons = useCallback(async () => {
    setReconsLoading(true);
    try {
      const res = await financeApi.listReconciliations();
      setRecons(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat rekonsiliasi.');
    } finally {
      setReconsLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    if (tab === 'reconciliation') loadRecons();
  }, [tab, loadRecons]);

  // ---------- Add/Edit Account ----------
  const postingAssetAccounts = useMemo(
    () => master.accounts.filter((a) => !a.isHeader && a.isActive && a.accountType === 'asset'),
    [master.accounts]
  );

  const openAddAccount = () => {
    setEditingAccount(null);
    setAccountForm({
      code: '', name: '', accountType: 'bank', bankName: 'BNI', accountNumber: '', accountHolder: 'PM. Raudhatussalam Mahato',
      coaAccountId: '', openingBalance: '', openingBalanceDate: todayISO(), unitId: '', status: 'Aktif', notes: '',
    });
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: FinancialAccount) => {
    setEditingAccount(acc);
    setAccountForm({
      code: acc.code, name: acc.name, accountType: acc.accountType, bankName: acc.bankName || '',
      accountNumber: acc.accountNumber || '', accountHolder: acc.accountHolder || '',
      coaAccountId: acc.coaAccountId, unitId: acc.unitId || '', status: acc.status, notes: acc.notes || '',
      openingBalanceDate: acc.openingBalanceDate || todayISO(),
    });
    setAccountModalOpen(true);
  };

  const submitAccount = async () => {
    if (!accountForm.name || !accountForm.coaAccountId) {
      onToast('Nama rekening dan akun COA wajib diisi.'); return;
    }
    if (!editingAccount && accountForm.accountType === 'bank' && !accountForm.bankName) {
      onToast('Nama bank wajib diisi untuk rekening bank.'); return;
    }
    setSavingAccount(true);
    try {
      if (editingAccount) {
        await financeApi.updateFinancialAccount(editingAccount.id, {
          name: accountForm.name, accountType: accountForm.accountType, bankName: accountForm.bankName || null,
          accountNumber: accountForm.accountNumber || null, accountHolder: accountForm.accountHolder || null,
          coaAccountId: accountForm.coaAccountId, unitId: accountForm.unitId || null,
          status: accountForm.status, notes: accountForm.notes || '', openingBalanceDate: accountForm.openingBalanceDate || null,
        });
        onToast(`Rekening ${accountForm.name} berhasil diperbarui.`);
      } else {
        await financeApi.createFinancialAccount({
          code: accountForm.code || undefined, name: accountForm.name, accountType: accountForm.accountType,
          bankName: accountForm.bankName || null, accountNumber: accountForm.accountNumber || null,
          accountHolder: accountForm.accountHolder || null, coaAccountId: accountForm.coaAccountId,
          openingBalance: Number(accountForm.openingBalance || 0), openingBalanceDate: accountForm.openingBalanceDate || null,
          unitId: accountForm.unitId || null, status: accountForm.status, notes: accountForm.notes || '',
        });
        onToast(`Rekening ${accountForm.name} berhasil ditambahkan.`);
      }
      setAccountModalOpen(false);
      await refreshAll();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan rekening.');
    } finally {
      setSavingAccount(false);
    }
  };

  // ---------- Balance Adjustment ----------
  const openAdjust = (acc: FinancialAccount) => {
    setAdjustAccount(acc);
    setAdjustForm({ targetBalance: String(acc.balance), date: todayISO(), description: '' });
  };

  const submitAdjust = async () => {
    if (!adjustAccount) return;
    if (adjustForm.targetBalance === '' || Number.isNaN(Number(adjustForm.targetBalance))) {
      onToast('Saldo target tidak valid.'); return;
    }
    const diff = Number(adjustForm.targetBalance) - adjustAccount.balance;
    if (Math.abs(diff) < 0.01) {
      onToast('Saldo target sama dengan saldo berjalan.'); return;
    }
    if (!window.confirm(`Buat jurnal penyesuaian saldo ${adjustAccount.name} sebesar ${formatRupiah(Math.abs(diff))}?`)) return;
    setAdjusting(true);
    try {
      const res = await financeApi.adjustBalance(adjustAccount.id, {
        targetBalance: Number(adjustForm.targetBalance),
        date: adjustForm.date,
        description: adjustForm.description || `Penyesuaian saldo ${adjustAccount.name}`,
      });
      onToast(`Penyesuaian saldo berhasil diposting melalui jurnal ${res.journal?.journal_number || ''}.`);
      setAdjustAccount(null);
      await refreshAll();
      if (mutasiAccount && mutasiAccount.id === adjustAccount.id) loadMutasi(mutasiAccount, mutasiFrom, mutasiTo);
    } catch (e: any) {
      onToast(e.message || 'Gagal menyesuaikan saldo.');
    } finally {
      setAdjusting(false);
    }
  };

  // ---------- Reconciliation submit ----------
  const submitRecon = async () => {
    if (!reconForm.financialAccountId || !reconForm.periodStart || !reconForm.periodEnd) {
      onToast('Rekening dan periode rekonsiliasi wajib diisi.'); return;
    }
    setReconSaving(true);
    try {
      const res = await financeApi.createReconciliation({
        financialAccountId: reconForm.financialAccountId,
        periodStart: reconForm.periodStart,
        periodEnd: reconForm.periodEnd,
        statementBalance: Number(reconForm.statementBalance || 0),
        notes: reconForm.notes || '',
      });
      onToast(`Rekonsiliasi selesai: ${res.reconciliation.status} (selisih ${formatRupiah(res.reconciliation.difference)}).`);
      setReconModalOpen(false);
      await loadRecons();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan rekonsiliasi.');
    } finally {
      setReconSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Kas dan Bank"
        subtitle="Pengelolaan banyak rekening kas tunai dan bank. Saldo berjalan dihitung dari saldo awal dan seluruh jurnal yang telah diposting."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={refreshing} onClick={refreshAll}>Segarkan Saldo</Button>
            {canManage && <Button size="sm" icon={Plus} onClick={openAddAccount}>Tambah Rekening</Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label="Total Saldo Seluruh Rekening" value={formatRupiah(totalBalance)} icon={Wallet} tone="emerald" sub={`Saldo awal ${formatRupiah(openingTotal)}`} />
        <StatCard compact label="Total Kas Tunai" value={formatRupiah(totalCash)} icon={Banknote} tone="gold" />
        <StatCard compact label="Total Saldo Bank" value={formatRupiah(totalBank)} icon={Landmark} tone="sky" />
        <StatCard compact label="Jumlah Rekening" value={`${accounts.filter((a) => a.status === 'Aktif').length} aktif`} icon={History} tone="slate" sub={`${accounts.length} total rekening`} />
      </div>

      <Tabs
        tabs={[
          { id: 'accounts', label: 'Rekening & Saldo', count: accounts.length },
          { id: 'reconciliation', label: 'Rekonsiliasi Bank', count: recons.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'accounts' && (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama rekening, bank, nomor rekening, pemilik..." className={inputCls + ' max-w-md text-xs'} />
              <span className="ml-auto text-[11px] text-slate-400">{filteredAccounts.length} rekening</span>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredAccounts.map((acc) => (
              <Card key={acc.id} className={`overflow-hidden ${acc.status !== 'Aktif' ? 'opacity-70' : ''}`}>
                <div className={`px-4 py-3 ${acc.accountType === 'cash' ? 'bg-amber-50/70 border-b border-amber-100' : 'bg-emerald-50/70 border-b border-emerald-100'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${acc.accountType === 'cash' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {acc.accountType === 'cash' ? <Banknote className="h-4.5 w-4.5" /> : <Landmark className="h-4.5 w-4.5" />}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{acc.name}</p>
                        <p className="text-[10px] text-slate-500">{acc.code} • {acc.accountType === 'cash' ? 'Kas Tunai' : acc.bankName || 'Bank'}</p>
                      </div>
                    </div>
                    <Badge tone={acc.status === 'Aktif' ? 'emerald' : 'slate'}>{acc.status}</Badge>
                  </div>
                </div>
                <div className="p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Saldo Berjalan</p>
                  <p className={`mt-0.5 text-xl font-extrabold ${acc.balance < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>{formatRupiah(acc.balance)}</p>
                  <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <div><span className="text-slate-400">No. Rekening</span><p className="font-semibold text-slate-700">{acc.accountNumber || '-'}</p></div>
                    <div><span className="text-slate-400">Pemilik</span><p className="truncate font-semibold text-slate-700">{acc.accountHolder || '-'}</p></div>
                    <div><span className="text-slate-400">Unit</span><p className="font-semibold text-slate-700">{acc.unitName || '-'}</p></div>
                    <div><span className="text-slate-400">Saldo Awal</span><p className="font-semibold text-slate-700">{formatRupiah(acc.openingBalance)}</p></div>
                    <div><span className="text-slate-400">Akun COA</span><p className="font-semibold text-slate-700">{acc.coaCode || '-'} — {acc.coaName || '-'}</p></div>
                    <div><span className="text-slate-400">Tgl Saldo Awal</span><p className="font-semibold text-slate-700">{acc.openingBalanceDate ? formatDate(acc.openingBalanceDate) : '-'}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Button size="xs" variant="secondary" icon={Eye} onClick={() => openMutasi(acc)}>Mutasi</Button>
                    {canManage && <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEditAccount(acc)}>Edit</Button>}
                    {canManage && <Button size="xs" variant="ghost" icon={Scale} onClick={() => openAdjust(acc)}>Penyesuaian Saldo</Button>}
                    <Button size="xs" variant="ghost" icon={ArrowLeftRight} onClick={() => { onToast('Gunakan menu Transfer Antar Rekening untuk memindahkan saldo.'); }}>Transfer</Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {tab === 'reconciliation' && (
        <div className="space-y-4">
          <Card className="flex flex-col gap-3 border-sky-200 bg-sky-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-sky-800">
              <p className="font-bold">Rekonsiliasi Bank</p>
              <p className="mt-0.5">Bandingkan saldo menurut mutasi sistem (buku) dengan saldo rekening koran/statement bank.</p>
            </div>
            {canReconcile && <Button size="sm" icon={Plus} onClick={() => { setReconForm({ financialAccountId: accounts.find((a) => a.accountType === 'bank')?.id || '', periodStart: monthStartISO(), periodEnd: todayISO(), statementBalance: '', notes: '' }); setReconModalOpen(true); }}>Buat Rekonsiliasi</Button>}
          </Card>

          <Card className="overflow-hidden">
            {reconsLoading ? <Loader /> : recons.length === 0 ? (
              <EmptyState title="Belum ada riwayat rekonsiliasi" description="Buat rekonsiliasi bank untuk mencocokkan saldo sistem dengan rekening koran." icon={FileCheck2} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Periode</th>
                      <th className="px-4 py-3 font-semibold">Rekening</th>
                      <th className="px-4 py-3 text-right font-semibold">Saldo Buku Sistem</th>
                      <th className="px-4 py-3 text-right font-semibold">Saldo Statement</th>
                      <th className="px-4 py-3 text-right font-semibold">Selisih</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Petugas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recons.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatDate(r.periodStart)} — {formatDate(r.periodEnd)}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-700">{r.accountName}</p>
                          <p className="text-[10px] text-slate-400">{r.bankName} {r.accountNumber}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{formatRupiah(r.bookBalance)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{formatRupiah(r.statementBalance)}</td>
                        <td className={`px-4 py-2.5 text-right font-extrabold ${Math.abs(r.difference) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatRupiah(r.difference)}</td>
                        <td className="px-4 py-2.5"><Badge tone={r.status === 'Cocok' ? 'emerald' : 'rose'}>{r.status}</Badge></td>
                        <td className="px-4 py-2.5 text-slate-500">
                          <p>{r.createdByName || '-'}</p>
                          <p className="text-[10px] text-slate-400">{formatDateTime(r.createdAt)}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Add/Edit Account Modal */}
      <Modal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        title={editingAccount ? 'Edit Rekening Kas/Bank' : 'Tambah Rekening Kas/Bank'}
        subtitle={editingAccount ? 'Perubahan saldo awal hanya melalui jurnal penyesuaian saldo yang sah.' : 'Setiap rekening terhubung ke akun COA kas/bank.'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAccountModalOpen(false)}>Batal</Button>
            <Button icon={CheckCircle2} loading={savingAccount} onClick={submitAccount}>Simpan Rekening</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode Rekening">
            <input value={accountForm.code || ''} onChange={(e) => setAccountForm({ ...accountForm, code: e.target.value })} disabled={!!editingAccount} placeholder="BNI-04 / KAS-02" className={inputCls} />
          </Field>
          <Field label="Nama Rekening" required>
            <input value={accountForm.name || ''} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} placeholder="BNI Bendahara 4" className={inputCls} />
          </Field>
          <Field label="Jenis Rekening" required>
            <select value={accountForm.accountType || 'bank'} onChange={(e) => setAccountForm({ ...accountForm, accountType: e.target.value })} className={selectCls}>
              <option value="bank">Bank</option>
              <option value="cash">Kas Tunai</option>
            </select>
          </Field>
          <Field label="Nama Bank">
            <input value={accountForm.bankName || ''} onChange={(e) => setAccountForm({ ...accountForm, bankName: e.target.value })} placeholder="BNI / BRI / Mandiri" className={inputCls} />
          </Field>
          <Field label="Nomor Rekening">
            <input value={accountForm.accountNumber || ''} onChange={(e) => setAccountForm({ ...accountForm, accountNumber: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Pemilik Rekening">
            <input value={accountForm.accountHolder || ''} onChange={(e) => setAccountForm({ ...accountForm, accountHolder: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Akun COA Terkait" required>
            <select value={accountForm.coaAccountId || ''} onChange={(e) => setAccountForm({ ...accountForm, coaAccountId: e.target.value })} className={selectCls}>
              <option value="">Pilih Akun COA</option>
              {postingAssetAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
          </Field>
          <Field label="Unit Organisasi">
            <select value={accountForm.unitId || ''} onChange={(e) => setAccountForm({ ...accountForm, unitId: e.target.value })} className={selectCls}>
              <option value="">Pilih Unit</option>
              {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          {!editingAccount && (
            <>
              <Field label="Saldo Awal">
                <input type="number" min={0} value={accountForm.openingBalance || ''} onChange={(e) => setAccountForm({ ...accountForm, openingBalance: e.target.value })} placeholder="0" className={inputCls} />
              </Field>
              <Field label="Tanggal Saldo Awal">
                <input type="date" value={accountForm.openingBalanceDate || todayISO()} onChange={(e) => setAccountForm({ ...accountForm, openingBalanceDate: e.target.value })} className={inputCls} />
              </Field>
            </>
          )}
          <Field label="Status">
            <select value={accountForm.status || 'Aktif'} onChange={(e) => setAccountForm({ ...accountForm, status: e.target.value })} className={selectCls}>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </Field>
          <Field label="Catatan" className="sm:col-span-2">
            <textarea rows={2} value={accountForm.notes || ''} onChange={(e) => setAccountForm({ ...accountForm, notes: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </Modal>

      {/* Balance adjustment modal */}
      <Modal
        open={!!adjustAccount}
        onClose={() => setAdjustAccount(null)}
        title="Penyesuaian Saldo Rekening"
        subtitle="Penyesuaian saldo dilakukan melalui jurnal penyesuaian yang sah dan tercatat di audit trail."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjustAccount(null)}>Batal</Button>
            <Button icon={Scale} loading={adjusting} onClick={submitAdjust}>Posting Penyesuaian</Button>
          </>
        }
      >
        {adjustAccount && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
              <p className="font-bold text-slate-800">{adjustAccount.name}</p>
              <p className="mt-0.5 text-slate-500">Saldo berjalan saat ini: <b className="text-slate-800">{formatRupiah(adjustAccount.balance)}</b></p>
            </div>
            <Field label="Saldo Target (Rp)" required>
              <input type="number" step={100} value={adjustForm.targetBalance} onChange={(e) => setAdjustForm({ ...adjustForm, targetBalance: e.target.value })} className={inputCls} />
              {adjustForm.targetBalance !== '' && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Selisih penyesuaian: <b className={Number(adjustForm.targetBalance) - adjustAccount.balance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{formatRupiah(Number(adjustForm.targetBalance) - adjustAccount.balance)}</b>
                </p>
              )}
            </Field>
            <Field label="Tanggal Penyesuaian" required>
              <input type="date" value={adjustForm.date} onChange={(e) => setAdjustForm({ ...adjustForm, date: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Deskripsi Jurnal">
              <textarea rows={2} value={adjustForm.description} onChange={(e) => setAdjustForm({ ...adjustForm, description: e.target.value })} placeholder="Contoh: Koreksi saldo berdasarkan berita acara kas opname" className={inputCls} />
            </Field>
          </div>
        )}
      </Modal>

      {/* Mutasi drawer */}
      <Drawer
        open={!!mutasiAccount}
        onClose={() => { setMutasiAccount(null); setMutasiReport(null); }}
        title={mutasiAccount ? `Mutasi — ${mutasiAccount.name}` : 'Mutasi Rekening'}
        subtitle={mutasiAccount ? `${mutasiAccount.bankName || 'Kas Tunai'} ${mutasiAccount.accountNumber || ''} • Saldo ${formatRupiah(mutasiAccount.balance)}` : undefined}
        width="max-w-3xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[10px] font-semibold uppercase text-slate-500">
              Dari <input type="date" value={mutasiFrom} onChange={(e) => setMutasiFrom(e.target.value)} className={inputCls + ' ml-1 w-36 py-1 text-xs'} />
            </label>
            <label className="text-[10px] font-semibold uppercase text-slate-500">
              Sampai <input type="date" value={mutasiTo} onChange={(e) => setMutasiTo(e.target.value)} className={inputCls + ' ml-1 w-36 py-1 text-xs'} />
            </label>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => mutasiAccount && loadMutasi(mutasiAccount, mutasiFrom, mutasiTo)}>Tampilkan</Button>
          </div>

          {mutasiLoading ? <Loader /> : mutasiReport && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <SmallStat label="Saldo Awal" value={formatRupiah(mutasiReport.summary.saldoAwal)} />
                <SmallStat label="Total Debit (Masuk)" value={formatRupiah(mutasiReport.summary.totalDebit)} tone="emerald" />
                <SmallStat label="Total Kredit (Keluar)" value={formatRupiah(mutasiReport.summary.totalKredit)} tone="rose" />
                <SmallStat label="Saldo Akhir" value={formatRupiah(mutasiReport.summary.saldoAkhir)} tone="sky" />
              </div>
              {mutasiReport.rows.length === 0 ? (
                <EmptyState title="Tidak ada mutasi" description="Belum ada jurnal pada periode ini." icon={History} />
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
                      {mutasiReport.rows.map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">{formatDate(r.tanggal)}</td>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-700">{r.jurnal}</p>
                            <p className="text-[10px] text-slate-400">{r.nomorTransaksi}</p>
                          </td>
                          <td className="px-3 py-2">
                            <p className="max-w-[200px] truncate text-slate-600" title={r.uraian}>{r.uraian}</p>
                            <p className="text-[10px] text-slate-400">{r.bank}</p>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700">{r.debit > 0 ? formatRupiah(r.debit, false) : '-'}</td>
                          <td className="px-3 py-2 text-right font-semibold text-rose-700">{r.kredit > 0 ? formatRupiah(r.kredit, false) : '-'}</td>
                          <td className="px-3 py-2 text-right font-bold text-slate-800 whitespace-nowrap">{formatRupiah(r.saldo, false)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex justify-end">
                <Button size="xs" variant="secondary" icon={FileCheck2} onClick={() => {
                  const header = 'tanggal,jurnal,nomor_transaksi,uraian,rekening,bank,debit,kredit,saldo\n';
                  const csv = header + mutasiReport.rows.map((r: any) =>
                    [r.tanggal, r.jurnal, r.nomorTransaksi, r.uraian, r.rekening, r.bank, r.debit, r.kredit, r.saldo].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')
                  ).join('\n');
                  downloadFile(`mutasi-${mutasiAccount?.code || 'rekening'}-${mutasiFrom}-${mutasiTo}.csv`, csv, 'text/csv;charset=utf-8');
                }}>Ekspor CSV</Button>
              </div>
            </>
          )}
        </div>
      </Drawer>

      {/* Reconciliation modal */}
      <Modal
        open={reconModalOpen}
        onClose={() => setReconModalOpen(false)}
        title="Buat Rekonsiliasi Bank"
        subtitle="Saldo buku dihitung otomatis dari saldo awal dan jurnal posted hingga akhir periode."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReconModalOpen(false)}>Batal</Button>
            <Button icon={FileCheck2} loading={reconSaving} onClick={submitRecon}>Simpan Rekonsiliasi</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Rekening Bank" required className="sm:col-span-2">
            <select value={reconForm.financialAccountId} onChange={(e) => setReconForm({ ...reconForm, financialAccountId: e.target.value })} className={selectCls}>
              <option value="">Pilih Rekening</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatRupiah(a.balance)}</option>)}
            </select>
          </Field>
          <Field label="Periode Mulai" required>
            <input type="date" value={reconForm.periodStart} onChange={(e) => setReconForm({ ...reconForm, periodStart: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Periode Selesai" required>
            <input type="date" value={reconForm.periodEnd} onChange={(e) => setReconForm({ ...reconForm, periodEnd: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Saldo Menurut Rekening Koran / Statement (Rp)" required className="sm:col-span-2">
            <input type="number" step={100} value={reconForm.statementBalance} onChange={(e) => setReconForm({ ...reconForm, statementBalance: e.target.value })} placeholder="0" className={inputCls} />
          </Field>
          <Field label="Catatan" className="sm:col-span-2">
            <textarea rows={2} value={reconForm.notes} onChange={(e) => setReconForm({ ...reconForm, notes: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function SmallStat({ label, value, tone = 'slate' }: { label: string; value: string; tone?: 'slate' | 'emerald' | 'rose' | 'sky' }) {
  const tones: Record<string, string> = { slate: 'text-slate-800', emerald: 'text-emerald-700', rose: 'text-rose-700', sky: 'text-sky-700' };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-sm font-extrabold ${tones[tone]}`}>{value}</p>
    </div>
  );
}

export default CashBankView;
