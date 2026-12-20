import React, { useState } from 'react';
import {
  Eye, EyeOff, Lock, User, ShieldCheck, Wallet, TrendingUp, Landmark, FileBarChart,
  CheckCircle2, Loader2, AlertCircle, ArrowRight,
} from 'lucide-react';
import { financeApi } from './api';
import { FinanceUser } from './types';

const DEMO_ACCOUNTS: { username: string; password: string; label: string; role: string }[] = [
  { username: 'admin', password: 'admin123', label: 'Super Admin', role: 'Akses penuh sistem' },
  { username: 'bendahara1', password: 'bendahara123', label: 'Bendahara', role: 'Catat transaksi & rekening' },
  { username: 'pimpinan', password: 'pimpinan123', label: 'Pimpinan', role: 'Dashboard & persetujuan' },
  { username: 'direktur', password: 'direktur123', label: 'Direktur', role: 'Laporan & persetujuan' },
  { username: 'auditor', password: 'auditor123', label: 'Auditor', role: 'Periksa jurnal & audit trail' },
];

export function LoginView({ onLogin }: { onLogin: (user: FinanceUser) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      const res = await financeApi.login(username.trim(), password);
      onLogin(res.user);
    } catch (err: any) {
      setError(err.message || 'Login gagal.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setUsername(acc.username);
    setPassword(acc.password);
    setError(null);
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-50 font-sans text-slate-800 selection:bg-emerald-200 lg:flex-row">
      {/* Branding side */}
      <div className="relative flex shrink-0 flex-col justify-between overflow-hidden bg-[#064E3B] p-8 text-white lg:w-[46%] lg:p-12">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: 'radial-gradient(circle at 50% 50%, #F59E0B 1px, transparent 1px), radial-gradient(circle at 0% 100%, #34D399 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="pointer-events-none absolute -right-20 -top-20 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-300/40 bg-emerald-900/60 text-xl font-black text-amber-300 shadow-inner">
            R
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-200/90">
              Pesantren Modern
            </p>
            <h1 className="text-xl font-black leading-tight tracking-tight lg:text-2xl">
              RAUDHATUSSALAM MAHATO
            </h1>
            <p className="mt-0.5 text-[11px] font-medium text-emerald-100/70">
              Integrated Pesantren Financial Management System
            </p>
          </div>
        </div>

        <div className="relative z-10 my-10 max-w-md lg:my-0">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-emerald-900/50 px-3 py-1 text-[11px] font-semibold text-amber-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Akuntansi Double-Entry & Audit Trail
          </div>
          <h2 className="text-2xl font-extrabold leading-tight tracking-tight lg:text-3xl">
            Satu sistem keuangan terpusat untuk pengelolaan pesantren yang transparan dan akuntabel.
          </h2>
          <p className="mt-3 text-xs leading-relaxed text-emerald-100/80 lg:text-sm">
            Mencatat seluruh pemasukan dan pengeluaran secara terstruktur, menghasilkan jurnal otomatis yang seimbang,
            serta menyajikan laporan keuangan profesional secara real-time.
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3">
            {[
              { icon: Wallet, text: 'Multi Rekening & Unit' },
              { icon: TrendingUp, text: 'Dashboard Real-Time' },
              { icon: Landmark, text: 'Jurnal Otomatis Seimbang' },
              { icon: FileBarChart, text: '17 Laporan Keuangan' },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-2 text-[11px] font-medium text-emerald-100">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-500/15 text-emerald-200">
                  <item.icon className="h-3.5 w-3.5" />
                </div>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 border-t border-emerald-700/60 pt-5 text-[10px] text-emerald-200/60">
          © {new Date().getFullYear()} Yayasan Pondok Modern Raudhatussalam Mahato
        </div>
      </div>

      {/* Login form */}
      <div className="flex flex-1 items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">Sistem Informasi Keuangan</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">Masuk ke Akun Anda</h2>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan akun yang diberikan Administrator untuk mengakses modul keuangan pesantren.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-slate-600">Username</span>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="contoh: bendahara1"
                  autoComplete="username"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-slate-600">Password</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {loading ? 'Memeriksa akun...' : 'Masuk ke Sistem'}
            </button>
          </form>

          <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Akun Demo</p>
            <div className="space-y-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => quickFill(acc)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left transition hover:border-emerald-300 hover:bg-emerald-50/50"
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-800">{acc.label}</span>
                    <span className="block text-[10px] text-slate-500">{acc.username} / {acc.password} • {acc.role}</span>
                  </span>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              Klik akun untuk mengisi kredensial secara otomatis.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginView;
