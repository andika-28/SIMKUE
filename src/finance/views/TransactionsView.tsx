import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Search, Upload, Copy, Eye, Trash2, Send, CheckCircle2, XCircle, RotateCcw,
  Paperclip, Download, FileSpreadsheet, RefreshCw, Pencil, FileUp, X, AlertTriangle,
  ArrowDownLeft, ArrowUpRight, ReceiptText, Layers, Clock, ChevronDown, ChevronUp,
} from 'lucide-react';
import { financeApi } from '../api';
import {
  TransactionRecord, TransactionDetail, MasterData, FinanceUser, ExpenseUserType,
} from '../types';
import {
  formatRupiah, formatDate, formatDateTime, todayISO, monthStartISO, STATUS_META,
  canApprove, canCreateTx, fileToDataUrl, downloadFile, csvEscape, hasPermission,
} from '../format';
import {
  Card, Button, Badge, Modal, Drawer, Field, inputCls, selectCls, Loader, EmptyState,
  StatCard, SectionHeader,
} from '../ui';

interface RowForm {
  key: string;
  transactionDate: string;
  categoryId: string;
  unitId: string;
  expenseUserId: string;
  fundingSourceId: string;
  financialAccountId: string;
  amount: string;
  partyName: string;
  referenceNumber: string;
  receiptNumber: string;
  description: string;
}

const emptyRow = (): RowForm => ({
  key: Math.random().toString(36).slice(2),
  transactionDate: todayISO(),
  categoryId: '',
  unitId: '',
  expenseUserId: '',
  fundingSourceId: '',
  financialAccountId: '',
  amount: '',
  partyName: '',
  referenceNumber: '',
  receiptNumber: '',
  description: '',
});

const EXP_USER_TYPE_LABELS: Record<string, string> = {
  panitia: 'Panitia',
  instansi: 'Instansi',
  bagian: 'Bagian',
  lainnya: 'Lainnya',
};

export function TransactionsView({
  kind, user, master, onToast, onChanged,
}: {
  kind: 'income' | 'expense';
  user: FinanceUser;
  master: MasterData;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}) {
  const isIncome = kind === 'income';
  const [list, setList] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [unitId, setUnitId] = useState('all');
  const [expenseUserId, setExpenseUserId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [accountId, setAccountId] = useState('all');

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddForm, setQuickAddForm] = useState<{
    name: string; userType: ExpenseUserType; unitId: string; description: string;
  }>({ name: '', userType: 'panitia', unitId: '', description: '' });
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const [showExpenseExtra, setShowExpenseExtra] = useState(false);
  const [showBatchExtra, setShowBatchExtra] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'single' | 'batch'>('single');
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [form, setForm] = useState<RowForm>(emptyRow());
  const [parentId, setParentId] = useState('');
  const [batchRows, setBatchRows] = useState<RowForm[]>([emptyRow()]);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const canWrite = canCreateTx(user);
  const canApproveTx = canApprove(user);
  const canReverse = hasPermission(user.permissions, 'transactions.reverse', user.roleCode);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.listTransactions({
        type: kind, status, from, to, unit_id: unitId,
        expense_user_id: isIncome ? undefined : expenseUserId,
        category_id: categoryId, account_id: accountId, search,
      });
      setList(res);
    } catch (err: any) {
      onToast(err.message || 'Gagal memuat transaksi.');
    } finally {
      setLoading(false);
    }
  }, [kind, isIncome, status, from, to, unitId, expenseUserId, categoryId, accountId, search, onToast]);

  useEffect(() => { load(); }, [load]);

  const leafCategories = useMemo(
    () => master.categories.filter((c) => c.categoryType === kind && c.isActive && c.parentId && c.coaAccountId),
    [master.categories, kind]
  );
  const parentCategories = useMemo(
    () => master.categories.filter((c) => c.categoryType === kind && c.isActive && !c.parentId),
    [master.categories, kind]
  );
  const allTypeCategories = useMemo(
    () => master.categories.filter((c) => c.categoryType === kind && c.isActive),
    [master.categories, kind]
  );
  const activeAccounts = useMemo(() => master.financialAccounts.filter((a) => a.status === 'Aktif'), [master.financialAccounts]);
  const allExpenseUsers = master.expenseUsers || [];
  const activeExpenseUsers = useMemo(() => allExpenseUsers.filter((eu) => eu.isActive), [allExpenseUsers]);
  const expenseUserOptions = useMemo(() => {
    if (!editingTx?.expenseUserId) return activeExpenseUsers;
    const exists = activeExpenseUsers.some((eu) => eu.id === editingTx.expenseUserId);
    if (exists) return activeExpenseUsers;
    const current = allExpenseUsers.find((eu) => eu.id === editingTx.expenseUserId);
    return current ? [current, ...activeExpenseUsers] : activeExpenseUsers;
  }, [activeExpenseUsers, allExpenseUsers, editingTx]);

  const submitQuickAddExpenseUser = async () => {
    const name = quickAddForm.name.trim();
    if (!name) { onToast('Nama panitia / instansi wajib diisi.'); return; }
    setQuickAddSaving(true);
    try {
      const res = await financeApi.createExpenseUser({
        name,
        userType: quickAddForm.userType,
        unitId: quickAddForm.unitId || null,
        description: quickAddForm.description.trim(),
        isActive: true,
      });
      const created = res.expenseUser;
      setForm((prev) => ({
        ...prev,
        expenseUserId: created.id,
        unitId: prev.unitId || created.unitId || '',
      }));
      onToast(`Unit pengguna "${created.name}" berhasil ditambahkan dan dipilih.`);
      setQuickAddOpen(false);
      setQuickAddForm({ name: '', userType: 'panitia', unitId: '', description: '' });
      await onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menambahkan unit pengguna dana.');
    } finally {
      setQuickAddSaving(false);
    }
  };

  const openCreate = (duplicateFrom?: TransactionRecord) => {
    setEditingTx(null);
    setFiles([]);
    if (duplicateFrom) {
      setForm({
        key: 'dup',
        transactionDate: todayISO(),
        categoryId: duplicateFrom.categoryId || '',
        unitId: duplicateFrom.unitId || '',
        expenseUserId: isIncome ? '' : duplicateFrom.expenseUserId || '',
        fundingSourceId: duplicateFrom.fundingSourceId || '',
        financialAccountId: duplicateFrom.financialAccountId || '',
        amount: String(duplicateFrom.amount),
        partyName: duplicateFrom.partyName || '',
        referenceNumber: duplicateFrom.referenceNumber || '',
        receiptNumber: duplicateFrom.receiptNumber || '',
        description: duplicateFrom.description || '',
      });
      const cat = master.categories.find((c) => c.id === duplicateFrom.categoryId);
      setParentId(cat?.parentId || '');
      setShowExpenseExtra(!isIncome && !!(duplicateFrom.partyName || duplicateFrom.receiptNumber || duplicateFrom.description));
    } else {
      setForm(emptyRow());
      setParentId('');
      setShowExpenseExtra(false);
    }
    setShowBatchExtra(false);
    setModalMode('single');
    setModalOpen(true);
  };

  const openEdit = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setFiles([]);
    setForm({
      key: 'edit',
      transactionDate: tx.transactionDate,
      categoryId: tx.categoryId || '',
      unitId: tx.unitId || '',
      expenseUserId: isIncome ? '' : tx.expenseUserId || '',
      fundingSourceId: tx.fundingSourceId || '',
      financialAccountId: tx.financialAccountId || '',
      amount: String(tx.amount),
      partyName: tx.partyName || '',
      referenceNumber: tx.referenceNumber || '',
      receiptNumber: tx.receiptNumber || '',
      description: tx.description || '',
    });
    const cat = master.categories.find((c) => c.id === tx.categoryId);
    setParentId(cat?.parentId || '');
    setShowExpenseExtra(!isIncome && !!(tx.partyName || tx.receiptNumber || tx.description));
    setModalMode('single');
    setModalOpen(true);
  };

  const validateRow = (r: RowForm): string | null => {
    if (!r.transactionDate) return 'Tanggal wajib diisi.';
    if (!r.categoryId) return 'Kategori wajib dipilih.';
    if (!r.financialAccountId) return isIncome ? 'Rekening tujuan wajib dipilih.' : 'Rekening asal wajib dipilih.';
    if (!(Number(r.amount) > 0)) return 'Nominal harus lebih besar dari nol.';
    return null;
  };

  const buildPayload = (r: RowForm) => ({
    transactionType: kind,
    transactionDate: r.transactionDate,
    categoryId: r.categoryId,
    unitId: r.unitId || null,
    expenseUserId: isIncome ? null : r.expenseUserId || null,
    fundingSourceId: r.fundingSourceId || null,
    financialAccountId: r.financialAccountId,
    amount: Number(r.amount),
    partyName: r.partyName || null,
    referenceNumber: r.referenceNumber || null,
    receiptNumber: isIncome ? null : r.receiptNumber || null,
    description: r.description || '',
  });

  const handleSubmitSingle = async () => {
    const err = validateRow(form);
    if (err) { onToast(err); return; }
    setSaving(true);
    try {
      if (editingTx) {
        await financeApi.updateTransaction(editingTx.id, buildPayload(form));
        onToast(`Transaksi ${editingTx.transactionNumber} berhasil diperbarui.`);
      } else {
        const attachments = await Promise.all(
          files.filter((f) => f.size <= 4 * 1024 * 1024).map(fileToDataUrl)
        );
        const res = await financeApi.createTransaction({ ...buildPayload(form), attachments });
        onToast(
          res.status === 'posted'
            ? `${isIncome ? 'Pemasukan' : 'Pengeluaran'} ${res.transactionNumber} berhasil dicatat dan diposting.`
            : `${isIncome ? 'Pemasukan' : 'Pengeluaran'} ${res.transactionNumber} tersimpan sebagai Draft. Ajukan untuk persetujuan.`
        );
      }
      setModalOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitBatch = async () => {
    for (let i = 0; i < batchRows.length; i++) {
      const err = validateRow(batchRows[i]);
      if (err) { onToast(`Baris ${i + 1}: ${err}`); return; }
    }
    setSaving(true);
    try {
      const res = await financeApi.bulkTransactions(batchRows.map(buildPayload));
      onToast(`${res.count} transaksi ${isIncome ? 'pemasukan' : 'pengeluaran'} berhasil dicatat dalam satu sesi.`);
      setModalOpen(false);
      setBatchRows([emptyRow()]);
      await load();
      onChanged?.();
    } catch (e: any) {
      onToast(e.message || 'Gagal menyimpan transaksi batch.');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (id: string) => {
    setDetailId(id);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await financeApi.getTransaction(id);
      setDetail(res);
    } catch (e: any) {
      onToast(e.message || 'Gagal memuat detail transaksi.');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!detailId) return;
    const res = await financeApi.getTransaction(detailId);
    setDetail(res);
    await load();
    onChanged?.();
  };

  const runAction = async (label: string, fn: () => Promise<any>) => {
    setActing(true);
    try {
      await fn();
      onToast(label);
      await refreshDetail();
    } catch (e: any) {
      onToast(e.message || 'Aksi gagal.');
    } finally {
      setActing(false);
    }
  };

  const handleUploadMore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!detailId || !e.target.files?.length) return;
    setActing(true);
    try {
      for (const file of Array.from(e.target.files)) {
        if (file.size > 4 * 1024 * 1024) { onToast(`File ${file.name} melebihi 4MB.`); continue; }
        const data = await fileToDataUrl(file);
        await financeApi.createAttachment({ transactionId: detailId, ...data });
      }
      onToast('Lampiran berhasil diunggah.');
      await refreshDetail();
    } catch (err: any) {
      onToast(err.message || 'Gagal mengunggah lampiran.');
    } finally {
      setActing(false);
      e.target.value = '';
    }
  };

  const openAttachment = async (attId: string) => {
    try {
      const res = await financeApi.getAttachment(attId);
      const w = window.open('', '_blank');
      if (w) {
        if (res.dataUrl.startsWith('data:image') || res.mimeType === 'application/pdf') {
          w.document.write(`<title>${res.fileName}</title><iframe src="${res.dataUrl}" style="border:0;width:100%;height:100vh"></iframe>`);
          w.document.close();
        } else {
          const a = document.createElement('a');
          a.href = res.dataUrl;
          a.download = res.fileName;
          a.click();
        }
      }
    } catch (e: any) {
      onToast(e.message || 'Gagal membuka lampiran.');
    }
  };

  // ---------- CSV Import ----------
  const parseCsv = (text: string): string[][] => {
    const delimiter = text.includes('\t') ? '\t' : text.split(';').length > text.split(',').length ? ';' : ',';
    const rows: string[][] = [];
    let current = '';
    let row: string[] = [];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { current += '"'; i++; } else inQuotes = false;
        } else current += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(current.trim()); current = ''; }
      else if (ch === '\n') { row.push(current.trim()); rows.push(row); row = []; current = ''; }
      else if (ch === '\r') { /* skip */ }
      else current += ch;
    }
    if (current.length > 0 || row.length > 0) { row.push(current.trim()); rows.push(row); }
    return rows.filter((r) => r.some((c) => c !== ''));
  };

  const normalizeHeader = (h: string) =>
    h.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');

  const handleImportFile = async (file: File) => {
    setImportFileName(file.name);
    setImportResult(null);
    setImportErrors([]);
    try {
      const text = await file.text();
      const table = parseCsv(text);
      if (table.length < 2) { setImportErrors(['File tidak memiliki data atau header yang dikenali.']); setImportRows([]); return; }
      const headers = table[0].map(normalizeHeader);
      const rows = table.slice(1).map((cells) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => (obj[h] = cells[idx] || ''));
        return obj;
      });
      setImportRows(rows);
    } catch (e: any) {
      setImportErrors([e.message || 'Gagal membaca file.']);
    }
  };

  const HEADER_ALIASES: Record<string, string> = {
    tanggal: 'date', date: 'date', transaction_date: 'date',
    kategori: 'category', category: 'category', categorycode: 'category', kode_kategori: 'category', nama_kategori: 'category',
    unit: 'unit', unitcode: 'unit', kode_unit: 'unit', nama_unit: 'unit',
    unit_pengguna: 'expenseUser', pengguna_dana: 'expenseUser', panitia: 'expenseUser',
    expense_user: 'expenseUser', expense_user_code: 'expenseUser', kode_pengguna_dana: 'expenseUser',
    sumber_dana: 'funding', funding: 'funding', fundingcode: 'funding', kode_sumber_dana: 'funding',
    rekening: 'account', account: 'account', accountcode: 'account', kode_rekening: 'account',
    nominal: 'amount', amount: 'amount', jumlah: 'amount',
    pihak: 'party', party: 'party', party_name: 'party', nama_pihak: 'party', penerima: 'party',
    referensi: 'reference', reference: 'reference', no_referensi: 'reference',
    deskripsi: 'description', description: 'description', keterangan: 'description',
    kuitansi: 'receipt', receipt: 'receipt',
  };

  const mappedImportRows = useMemo(() => {
    return importRows.map((raw) => {
      const mapped: Record<string, any> = {};
      for (const [k, v] of Object.entries(raw)) {
        const key = HEADER_ALIASES[k] || k;
        mapped[key] = v;
      }
      mapped.transactionType = kind;
      return mapped;
    });
  }, [importRows, kind]);

  const handleImportSubmit = async () => {
    if (mappedImportRows.length === 0) return;
    setImporting(true);
    try {
      const res = await financeApi.importTransactions(mappedImportRows);
      setImportResult(res);
      onToast(`Import selesai: ${res.imported} berhasil, ${res.duplicate} duplikat dilewati, ${res.errorCount} error.`);
      await load();
      onChanged?.();
    } catch (e: any) {
      setImportErrors([e.message || 'Import gagal.']);
    } finally {
      setImporting(false);
    }
  };

  const downloadTemplate = () => {
    const header = isIncome
      ? 'tanggal,kategori,unit,sumber_dana,rekening,nominal,pihak,referensi,deskripsi\n'
      : 'tanggal,kategori,unit,unit_pengguna,sumber_dana,rekening,nominal,pihak,kuitansi,deskripsi\n';
    const example = isIncome
      ? `2026-12-20,INC-01-01,PST,FS-02,BNI-01,5000000,Rekap Santri Aplikasi,RKP-202612,Rekap penerimaan SPP\n`
      : `2026-12-20,EXP-01-01,MTS,Panitia Haflah,FS-01,BNI-01,750000,Toko Maju Jaya,KW-2026-0100,Cetak spanduk haflah\n`;
    downloadFile(`template-import-${kind}.csv`, header + example, 'text/csv;charset=utf-8');
  };

  const exportCsv = () => {
    if (list.length === 0) { onToast('Tidak ada transaksi untuk diekspor.'); return; }
    const header = isIncome
      ? 'nomor,tanggal,kategori,subkategori,unit,sumber_dana,rekening,pihak_penyetor,referensi,nominal,status,deskripsi\n'
      : 'nomor,tanggal,kategori,subkategori,unit_bagian,pengguna_dana,tipe_pengguna_dana,sumber_dana,rekening,penerima_pembayaran,kuitansi,nominal,status,deskripsi\n';
    const lines = list.map((t) => {
      const cells = isIncome
        ? [t.transactionNumber, t.transactionDate, t.categoryParentName || '', t.categoryName || '', t.unitName || '', t.fundingSourceName || '', t.financialAccountName || '', t.partyName || '', t.referenceNumber || '', t.amount, t.status, t.description || '']
        : [t.transactionNumber, t.transactionDate, t.categoryParentName || '', t.categoryName || '', t.unitName || '', t.expenseUserName || '', t.expenseUserType ? (EXP_USER_TYPE_LABELS[t.expenseUserType] || t.expenseUserType) : '', t.fundingSourceName || '', t.financialAccountName || '', t.partyName || '', t.receiptNumber || '', t.amount, t.status, t.description || ''];
      return cells.map(csvEscape).join(',');
    });
    downloadFile(`transaksi-${kind}-${todayISO()}.csv`, '\uFEFF' + header + lines.join('\n'), 'text/csv;charset=utf-8');
    onToast(`${list.length} transaksi diekspor ke CSV.`);
  };

  const stats = useMemo(() => {
    const posted = list.filter((t) => t.status === 'posted');
    return {
      postedTotal: posted.reduce((s, t) => s + t.amount, 0),
      postedCount: posted.length,
      draftCount: list.filter((t) => t.status === 'draft').length,
      submittedCount: list.filter((t) => t.status === 'submitted').length,
    };
  }, [list]);

  const title = isIncome ? 'Transaksi Pemasukan' : 'Transaksi Pengeluaran';
  const subtitle = isIncome
    ? 'Pencatatan penerimaan agregat berdasarkan tanggal, kategori, sumber dana, unit, dan rekening penerimaan.'
    : 'Pencatatan pengeluaran terperinci berdasarkan kebutuhan operasional, pendidikan, pembangunan, SDM, dan kegiatan.';

  const renderCategorySelect = (value: string, onChange: (v: string) => void, withParent = false) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
      <option value="">Pilih Kategori {withParent ? '/' : ''}</option>
      {parentCategories.map((p) => (
        <optgroup key={p.id} label={p.name}>
          {leafCategories.filter((c) => c.parentId === p.id).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  const extraFilledCount = [
    form.partyName.trim(),
    form.receiptNumber.trim(),
    form.description.trim(),
    !editingTx && files.length > 0 ? 'file' : '',
  ].filter(Boolean).length;

  const renderMergedCategorySelect = (value: string, onChange: (v: string) => void, className = selectCls) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      <option value="">Pilih Kategori</option>
      {parentCategories.map((p) => {
        const children = leafCategories.filter((c) => c.parentId === p.id);
        if (children.length === 0) return null;
        return (
          <optgroup key={p.id} label={p.name}>
            {children.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.coaCode ? ` (${c.coaCode})` : ''}</option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {canWrite && (
              <>
                <Button variant="secondary" size="sm" icon={FileUp} onClick={() => { setImportOpen(true); setImportRows([]); setImportResult(null); setImportErrors([]); setImportFileName(''); }}>
                  Import Excel/CSV
                </Button>
                <Button variant="primary" size="sm" icon={Plus} onClick={() => openCreate()}>
                  Catat {isIncome ? 'Pemasukan' : 'Pengeluaran'}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard compact label={`Total ${isIncome ? 'Pemasukan' : 'Pengeluaran'} (Posted)`} value={formatRupiah(stats.postedTotal)} icon={isIncome ? ArrowDownLeft : ArrowUpRight} tone={isIncome ? 'emerald' : 'rose'} />
        <StatCard compact label="Transaksi Posted" value={`${stats.postedCount} transaksi`} icon={ReceiptText} tone="sky" />
        <StatCard compact label="Transaksi Draft" value={`${stats.draftCount} transaksi`} icon={Pencil} tone="slate" />
        <StatCard compact label="Menunggu Persetujuan" value={`${stats.submittedCount} transaksi`} icon={Clock} tone="amber" />
      </div>

      {/* Filter toolbar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nomor, uraian, pihak, referensi..."
              className={inputCls + ' pl-8 text-xs'}
            />
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Status</option>
            <option value="draft">Draft</option>
            <option value="submitted">Menunggu Persetujuan</option>
            <option value="posted">Diposting</option>
            <option value="rejected">Ditolak</option>
            <option value="reversed">Dibalik</option>
          </select>
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">{isIncome ? 'Semua Unit' : 'Semua Unit / Bagian'}</option>
            {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {!isIncome && (
            <select value={expenseUserId} onChange={(e) => setExpenseUserId(e.target.value)} className={selectCls + ' text-xs'}>
              <option value="all">Semua Pengguna Dana</option>
              {allExpenseUsers.map((eu) => (
                <option key={eu.id} value={eu.id}>{eu.name} ({EXP_USER_TYPE_LABELS[eu.userType] || eu.userType})</option>
              ))}
            </select>
          )}
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Kategori</option>
            {allTypeCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.parentId ? '— ' : ''}{c.name}</option>
            ))}
          </select>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectCls + ' text-xs'}>
            <option value="all">Semua Rekening</option>
            {master.financialAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="mt-2.5 flex flex-wrap items-end gap-2">
          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Dari <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' ml-1 inline-block w-36 py-1 text-xs'} />
          </label>
          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Sampai <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' ml-1 inline-block w-36 py-1 text-xs'} />
          </label>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={load} disabled={loading}>Muat ulang</Button>
          <Button variant="secondary" size="sm" icon={Download} onClick={exportCsv} disabled={loading || list.length === 0}>Ekspor CSV</Button>
          <span className="ml-auto text-[11px] text-slate-400">{list.length} transaksi ditampilkan</span>
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? <Loader /> : list.length === 0 ? (
          <EmptyState
            title={`Belum ada transaksi ${isIncome ? 'pemasukan' : 'pengeluaran'}`}
            description="Ubah filter periode atau catat transaksi baru untuk memulai."
            icon={isIncome ? ArrowDownLeft : ArrowUpRight}
            action={canWrite ? <Button size="sm" icon={Plus} onClick={() => openCreate()}>Catat Transaksi</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tanggal / Nomor</th>
                  <th className="px-4 py-3 font-semibold">Kategori</th>
                  <th className="px-4 py-3 font-semibold">{isIncome ? 'Unit' : 'Unit / Bagian'}</th>
                  {!isIncome && <th className="px-4 py-3 font-semibold">Pengguna Dana / Panitia</th>}
                  <th className="px-4 py-3 font-semibold">Sumber Dana</th>
                  <th className="px-4 py-3 font-semibold">Rekening</th>
                  <th className="px-4 py-3 font-semibold">{isIncome ? 'Pihak Penyetor' : 'Penerima'}</th>
                  <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((t) => (
                  <tr key={t.id} className="hover:bg-emerald-50/30">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-slate-700">{formatDate(t.transactionDate)}</p>
                      <p className="text-[10px] text-slate-400">{t.transactionNumber}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-700">{t.categoryParentName || t.categoryName || '-'}</p>
                      <p className="text-[10px] text-slate-500">{t.categoryParentName ? t.categoryName : ''}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{t.unitName || '-'}</td>
                    {!isIncome && (
                      <td className="px-4 py-2.5 text-slate-600">
                        {t.expenseUserName ? (
                          <div>
                            <p className="font-semibold text-slate-700">{t.expenseUserName}</p>
                            {t.expenseUserType && (
                              <p className="text-[10px] text-slate-400">{EXP_USER_TYPE_LABELS[t.expenseUserType] || t.expenseUserType}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-slate-600">{t.fundingSourceName || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <p>{t.financialAccountName || '-'}</p>
                      {(t.referenceNumber || t.receiptNumber) && (
                        <p className="text-[10px] text-slate-400">{t.receiptNumber ? `Kuitansi: ${t.receiptNumber}` : t.referenceNumber}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-[150px] truncate">{t.partyName || '-'}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold whitespace-nowrap text-slate-800">{formatRupiah(t.amount)}</td>
                    <td className="px-4 py-2.5">
                      <Badge className={STATUS_META[t.status]?.cls}>{STATUS_META[t.status]?.label || t.status}</Badge>
                      {t.attachmentCount ? (
                        <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-slate-400"><Paperclip className="h-3 w-3" />{t.attachmentCount}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="xs" variant="ghost" icon={Eye} onClick={() => openDetail(t.id)}>Detail</Button>
                        {canWrite && (t.status === 'draft' || t.status === 'rejected') && (
                          <Button size="xs" variant="ghost" icon={Pencil} onClick={() => openEdit(t)}>Edit</Button>
                        )}
                        {canWrite && (
                          <Button size="xs" variant="ghost" icon={Copy} onClick={() => openCreate(t)} title="Duplikasi transaksi" />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTx ? `Ubah ${title}` : `Catat ${title}`}
        subtitle={editingTx ? `Mengubah transaksi ${editingTx.transactionNumber}` : 'Nomor transaksi, jurnal debit/kredit, dan status dibuat otomatis oleh sistem.'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            {!editingTx && (
              <Button variant="secondary" icon={Layers} onClick={() => setModalMode(modalMode === 'single' ? 'batch' : 'single')}>
                {modalMode === 'single' ? 'Mode Input Banyak' : 'Kembali Input Tunggal'}
              </Button>
            )}
            <Button
              icon={CheckCircle2}
              loading={saving}
              onClick={modalMode === 'single' ? handleSubmitSingle : handleSubmitBatch}
            >
              {editingTx ? 'Simpan Perubahan' : modalMode === 'single' ? 'Simpan Transaksi' : `Simpan ${batchRows.length} Transaksi`}
            </Button>
          </>
        }
      >
        {modalMode === 'single' ? (
          isIncome ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Tanggal Transaksi" required>
                  <input type="date" value={form.transactionDate} onChange={(e) => setForm({ ...form, transactionDate: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Kategori Utama" required>
                  <select
                    value={parentId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setParentId(pid);
                      const firstChild = leafCategories.find((c) => c.parentId === pid);
                      setForm({ ...form, categoryId: firstChild ? firstChild.id : '' });
                    }}
                    className={selectCls}
                  >
                    <option value="">Pilih Kategori Utama</option>
                    {parentCategories.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
                <Field label="Subkategori Pemasukan" required className="sm:col-span-2">
                  <select
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className={selectCls}
                    disabled={!parentId}
                  >
                    <option value="">Pilih Subkategori</option>
                    {leafCategories.filter((c) => !parentId || c.parentId === parentId).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.coaCode ? ` (${c.coaCode})` : ''}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Unit Penerima">
                  <select value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Unit / Bagian</option>
                    {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </Field>
                <Field label="Sumber Dana">
                  <select value={form.fundingSourceId} onChange={(e) => setForm({ ...form, fundingSourceId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Sumber Dana</option>
                    {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </Field>
                <Field label="Rekening Tujuan" required>
                  <select value={form.financialAccountId} onChange={(e) => setForm({ ...form, financialAccountId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Rekening</option>
                    {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatRupiah(a.balance)}</option>)}
                  </select>
                </Field>
                <Field label="Nominal (Rp)" required>
                  <input type="number" min={0} step={100} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" className={inputCls} />
                </Field>
                <Field label="Nama Pemberi / Pihak Penyetor (Opsional)">
                  <input value={form.partyName} onChange={(e) => setForm({ ...form, partyName: e.target.value })} placeholder="contoh: Rekap Aplikasi Pembayaran Santri" className={inputCls} />
                </Field>
                <Field label="Nomor Referensi (Opsional)">
                  <input value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} placeholder="RKP-202612" className={inputCls} />
                </Field>
                <Field label="Deskripsi" className="sm:col-span-2">
                  <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Contoh: Rekap penerimaan SPP bulan Desember 2026" className={inputCls} />
                </Field>
                {!editingTx && (
                  <Field label="Lampiran Bukti (Opsional, maks 4MB per file)" className="sm:col-span-2">
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                      onChange={(e) => setFiles(Array.from(e.target.files || []))}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border file:border-emerald-200 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
                    />
                    {files.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {files.map((f) => (
                          <Badge key={f.name} tone="slate"><Paperclip className="h-3 w-3" />{f.name} ({Math.ceil(f.size / 1024)} KB)</Badge>
                        ))}
                      </div>
                    )}
                  </Field>
                )}
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2.5 text-[11px] text-emerald-800">
                <b>Jurnal otomatis:</b> Debit Rekening tujuan / Kredit akun pendapatan kategori.{master.settings?.finance_config?.approval_required !== false ? ' Transaksi tersimpan sebagai Draft lalu diajukan untuk persetujuan.' : ' Transaksi langsung diposting ke jurnal.'}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Tanggal" required>
                  <input type="date" value={form.transactionDate} onChange={(e) => setForm({ ...form, transactionDate: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Unit / Bagian">
                  <select value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Unit / Bagian</option>
                    {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </Field>
                <Field label="Pengguna Dana / Panitia">
                  <div className="flex gap-1.5">
                    <select
                      value={form.expenseUserId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = expenseUserOptions.find((eu) => eu.id === val);
                        setForm({
                          ...form,
                          expenseUserId: val,
                          unitId: form.unitId || found?.unitId || '',
                        });
                      }}
                      className={selectCls + ' flex-1'}
                    >
                      <option value="">— Tanpa Panitia / Langsung Unit —</option>
                      {expenseUserOptions.map((eu) => (
                        <option key={eu.id} value={eu.id}>
                          {eu.name} ({EXP_USER_TYPE_LABELS[eu.userType] || eu.userType}){!eu.isActive ? ' [Nonaktif]' : ''}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={Plus}
                      title="Tambah Panitia / Instansi baru"
                      onClick={() => {
                        setQuickAddForm({ name: '', userType: 'panitia', unitId: form.unitId || '', description: '' });
                        setQuickAddOpen(true);
                      }}
                    >
                      Baru
                    </Button>
                  </div>
                </Field>
                <Field label="Sumber Dana">
                  <select value={form.fundingSourceId} onChange={(e) => setForm({ ...form, fundingSourceId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Sumber Dana</option>
                    {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </Field>
                <Field label="Rekening Asal" required>
                  <select value={form.financialAccountId} onChange={(e) => setForm({ ...form, financialAccountId: e.target.value })} className={selectCls}>
                    <option value="">Pilih Rekening Asal</option>
                    {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {formatRupiah(a.balance)}</option>)}
                  </select>
                </Field>
                <Field label="Kategori" required>
                  {renderMergedCategorySelect(form.categoryId, (val) => setForm({ ...form, categoryId: val }))}
                </Field>
                <Field label="Nominal (Rp)" required className="sm:col-span-2">
                  <input type="number" min={0} step={100} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" className={inputCls + ' text-base font-bold'} />
                </Field>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => setShowExpenseExtra((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:text-emerald-800"
                >
                  <span className="flex items-center gap-2">
                    <span>Detail Tambahan (Opsional)</span>
                    {extraFilledCount > 0 ? (
                      <Badge tone="emerald">{extraFilledCount} terisi</Badge>
                    ) : (
                      <span className="font-normal text-slate-400">Penerima, kuitansi, deskripsi, lampiran</span>
                    )}
                  </span>
                  {showExpenseExtra ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                </button>
                {showExpenseExtra && (
                  <div className="grid grid-cols-1 gap-3 border-t border-slate-200 p-3.5 sm:grid-cols-2">
                    <Field label="Nama Penerima Pembayaran">
                      <input value={form.partyName} onChange={(e) => setForm({ ...form, partyName: e.target.value })} placeholder="contoh: PLN / Toko Maju Jaya" className={inputCls} />
                    </Field>
                    <Field label="Nomor Kuitansi">
                      <input value={form.receiptNumber} onChange={(e) => setForm({ ...form, receiptNumber: e.target.value })} placeholder="KW-2026-0100" className={inputCls} />
                    </Field>
                    <Field label="Deskripsi" className="sm:col-span-2">
                      <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Contoh: Pembelian perlengkapan kegiatan" className={inputCls} />
                    </Field>
                    {!editingTx && (
                      <Field label="Lampiran Bukti (maks 4MB per file)" className="sm:col-span-2">
                        <input
                          type="file"
                          multiple
                          accept="image/*,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                          onChange={(e) => setFiles(Array.from(e.target.files || []))}
                          className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border file:border-emerald-200 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
                        />
                        {files.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {files.map((f) => (
                              <Badge key={f.name} tone="slate"><Paperclip className="h-3 w-3" />{f.name} ({Math.ceil(f.size / 1024)} KB)</Badge>
                            ))}
                          </div>
                        )}
                      </Field>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2.5 text-[11px] text-emerald-800">
                <b>Jurnal otomatis:</b> Debit akun beban kategori / Kredit Rekening asal.{master.settings?.finance_config?.approval_required !== false ? ' Transaksi tersimpan sebagai Draft lalu diajukan untuk persetujuan.' : ' Transaksi langsung diposting ke jurnal.'}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Catat beberapa transaksi {isIncome ? 'pemasukan' : 'pengeluaran'} dalam satu sesi. Setiap baris memiliki kategori dan rekening sendiri.
              </p>
              {!isIncome && (
                <button
                  type="button"
                  onClick={() => setShowBatchExtra((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-800"
                >
                  {showBatchExtra ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showBatchExtra ? 'Sembunyikan Detail Tambahan' : 'Tampilkan Detail Tambahan'}
                </button>
              )}
            </div>
            {batchRows.map((row, idx) => (
              <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">Baris {idx + 1}</span>
                  {batchRows.length > 1 && (
                    <button type="button" onClick={() => setBatchRows(batchRows.filter((r) => r.key !== row.key))} className="text-slate-400 hover:text-rose-600">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {isIncome ? (
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                    <Field label="Tanggal" required>
                      <input type="date" value={row.transactionDate} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, transactionDate: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                    <Field label="Subkategori" required className="md:col-span-1">
                      <select value={row.categoryId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, categoryId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {leafCategories.map((c) => (
                          <option key={c.id} value={c.id}>{c.parentName ? `${c.parentName} / ` : ''}{c.name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Rekening" required>
                      <select value={row.financialAccountId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, financialAccountId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Unit">
                      <select value={row.unitId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, unitId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Sumber Dana">
                      <select value={row.fundingSourceId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, fundingSourceId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Nominal" required>
                      <input type="number" min={0} value={row.amount} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, amount: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                    <Field label="Pihak Penyetor" className="md:col-span-2">
                      <input value={row.partyName} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, partyName: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                    <Field label="Deskripsi" className="md:col-span-3">
                      <input value={row.description} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, description: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                    <Field label="Referensi">
                      <input value={row.referenceNumber} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, referenceNumber: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                    <Field label="Tanggal" required>
                      <input type="date" value={row.transactionDate} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, transactionDate: e.target.value } : r))} className={inputCls + ' text-xs'} />
                    </Field>
                    <Field label="Unit / Bagian">
                      <select value={row.unitId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, unitId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Pengguna Dana">
                      <select
                        value={row.expenseUserId}
                        onChange={(e) => {
                          const val = e.target.value;
                          const found = activeExpenseUsers.find((eu) => eu.id === val);
                          setBatchRows(batchRows.map((r) => r.key === row.key ? {
                            ...r,
                            expenseUserId: val,
                            unitId: r.unitId || found?.unitId || '',
                          } : r));
                        }}
                        className={selectCls + ' text-xs'}
                      >
                        <option value="">— Kosong —</option>
                        {activeExpenseUsers.map((eu) => (
                          <option key={eu.id} value={eu.id}>{eu.name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Sumber Dana">
                      <select value={row.fundingSourceId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, fundingSourceId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {master.fundingSources.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Rekening Asal" required>
                      <select value={row.financialAccountId} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, financialAccountId: e.target.value } : r))} className={selectCls + ' text-xs'}>
                        <option value="">Pilih</option>
                        {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Kategori" required className="md:col-span-2">
                      {renderMergedCategorySelect(
                        row.categoryId,
                        (val) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, categoryId: val } : r)),
                        selectCls + ' text-xs'
                      )}
                    </Field>
                    <Field label="Nominal (Rp)" required>
                      <input type="number" min={0} value={row.amount} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, amount: e.target.value } : r))} className={inputCls + ' text-xs font-semibold'} />
                    </Field>
                    {showBatchExtra && (
                      <>
                        <Field label="Penerima" className="md:col-span-1">
                          <input value={row.partyName} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, partyName: e.target.value } : r))} className={inputCls + ' text-xs'} />
                        </Field>
                        <Field label="No. Kuitansi">
                          <input value={row.receiptNumber} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, receiptNumber: e.target.value } : r))} className={inputCls + ' text-xs'} />
                        </Field>
                        <Field label="Deskripsi" className="md:col-span-2">
                          <input value={row.description} onChange={(e) => setBatchRows(batchRows.map((r) => r.key === row.key ? { ...r, description: e.target.value } : r))} className={inputCls + ' text-xs'} />
                        </Field>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => setBatchRows([...batchRows, emptyRow()])}>Tambah Baris</Button>
          </div>
        )}
      </Modal>

      {/* Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={`Import Rekap ${isIncome ? 'Penerimaan' : 'Pengeluaran'} (Excel/CSV)`}
        subtitle="Duplikasi dicegah dengan idempotency key; baris yang sama tidak akan tercatat dua kali."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>Tutup</Button>
            <Button variant="secondary" icon={Download} onClick={downloadTemplate}>Unduh Template CSV</Button>
            <Button icon={Upload} loading={importing} disabled={mappedImportRows.length === 0 || !!importResult} onClick={handleImportSubmit}>
              Import {mappedImportRows.length} Baris
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center"
            onDragOver={(e) => e.preventDefault()}
          >
            <FileSpreadsheet className="mb-2 h-8 w-8 text-emerald-700" />
            <p className="text-xs font-semibold text-slate-700">Pilih file CSV (atau simpan Excel sebagai CSV)</p>
            <p className="mt-1 text-[10px] text-slate-500">
              Kolom: tanggal, kategori (kode/nama), unit, sumber_dana, rekening, nominal, pihak, referensi, deskripsi
            </p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => fileInputRef.current?.click()}>Pilih File</Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.tsv,text/csv"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportFile(f); e.target.value = ''; }}
            />
            {importFileName && <p className="mt-2 text-[11px] font-semibold text-emerald-700">{importFileName}</p>}
          </div>

          {importErrors.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
              {importErrors.map((e, i) => <p key={i}>{e}</p>)}
            </div>
          )}

          {importResult && (
            <div className={`rounded-xl border px-4 py-3 text-xs ${importResult.errorCount > 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
              <p className="font-bold">Hasil Import — Batch {importResult.batch}</p>
              <p className="mt-1">
                Total {importResult.total} baris • Berhasil <b>{importResult.imported}</b> • Duplikat dilewati <b>{importResult.duplicate}</b> • Error <b>{importResult.errorCount}</b>
              </p>
              {importResult.errors?.length > 0 && (
                <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto text-[11px]">
                  {importResult.errors.map((err: any, i: number) => (
                    <li key={i}>Baris {err.row}: {err.error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {mappedImportRows.length > 0 && !importResult && (
            <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Tanggal</th>
                    <th className="px-3 py-2">Kategori</th>
                    <th className="px-3 py-2">Rekening</th>
                    <th className="px-3 py-2 text-right">Nominal</th>
                    <th className="px-3 py-2">Pihak</th>
                    <th className="px-3 py-2">Referensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mappedImportRows.slice(0, 100).map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                      <td className="px-3 py-1.5">{r.date || '-'}</td>
                      <td className="px-3 py-1.5">{r.category || '-'}</td>
                      <td className="px-3 py-1.5">{r.account || '-'}</td>
                      <td className="px-3 py-1.5 text-right font-semibold">{formatRupiah(Number(r.amount || 0))}</td>
                      <td className="px-3 py-1.5">{r.party || '-'}</td>
                      <td className="px-3 py-1.5">{r.reference || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={!!detailId}
        onClose={() => { setDetailId(null); setDetail(null); }}
        title={detail ? `${isIncome ? 'Pemasukan' : 'Pengeluaran'} ${detail.transaction.transactionNumber}` : 'Detail Transaksi'}
        subtitle={detail ? formatDate(detail.transaction.transactionDate) : undefined}
        width="max-w-2xl"
        footer={detail && (
          <>
            {detail.transaction.status === 'draft' && canWrite && (
              <Button size="sm" icon={Send} loading={acting} onClick={() => runAction('Transaksi diajukan untuk persetujuan.', () => financeApi.submitTransaction(detail.transaction.id))}>
                Ajukan Persetujuan
              </Button>
            )}
            {detail.transaction.status === 'submitted' && canApproveTx && (
              <>
                <Button size="sm" variant="danger" icon={XCircle} loading={acting} onClick={() => runAction('Transaksi ditolak.', () => financeApi.rejectTransaction(detail.transaction.id, 'Ditolak oleh ' + user.name))}>
                  Tolak
                </Button>
                <Button size="sm" variant="gold" icon={CheckCircle2} loading={acting} onClick={() => runAction('Transaksi disetujui dan jurnal diposting.', () => financeApi.approveTransaction(detail.transaction.id))}>
                  Setujui & Posting
                </Button>
              </>
            )}
            {detail.transaction.status === 'posted' && canReverse && (
              <Button size="sm" variant="secondary" icon={RotateCcw} loading={acting} onClick={() => {
                if (window.confirm(`Buat jurnal pembalik untuk transaksi ${detail.transaction.transactionNumber}? Transaksi tidak dihapus, jejak historis tetap tersimpan.`)) {
                  runAction('Jurnal pembalik berhasil dibuat.', () => financeApi.reverseTransaction(detail.transaction.id));
                }
              }}>
                Koreksi (Jurnal Pembalik)
              </Button>
            )}
            {canWrite && (detail.transaction.status === 'draft' || detail.transaction.status === 'rejected') && (
              <Button size="sm" variant="danger" icon={Trash2} loading={acting} onClick={async () => {
                if (!window.confirm('Hapus transaksi draft ini?')) return;
                setActing(true);
                try {
                  await financeApi.deleteTransaction(detail.transaction.id);
                  onToast('Transaksi draft dihapus.');
                  setDetailId(null);
                  setDetail(null);
                  await load();
                  onChanged?.();
                } catch (e: any) {
                  onToast(e.message || 'Gagal menghapus transaksi.');
                } finally {
                  setActing(false);
                }
              }}>
                Hapus Draft
              </Button>
            )}
          </>
        )}
      >
        {detailLoading || !detail ? <Loader /> : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Badge className={STATUS_META[detail.transaction.status]?.cls}>
                    {STATUS_META[detail.transaction.status]?.label || detail.transaction.status}
                  </Badge>
                  <p className="mt-2 text-2xl font-extrabold text-slate-900">{formatRupiah(detail.transaction.amount)}</p>
                  <p className="mt-1 text-xs text-slate-600">{detail.transaction.description || '-'}</p>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <p>Dibuat oleh</p>
                  <p className="font-semibold text-slate-700">{detail.transaction.createdByName || '-'}</p>
                  <p className="mt-1">{formatDateTime(detail.transaction.createdAt)}</p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-3">
                <Info label="Kategori" value={detail.transaction.categoryParentName ? `${detail.transaction.categoryParentName} / ${detail.transaction.categoryName}` : detail.transaction.categoryName || '-'} />
                <Info label={isIncome ? 'Unit' : 'Unit / Bagian'} value={detail.transaction.unitName || '-'} />
                {!isIncome && (
                  <Info
                    label="Pengguna Dana / Panitia"
                    value={
                      detail.transaction.expenseUserName
                        ? `${detail.transaction.expenseUserName}${detail.transaction.expenseUserType ? ` (${EXP_USER_TYPE_LABELS[detail.transaction.expenseUserType] || detail.transaction.expenseUserType})` : ''}`
                        : '-'
                    }
                  />
                )}
                <Info label="Sumber Dana" value={detail.transaction.fundingSourceName || '-'} />
                <Info label="Rekening" value={detail.transaction.financialAccountName || '-'} />
                <Info label={isIncome ? 'Pihak Penyetor' : 'Penerima'} value={detail.transaction.partyName || '-'} />
                <Info label={isIncome ? 'Referensi' : 'Nomor Kuitansi'} value={(isIncome ? detail.transaction.referenceNumber : detail.transaction.receiptNumber) || '-'} />
                {detail.transaction.journalNumber && <Info label="Nomor Jurnal" value={detail.transaction.journalNumber} />}
                {detail.transaction.submittedByName && <Info label="Diajukan Oleh" value={detail.transaction.submittedByName} />}
                {detail.transaction.approvedByName && <Info label="Disetujui Oleh" value={detail.transaction.approvedByName} />}
              </div>
            </div>

            {/* Journal Preview / Posted entries */}
            {(detail.entries.length > 0 || detail.lines.length > 0) && (
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  {detail.journal ? `Jurnal ${detail.journal.journalNumber}` : 'Rencana Jurnal Otomatis'}
                </h4>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Akun</th>
                        <th className="px-3 py-2">Memo</th>
                        <th className="px-3 py-2 text-right">Debit</th>
                        <th className="px-3 py-2 text-right">Kredit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail.entries.length > 0 ? detail.entries : detail.lines).map((line, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-700">{line.accountCode} — {line.accountName}</p>
                            {line.financialAccountName && <p className="text-[10px] text-slate-400">{line.financialAccountName}</p>}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{line.memo || '-'}</td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-800">{line.debit > 0 ? formatRupiah(line.debit, false) : '-'}</td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-800">{line.credit > 0 ? formatRupiah(line.credit, false) : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 text-[11px] font-bold">
                      <tr>
                        <td className="px-3 py-2" colSpan={2}>Total</td>
                        <td className="px-3 py-2 text-right">{formatRupiah((detail.entries.length ? detail.entries : detail.lines).reduce((s, l) => s + l.debit, 0), false)}</td>
                        <td className="px-3 py-2 text-right">{formatRupiah((detail.entries.length ? detail.entries : detail.lines).reduce((s, l) => s + l.credit, 0), false)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {detail.journal && (
                  <p className="mt-1.5 text-[10px] text-slate-500">
                    Status jurnal: <b>{detail.journal.status}</b> • Tipe: {detail.journal.journalType} • Tanggal: {formatDate(detail.journal.journalDate)}
                  </p>
                )}
              </div>
            )}

            {/* Approvals */}
            {detail.approvals.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Riwayat Persetujuan</h4>
                <div className="space-y-1.5">
                  {detail.approvals.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[11px]">
                      <div>
                        <span className="font-semibold text-slate-700">{a.approverName || 'Belum diputuskan'}</span>
                        {a.notes && <span className="ml-2 text-slate-500">— {a.notes}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className={STATUS_META[a.status]?.cls}>{STATUS_META[a.status]?.label || a.status}</Badge>
                        <span className="text-[10px] text-slate-400">{a.decidedAt ? formatDateTime(a.decidedAt) : '-'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Attachments */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Dokumen & Lampiran Bukti</h4>
                {canWrite && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                    <Paperclip className="h-3 w-3" /> Unggah
                    <input type="file" className="hidden" multiple onChange={handleUploadMore} />
                  </label>
                )}
              </div>
              {detail.attachments.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500">Belum ada lampiran bukti untuk transaksi ini.</p>
              ) : (
                <div className="space-y-1.5">
                  {detail.attachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-semibold text-slate-700">{att.fileName}</p>
                          <p className="text-[10px] text-slate-400">{Math.ceil((att.fileSize || 0) / 1024)} KB • {att.uploadedByName || '-'}</p>
                        </div>
                      </div>
                      <Button size="xs" variant="ghost" icon={Eye} onClick={() => openAttachment(att.id)}>Buka</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Quick-add Unit Pengguna Dana modal (khusus pengeluaran) */}
      {!isIncome && (
        <Modal
          open={quickAddOpen}
          onClose={() => setQuickAddOpen(false)}
          title="Tambah Unit Pengguna Dana"
          subtitle="Tambahkan panitia, instansi, atau bagian baru tanpa meninggalkan form pengeluaran."
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => setQuickAddOpen(false)}>Batal</Button>
              <Button icon={CheckCircle2} loading={quickAddSaving} onClick={submitQuickAddExpenseUser}>Simpan & Pilih</Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Tipe" required>
              <select value={quickAddForm.userType} onChange={(e) => setQuickAddForm({ ...quickAddForm, userType: e.target.value as ExpenseUserType })} className={selectCls}>
                <option value="panitia">Panitia</option>
                <option value="instansi">Instansi</option>
                <option value="bagian">Bagian</option>
                <option value="lainnya">Lainnya</option>
              </select>
            </Field>
            <Field label="Nama Pengguna Dana" required>
              <input value={quickAddForm.name} onChange={(e) => setQuickAddForm({ ...quickAddForm, name: e.target.value })} placeholder="Contoh: Panitia Haflah / Bagian Dapur" className={inputCls} />
            </Field>
            <Field label="Unit / Bagian Induk (Opsional)">
              <select value={quickAddForm.unitId} onChange={(e) => setQuickAddForm({ ...quickAddForm, unitId: e.target.value })} className={selectCls}>
                <option value="">— Semua / Tidak Terikat —</option>
                {master.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            <Field label="Deskripsi (Opsional)">
              <textarea rows={2} value={quickAddForm.description} onChange={(e) => setQuickAddForm({ ...quickAddForm, description: e.target.value })} className={inputCls} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 font-semibold text-slate-700">{value}</p>
    </div>
  );
}

export default TransactionsView;
