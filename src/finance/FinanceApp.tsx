import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, BookOpen, Library, Landmark,
  Network, Tags, Wallet, Building2, PiggyBank, Package, Clock, Paperclip, FileBarChart,
  ShieldCheck, History, Settings, LogOut, KeyRound, Menu, X, RefreshCw, ChevronRight,
  Menu as MenuIcon, CheckCircle2, AlertCircle, Search,
} from 'lucide-react';
import { financeApi } from './api';
import { FinanceUser, MasterData } from './types';
import { hasPermission, formatDateTime } from './format';
import { Modal, Field, inputCls, Button, Loader, Toast } from './ui';
import { DashboardView } from './views/DashboardView';
import { TransactionsView } from './views/TransactionsView';
import { TransferView } from './views/TransferView';
import { JournalView } from './views/JournalView';
import { LedgerView } from './views/LedgerView';
import { CashBankView } from './views/CashBankView';
import { BudgetView } from './views/BudgetView';
import { ApprovalsView } from './views/ApprovalsView';
import { AssetsView } from './views/AssetsView';
import { ReportsView } from './views/ReportsView';
import { UsersView } from './views/UsersView';
import { CategoriesView, FundingSourcesView, UnitsView, CoaView } from './views/MasterViews';
import { AttachmentsView, AuditTrailView, SettingsView } from './views/MiscViews';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  title: string;
  subtitle: string;
  visible?: (user: FinanceUser) => boolean;
}

const ALL_NAV: NavItem[] = [
  {
    id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'UTAMA',
    title: 'Dashboard Keuangan', subtitle: 'Ringkasan saldo, arus pemasukan & pengeluaran, grafik, dan informasi keuangan terkini.',
  },
  {
    id: 'Pemasukan', label: 'Transaksi Pemasukan', icon: ArrowDownLeft, group: 'TRANSAKSI',
    title: 'Transaksi Pemasukan', subtitle: 'Pencatatan penerimaan agregat berdasarkan tanggal, kategori, sumber dana, unit, dan rekening penerimaan.',
    visible: (u) => hasPermission(u.permissions, 'transactions.view', u.roleCode),
  },
  {
    id: 'Pengeluaran', label: 'Transaksi Pengeluaran', icon: ArrowUpRight, group: 'TRANSAKSI',
    title: 'Transaksi Pengeluaran', subtitle: 'Pencatatan pengeluaran terperinci berdasarkan kebutuhan operasional, pendidikan, pembangunan, SDM, dan kegiatan.',
    visible: (u) => hasPermission(u.permissions, 'transactions.view', u.roleCode),
  },
  {
    id: 'Transfer Antar Rekening', label: 'Transfer Antar Rekening', icon: ArrowLeftRight, group: 'TRANSAKSI',
    title: 'Transfer Antar Rekening', subtitle: 'Pemindahan saldo antar rekening kas/bank tanpa memengaruhi pemasukan dan pengeluaran lembaga.',
    visible: (u) => hasPermission(u.permissions, 'transactions.view', u.roleCode),
  },
  {
    id: 'Jurnal Umum', label: 'Jurnal Umum', icon: BookOpen, group: 'AKUNTANSI',
    title: 'Jurnal Umum', subtitle: 'Jurnal double-entry otomatis dan manual yang selalu seimbang antara debit dan kredit.',
    visible: (u) => hasPermission(u.permissions, 'journals.view', u.roleCode),
  },
  {
    id: 'Buku Besar', label: 'Buku Besar', icon: Library, group: 'AKUNTANSI',
    title: 'Buku Besar', subtitle: 'Saldo awal, mutasi debit/kredit, saldo akhir, dan detail transaksi sumber per akun COA.',
    visible: (u) => hasPermission(u.permissions, 'ledger.view', u.roleCode),
  },
  {
    id: 'Kas dan Bank', label: 'Kas dan Bank', icon: Landmark, group: 'AKUNTANSI',
    title: 'Kas dan Bank', subtitle: 'Pengelolaan banyak rekening, mutasi, penyesuaian saldo melalui jurnal, dan rekonsiliasi bank.',
    visible: (u) => hasPermission(u.permissions, 'cashbank.view', u.roleCode),
  },
  {
    id: 'Chart of Accounts', label: 'Chart of Accounts (COA)', icon: Network, group: 'AKUNTANSI',
    title: 'Chart of Accounts (COA)', subtitle: 'Struktur akun akuntansi yang dapat dikonfigurasi berdasarkan kelompok aset, kewajiban, aset neto, pendapatan, dan beban.',
    visible: (u) => hasPermission(u.permissions, 'accounts.view', u.roleCode),
  },
  {
    id: 'Kategori Keuangan', label: 'Kategori Keuangan', icon: Tags, group: 'MASTER DATA',
    title: 'Kategori Keuangan', subtitle: 'Kategori dan subkategori pemasukan dan pengeluaran beserta pemetaan akun COA-nya.',
  },
  {
    id: 'Sumber Dana', label: 'Sumber Dana', icon: Wallet, group: 'MASTER DATA',
    title: 'Sumber Dana', subtitle: 'Asal dana penerimaan dan sumber anggaran pengeluaran.',
  },
  {
    id: 'Unit Organisasi', label: 'Unit Organisasi', icon: Building2, group: 'MASTER DATA',
    title: 'Unit Organisasi', subtitle: 'Struktur unit organisasi pesantren yang fleksibel dan dapat ditambah.',
  },
  {
    id: 'Anggaran', label: 'Anggaran', icon: PiggyBank, group: 'PERENCANAAN & ASET',
    title: 'Anggaran', subtitle: 'Anggaran tahunan per unit, kategori, dan program beserta realisasi dan peringatan penyerapan.',
    visible: (u) => hasPermission(u.permissions, 'budgets.view', u.roleCode),
  },
  {
    id: 'Aset dan Inventaris', label: 'Aset dan Inventaris', icon: Package, group: 'PERENCANAAN & ASET',
    title: 'Aset dan Inventaris', subtitle: 'Pencatatan aset tetap, kondisi, lokasi, sumber dana, dan penyusutan opsional.',
    visible: (u) => hasPermission(u.permissions, 'assets.view', u.roleCode),
  },
  {
    id: 'Persetujuan', label: 'Persetujuan Transaksi', icon: Clock, group: 'KONTROL & AUDIT',
    title: 'Persetujuan Transaksi', subtitle: 'Alur Draft → Diajukan → Disetujui/Ditolak → Diposting ke jurnal.',
    visible: (u) => hasPermission(u.permissions, 'approvals.view', u.roleCode),
  },
  {
    id: 'Dokumen dan Lampiran', label: 'Dokumen dan Lampiran', icon: Paperclip, group: 'KONTROL & AUDIT',
    title: 'Dokumen dan Lampiran', subtitle: 'Arsip privat bukti pendukung transaksi yang dapat ditelusuri sampai transaksi sumbernya.',
  },
  {
    id: 'Laporan Keuangan', label: 'Laporan Keuangan', icon: FileBarChart, group: 'LAPORAN',
    title: 'Laporan Keuangan', subtitle: '17 laporan wajib siap ekspor PDF, Excel, dan CSV dengan filter periode, unit, rekening, dan kategori.',
    visible: (u) => hasPermission(u.permissions, 'reports.view', u.roleCode),
  },
  {
    id: 'Pengguna dan Hak Akses', label: 'Pengguna dan Hak Akses', icon: ShieldCheck, group: 'SISTEM',
    title: 'Pengguna dan Hak Akses', subtitle: 'Manajemen pengguna, role-based access control, dan pembatasan unit.',
    visible: (u) => u.roleCode === 'super_admin',
  },
  {
    id: 'Audit Trail', label: 'Audit Trail', icon: History, group: 'SISTEM',
    title: 'Audit Trail', subtitle: 'Jejak audit seluruh aktivitas penting yang tidak dapat diubah atau dihapus.',
    visible: (u) => ['super_admin', 'pimpinan', 'direktur', 'auditor'].includes(u.roleCode) || hasPermission(u.permissions, 'audit.view', u.roleCode),
  },
  {
    id: 'Pengaturan Sistem', label: 'Pengaturan Sistem', icon: Settings, group: 'SISTEM',
    title: 'Pengaturan Sistem', subtitle: 'Identitas pesantren, tahun buku, alur persetujuan, dan parameter peringatan keuangan.',
    visible: (u) => u.roleCode === 'super_admin',
  },
];

export function FinanceApp({
  user, onLogout,
}: {
  user: FinanceUser;
  onLogout: () => void;
}) {
  const [master, setMaster] = useState<MasterData | null>(null);
  const [masterLoading, setMasterLoading] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState('Dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  const refreshMaster = useCallback(async () => {
    try {
      const data = await financeApi.masterAll();
      setMaster(data);
      setMasterError(null);
    } catch (e: any) {
      setMasterError(e.message || 'Gagal memuat data master.');
    } finally {
      setMasterLoading(false);
    }
  }, []);

  useEffect(() => { refreshMaster(); }, [refreshMaster]);

  const navItems = useMemo(
    () => ALL_NAV.filter((item) => !item.visible || item.visible(user)),
    [user]
  );
  const navGroups = useMemo(() => {
    const groups: { group: string; items: NavItem[] }[] = [];
    for (const item of navItems) {
      const last = groups[groups.length - 1];
      if (last && last.group === item.group) last.items.push(item);
      else groups.push({ group: item.group, items: [item] });
    }
    return groups;
  }, [navItems]);

  const currentItem = navItems.find((i) => i.id === activeNav) || navItems[0];

  const navigate = (id: string) => {
    if (navItems.some((i) => i.id === id)) setActiveNav(id);
    else setActiveNav('Dashboard');
    setMobileOpen(false);
  };

  const submitPassword = async () => {
    if (!pwForm.current || !pwForm.next) { setToast('Password saat ini dan password baru wajib diisi.'); return; }
    if (pwForm.next.length < 6) { setToast('Password baru minimal 6 karakter.'); return; }
    if (pwForm.next !== pwForm.confirm) { setToast('Konfirmasi password baru tidak cocok.'); return; }
    setPwSaving(true);
    try {
      await financeApi.changePassword(pwForm.current, pwForm.next);
      setToast('Password berhasil diperbarui.');
      setPasswordOpen(false);
      setPwForm({ current: '', next: '', confirm: '' });
    } catch (e: any) {
      setToast(e.message || 'Gagal mengubah password.');
    } finally {
      setPwSaving(false);
    }
  };

  if (masterLoading && !master) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-800 text-lg font-black text-amber-300">R</div>
          <Loader label="Memuat data sistem keuangan..." />
        </div>
      </div>
    );
  }

  if (masterError && !master) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-2 h-7 w-7 text-rose-500" />
          <h2 className="text-sm font-bold text-slate-800">Gagal memuat data sistem</h2>
          <p className="mt-1 text-xs text-slate-500">{masterError}</p>
          <Button className="mt-4" icon={RefreshCw} onClick={() => { setMasterLoading(true); refreshMaster(); }}>Coba lagi</Button>
        </div>
      </div>
    );
  }

  if (!master) return null;

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 antialiased">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed left-0 top-0 z-50 flex h-screen w-64 flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 lg:z-30 lg:translate-x-0 lg:shadow-none ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-lg font-black text-amber-300 shadow-sm">
              R
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-[11px] font-extrabold uppercase leading-tight tracking-tight text-[#064E3B]">
                PM. Raudhatussalam<br /><span className="text-slate-700">Mahato</span>
              </h1>
              <p className="mt-0.5 text-[9px] font-medium text-slate-500">Sistem Informasi Keuangan</p>
            </div>
            <button type="button" onClick={() => setMobileOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
          {navGroups.map((g) => (
            <div key={g.group}>
              <p className="mb-1 px-2 text-[9px] font-bold uppercase tracking-wider text-slate-400">{g.group}</p>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] transition ${
                        active ? 'bg-[#064E3B] font-semibold text-white shadow-sm' : 'font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {active && <ChevronRight className="h-3 w-3 shrink-0 text-emerald-200" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${user.avatarColor}`}>
              {user.avatarInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-bold text-slate-800">{user.name}</p>
              <p className="truncate text-[9px] text-slate-500">{user.roleName}{user.unitName ? ` • ${user.unitName}` : ''}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-col lg:ml-64">
        {/* Topbar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-3 px-4 py-3 md:px-6">
            <button type="button" onClick={() => setMobileOpen(true)} className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden">
              <MenuIcon className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold tracking-tight text-slate-900 md:text-lg">{currentItem?.title || 'Dashboard Keuangan'}</h2>
                <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-700 sm:inline-block">
                  Real-Time • ActiveRecord
                </span>
              </div>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{currentItem?.subtitle}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => { refreshMaster(); showToast('Data master disegarkan.'); }} title="Muat ulang data master" />
              <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setPasswordOpen(true)}>Password</Button>
              <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 sm:flex">
                <div className={`flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-bold ${user.avatarColor}`}>{user.avatarInitials}</div>
                <div className="leading-tight">
                  <p className="text-[10px] font-bold text-slate-800">{user.name}</p>
                  <p className="text-[9px] text-slate-500">{user.roleName}</p>
                </div>
              </div>
              <Button size="sm" variant="secondary" icon={LogOut} onClick={() => { if (window.confirm('Keluar dari sesi SIMKEU?')) onLogout(); }}>Keluar</Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1500px] flex-1 p-4 md:p-6">
          {activeNav === 'Dashboard' && (
            <DashboardView user={user} master={master} onNavigate={navigate} />
          )}
          {(activeNav === 'Pemasukan' || activeNav === 'Pengeluaran') && (
            <TransactionsView
              key={activeNav}
              kind={activeNav === 'Pemasukan' ? 'income' : 'expense'}
              user={user} master={master} onToast={showToast} onChanged={refreshMaster}
            />
          )}
          {activeNav === 'Transfer Antar Rekening' && (
            <TransferView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Jurnal Umum' && (
            <JournalView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Buku Besar' && (
            <LedgerView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Kas dan Bank' && (
            <CashBankView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Chart of Accounts' && (
            <CoaView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Kategori Keuangan' && (
            <CategoriesView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Sumber Dana' && (
            <FundingSourcesView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Unit Organisasi' && (
            <UnitsView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Anggaran' && (
            <BudgetView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Aset dan Inventaris' && (
            <AssetsView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Persetujuan' && (
            <ApprovalsView user={user} onToast={showToast} onChanged={refreshMaster} />
          )}
          {activeNav === 'Dokumen dan Lampiran' && (
            <AttachmentsView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Laporan Keuangan' && (
            <ReportsView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Pengguna dan Hak Akses' && (
            <UsersView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Audit Trail' && (
            <AuditTrailView user={user} master={master} onToast={showToast} />
          )}
          {activeNav === 'Pengaturan Sistem' && (
            <SettingsView user={user} master={master} onToast={showToast} onChanged={refreshMaster} />
          )}
        </main>

        <footer className="border-t border-slate-200 px-4 py-4 text-[10px] text-slate-400 md:px-6">
          <div className="mx-auto flex max-w-[1500px] flex-col items-center justify-between gap-2 sm:flex-row">
            <span className="font-semibold text-slate-500">SIMKEU — Pesantren Modern Raudhatussalam Mahato</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              Double-Entry Accounting • Audit Trail Aktif • {formatDateTime(new Date().toISOString())}
            </span>
          </div>
        </footer>
      </div>

      {/* Change password modal */}
      <Modal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title="Ubah Password"
        subtitle={`Akun @${user.username} — ${user.roleName}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPasswordOpen(false)}>Batal</Button>
            <Button icon={KeyRound} loading={pwSaving} onClick={submitPassword}>Simpan Password</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Password Saat Ini" required>
            <input type="password" value={pwForm.current} onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Password Baru" required hint="Minimal 6 karakter">
            <input type="password" value={pwForm.next} onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Konfirmasi Password Baru" required>
            <input type="password" value={pwForm.confirm} onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })} className={inputCls} />
          </Field>
        </div>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default FinanceApp;
