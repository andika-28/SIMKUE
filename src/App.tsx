import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LoginView } from './finance/LoginView';
import { FinanceApp } from './finance/FinanceApp';
import { financeApi, getToken, setToken } from './finance/api';
import { FinanceUser } from './finance/types';

export default function App() {
  const [user, setUser] = useState<FinanceUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      if (!getToken()) {
        setChecking(false);
        return;
      }
      try {
        const res = await financeApi.me();
        if (active) setUser(res.user);
      } catch {
        setToken(null);
      } finally {
        if (active) setChecking(false);
      }
    };
    restore();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.title = 'SIMKEU — Pesantren Modern Raudhatussalam Mahato';
  }, []);

  const handleLogout = async () => {
    await financeApi.logout();
    setUser(null);
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#064E3B] text-lg font-black text-amber-300">R</div>
          <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-700" /> Memeriksa sesi...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView onLogin={setUser} />;
  }

  return <FinanceApp user={user} onLogout={handleLogout} />;
}
