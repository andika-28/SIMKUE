/**
 * SIMKUE API Client
 * Connects frontend React components to the Serverless Backend & Neon PostgreSQL database
 */

import { Student, Transaction, BankAccount, KpiSummary, AppUser, CurrentAuthUser, NotificationItem } from '../types';

const API_BASE = '/api';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });

  if (!res.ok) {
    let errorMsg = `HTTP Error ${res.status}`;
    try {
      const errData = await res.json();
      if (errData && errData.error) errorMsg = errData.error;
    } catch {
      // ignore
    }
    throw new Error(errorMsg);
  }

  return res.json();
}

export const api = {
  // Health
  checkHealth: () => fetchJson<{ status: string; database: string; dbTime: string }>(`${API_BASE}/health`),

  // Auth
  login: (username: string, password: string) =>
    fetchJson<{ success: boolean; user: CurrentAuthUser }>(`${API_BASE}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  // Users
  getUsers: () => fetchJson<AppUser[]>(`${API_BASE}/users`),
  createUser: (user: Partial<AppUser> & { password?: string }) =>
    fetchJson<{ success: boolean; id: string }>(`${API_BASE}/users`, {
      method: 'POST',
      body: JSON.stringify(user),
    }),
  updateUser: (id: string, user: Partial<AppUser> & { password?: string }) =>
    fetchJson<{ success: boolean }>(`${API_BASE}/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(user),
    }),

  // Dashboard Stats
  getDashboardStats: () =>
    fetchJson<{
      kpiSummary: KpiSummary;
      recentTransactions: Transaction[];
      bankAccounts: BankAccount[];
    }>(`${API_BASE}/dashboard/stats`),

  // Students (Santri)
  getStudents: (params?: { unit?: string; kelas?: string; status?: string; search?: string }) => {
    const query = new URLSearchParams(params as any).toString();
    return fetchJson<Student[]>(`${API_BASE}/students${query ? `?${query}` : ''}`);
  },
  createStudent: (student: Partial<Student>) =>
    fetchJson<{ success: boolean; id: string }>(`${API_BASE}/students`, {
      method: 'POST',
      body: JSON.stringify(student),
    }),
  updateStudent: (id: string, student: Partial<Student>) =>
    fetchJson<{ success: boolean }>(`${API_BASE}/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(student),
    }),
  deleteStudent: (id: string) =>
    fetchJson<{ success: boolean }>(`${API_BASE}/students/${id}`, {
      method: 'DELETE',
    }),
  importStudents: (students: Partial<Student>[]) =>
    fetchJson<{ success: boolean; count: number }>(`${API_BASE}/students/import`, {
      method: 'POST',
      body: JSON.stringify({ students }),
    }),

  // Transactions
  getTransactions: (params?: { jenis?: string; limit?: number }) => {
    const query = new URLSearchParams(params as any).toString();
    return fetchJson<Transaction[]>(`${API_BASE}/transactions${query ? `?${query}` : ''}`);
  },
  createTransaction: (tx: Partial<Transaction> & { rekeningId?: string; studentId?: string; metode?: string }) =>
    fetchJson<{ success: boolean; id: string }>(`${API_BASE}/transactions`, {
      method: 'POST',
      body: JSON.stringify(tx),
    }),

  // Bank Accounts
  getBankAccounts: () => fetchJson<BankAccount[]>(`${API_BASE}/bank-accounts`),
  updateBankAccount: (id: string, data: Partial<BankAccount>) =>
    fetchJson<{ success: boolean }>(`${API_BASE}/bank-accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // Monthly Bills
  getMonthlyBills: (params?: { periode?: string; status?: string; kelas?: string; unit?: string }) => {
    const query = new URLSearchParams(params as any).toString();
    return fetchJson<any[]>(`${API_BASE}/monthly-bills${query ? `?${query}` : ''}`);
  },
  generateMonthlyBills: (data: { periode: string; sppMts?: number; sppMa?: number }) =>
    fetchJson<{ success: boolean; count: number; periode: string }>(`${API_BASE}/monthly-bills/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  payMonthlyBill: (id: string, data: { nominalBayar?: number; metode?: string; rekeningId?: string; petugas?: string }) =>
    fetchJson<{ success: boolean; sisaTunggakan: number; status: string }>(`${API_BASE}/monthly-bills/${id}/pay`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // Expenses
  getExpenses: () => fetchJson<any[]>(`${API_BASE}/expenses`),
  createExpense: (data: any) =>
    fetchJson<{ success: boolean; id: string; nomorVoucher: string }>(`${API_BASE}/expenses`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Discounts
  getDiscounts: () => fetchJson<any[]>(`${API_BASE}/discounts`),
  createDiscount: (data: any) =>
    fetchJson<{ success: boolean; id: string }>(`${API_BASE}/discounts`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Settings
  getSettings: <T = any>(key: string) => fetchJson<T>(`${API_BASE}/settings/${key}`),
  updateSettings: (key: string, value: any) =>
    fetchJson<{ success: boolean }>(`${API_BASE}/settings/${key}`, {
      method: 'PUT',
      body: JSON.stringify(value),
    }),

  // Notifications & Audit Logs
  getNotifications: () => fetchJson<NotificationItem[]>(`${API_BASE}/notifications`),
  getAuditLogs: () => fetchJson<any[]>(`${API_BASE}/audit-logs`),
};

export default api;
