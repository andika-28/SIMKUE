import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LoginView } from './finance/LoginView';
import { FinanceApp } from './finance/FinanceApp';
import { financeApi, getToken, setToken } from './finance/api';
import { FinanceUser } from './finance/types';

export default function App() {
  const [user, setUser] = useState<FinanceUser | null>(null);
  const [checking, setChecking] = useState(true);
  const requestedPathRef = useRef<string | null>(null);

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
    if (checking || user) return;
    const currentPath = window.location.pathname;
    if (currentPath !== '/login') {
      if (currentPath && currentPath !== '/') {
        requestedPathRef.current = currentPath;
      }
      window.history.replaceState(null, '', '/login');
    }
    document.title = 'Masuk | SIMKEU — Pesantren Modern Raudhatussalam Mahato';
  }, [checking, user]);

  const handleLogin = (loggedInUser: FinanceUser) => {
    const target = requestedPathRef.current || '/dashboard';
    requestedPathRef.current = null;
    if (window.location.pathname !== target) {
      window.history.replaceState(null, '', target);
    }
    setUser(loggedInUser);
  };

  const handleLogout = async () => {
    await financeApi.logout();
    requestedPathRef.current = null;
    window.history.replaceState(null, '', '/login');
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
    return <LoginView onLogin={handleLogin} />;
  }

  return <FinanceApp user={user} onLogout={handleLogout} />;
}
