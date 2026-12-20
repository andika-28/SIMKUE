import React, { useEffect } from 'react';
import { X, Loader2, Inbox } from 'lucide-react';

export const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15 disabled:bg-slate-50 disabled:text-slate-500';

export const selectCls = inputCls + ' pr-8';

export function Button({
  children, variant = 'primary', size = 'md', className = '', icon: Icon, loading, type = 'button', ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold' | 'outline';
  size?: 'xs' | 'sm' | 'md';
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
}) {
  const variants: Record<string, string> = {
    primary: 'bg-emerald-800 text-white hover:bg-emerald-900 border border-emerald-900 shadow-sm',
    secondary: 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-300',
    outline: 'bg-transparent text-emerald-800 hover:bg-emerald-50 border border-emerald-700',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 border border-transparent',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 border border-rose-700',
    gold: 'bg-amber-500 text-white hover:bg-amber-600 border border-amber-600 shadow-sm',
  };
  const sizes: Record<string, string> = {
    xs: 'px-2 py-1 text-[11px] gap-1 rounded-md',
    sm: 'px-2.5 py-1.5 text-xs gap-1.5 rounded-lg',
    md: 'px-4 py-2 text-sm gap-2 rounded-lg',
  };
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : Icon ? <Icon className="w-3.5 h-3.5" /> : null}
      {children}
    </button>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>{children}</div>;
}

export function Badge({ children, className = '', tone }: { children: React.ReactNode; className?: string; tone?: 'emerald' | 'rose' | 'amber' | 'sky' | 'slate' | 'purple' }) {
  const tones: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${tone ? tones[tone] : 'bg-slate-100 text-slate-600 border-slate-200'} ${className}`}>
      {children}
    </span>
  );
}

export function Field({
  label, required, hint, children, className = '',
}: { label: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-semibold text-slate-600">
        {label} {required && <span className="text-rose-500">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[10px] text-slate-400">{hint}</span>}
    </label>
  );
}

export function Modal({
  open, onClose, title, subtitle, children, footer, size = 'md', bodyClassName = '',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  bodyClassName?: string;
}) {
  if (!open) return null;
  const widths: Record<string, string> = {
    sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl', '2xl': 'max-w-7xl',
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`flex max-h-[92vh] w-full ${widths[size]} flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto px-5 py-4 ${bodyClassName}`}>{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({
  open, onClose, title, subtitle, children, footer, width = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/50 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`fixed right-0 top-0 flex h-full w-full ${width} flex-col bg-white shadow-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function StatCard({
  label, value, sub, icon: Icon, tone = 'emerald', onClick, compact,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: 'emerald' | 'rose' | 'amber' | 'sky' | 'slate' | 'gold' | 'purple';
  onClick?: () => void;
  compact?: boolean;
}) {
  const tones: Record<string, { bg: string; icon: string; accent: string }> = {
    emerald: { bg: 'bg-emerald-50', icon: 'text-emerald-700', accent: 'text-emerald-800' },
    rose: { bg: 'bg-rose-50', icon: 'text-rose-700', accent: 'text-rose-800' },
    amber: { bg: 'bg-amber-50', icon: 'text-amber-700', accent: 'text-amber-800' },
    sky: { bg: 'bg-sky-50', icon: 'text-sky-700', accent: 'text-sky-800' },
    slate: { bg: 'bg-slate-100', icon: 'text-slate-700', accent: 'text-slate-800' },
    gold: { bg: 'bg-amber-50', icon: 'text-amber-700', accent: 'text-amber-800' },
    purple: { bg: 'bg-purple-50', icon: 'text-purple-700', accent: 'text-purple-800' },
  };
  const t = tones[tone];
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition ${onClick ? 'cursor-pointer hover:border-emerald-300 hover:shadow-md' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className={`mt-1.5 ${compact ? 'text-lg' : 'text-xl'} font-extrabold leading-tight ${t.accent}`}>{value}</p>
          {sub && <p className="mt-1 text-[11px] text-slate-500">{sub}</p>}
        </div>
        {Icon && (
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.bg}`}>
            <Icon className={`h-4.5 w-4.5 ${t.icon}`} />
          </div>
        )}
      </div>
    </div>
  );
}

export function ProgressBar({ value, tone }: { value: number; tone?: 'emerald' | 'amber' | 'rose' }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  const selected = tone || (pct >= 90 ? 'rose' : pct >= 80 ? 'amber' : 'emerald');
  const colors: Record<string, string> = { emerald: 'bg-emerald-600', amber: 'bg-amber-500', rose: 'bg-rose-500' };
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full transition-all ${colors[selected]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon, action }: {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}) {
  const IconCmp = Icon || Inbox;
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <IconCmp className="h-6 w-6" />
      </div>
      <h4 className="text-sm font-bold text-slate-700">{title}</h4>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Loader({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
      {label}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }: {
  tabs: { id: string; label: string; count?: number }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            active === tab.id ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {tab.label}
          {tab.count !== undefined && <span className="ml-1 text-[10px] opacity-70">({tab.count})</span>}
        </button>
      ))}
    </div>
  );
}

export function Toast({ message, onClose }: { message: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, 4200);
    return () => clearTimeout(timer);
  }, [message, onClose]);
  if (!message) return null;
  const isError = /gagal|error|tidak|wajib|tolak|kunci/i.test(message);
  return (
    <div className="fixed bottom-5 right-5 z-[100] flex max-w-sm items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 shadow-xl">
      <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${isError ? 'bg-rose-500' : 'bg-emerald-500'}`} />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function SectionHeader({
  title, subtitle, actions,
}: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
