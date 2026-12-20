const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatRupiah(value: number | string | null | undefined, withPrefix = true): string {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: abs % 1 === 0 ? 0 : 2 }).format(abs);
  const sign = n < 0 ? '-' : '';
  return withPrefix ? `${sign}Rp ${formatted}` : `${sign}${formatted}`;
}

export function formatNumber(value: number | string | null | undefined, digits = 0): string {
  const n = Number(value || 0);
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function formatPercent(value: number | string | null | undefined, digits = 1): string {
  return `${formatNumber(value, digits)}%`;
}

export function parseDateOnly(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const clean = String(dateStr).slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = parseDateOnly(dateStr);
  if (!d) return String(dateStr);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = parseDateOnly(dateStr);
  if (!d) return String(dateStr);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(d);
}

export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function todayISO(): string {
  return toDateInput(new Date());
}

export function monthStartISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function weekStartISO(): string {
  const now = new Date();
  const day = now.getDay() || 7;
  const d = new Date(now);
  d.setDate(now.getDate() - day + 1);
  return toDateInput(d);
}

export function yearStartISO(): string {
  return `${new Date().getFullYear()}-01-01`;
}

export function addDaysISO(dateStr: string, delta: number): string {
  const d = parseDateOnly(dateStr) || new Date();
  d.setDate(d.getDate() + delta);
  return toDateInput(d);
}

export function fileToDataUrl(file: File): Promise<{ dataUrl: string; fileName: string; mimeType: string; fileSize: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        dataUrl: String(reader.result || ''),
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
      });
    };
    reader.onerror = () => reject(new Error(`Gagal membaca file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  submitted: { label: 'Menunggu Persetujuan', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Disetujui', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  posted: { label: 'Diposting', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Ditolak', cls: 'bg-red-50 text-red-700 border-red-200' },
  reversed: { label: 'Dibalik', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  pending: { label: 'Menunggu', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};

export const TYPE_META: Record<string, { label: string; cls: string }> = {
  income: { label: 'Pemasukan', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  expense: { label: 'Pengeluaran', cls: 'text-rose-700 bg-rose-50 border-rose-200' },
  transfer: { label: 'Transfer', cls: 'text-sky-700 bg-sky-50 border-sky-200' },
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  asset: 'Aset',
  liability: 'Kewajiban',
  net_asset: 'Aset Neto',
  revenue: 'Pendapatan',
  expense: 'Beban',
  cash: 'Kas Tunai',
  bank: 'Bank',
};

export const JOURNAL_TYPE_LABELS: Record<string, string> = {
  automatic: 'Otomatis',
  manual: 'Manual',
  adjustment: 'Penyesuaian',
  reversal: 'Pembalik',
};

export function hasPermission(permissions: string[] | undefined, code: string, roleCode?: string): boolean {
  if (roleCode === 'super_admin') return true;
  return (permissions || []).includes(code);
}

export function canApprove(user: { roleCode: string; permissions: string[] }): boolean {
  return ['super_admin', 'pimpinan', 'direktur'].includes(user.roleCode) || hasPermission(user.permissions, 'transactions.approve');
}

export function canCreateTx(user: { roleCode: string; permissions: string[] }): boolean {
  return ['super_admin', 'bendahara'].includes(user.roleCode) || hasPermission(user.permissions, 'transactions.create');
}

export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvEscape(value: any): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
