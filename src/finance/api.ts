import {
  MasterData, FinanceUser, TransactionRecord, TransactionDetail, JournalSummary, JournalDetail,
  LedgerResponse, LedgerDetailEntry, LedgerAccountRow, DashboardData, BudgetRecord, AssetRecord,
  ReportResponse, AttachmentMeta, ProfileRecord, RoleRecord, PermissionRecord, AuditLogRecord,
  ReconciliationRecord, FiscalYear,
} from './types';

const API_BASE = '/api';
const TOKEN_KEY = 'pf_session_token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage failures
  }
}

function buildQuery(params?: Record<string, any>): string {
  if (!params) return '';
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') {
      usp.append(key, String(value));
    }
  });
  const q = usp.toString();
  return q ? `?${q}` : '';
}

async function request<T>(path: string, options?: RequestInit & { skipAuth?: boolean }): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token && !options?.skipAuth) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const message = payload?.error || `Permintaan gagal (HTTP ${res.status})`;
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return payload as T;
}

export const financeApi = {
  // Auth
  login: async (username: string, password: string) => {
    const res = await request<{ success: boolean; token: string; user: FinanceUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      skipAuth: true,
    });
    if (res.token) setToken(res.token);
    return res;
  },
  me: () => request<{ user: FinanceUser }>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ success: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  logout: async () => {
    try {
      await request('/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // ignore
    }
    setToken(null);
  },

  // Bootstrap
  masterAll: () => request<MasterData>('/master/all'),
  getFinancialAccounts: (params?: { as_of?: string }) =>
    request<any[]>(`/financial-accounts${buildQuery(params)}`),

  // Units
  createUnit: (data: any) => request('/units', { method: 'POST', body: JSON.stringify(data) }),
  updateUnit: (id: string, data: any) => request(`/units/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // COA
  createAccount: (data: any) => request('/accounts', { method: 'POST', body: JSON.stringify(data) }),
  updateAccount: (id: string, data: any) => request(`/accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Categories
  createCategory: (data: any) => request('/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: any) => request(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Funding sources
  createFundingSource: (data: any) => request('/funding-sources', { method: 'POST', body: JSON.stringify(data) }),
  updateFundingSource: (id: string, data: any) => request(`/funding-sources/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteFundingSource: (id: string) => request(`/funding-sources/${id}`, { method: 'DELETE' }),

  // Expense users (Unit Pengguna Dana - khusus pengeluaran)
  createExpenseUser: (data: any) => request<{ success: boolean; expenseUser: any }>('/expense-users', { method: 'POST', body: JSON.stringify(data) }),
  updateExpenseUser: (id: string, data: any) => request(`/expense-users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteExpenseUser: (id: string) => request(`/expense-users/${id}`, { method: 'DELETE' }),

  // Financial accounts
  createFinancialAccount: (data: any) =>
    request('/financial-accounts', { method: 'POST', body: JSON.stringify(data) }),
  updateFinancialAccount: (id: string, data: any) =>
    request(`/financial-accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  adjustBalance: (id: string, data: { targetBalance: number; date: string; description?: string }) =>
    request<{ success: boolean; journal?: { id: string; journal_number: string } }>(`/financial-accounts/${id}/adjust-balance`, { method: 'POST', body: JSON.stringify(data) }),

  // Fiscal years
  createFiscalYear: (data: any) => request('/fiscal-years', { method: 'POST', body: JSON.stringify(data) }),
  updateFiscalYear: (id: string, data: any) =>
    request<{ success: boolean; fiscalYear: FiscalYear }>(`/fiscal-years/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // Profiles & access
  getProfiles: () => request<ProfileRecord[]>('/profiles'),
  createProfile: (data: any) => request('/profiles', { method: 'POST', body: JSON.stringify(data) }),
  updateProfile: (id: string, data: any) => request(`/profiles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  getAccess: () => request<{ roles: RoleRecord[]; permissions: PermissionRecord[] }>('/access/roles'),
  updateRolePermissions: (roleId: string, permissionCodes: string[]) =>
    request(`/access/roles/${roleId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissionCodes }),
    }),

  // Settings
  getSettings: () => request<Record<string, any>>('/settings'),
  updateSetting: (key: string, value: any) =>
    request(`/settings/${key}`, { method: 'PUT', body: JSON.stringify(value) }),

  // Attachments
  listAttachments: (params?: { transaction_id?: string }) =>
    request<AttachmentMeta[]>(`/attachments${buildQuery(params)}`),
  getAttachment: (id: string) =>
    request<{ id: string; fileName: string; mimeType: string; fileSize: number; dataUrl: string; transactionId?: string }>(`/attachments/${id}`),
  createAttachment: (data: { transactionId?: string; assetId?: string; fileName: string; mimeType?: string; fileSize?: number; dataUrl: string }) =>
    request('/attachments', { method: 'POST', body: JSON.stringify(data) }),
  deleteAttachment: (id: string) => request(`/attachments/${id}`, { method: 'DELETE' }),

  // Transactions
  listTransactions: (params?: Record<string, any>) => request<TransactionRecord[]>(`/transactions${buildQuery(params)}`),
  getTransaction: (id: string) => request<TransactionDetail>(`/transactions/${id}`),
  createTransaction: (data: any) =>
    request<{ success: boolean; duplicate?: boolean; id: string; transactionNumber?: string; status?: string }>('/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  bulkTransactions: (transactions: any[]) =>
    request<{ success: boolean; count: number; results: any[] }>('/transactions/bulk', {
      method: 'POST',
      body: JSON.stringify({ transactions }),
    }),
  importTransactions: (rows: any[]) =>
    request<{ success: boolean; total: number; imported: number; duplicate: number; errorCount: number; errors: any[]; duplicates: any[]; batch: string }>('/transactions/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }),
  updateTransaction: (id: string, data: any) =>
    request(`/transactions/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  submitTransaction: (id: string) =>
    request<{ success: boolean }>(`/transactions/${id}/submit`, { method: 'POST', body: '{}' }),
  approveTransaction: (id: string, notes?: string) =>
    request<{ success: boolean; journalNumber: string }>(`/transactions/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  rejectTransaction: (id: string, notes?: string) =>
    request<{ success: boolean }>(`/transactions/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  reverseTransaction: (id: string, date?: string) =>
    request<{ success: boolean; journalNumber: string }>(`/transactions/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ date }),
    }),
  deleteTransaction: (id: string) => request(`/transactions/${id}`, { method: 'DELETE' }),

  // Journals & accounting
  listJournals: (params?: Record<string, any>) => request<JournalSummary[]>(`/journals${buildQuery(params)}`),
  getJournal: (id: string) => request<JournalDetail>(`/journals/${id}`),
  createJournal: (data: any) => request<{ success: boolean; journal: any }>('/journals', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  reverseJournal: (id: string, date?: string) =>
    request<{ success: boolean; journalNumber: string }>(`/journals/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ date }),
    }),
  getLedger: (params?: Record<string, any>) => request<LedgerResponse>(`/ledger${buildQuery(params)}`),
  getLedgerDetail: (accountId: string, params?: Record<string, any>) =>
    request<{ account: LedgerAccountRow; from: string; to: string; entries: LedgerDetailEntry[] }>(
      `/ledger/${accountId}${buildQuery(params)}`
    ),
  getTrialBalance: (params?: Record<string, any>) =>
    request<{ from: string; to: string; rows: LedgerAccountRow[]; totals: any }>(`/trial-balance${buildQuery(params)}`),

  // Dashboard & operations
  getDashboard: (params?: Record<string, any>) => request<DashboardData>(`/dashboard${buildQuery(params)}`),
  getApprovals: () => request<{ pending: any[]; history: any[] }>('/approvals'),
  listBudgets: (params?: Record<string, any>) => request<BudgetRecord[]>(`/budgets${buildQuery(params)}`),
  createBudget: (data: any) => request<{ success: boolean; id: string }>('/budgets', { method: 'POST', body: JSON.stringify(data) }),
  updateBudget: (id: string, data: any) => request(`/budgets/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  listAssets: () => request<AssetRecord[]>('/assets'),
  createAsset: (data: any) => request('/assets', { method: 'POST', body: JSON.stringify(data) }),
  updateAsset: (id: string, data: any) => request(`/assets/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  depreciateAsset: (id: string, asOfDate: string) =>
    request<{ success: boolean; accumulatedDepreciation: number; journalNumber: string }>(`/assets/${id}/depreciate`, {
      method: 'POST',
      body: JSON.stringify({ asOfDate }),
    }),
  listReconciliations: (params?: Record<string, any>) =>
    request<ReconciliationRecord[]>(`/reconciliations${buildQuery(params)}`),
  createReconciliation: (data: any) =>
    request<{ success: boolean; reconciliation: any }>('/reconciliations', { method: 'POST', body: JSON.stringify(data) }),
  listAuditLogs: (params?: Record<string, any>) => request<AuditLogRecord[]>(`/audit-logs${buildQuery(params)}`),

  // Reports
  getReport: (type: string, params?: Record<string, any>) =>
    request<ReportResponse>(`/reports/${type}${buildQuery(params)}`),
};

export default financeApi;
