import { pool } from './db';
import { hashPassword } from './auth';
import {
  buildLinesForTransaction,
  createJournal,
  nextNumber,
  postTransaction,
  saveTransactionLines,
} from './accounting';

const SEED_ACCOUNTS: [string, string, string, string, string | null, boolean][] = [
  ['1000', 'Aset', 'asset', 'debit', null, true],
  ['1100', 'Kas dan Bank', 'asset', 'debit', '1000', true],
  ['1101', 'Kas Tunai', 'asset', 'debit', '1100', false],
  ['1102', 'Bank BNI Bendahara 1', 'asset', 'debit', '1100', false],
  ['1103', 'Bank BNI Bendahara 2', 'asset', 'debit', '1100', false],
  ['1104', 'Bank BNI Bendahara 3', 'asset', 'debit', '1100', false],
  ['1200', 'Piutang', 'asset', 'debit', '1000', true],
  ['1201', 'Piutang SPP', 'asset', 'debit', '1200', false],
  ['1202', 'Piutang Lain-lain', 'asset', 'debit', '1200', false],
  ['1300', 'Aset Tetap', 'asset', 'debit', '1000', true],
  ['1301', 'Peralatan dan Inventaris', 'asset', 'debit', '1300', false],
  ['1302', 'Kendaraan', 'asset', 'debit', '1300', false],
  ['1309', 'Akumulasi Penyusutan Aset Tetap', 'asset', 'credit', '1300', false],
  ['2000', 'Kewajiban', 'liability', 'credit', null, true],
  ['2101', 'Kewajiban Lain-lain', 'liability', 'credit', '2000', false],
  ['2201', 'Utang Usaha', 'liability', 'credit', '2000', false],
  ['3000', 'Aset Neto', 'net_asset', 'credit', null, true],
  ['3001', 'Aset Neto Tidak Terikat', 'net_asset', 'credit', '3000', false],
  ['3002', 'Aset Neto Terikat', 'net_asset', 'credit', '3000', false],
  ['3999', 'Penyesuaian Saldo', 'net_asset', 'credit', '3000', false],
  ['4000', 'Pendapatan', 'revenue', 'credit', null, true],
  ['4100', 'Pendapatan Pendidikan', 'revenue', 'credit', '4000', true],
  ['4101', 'Pendapatan SPP', 'revenue', 'credit', '4100', false],
  ['4102', 'Pendapatan Uang Makan', 'revenue', 'credit', '4100', false],
  ['4103', 'Pendapatan Listrik dan Air', 'revenue', 'credit', '4100', false],
  ['4104', 'Pendapatan Uang Pembangunan', 'revenue', 'credit', '4100', false],
  ['4105', 'Pendapatan Uang Kertas', 'revenue', 'credit', '4100', false],
  ['4106', 'Pendapatan Uang Kegiatan', 'revenue', 'credit', '4100', false],
  ['4107', 'Penerimaan Pendidikan Lainnya', 'revenue', 'credit', '4100', false],
  ['4200', 'Pendapatan Nonpendidikan', 'revenue', 'credit', '4000', true],
  ['4201', 'Donasi', 'revenue', 'credit', '4200', false],
  ['4202', 'Infak', 'revenue', 'credit', '4200', false],
  ['4203', 'Sedekah', 'revenue', 'credit', '4200', false],
  ['4204', 'Wakaf', 'revenue', 'credit', '4200', false],
  ['4205', 'Bantuan BAZNAS', 'revenue', 'credit', '4200', false],
  ['4206', 'Bantuan Pemerintah', 'revenue', 'credit', '4200', false],
  ['4207', 'Hibah', 'revenue', 'credit', '4200', false],
  ['4208', 'Pendapatan Unit Usaha', 'revenue', 'credit', '4200', false],
  ['4209', 'Pendapatan Lainnya', 'revenue', 'credit', '4200', false],
  ['5000', 'Beban Program', 'expense', 'debit', null, true],
  ['5100', 'Beban Pendidikan', 'expense', 'debit', '5000', true],
  ['5101', 'Beban Buku Pelajaran', 'expense', 'debit', '5100', false],
  ['5102', 'Beban Ujian', 'expense', 'debit', '5100', false],
  ['5103', 'Beban Kegiatan Akademik', 'expense', 'debit', '5100', false],
  ['5104', 'Beban Perlengkapan Pembelajaran', 'expense', 'debit', '5100', false],
  ['5200', 'Beban Konsumsi', 'expense', 'debit', '5000', true],
  ['5201', 'Beban Belanja Dapur', 'expense', 'debit', '5200', false],
  ['5202', 'Beban Bahan Makanan', 'expense', 'debit', '5200', false],
  ['5203', 'Beban Air Minum', 'expense', 'debit', '5200', false],
  ['5204', 'Beban Konsumsi Kegiatan', 'expense', 'debit', '5200', false],
  ['5300', 'Beban Kegiatan Santri', 'expense', 'debit', '5000', true],
  ['5301', 'Beban Olahraga', 'expense', 'debit', '5300', false],
  ['5302', 'Beban Kepramukaan', 'expense', 'debit', '5300', false],
  ['5303', 'Beban MTQ', 'expense', 'debit', '5300', false],
  ['5304', 'Beban Ekstrakurikuler', 'expense', 'debit', '5300', false],
  ['5305', 'Beban Kegiatan Pesantren', 'expense', 'debit', '5300', false],
  ['5400', 'Beban Sosial', 'expense', 'debit', '5000', true],
  ['5401', 'Beban Beasiswa', 'expense', 'debit', '5400', false],
  ['5402', 'Bantuan Santri', 'expense', 'debit', '5400', false],
  ['5403', 'Bantuan Masyarakat', 'expense', 'debit', '5400', false],
  ['6000', 'Beban Operasional', 'expense', 'debit', null, true],
  ['6100', 'Beban Operasional Umum', 'expense', 'debit', '6000', true],
  ['6101', 'Beban Listrik', 'expense', 'debit', '6100', false],
  ['6102', 'Beban Air', 'expense', 'debit', '6100', false],
  ['6103', 'Beban Internet', 'expense', 'debit', '6100', false],
  ['6104', 'Beban Telepon', 'expense', 'debit', '6100', false],
  ['6105', 'Beban ATK', 'expense', 'debit', '6100', false],
  ['6106', 'Beban Kebersihan', 'expense', 'debit', '6100', false],
  ['6107', 'Beban Perlengkapan Kantor', 'expense', 'debit', '6100', false],
  ['6200', 'Beban SDM', 'expense', 'debit', '6000', true],
  ['6201', 'Beban Gaji Guru', 'expense', 'debit', '6200', false],
  ['6202', 'Beban Gaji Karyawan', 'expense', 'debit', '6200', false],
  ['6203', 'Beban Honorarium', 'expense', 'debit', '6200', false],
  ['6204', 'Beban Tunjangan', 'expense', 'debit', '6200', false],
  ['6205', 'Beban Pelatihan', 'expense', 'debit', '6200', false],
  ['6301', 'Beban Penyusutan Aset Tetap', 'expense', 'debit', '6000', false],
  ['7000', 'Beban Lainnya', 'expense', 'debit', null, true],
  ['7100', 'Beban Pembangunan', 'expense', 'debit', '7000', true],
  ['7101', 'Beban Material Bangunan', 'expense', 'debit', '7100', false],
  ['7102', 'Beban Renovasi', 'expense', 'debit', '7100', false],
  ['7103', 'Beban Pemeliharaan', 'expense', 'debit', '7100', false],
  ['7104', 'Beban Upah Pekerja', 'expense', 'debit', '7100', false],
];

const SEED_CATEGORIES: [string, string, string, string | null, string | null, boolean?][] = [
  ['INC-01', 'Penerimaan pendidikan', 'income', null, null],
  ['INC-01-01', 'SPP', 'income', 'INC-01', '4101'],
  ['INC-01-02', 'Uang makan', 'income', 'INC-01', '4102'],
  ['INC-01-03', 'Listrik dan air', 'income', 'INC-01', '4103'],
  ['INC-01-04', 'Uang pembangunan', 'income', 'INC-01', '4104'],
  ['INC-01-05', 'Uang kertas', 'income', 'INC-01', '4105'],
  ['INC-01-06', 'Uang kegiatan', 'income', 'INC-01', '4106'],
  ['INC-01-07', 'Penerimaan pendidikan lainnya', 'income', 'INC-01', '4107'],
  ['INC-02', 'Penerimaan nonpendidikan', 'income', null, null],
  ['INC-02-01', 'Donasi', 'income', 'INC-02', '4201'],
  ['INC-02-02', 'Infak', 'income', 'INC-02', '4202'],
  ['INC-02-03', 'Sedekah', 'income', 'INC-02', '4203'],
  ['INC-02-04', 'Wakaf', 'income', 'INC-02', '4204'],
  ['INC-02-05', 'Bantuan BAZNAS', 'income', 'INC-02', '4205'],
  ['INC-02-06', 'Bantuan pemerintah', 'income', 'INC-02', '4206'],
  ['INC-02-07', 'Hibah', 'income', 'INC-02', '4207'],
  ['INC-02-08', 'Pendapatan unit usaha', 'income', 'INC-02', '4208'],
  ['INC-02-09', 'Pendapatan lainnya', 'income', 'INC-02', '4209'],
  ['EXP-01', 'Operasional', 'expense', null, null],
  ['EXP-01-01', 'Listrik', 'expense', 'EXP-01', '6101'],
  ['EXP-01-02', 'Air', 'expense', 'EXP-01', '6102'],
  ['EXP-01-03', 'Internet', 'expense', 'EXP-01', '6103'],
  ['EXP-01-04', 'Telepon', 'expense', 'EXP-01', '6104'],
  ['EXP-01-05', 'ATK', 'expense', 'EXP-01', '6105'],
  ['EXP-01-06', 'Kebersihan', 'expense', 'EXP-01', '6106'],
  ['EXP-01-07', 'Perlengkapan kantor', 'expense', 'EXP-01', '6107'],
  ['EXP-02', 'SDM', 'expense', null, null],
  ['EXP-02-01', 'Gaji guru', 'expense', 'EXP-02', '6201'],
  ['EXP-02-02', 'Gaji karyawan', 'expense', 'EXP-02', '6202'],
  ['EXP-02-03', 'Honorarium', 'expense', 'EXP-02', '6203'],
  ['EXP-02-04', 'Tunjangan', 'expense', 'EXP-02', '6204'],
  ['EXP-02-05', 'Pelatihan', 'expense', 'EXP-02', '6205'],
  ['EXP-03', 'Pendidikan', 'expense', null, null],
  ['EXP-03-01', 'Buku pelajaran', 'expense', 'EXP-03', '5101'],
  ['EXP-03-02', 'Ujian', 'expense', 'EXP-03', '5102'],
  ['EXP-03-03', 'Kegiatan akademik', 'expense', 'EXP-03', '5103'],
  ['EXP-03-04', 'Perlengkapan pembelajaran', 'expense', 'EXP-03', '5104'],
  ['EXP-04', 'Konsumsi', 'expense', null, null],
  ['EXP-04-01', 'Belanja dapur', 'expense', 'EXP-04', '5201'],
  ['EXP-04-02', 'Bahan makanan', 'expense', 'EXP-04', '5202'],
  ['EXP-04-03', 'Air minum', 'expense', 'EXP-04', '5203'],
  ['EXP-04-04', 'Konsumsi kegiatan', 'expense', 'EXP-04', '5204'],
  ['EXP-05', 'Pembangunan', 'expense', null, null],
  ['EXP-05-01', 'Material bangunan', 'expense', 'EXP-05', '7101'],
  ['EXP-05-02', 'Renovasi', 'expense', 'EXP-05', '7102'],
  ['EXP-05-03', 'Pemeliharaan', 'expense', 'EXP-05', '7103'],
  ['EXP-05-04', 'Upah pekerja', 'expense', 'EXP-05', '7104'],
  ['EXP-06', 'Kegiatan santri', 'expense', null, null],
  ['EXP-06-01', 'Olahraga', 'expense', 'EXP-06', '5301'],
  ['EXP-06-02', 'Kepramukaan', 'expense', 'EXP-06', '5302'],
  ['EXP-06-03', 'MTQ', 'expense', 'EXP-06', '5303'],
  ['EXP-06-04', 'Ekstrakurikuler', 'expense', 'EXP-06', '5304'],
  ['EXP-06-05', 'Kegiatan pesantren', 'expense', 'EXP-06', '5305'],
  ['EXP-07', 'Aset', 'expense', null, null],
  ['EXP-07-01', 'Komputer', 'expense', 'EXP-07', '1301'],
  ['EXP-07-02', 'Meja dan kursi', 'expense', 'EXP-07', '1301'],
  ['EXP-07-03', 'Peralatan', 'expense', 'EXP-07', '1301'],
  ['EXP-07-04', 'Kendaraan', 'expense', 'EXP-07', '1302'],
  ['EXP-07-05', 'Perlengkapan lainnya', 'expense', 'EXP-07', '1301'],
  ['EXP-08', 'Sosial', 'expense', null, null],
  ['EXP-08-01', 'Beasiswa', 'expense', 'EXP-08', '5401'],
  ['EXP-08-02', 'Bantuan santri', 'expense', 'EXP-08', '5402'],
  ['EXP-08-03', 'Bantuan masyarakat', 'expense', 'EXP-08', '5403'],
];

const PERMISSIONS: [string, string, string][] = [
  ['dashboard.view', 'Melihat dashboard', 'Dashboard'],
  ['transactions.view', 'Melihat transaksi', 'Transaksi'],
  ['transactions.create', 'Mencatat transaksi', 'Transaksi'],
  ['transactions.submit', 'Mengajukan transaksi', 'Transaksi'],
  ['transactions.approve', 'Menyetujui transaksi', 'Transaksi'],
  ['transactions.reverse', 'Membalik / koreksi transaksi', 'Transaksi'],
  ['journals.view', 'Melihat jurnal umum', 'Akuntansi'],
  ['journals.create', 'Membuat jurnal manual', 'Akuntansi'],
  ['ledger.view', 'Melihat buku besar', 'Akuntansi'],
  ['accounts.view', 'Melihat COA', 'Akuntansi'],
  ['accounts.manage', 'Mengelola COA', 'Akuntansi'],
  ['cashbank.view', 'Melihat kas dan bank', 'Kas & Bank'],
  ['cashbank.manage', 'Mengelola rekening kas dan bank', 'Kas & Bank'],
  ['reconciliation.manage', 'Rekonsiliasi bank', 'Kas & Bank'],
  ['categories.manage', 'Mengelola kategori keuangan', 'Master Data'],
  ['units.manage', 'Mengelola unit organisasi', 'Master Data'],
  ['funding_sources.manage', 'Mengelola sumber dana', 'Master Data'],
  ['budgets.view', 'Melihat anggaran', 'Anggaran'],
  ['budgets.manage', 'Mengelola anggaran', 'Anggaran'],
  ['assets.view', 'Melihat aset', 'Aset'],
  ['assets.manage', 'Mengelola aset', 'Aset'],
  ['approvals.view', 'Melihat persetujuan', 'Persetujuan'],
  ['approvals.decide', 'Memutuskan persetujuan', 'Persetujuan'],
  ['reports.view', 'Melihat laporan', 'Laporan'],
  ['reports.export', 'Mengekspor laporan', 'Laporan'],
  ['attachments.manage', 'Mengelola dokumen & lampiran', 'Dokumen'],
  ['users.manage', 'Mengelola pengguna & hak akses', 'Pengaturan'],
  ['settings.manage', 'Mengelola pengaturan sistem', 'Pengaturan'],
  ['audit.view', 'Melihat audit trail', 'Audit'],
];

const ROLE_PERMISSIONS: Record<string, string[] | '*'> = {
  super_admin: '*',
  pimpinan: [
    'dashboard.view', 'transactions.view', 'transactions.approve', 'journals.view', 'ledger.view',
    'accounts.view', 'cashbank.view', 'budgets.view', 'assets.view', 'approvals.view', 'approvals.decide',
    'reports.view', 'reports.export', 'audit.view',
  ],
  direktur: [
    'dashboard.view', 'transactions.view', 'transactions.approve', 'journals.view', 'ledger.view',
    'accounts.view', 'cashbank.view', 'budgets.view', 'assets.view', 'approvals.view', 'approvals.decide',
    'reports.view', 'reports.export', 'audit.view',
  ],
  bendahara: [
    'dashboard.view', 'transactions.view', 'transactions.create', 'transactions.submit',
    'transactions.reverse', 'journals.view', 'journals.create', 'ledger.view', 'accounts.view',
    'cashbank.view', 'cashbank.manage', 'reconciliation.manage', 'categories.manage', 'budgets.view',
    'budgets.manage', 'assets.view', 'assets.manage', 'approvals.view', 'reports.view', 'reports.export',
    'attachments.manage',
  ],
  auditor: [
    'dashboard.view', 'transactions.view', 'journals.view', 'ledger.view', 'accounts.view',
    'cashbank.view', 'budgets.view', 'assets.view', 'approvals.view', 'reports.view', 'reports.export',
    'audit.view',
  ],
};

const SEED_PROFILES: [string, string, string, string, string, string | null, string, string, string][] = [
  ['admin', 'admin123', 'Ahmad Fauzi', 'Kepala IT & Admin Sistem', 'super_admin', null, 'admin@raudhatussalam.sch.id', '0812-7890-1234', 'AF'],
  ['pimpinan', 'pimpinan123', 'KH. Syarifuddin', 'Pimpinan Pondok Pesantren', 'pimpinan', null, 'pimpinan@raudhatussalam.sch.id', '0811-2345-6789', 'KS'],
  ['direktur', 'direktur123', 'Ust. M. Fadhil', 'Direktur Pendidikan', 'direktur', 'MTS', 'direktur@raudhatussalam.sch.id', '0812-9012-3456', 'MF'],
  ['bendahara1', 'bendahara123', 'Siti Rahmawati', 'Bendahara Pesantren', 'bendahara', 'PST', 'bendahara1@raudhatussalam.sch.id', '0813-4567-8901', 'SR'],
  ['bendahara2', 'bendahara123', 'Nurul Hidayah', 'Bendahara MTs', 'bendahara', 'MTS', 'bendahara2@raudhatussalam.sch.id', '0821-6789-0123', 'NH'],
  ['auditor', 'auditor123', 'Ust. Zulkifli, S.Kom', 'Auditor Internal', 'auditor', null, 'auditor@raudhatussalam.sch.id', '0852-1111-2222', 'ZA'],
];

async function createSchema(client: any) {
  // Preserve legacy student-billing transaction table if it has the old structure
  const existingTx = await client.query(`SELECT to_regclass('public.transactions') AS reg`);
  if (existingTx.rows[0].reg) {
    const col = await client.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'transaction_date'`
    );
    if (col.rows.length === 0) {
      const legacy = await client.query(`SELECT to_regclass('public.legacy_transactions') AS reg`);
      const legacyName = legacy.rows[0].reg ? `legacy_transactions_${Date.now()}` : 'legacy_transactions';
      await client.query(`ALTER TABLE transactions RENAME TO ${legacyName}`);
      console.log(`Legacy table "transactions" renamed to "${legacyName}".`);
    }
  }

  const statements = [
    `CREATE TABLE IF NOT EXISTS roles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(50) UNIQUE NOT NULL,
      name VARCHAR(100) NOT NULL,
      description TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS permissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(80) UNIQUE NOT NULL,
      name VARCHAR(150) NOT NULL,
      module VARCHAR(60) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS role_permissions (
      role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
      permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    )`,
    `CREATE TABLE IF NOT EXISTS organizational_units (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(30) UNIQUE NOT NULL,
      name VARCHAR(120) NOT NULL,
      unit_type VARCHAR(50) DEFAULT 'unit',
      parent_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS fiscal_years (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      year_label VARCHAR(50) UNIQUE NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      is_active BOOLEAN DEFAULT FALSE,
      is_closed BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(20) UNIQUE NOT NULL,
      name VARCHAR(150) NOT NULL,
      account_type VARCHAR(30) NOT NULL CHECK (account_type IN ('asset','liability','net_asset','revenue','expense')),
      normal_balance VARCHAR(10) NOT NULL CHECK (normal_balance IN ('debit','credit')),
      parent_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
      is_header BOOLEAN DEFAULT FALSE,
      is_active BOOLEAN DEFAULT TRUE,
      description TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      username VARCHAR(60) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      full_name VARCHAR(150) NOT NULL,
      title VARCHAR(150),
      role_id UUID REFERENCES roles(id) ON DELETE SET NULL,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      email VARCHAR(150),
      phone VARCHAR(50),
      status VARCHAR(20) DEFAULT 'Aktif',
      avatar_color VARCHAR(80) DEFAULT 'bg-emerald-700 text-white',
      avatar_initials VARCHAR(10) DEFAULT 'US',
      is_first_login BOOLEAN DEFAULT FALSE,
      last_login VARCHAR(100),
      failed_attempts INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS user_roles (
      profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
      role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
      PRIMARY KEY (profile_id, role_id)
    )`,
    `CREATE TABLE IF NOT EXISTS financial_accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(30) UNIQUE NOT NULL,
      name VARCHAR(130) NOT NULL,
      account_type VARCHAR(20) NOT NULL DEFAULT 'bank' CHECK (account_type IN ('cash','bank')),
      bank_name VARCHAR(100),
      account_number VARCHAR(80),
      account_holder VARCHAR(150),
      coa_account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
      opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
      opening_balance_date DATE,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      status VARCHAR(20) DEFAULT 'Aktif',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS transaction_categories (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(30) UNIQUE NOT NULL,
      name VARCHAR(150) NOT NULL,
      category_type VARCHAR(20) NOT NULL CHECK (category_type IN ('income','expense')),
      parent_id UUID REFERENCES transaction_categories(id) ON DELETE SET NULL,
      coa_account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
      description TEXT,
      is_active BOOLEAN DEFAULT TRUE,
      sort_order INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS funding_sources (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(30) UNIQUE NOT NULL,
      name VARCHAR(130) NOT NULL,
      description TEXT,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS document_sequences (
      key VARCHAR(60) PRIMARY KEY,
      last_number INT NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      transaction_number VARCHAR(60) UNIQUE NOT NULL,
      transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('income','expense','transfer')),
      transaction_date DATE NOT NULL,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      category_id UUID REFERENCES transaction_categories(id) ON DELETE SET NULL,
      funding_source_id UUID REFERENCES funding_sources(id) ON DELETE SET NULL,
      financial_account_id UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
      destination_financial_account_id UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
      amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
      party_name VARCHAR(200),
      reference_number VARCHAR(120),
      description TEXT,
      receipt_number VARCHAR(120),
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','posted','rejected','reversed')),
      journal_id UUID,
      reversed_by_journal_id UUID,
      import_batch VARCHAR(80),
      idempotency_key VARCHAR(200) UNIQUE,
      created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      submitted_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      submitted_at TIMESTAMPTZ,
      approved_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      approved_at TIMESTAMPTZ,
      posted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(transaction_date DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(transaction_type)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_unit ON transactions(unit_id)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id)`,
    `CREATE TABLE IF NOT EXISTS transaction_lines (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      line_no INT NOT NULL DEFAULT 1,
      account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      financial_account_id UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
      debit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
      credit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
      memo TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT chk_line_one_side CHECK (NOT (debit > 0 AND credit > 0))
    )`,
    `CREATE TABLE IF NOT EXISTS journals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      journal_number VARCHAR(60) UNIQUE NOT NULL,
      journal_date DATE NOT NULL,
      journal_type VARCHAR(20) NOT NULL DEFAULT 'automatic' CHECK (journal_type IN ('automatic','manual','adjustment','reversal')),
      transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
      description TEXT,
      total_debit NUMERIC(18,2) NOT NULL,
      total_credit NUMERIC(18,2) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','reversed')),
      created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      posted_at TIMESTAMPTZ DEFAULT NOW(),
      reversed_by_journal_id UUID REFERENCES journals(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT chk_journal_balanced CHECK (total_debit = total_credit)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_journals_date ON journals(journal_date DESC)`,
    `CREATE TABLE IF NOT EXISTS journal_entries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      journal_id UUID NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
      line_no INT NOT NULL DEFAULT 1,
      account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      financial_account_id UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      debit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
      credit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
      memo TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT chk_entry_one_side CHECK (NOT (debit > 0 AND credit > 0))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_journal_entries_journal ON journal_entries(journal_id)`,
    `CREATE INDEX IF NOT EXISTS idx_journal_entries_account ON journal_entries(account_id)`,
    `CREATE INDEX IF NOT EXISTS idx_journal_entries_fin ON journal_entries(financial_account_id)`,
    `CREATE TABLE IF NOT EXISTS budgets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      budget_number VARCHAR(60) UNIQUE NOT NULL,
      name VARCHAR(180) NOT NULL,
      fiscal_year_id UUID REFERENCES fiscal_years(id) ON DELETE SET NULL,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      total_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
      status VARCHAR(20) DEFAULT 'Aktif',
      notes TEXT,
      created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS budget_details (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      budget_id UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
      category_id UUID REFERENCES transaction_categories(id) ON DELETE SET NULL,
      account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
      program_name VARCHAR(180),
      amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS approvals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      step INT NOT NULL DEFAULT 1,
      approver_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      notes TEXT,
      decided_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS attachments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      transaction_id UUID REFERENCES transactions(id) ON DELETE CASCADE,
      asset_id UUID,
      file_name VARCHAR(220) NOT NULL,
      mime_type VARCHAR(120) DEFAULT 'application/octet-stream',
      file_size INT DEFAULT 0,
      data_url TEXT NOT NULL,
      uploaded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS assets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      asset_code VARCHAR(60) UNIQUE NOT NULL,
      name VARCHAR(200) NOT NULL,
      category VARCHAR(120),
      acquisition_date DATE,
      acquisition_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
      funding_source_id UUID REFERENCES funding_sources(id) ON DELETE SET NULL,
      unit_id UUID REFERENCES organizational_units(id) ON DELETE SET NULL,
      location VARCHAR(180),
      condition VARCHAR(40) DEFAULT 'Baik',
      useful_life_years INT DEFAULT 5,
      salvage_value NUMERIC(18,2) DEFAULT 0,
      accumulated_depreciation NUMERIC(18,2) DEFAULT 0,
      depreciation_enabled BOOLEAN DEFAULT FALSE,
      status VARCHAR(30) DEFAULT 'Aktif',
      notes TEXT,
      created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS bank_reconciliations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      financial_account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      statement_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
      book_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
      difference NUMERIC(18,2) NOT NULL DEFAULT 0,
      status VARCHAR(30) DEFAULT 'Selesai',
      notes TEXT,
      created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
      user_name VARCHAR(150),
      action VARCHAR(100) NOT NULL,
      entity_type VARCHAR(80),
      entity_id VARCHAR(100),
      details TEXT,
      ip_address VARCHAR(64) DEFAULT '127.0.0.1',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS system_settings (
      key VARCHAR(80) PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,
  ];
  for (const sql of statements) {
    await client.query(sql);
  }
}

async function seed(client: any) {
  // Roles
  const roles: [string, string, string][] = [
    ['super_admin', 'Super Admin', 'Mengelola seluruh sistem, pengguna, COA, dan konfigurasi.'],
    ['pimpinan', 'Pimpinan Pesantren', 'Melihat seluruh dashboard dan laporan, menyetujui transaksi, memantau semua unit.'],
    ['direktur', 'Direktur', 'Melihat laporan, memantau unit kewenangannya, menyetujui transaksi sesuai otorisasi.'],
    ['bendahara', 'Bendahara', 'Mencatat pemasukan dan pengeluaran, mengelola rekening yang ditugaskan.'],
    ['auditor', 'Auditor', 'Melihat transaksi, memeriksa jurnal, dan mengakses audit trail tanpa hak mengubah.'],
  ];
  for (const [code, name, description] of roles) {
    await client.query(
      `INSERT INTO roles (code, name, description) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
      [code, name, description]
    );
  }
  const roleMap: Record<string, string> = {};
  (await client.query('SELECT id, code FROM roles')).rows.forEach((r: any) => (roleMap[r.code] = r.id));

  // Permissions
  for (const [code, name, module] of PERMISSIONS) {
    await client.query(
      `INSERT INTO permissions (code, name, module) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
      [code, name, module]
    );
  }
  const permRows = (await client.query('SELECT id, code FROM permissions')).rows;
  const permMap: Record<string, string> = {};
  permRows.forEach((p: any) => (permMap[p.code] = p.id));
  for (const [roleCode, codes] of Object.entries(ROLE_PERMISSIONS)) {
    const list = codes === '*' ? permRows.map((p: any) => p.code) : codes;
    for (const permCode of list) {
      if (roleMap[roleCode] && permMap[permCode]) {
        await client.query(
          `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [roleMap[roleCode], permMap[permCode]]
        );
      }
    }
  }

  // Organizational units
  const units: [string, string, string, string][] = [
    ['PST', 'Pesantren', 'induk', 'Unit induk Pesantren Modern Raudhatussalam Mahato'],
    ['MTS', 'Madrasah Tsanawiyah (MTs)', 'unit', 'Jenjang pendidikan menengah pertama'],
    ['MA', 'Madrasah Aliyah (MA)', 'unit', 'Jenjang pendidikan menengah atas'],
  ];
  for (const [code, name, type, desc] of units) {
    await client.query(
      `INSERT INTO organizational_units (code, name, unit_type, is_active) VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [code, name, type]
    );
    // description stored on unit not in schema; keep type info only
  }
  const unitMap: Record<string, string> = {};
  (await client.query('SELECT id, code FROM organizational_units')).rows.forEach((u: any) => (unitMap[u.code] = u.id));
  await client.query(`UPDATE organizational_units SET parent_id = $1 WHERE code IN ('MTS','MA') AND parent_id IS NULL`, [unitMap.PST]);

  // Fiscal year
  await client.query(
    `INSERT INTO fiscal_years (year_label, start_date, end_date, is_active)
     VALUES ('2026/2027', '2026-07-01', '2027-06-30', TRUE)
     ON CONFLICT (year_label) DO NOTHING`
  );

  // COA accounts
  for (const [code, name, type, normal, parentCode, isHeader] of SEED_ACCOUNTS) {
    await client.query(
      `INSERT INTO accounts (code, name, account_type, normal_balance, is_header, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, name, type, normal, isHeader]
    );
  }
  const accMap: Record<string, string> = {};
  (await client.query('SELECT id, code, parent_id, is_header FROM accounts')).rows.forEach((a: any) => (accMap[a.code] = a.id));
  for (const [code, , , , parentCode] of SEED_ACCOUNTS) {
    if (parentCode && accMap[parentCode]) {
      await client.query(
        `UPDATE accounts SET parent_id = $1 WHERE code = $2 AND parent_id IS NULL`,
        [accMap[parentCode], code]
      );
    }
  }

  // Funding sources
  const fundingSources: [string, string, string][] = [
    ['FS-01', 'Dana Pesantren (Umum)', 'Dana operasional umum pesantren'],
    ['FS-02', 'Dana SPP / Pendidikan', 'Penerimaan iuran pendidikan santri'],
    ['FS-03', 'Dana BOS', 'Bantuan Operasional Sekolah'],
    ['FS-04', 'Dana Pembangunan', 'Dana khusus pembangunan dan pengadaan aset'],
    ['FS-05', 'Donasi, Infak & Sedekah', 'Dana sosial dan donasi masyarakat'],
    ['FS-06', 'Bantuan Pemerintah', 'Bantuan pemerintah dan lembaga resmi'],
    ['FS-07', 'Dana Yayasan', 'Dukungan dana yayasan'],
    ['FS-08', 'Lainnya', 'Sumber dana lainnya'],
  ];
  for (const [code, name, description] of fundingSources) {
    await client.query(
      `INSERT INTO funding_sources (code, name, description) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
      [code, name, description]
    );
  }
  const fsMap: Record<string, string> = {};
  (await client.query('SELECT id, code FROM funding_sources')).rows.forEach((f: any) => (fsMap[f.code] = f.id));

  // Categories (parents first, then children)
  for (const [code, name, type, parentCode, coaCode] of SEED_CATEGORIES) {
    await client.query(
      `INSERT INTO transaction_categories (code, name, category_type, coa_account_id, is_active)
       VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (code) DO NOTHING`,
      [code, name, type, coaCode ? accMap[coaCode] : null]
    );
  }
  const catRows = (await client.query('SELECT id, code FROM transaction_categories')).rows;
  const catMap: Record<string, string> = {};
  catRows.forEach((c: any) => (catMap[c.code] = c.id));
  for (const [code, , , parentCode] of SEED_CATEGORIES) {
    if (parentCode && catMap[parentCode] && catMap[code]) {
      await client.query(`UPDATE transaction_categories SET parent_id = $1 WHERE id = $2`, [catMap[parentCode], catMap[code]]);
    }
  }

  // Financial accounts (kas & bank)
  const finAccounts: [string, string, string, string | null, string | null, string, string, number, string, string][] = [
    ['KAS-01', 'Kas Tunai', 'cash', null, null, 'PM. Raudhatussalam Mahato', '1101', 5000000, 'PST', 'Kas tunai operasional pesantren'],
    ['BNI-01', 'BNI Bendahara 1', 'bank', 'BNI', '0389 4412 1234', 'PM. Raudhatussalam Mahato', '1102', 35000000, 'PST', 'Rekening utama penerimaan SPP dan operasional pesantren'],
    ['BNI-02', 'BNI Bendahara 2', 'bank', 'BNI', '0389 9928 5678', 'PM. Raudhatussalam Mahato', '1103', 12500000, 'MTS', 'Rekening unit Madrasah Tsanawiyah'],
    ['BNI-03', 'BNI Bendahara 3', 'bank', 'BNI', '0389 7734 9012', 'PM. Raudhatussalam Mahato', '1104', 8000000, 'MA', 'Rekening unit Madrasah Aliyah'],
  ];
  for (const [code, name, type, bank, number, holder, coaCode, opening, unitCode, notes] of finAccounts) {
    await client.query(
      `INSERT INTO financial_accounts (code, name, account_type, bank_name, account_number, account_holder, coa_account_id, opening_balance, opening_balance_date, unit_id, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'2026-07-01',$9,'Aktif',$10) ON CONFLICT (code) DO NOTHING`,
      [code, name, type, bank, number, holder, accMap[coaCode], opening, unitMap[unitCode], notes]
    );
  }
  const finMap: Record<string, string> = {};
  (await client.query('SELECT id, code FROM financial_accounts')).rows.forEach((f: any) => (finMap[f.code] = f.id));

  // Profiles
  const profileCount = parseInt((await client.query('SELECT COUNT(*) FROM profiles')).rows[0].count, 10);
  if (profileCount === 0) {
    for (const [username, password, name, title, roleCode, unitCode, email, phone, initials] of SEED_PROFILES) {
      const res = await client.query(
        `INSERT INTO profiles (username, password_hash, full_name, title, role_id, unit_id, email, phone, status, avatar_color, avatar_initials, last_login)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Aktif','bg-emerald-700 text-white',$9,'-') RETURNING id`,
        [username, hashPassword(password), name, title, roleMap[roleCode], unitCode ? unitMap[unitCode] : null, email, phone, initials]
      );
      await client.query(
        `INSERT INTO user_roles (profile_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [res.rows[0].id, roleMap[roleCode]]
      );
    }
  }
  const profileMap: Record<string, { id: string; name: string; roleCode: string }> = {};
  (await client.query(
    `SELECT p.id, p.username, p.full_name, r.code AS role_code FROM profiles p LEFT JOIN roles r ON r.id = p.role_id`
  )).rows.forEach((p: any) => {
    profileMap[p.username] = { id: p.id, name: p.full_name, roleCode: p.role_code };
  });

  // System settings
  const settings: [string, any][] = [
    ['institution', {
      name: 'PESANTREN MODERN RAUDHATUSSALAM MAHATO',
      shortName: 'Raudhatussalam Mahato',
      address: 'Jl. Lintas Mahato - Km. 24, Desa Mahato, Kec. Tambusai Utara, Kab. Rokan Hulu, Riau 28558',
      phone: '+62 812-7654-3210 / (0762) 892104',
      email: 'keuangan@raudhatussalam-mahato.sch.id',
      website: 'https://raudhatussalam-mahato.sch.id',
      leaderName: 'K.H. Ahmad Syukri, Lc., M.Pd.I',
      treasurerName: 'Ust. Rahmat Hidayat, S.E.I',
      logoUrl: '',
      nsm: '121214060021',
      npsn: '69984321',
      kemenagSk: 'Kd.04.06/4/PP.00.7/1842/2014',
    }],
    ['finance_config', {
      approval_required: true,
      low_balance_threshold: 1000000,
      budget_warning_threshold: 80,
      fiscal_year: '2026/2027',
    }],
  ];
  for (const [key, value] of settings) {
    await client.query(
      `INSERT INTO system_settings (key, value, updated_at) VALUES ($1, $2, NOW()) ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(value)]
    );
  }

  // Seed opening journal & transactions only when transactions table is empty
  const txCount = parseInt((await client.query('SELECT COUNT(*) FROM transactions')).rows[0].count, 10);
  if (txCount > 0) return;

  const bendahara = profileMap['bendahara1'] || { id: null, name: 'Bendahara', roleCode: 'bendahara' };
  const admin = profileMap['admin'] || bendahara;
  const actor = { id: bendahara.id, name: bendahara.name, roleCode: bendahara.roleCode };

  // Opening journal for non-cash assets, liabilities, and net assets
  await createJournal(client, {
    journal_date: '2026-07-01',
    journal_type: 'adjustment',
    description: 'Saldo awal piutang, aset tetap, dan kewajiban tahun ajaran 2026/2027',
    actor,
    lines: [
      { account_id: accMap['1201'], debit: 12000000, credit: 0, memo: 'Saldo awal piutang SPP' },
      { account_id: accMap['1301'], debit: 25000000, credit: 0, memo: 'Saldo awal peralatan dan inventaris' },
      { account_id: accMap['2101'], debit: 0, credit: 7000000, memo: 'Saldo awal kewajiban lain-lain' },
      { account_id: accMap['3001'], debit: 0, credit: 30000000, memo: 'Saldo awal aset neto' },
    ],
  });

  type SeedTx = {
    type: 'income' | 'expense' | 'transfer';
    date: string;
    amount: number;
    account: string;
    dest?: string;
    category?: string;
    funding?: string;
    unit: string;
    party?: string;
    ref?: string;
    desc: string;
    receipt?: string;
    status?: 'draft' | 'submitted' | 'posted';
  };
  const catalog: SeedTx[] = [
    { type: 'income', date: '2026-07-05', amount: 18500000, account: 'BNI-01', category: 'INC-01-01', funding: 'FS-02', unit: 'PST', party: 'Rekap Pembayaran Santri Aplikasi', desc: 'Rekap penerimaan SPP Juli 2026', ref: 'RKP-202607' },
    { type: 'income', date: '2026-07-10', amount: 9200000, account: 'BNI-01', category: 'INC-01-02', funding: 'FS-02', unit: 'PST', party: 'Rekap Uang Makan', desc: 'Rekap penerimaan uang makan Juli 2026', ref: 'RKP-202607-M' },
    { type: 'income', date: '2026-08-03', amount: 14750000, account: 'BNI-02', category: 'INC-01-01', funding: 'FS-02', unit: 'MTS', party: 'Rekap SPP MTs', desc: 'Rekap penerimaan SPP MTs Agustus 2026' },
    { type: 'income', date: '2026-08-05', amount: 11200000, account: 'BNI-03', category: 'INC-01-01', funding: 'FS-02', unit: 'MA', party: 'Rekap SPP MA', desc: 'Rekap penerimaan SPP MA Agustus 2026' },
    { type: 'income', date: '2026-09-01', amount: 5000000, account: 'BNI-01', category: 'INC-02-01', funding: 'FS-05', unit: 'PST', party: 'H. Abdurrahman', desc: 'Donasi pembangunan asrama' },
    { type: 'income', date: '2026-10-02', amount: 18300000, account: 'BNI-01', category: 'INC-01-01', funding: 'FS-02', unit: 'PST', party: 'Rekap SPP Oktober', desc: 'Rekap penerimaan SPP Oktober 2026' },
    { type: 'income', date: '2026-11-04', amount: 15000000, account: 'BNI-02', category: 'INC-01-01', funding: 'FS-02', unit: 'MTS', party: 'Rekap SPP MTs November', desc: 'Rekap penerimaan SPP MTs November 2026' },
    { type: 'income', date: '2026-12-02', amount: 19800000, account: 'BNI-01', category: 'INC-01-01', funding: 'FS-02', unit: 'PST', party: 'Rekap Pembayaran Santri Desember', desc: 'Rekap penerimaan SPP Desember 2026', ref: 'RKP-202612' },
    { type: 'income', date: '2026-12-03', amount: 15200000, account: 'BNI-02', category: 'INC-01-01', funding: 'FS-02', unit: 'MTS', party: 'Rekap SPP MTs Desember', desc: 'Rekap penerimaan SPP MTs Desember 2026' },
    { type: 'income', date: '2026-12-04', amount: 8600000, account: 'BNI-01', category: 'INC-01-02', funding: 'FS-02', unit: 'PST', party: 'Rekap Uang Makan Desember', desc: 'Rekap penerimaan uang makan Desember 2026' },
    { type: 'income', date: '2026-12-05', amount: 2500000, account: 'KAS-01', category: 'INC-02-02', funding: 'FS-05', unit: 'PST', party: 'Kotak Infak Santri', desc: 'Penerimaan infak Jumat pertama Desember' },
    { type: 'income', date: '2026-12-08', amount: 3750000, account: 'BNI-03', category: 'INC-02-08', funding: 'FS-08', unit: 'MA', party: 'Koperasi Pesantren', desc: 'Bagi hasil unit usaha koperasi pesantren' },
    { type: 'expense', date: '2026-09-12', amount: 2000000, account: 'BNI-01', category: 'EXP-08-01', funding: 'FS-05', unit: 'PST', party: 'Beasiswa 8 Santri Dhuafa', desc: 'Penyaluran beasiswa santri dhuafa', receipt: 'KW-2026-0091' },
    { type: 'expense', date: '2026-10-15', amount: 4000000, account: 'BNI-02', category: 'EXP-05-02', funding: 'FS-04', unit: 'MTS', party: 'CV Karya Bangun', desc: 'Renovasi ruang kelas MTs tahap 1', receipt: 'KW-2026-0124' },
    { type: 'expense', date: '2026-11-20', amount: 600000, account: 'BNI-01', category: 'EXP-01-03', funding: 'FS-01', unit: 'PST', party: 'PT Telkom Indonesia', desc: 'Tagihan internet pesantren November 2026', receipt: 'KW-2026-0148' },
    { type: 'expense', date: '2026-12-06', amount: 2450000, account: 'BNI-01', category: 'EXP-01-01', funding: 'FS-01', unit: 'PST', party: 'PLN Rokan Hulu', desc: 'Pembayaran listrik pesantren bulan Desember 2026', receipt: 'KW-2026-0151' },
    { type: 'expense', date: '2026-12-09', amount: 4800000, account: 'KAS-01', category: 'EXP-04-01', funding: 'FS-01', unit: 'PST', party: 'Pasar Mahato', desc: 'Belanja bahan dapur minggu pertama Desember', receipt: 'KW-2026-0158' },
    { type: 'expense', date: '2026-12-10', amount: 7500000, account: 'BNI-01', category: 'EXP-02-01', funding: 'FS-01', unit: 'PST', party: 'Daftar Gaji Guru Desember', desc: 'Gaji guru bulan Desember 2026', receipt: 'KW-2026-0160' },
    { type: 'expense', date: '2026-12-12', amount: 850000, account: 'BNI-02', category: 'EXP-01-05', funding: 'FS-01', unit: 'MTS', party: 'Toko Maju Jaya', desc: 'Pembelian ATK untuk ujian semester MTs', receipt: 'KW-2026-0163' },
    { type: 'expense', date: '2026-12-14', amount: 8500000, account: 'BNI-01', category: 'EXP-07-01', funding: 'FS-04', unit: 'MA', party: 'CV Teknologi Mandiri', desc: 'Pengadaan 8 unit komputer laboratorium MA', receipt: 'KW-2026-0165' },
    { type: 'expense', date: '2026-12-15', amount: 3200000, account: 'BNI-03', category: 'EXP-03-01', funding: 'FS-03', unit: 'MA', party: 'Penerbit Al-Hikmah', desc: 'Pembelian buku pelajaran semester genap', receipt: 'KW-2026-0167' },
    { type: 'transfer', date: '2026-12-11', amount: 2000000, account: 'BNI-01', dest: 'KAS-01', unit: 'PST', desc: 'Penarikan tunai untuk kas operasional', ref: 'TRF-20261211' },
    { type: 'expense', date: '2026-12-18', amount: 600000, account: 'BNI-01', category: 'EXP-01-03', funding: 'FS-01', unit: 'PST', party: 'PT Telkom Indonesia', desc: 'Tagihan internet pesantren Desember 2026', receipt: 'KW-2026-0171', status: 'submitted' },
    { type: 'expense', date: '2026-12-19', amount: 1250000, account: 'BNI-01', category: 'EXP-04-04', funding: 'FS-01', unit: 'PST', party: 'Katering Lembaga', desc: 'Konsumsi kegiatan evaluasi semester', receipt: 'KW-2026-0173', status: 'draft' },
  ];

  const prefixes: Record<string, string> = { income: 'TRX-IN', expense: 'TRX-EX', transfer: 'TRF' };
  for (const item of catalog) {
    const txNumber = await nextNumber(client, `tx-${item.type}`, prefixes[item.type]);
    const insertRes = await client.query(
      `INSERT INTO transactions (
        transaction_number, transaction_type, transaction_date, unit_id, category_id, funding_source_id,
        financial_account_id, destination_financial_account_id, amount, party_name, reference_number,
        description, receipt_number, status, created_by, import_batch
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'draft',$14,$15)
      RETURNING *`,
      [
        txNumber, item.type, item.date, unitMap[item.unit],
        item.category ? catMap[item.category] : null,
        item.funding ? fsMap[item.funding] : null,
        finMap[item.account], item.dest ? finMap[item.dest] : null,
        item.amount, item.party || null, item.ref || null, item.desc, item.receipt || null,
        bendahara.id, 'seed-awal',
      ]
    );
    const tx = await client.query(
      `SELECT t.*, c.coa_account_id AS category_coa, c.category_type AS category_type, c.name AS category_name
       FROM transactions t LEFT JOIN transaction_categories c ON c.id = t.category_id WHERE t.id = $1`,
      [insertRes.rows[0].id]
    );
    const lines = await buildLinesForTransaction(client, tx.rows[0]);
    await saveTransactionLines(client, tx.rows[0].id, lines);

    if (item.status === 'submitted') {
      await client.query(
        `UPDATE transactions SET status = 'submitted', submitted_by = $1, submitted_at = NOW() WHERE id = $2`,
        [bendahara.id, tx.rows[0].id]
      );
      await client.query(
        `INSERT INTO approvals (transaction_id, step, status) VALUES ($1, 1, 'pending')`,
        [tx.rows[0].id]
      );
    } else if (item.status === 'draft') {
      // keep as draft
    } else {
      await postTransaction(client, tx.rows[0].id, { id: bendahara.id, name: bendahara.name, roleCode: 'bendahara' });
    }
  }

  // Budgets
  const fiscal = (await client.query(`SELECT id FROM fiscal_years WHERE year_label = '2026/2027'`)).rows[0];
  const budgetSeed: [string, string, string, [string, number][]][] = [
    ['BUD-2026-PST', 'Anggaran Pesantren 2026/2027', 'PST', [
      ['EXP-01', 24000000], ['EXP-02', 30000000], ['EXP-03', 9000000],
      ['EXP-04', 6000000], ['EXP-06', 5000000], ['EXP-08', 3000000],
    ]],
    ['BUD-2026-MTS', 'Anggaran MTs 2026/2027', 'MTS', [
      ['EXP-01', 5000000], ['EXP-02', 10000000], ['EXP-03', 3000000], ['EXP-04', 2000000],
    ]],
    ['BUD-2026-MA', 'Anggaran MA 2026/2027', 'MA', [
      ['EXP-01', 6000000], ['EXP-02', 11000000], ['EXP-03', 4000000], ['EXP-05', 1000000],
    ]],
  ];
  for (const [number, name, unitCode, details] of budgetSeed) {
    const total = details.reduce((sum, d) => sum + d[1], 0);
    const budgetRes = await client.query(
      `INSERT INTO budgets (budget_number, name, fiscal_year_id, unit_id, total_amount, status, created_by)
       VALUES ($1,$2,$3,$4,$5,'Aktif',$6) ON CONFLICT (budget_number) DO NOTHING RETURNING id`,
      [number, name, fiscal.id, unitMap[unitCode], total, admin.id]
    );
    if (budgetRes.rows.length > 0) {
      for (const [catCode, amount] of details) {
        await client.query(
          `INSERT INTO budget_details (budget_id, category_id, program_name, amount)
           VALUES ($1, $2, $3, $4)`,
          [budgetRes.rows[0].id, catMap[catCode], `Program ${catCode}`, amount]
        );
      }
    }
  }

  // Assets
  const assetSeed: [string, string, string, string, number, string, string, string, number, boolean][] = [
    ['AST-2026-001', 'Komputer Lab Komputer (8 Unit)', 'Komputer', '2026-12-14', 8500000, 'FS-04', 'MA', 'Lab Komputer MA', 4, true],
    ['AST-2026-002', 'Meja dan Kursi Belajar (50 Set)', 'Meja dan kursi', '2026-07-15', 15000000, 'FS-04', 'MTS', 'Ruang Kelas MTs', 5, true],
    ['AST-2026-003', 'Kendaraan Operasional (Motor)', 'Kendaraan', '2026-09-01', 18000000, 'FS-01', 'PST', 'Pesantren', 8, false],
  ];
  for (const [code, name, category, date, cost, fsCode, unitCode, location, life, dep] of assetSeed) {
    await client.query(
      `INSERT INTO assets (asset_code, name, category, acquisition_date, acquisition_cost, funding_source_id, unit_id, location, condition, useful_life_years, salvage_value, accumulated_depreciation, depreciation_enabled, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Baik',$9,0,0,$10,$11) ON CONFLICT (asset_code) DO NOTHING`,
      [code, name, category, date, cost, fsMap[fsCode], unitMap[unitCode], location, life, dep, admin.id]
    );
  }

  await client.query(
    `INSERT INTO audit_logs (user_id, user_name, action, entity_type, details)
     VALUES ($1, $2, 'SEED_INITIAL_DATA', 'system', 'Inisialisasi data awal sistem keuangan pesantren.')`,
    [admin.id, admin.name]
  );
}

export async function initDatabase(runMigration = true) {
  console.log('Initializing Pesantren Finance database schema...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await createSchema(client);
    await seed(client);
    await client.query('COMMIT');
    console.log('Database schema & seed initialized successfully.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Failed to initialize database:', error);
    throw error;
  } finally {
    client.release();
  }
}

const isDirectRun = process.argv[1] && /initDb\.(ts|js)$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  initDatabase()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
