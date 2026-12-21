export interface FinanceUser {
  id: string;
  name: string;
  username: string;
  role: string;
  roleCode: string;
  roleName: string;
  title: string;
  status: string;
  phone: string;
  email: string;
  avatarColor: string;
  avatarInitials: string;
  lastLogin: string;
  isFirstLogin: boolean;
  unitId: string | null;
  unitName: string | null;
  permissions: string[];
}

export interface Unit {
  id: string;
  code: string;
  name: string;
  unitType: string;
  parentId: string | null;
  isActive: boolean;
}

export interface CoaAccount {
  id: string;
  code: string;
  name: string;
  accountType: 'asset' | 'liability' | 'net_asset' | 'revenue' | 'expense';
  normalBalance: 'debit' | 'credit';
  parentId: string | null;
  parentCode?: string | null;
  parentName?: string | null;
  isHeader: boolean;
  isActive: boolean;
  description?: string | null;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  categoryType: 'income' | 'expense';
  parentId: string | null;
  parentName?: string | null;
  parentCode?: string | null;
  coaAccountId: string | null;
  coaCode?: string | null;
  coaName?: string | null;
  description?: string | null;
  isActive: boolean;
  sortOrder?: number;
}

export type ExpenseUserType = 'panitia' | 'instansi' | 'bagian' | 'lainnya';

export interface ExpenseUser {
  id: string;
  code: string;
  name: string;
  userType: ExpenseUserType;
  unitId: string | null;
  unitName?: string | null;
  description?: string | null;
  isActive: boolean;
  transactionCount?: number;
}

export interface FundingSource {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  transactionCount?: number;
  assetCount?: number;
}

export interface FinancialAccount {
  id: string;
  code: string;
  name: string;
  accountType: 'cash' | 'bank';
  bankName?: string | null;
  accountNumber?: string | null;
  accountHolder?: string | null;
  coaAccountId: string;
  coaCode?: string | null;
  coaName?: string | null;
  openingBalance: number;
  openingBalanceDate?: string | null;
  unitId?: string | null;
  unitName?: string | null;
  status: string;
  notes?: string | null;
  balance: number;
}

export interface FiscalYear {
  id: string;
  yearLabel: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isClosed: boolean;
}

export interface InstitutionSettings {
  name?: string;
  shortName?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  leaderName?: string;
  treasurerName?: string;
  logoUrl?: string;
  nsm?: string;
  npsn?: string;
  kemenagSk?: string;
}

export interface FinanceConfig {
  approval_required?: boolean;
  low_balance_threshold?: number;
  budget_warning_threshold?: number;
  fiscal_year?: string;
}

export interface MasterData {
  units: Unit[];
  accounts: CoaAccount[];
  categories: Category[];
  fundingSources: FundingSource[];
  expenseUsers: ExpenseUser[];
  financialAccounts: FinancialAccount[];
  fiscalYears: FiscalYear[];
  settings: Record<string, any>;
}

export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionStatus = 'draft' | 'submitted' | 'approved' | 'posted' | 'rejected' | 'reversed';

export interface TransactionRecord {
  id: string;
  transactionNumber: string;
  transactionType: TransactionType;
  transactionDate: string;
  unitId: string | null;
  unitName: string | null;
  expenseUserId?: string | null;
  expenseUserName?: string | null;
  expenseUserCode?: string | null;
  expenseUserType?: ExpenseUserType | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryCode?: string | null;
  categoryParentName?: string | null;
  fundingSourceId: string | null;
  fundingSourceName: string | null;
  financialAccountId: string | null;
  financialAccountName: string | null;
  destinationFinancialAccountId?: string | null;
  destinationFinancialAccountName?: string | null;
  amount: number;
  partyName: string | null;
  referenceNumber: string | null;
  description: string | null;
  receiptNumber: string | null;
  status: TransactionStatus;
  journalId: string | null;
  journalNumber?: string | null;
  reversedByJournalId?: string | null;
  importBatch?: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  submittedBy?: string | null;
  submittedByName?: string | null;
  submittedAt?: string | null;
  approvedBy?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  postedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  attachmentCount?: number;
}

export interface TransactionLine {
  id?: string;
  lineNo: number;
  accountId?: string;
  accountCode: string;
  accountName: string;
  financialAccountId?: string | null;
  financialAccountName?: string | null;
  debit: number;
  credit: number;
  memo?: string | null;
}

export interface ApprovalItem {
  id: string;
  step?: number;
  status: string;
  notes?: string | null;
  approverName?: string | null;
  decidedAt?: string | null;
  createdAt?: string | null;
}

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt?: string | null;
  uploadedByName?: string | null;
  transactionId?: string | null;
  transactionNumber?: string | null;
  transactionDescription?: string | null;
  dataPreview?: string | null;
}

export interface TransactionDetail {
  transaction: TransactionRecord;
  lines: TransactionLine[];
  journal: JournalSummary | null;
  entries: TransactionLine[];
  attachments: AttachmentMeta[];
  approvals: ApprovalItem[];
}

export interface JournalSummary {
  id: string;
  journalNumber: string;
  journalDate: string;
  journalType: string;
  transactionId?: string | null;
  transactionNumber?: string | null;
  transactionType?: string | null;
  description: string;
  totalDebit: number;
  totalCredit: number;
  status: string;
  createdByName?: string | null;
  createdAt?: string | null;
  postedAt?: string | null;
  reversedByJournalId?: string | null;
  reversedByNumber?: string | null;
  reversalOfNumber?: string | null;
  entryCount?: number;
}

export interface JournalDetail {
  journal: JournalSummary;
  entries: TransactionLine[];
}

export interface LedgerAccountRow {
  id: string;
  code: string;
  name: string;
  accountType: string;
  normalBalance: 'debit' | 'credit';
  isHeader: boolean;
  isActive: boolean;
  opening: number;
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
  closing: number;
  closingDebit: number;
  closingCredit: number;
}

export interface LedgerResponse {
  from: string;
  to: string;
  accounts: LedgerAccountRow[];
  totals: {
    openingDebit: number; openingCredit: number; debit: number; credit: number;
    closingDebit: number; closingCredit: number;
  };
}

export interface LedgerDetailEntry {
  journalId: string;
  journalNumber: string;
  journalDate: string;
  journalType: string;
  journalDescription: string;
  transactionNumber?: string | null;
  transactionType?: string | null;
  memo?: string | null;
  financialAccountName?: string | null;
  unitName?: string | null;
  debit: number;
  credit: number;
  balance: number;
}

export interface DashboardData {
  period: { from: string; to: string };
  filters: { unitId: string | null; accountId: string | null };
  summary: {
    totalBalance: number;
    totalIncome: number;
    totalExpense: number;
    surplus: number;
    cashBalance: number;
    bankBalance: number;
    totalReceivable: number;
    totalLiability: number;
    activeAccountCount: number;
    pendingApprovalsCount: number;
  };
  charts: {
    monthly: { month: string; label: string; income: number; expense: number; surplus: number }[];
    balanceTrend: { month: string; label: string; balance: number }[];
    incomeComposition: { name: string; amount: number; percentage: number }[];
    expenseComposition: { name: string; amount: number; percentage: number }[];
    budgetComparison: { id: string; name: string; unitName: string | null; total: number; realization: number; percentage: number; remaining: number }[];
  };
  recentTransactions: {
    id: string; transactionNumber: string; transactionType: TransactionType; transactionDate: string;
    description: string | null; categoryName: string | null; unitName: string | null;
    financialAccountName: string | null; amount: number; status: TransactionStatus;
  }[];
  pendingApprovals: {
    id: string; transactionNumber: string; transactionType: TransactionType; transactionDate: string;
    description: string | null; categoryName: string | null; unitName: string | null; amount: number;
    createdByName: string | null; submittedAt: string | null;
  }[];
  lowBalanceAccounts: { id: string; name: string; code: string; accountType: string; balance: number }[];
  budgetAlerts: { id: string; name: string; unitName: string | null; totalAmount: number; realization: number; remaining: number; percentage: number }[];
  topAccounts: { id: string; name: string; code: string; accountType: string; bankName?: string | null; balance: number }[];
  unitRecap: { unitId: string; unitCode: string; unitName: string; income: number; expense: number; surplus: number; cashBalance: number; journalNet: number }[];
  thresholds: { lowBalance: number; budgetWarning: number };
}

export interface BudgetDetailRecord {
  id?: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryCode?: string | null;
  programName: string | null;
  amount: number;
  realization?: number;
  remaining?: number;
  percentage?: number;
  notes?: string | null;
}

export interface BudgetRecord {
  id: string;
  budgetNumber: string;
  name: string;
  fiscalYearId: string | null;
  fiscalYearLabel: string | null;
  unitId: string | null;
  unitName: string | null;
  totalAmount: number;
  realization: number;
  remaining: number;
  percentage: number;
  status: string;
  notes: string | null;
  details: BudgetDetailRecord[];
  createdAt: string;
}

export interface AssetRecord {
  id: string;
  assetCode: string;
  name: string;
  category: string | null;
  acquisitionDate: string | null;
  acquisitionCost: number;
  fundingSourceId: string | null;
  fundingSourceName: string | null;
  unitId: string | null;
  unitName: string | null;
  location: string | null;
  condition: string;
  usefulLifeYears: number;
  salvageValue: number;
  accumulatedDepreciation: number;
  depreciationEnabled: boolean;
  status: string;
  notes: string | null;
  monthlyDepreciation: number;
  suggestedAccumulated: number;
  bookValue: number;
  createdAt: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: string;
  format?: string;
}

export interface ReportResponse {
  type: string;
  title: string;
  period: { from: string; to: string };
  filters: {
    unitId: string | null; accountId: string | null; categoryId: string | null;
    fundingSourceId: string | null; coaAccountId: string | null;
  };
  meta: { generatedAt: string; preparedBy: string; institutionName: string };
  columns: ReportColumn[];
  rows: Record<string, any>[];
  summary: Record<string, any>;
  totals?: Record<string, number>;
}

export interface ProfileRecord {
  id: string;
  username: string;
  fullName: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  avatarColor: string;
  avatarInitials: string;
  isFirstLogin: boolean;
  lastLogin: string | null;
  createdBy: string | null;
  roleId: string | null;
  roleCode: string | null;
  roleName: string | null;
  unitId: string | null;
  unitName: string | null;
}

export interface RoleRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: string[];
}

export interface PermissionRecord {
  id: string;
  code: string;
  name: string;
  module: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  username: string | null;
  userName: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface ReconciliationRecord {
  id: string;
  financialAccountId: string;
  accountName: string;
  bankName: string | null;
  accountNumber: string | null;
  periodStart: string;
  periodEnd: string;
  statementBalance: number;
  bookBalance: number;
  difference: number;
  status: string;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
}
