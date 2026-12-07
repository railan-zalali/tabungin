// Export Data Utils - Hardened CSV/PDF/TXT export + Full Backup & Restore JSON (SQLite)
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import { getInitializedDatabase } from '../database/schema';
import { runInTransaction } from '../database/transaction';
import type { SavingGoal } from '../types/saving';
import type { CategorySummary, Transaction } from '../types/transaction';
import { formatCurrency } from './currency';
import { formatDateLong } from './date';

export type ExportFormat = 'json' | 'csv' | 'pdf' | 'txt';
export type RestoreMode = 'merge' | 'replace';

export interface ExportData {
  version: number;
  exportedAt: number;
  transactions: Transaction[];
  goals: SavingGoal[];
}

export const BACKUP_FORMAT = 'tabungin-backup' as const;
export const BACKUP_SCHEMA_VERSION = 16;

export const BACKUP_TABLES = [
  'wallets',
  'transaction_categories',
  'transactions',
  'budgets',
  'saving_goals',
  'saving_logs',
  'debts',
  'debt_payments',
  'recurring_transactions',
  'receipts',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];

export interface FullBackupPayload {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: number;
  appVersion: string;
  tables: Record<BackupTableName, Record<string, unknown>[]>;
}

export type BackupValidationResult =
  | {
      valid: true;
      payload: FullBackupPayload;
      counts: Record<BackupTableName, number>;
      totalRows: number;
    }
  | {
      valid: false;
      error: string;
    };

export interface ReportPDFParams {
  expenseCategories: CategorySummary[];
  incomeCategories: CategorySummary[];
  totalIncome: number;
  totalExpense: number;
  periodLabel: string;
  userName?: string;
  resolveCategoryName?: (key: string) => string;
  colors?: {
    border?: string;
    text?: string;
  };
}

export interface TransactionsPDFParams {
  transactions: Transaction[];
  goals?: SavingGoal[];
  periodLabel: string;
  userName?: string;
  walletNames?: Record<string, string>;
  resolveCategoryName?: (key: string) => string;
}

const DEFAULT_PDF_BORDER = '#D8DEE6';
const DEFAULT_PDF_TEXT = '#111827';
const DEFAULT_PDF_MUTED = '#4B5563';
const DEFAULT_PDF_HEADER_BG = '#F3F4F6';

// Urutan FK-safe untuk insert/replace: parent selalu sebelum child
// (transactions sebelum receipts; saving_goals sebelum saving_logs; debts sebelum debt_payments).
const RESTORE_INSERT_ORDER: readonly BackupTableName[] = [
  'wallets',
  'transaction_categories',
  'transactions',
  'receipts',
  'budgets',
  'saving_goals',
  'saving_logs',
  'debts',
  'debt_payments',
  'recurring_transactions',
];

const RESTORE_DELETE_ORDER: readonly BackupTableName[] = [...RESTORE_INSERT_ORDER].reverse();

// Whitelist kolom per tabel untuk mencegah SQL injection saat restore JSON.
const TABLE_COLUMN_WHITELIST: Record<BackupTableName, ReadonlySet<string>> = {
  wallets: new Set([
    'id',
    'name',
    'type',
    'color',
    'balance',
    'is_default',
    'created_at',
    'updated_at',
    'sync_status',
    'profile_id',
  ]),
  transaction_categories: new Set([
    'id',
    'user_id',
    'name',
    'type',
    'icon',
    'color',
    'is_default',
    'created_at',
    'updated_at',
    'sync_status',
  ]),
  transactions: new Set([
    'id',
    'type',
    'amount',
    'category',
    'note',
    'date',
    'created_at',
    'sync_status',
    'updated_at',
    'wallet_id',
    'to_wallet_id',
    'profile_id',
    'receipt_id',
    'source',
  ]),
  budgets: new Set([
    'id',
    'category',
    'amount',
    'month',
    'year',
    'created_at',
    'sync_status',
    'updated_at',
    'wallet_id',
    'profile_id',
  ]),
  saving_goals: new Set([
    'id',
    'name',
    'target_amount',
    'current_amount',
    'emoji',
    'photo_uri',
    'saving_per_period',
    'period_type',
    'color',
    'start_date',
    'estimated_date',
    'is_completed',
    'reminder_enabled',
    'reminder_time',
    'created_at',
    'sync_status',
    'updated_at',
    'wallet_id',
    'profile_id',
  ]),
  saving_logs: new Set([
    'id',
    'goal_id',
    'amount',
    'note',
    'date',
    'created_at',
    'sync_status',
    'updated_at',
    'actor_user_id',
    'actor_name',
  ]),
  debts: new Set([
    'id',
    'user_id',
    'type',
    'counterparty',
    'counterparty_email',
    'amount',
    'remaining_amount',
    'interest_rate',
    'due_date',
    'note',
    'status',
    'wallet_id',
    'profile_id',
    'created_at',
    'updated_at',
    'sync_status',
  ]),
  debt_payments: new Set([
    'id',
    'debt_id',
    'amount',
    'date',
    'note',
    'created_at',
    'updated_at',
    'sync_status',
  ]),
  recurring_transactions: new Set([
    'id',
    'user_id',
    'wallet_id',
    'category',
    'amount',
    'type',
    'note',
    'frequency',
    'day_of_month',
    'day_of_week',
    'start_date',
    'end_date',
    'next_occurrence',
    'is_active',
    'last_generated_at',
    'created_at',
    'updated_at',
    'sync_status',
  ]),
  receipts: new Set([
    'id',
    'transaction_id',
    'image_uri',
    'image_uri_remote',
    'raw_text',
    'ocr_confidence',
    'extracted_amount',
    'extracted_date',
    'extracted_merchant',
    'extracted_category',
    'processing_status',
    'created_at',
    'updated_at',
    'sync_status',
    'profile_id',
  ]),
};

/**
 * Escape karakter khusus HTML agar input pengguna aman dirender di expo-print PDF.
 */
export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escape satu sel CSV:
 * - Menetralkan formula injection spreadsheet (=, +, -, @, \t, \r) dengan awalan `'`
 * - Menggandakan kutip ganda internal (`"` -> `""`)
 * - Membungkus dengan tanda kutip ganda (RFC 4180)
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const startsDangerous =
    /^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(raw.trimStart());
  const neutralized = startsDangerous ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

function csvRow(cells: unknown[]): string {
  return `${cells.map((cell) => escapeCsvCell(cell)).join(',')}\n`;
}

function formatIsoDateSafe(timestamp: number): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
}

function formatSignedCurrency(amount: number): string {
  if (amount > 0) return `+${formatCurrency(amount)}`;
  if (amount < 0) return `-${formatCurrency(Math.abs(amount))}`;
  return formatCurrency(0);
}

function getAppVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

async function shareFile(fileUri: string, options: Sharing.SharingOptions): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    Alert.alert('Info', 'Fitur berbagi berkas tidak tersedia di perangkat ini.');
    return;
  }
  await Sharing.shareAsync(fileUri, options);
}

/**
 * Bangun HTML laporan ringkasan kategori (semua string pengguna di-escape).
 */
export function buildReportHtml(params: ReportPDFParams): string {
  const border = escapeHtml(params.colors?.border ?? DEFAULT_PDF_BORDER);
  const text = escapeHtml(params.colors?.text ?? DEFAULT_PDF_TEXT);
  const netBalance = params.totalIncome - params.totalExpense;
  const headerCell = `text-align:left; border-bottom:1px solid ${border}; padding:8px; background:${DEFAULT_PDF_HEADER_BG};`;
  const bodyCell = `border-bottom:1px solid ${border}; padding:8px;`;

  const resolveLabel = (categoryKey: string) =>
    params.resolveCategoryName ? params.resolveCategoryName(categoryKey) : categoryKey;

  const rows = params.expenseCategories
    .map(
      (item) =>
        `<tr><td style="${bodyCell}">${escapeHtml(resolveLabel(item.category))}</td><td style="${bodyCell}">Pengeluaran</td><td style="${bodyCell}">${escapeHtml(formatCurrency(item.total))}</td></tr>`,
    )
    .concat(
      params.incomeCategories.map(
        (item) =>
          `<tr><td style="${bodyCell}">${escapeHtml(resolveLabel(item.category))}</td><td style="${bodyCell}">Pemasukan</td><td style="${bodyCell}">${escapeHtml(formatCurrency(item.total))}</td></tr>`,
      ),
    )
    .join('');

  const ownerRow = params.userName
    ? `<p style="margin:4px 0; color:${DEFAULT_PDF_MUTED};">Pengguna: ${escapeHtml(params.userName)}</p>`
    : '';

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Laporan Tabungin</title>
  </head>
  <body style="font-family: Arial, sans-serif; padding: 24px; color: ${text};">
    <h1 style="margin-bottom: 4px;">Laporan Tabungin</h1>
    ${ownerRow}
    <p style="margin:4px 0;">Periode: ${escapeHtml(params.periodLabel)}</p>
    <p style="margin:4px 0;">Total pemasukan: ${escapeHtml(formatCurrency(params.totalIncome))}</p>
    <p style="margin:4px 0;">Total pengeluaran: ${escapeHtml(formatCurrency(params.totalExpense))}</p>
    <p style="margin:4px 0;"><strong>Selisih kas: ${escapeHtml(formatSignedCurrency(netBalance))}</strong></p>
    <table style="width:100%; border-collapse: collapse; margin-top: 24px;">
      <thead>
        <tr>
          <th style="${headerCell}">Kategori</th>
          <th style="${headerCell}">Tipe</th>
          <th style="${headerCell}">Nominal</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="3" style="${bodyCell}">Belum ada data pada periode ini.</td></tr>`}</tbody>
    </table>
  </body>
</html>`;
}

/**
 * Ekspor laporan ringkasan kategori ke PDF dan bagikan melalui Sharing API.
 */
export async function exportReportPDF(params: ReportPDFParams): Promise<void> {
  const html = buildReportHtml(params);
  const { uri } = await Print.printToFileAsync({ html });
  await shareFile(uri, {
    mimeType: 'application/pdf',
    dialogTitle: 'Ekspor laporan Tabungin',
    UTI: 'com.adobe.pdf',
  });
}

/**
 * Bangun HTML laporan transaksi & target tabungan (semua string pengguna di-escape).
 */
export function buildTransactionsPdfHtml(params: TransactionsPDFParams): string {
  const income = params.transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);
  const expense = params.transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);
  const net = income - expense;

  const headerCell = `text-align:left; border-bottom:1px solid ${DEFAULT_PDF_BORDER}; padding:8px; background:${DEFAULT_PDF_HEADER_BG}; font-size:12px;`;
  const bodyCell = `border-bottom:1px solid ${DEFAULT_PDF_BORDER}; padding:8px; font-size:12px;`;

  const resolveLabel = (categoryKey: string) =>
    params.resolveCategoryName ? params.resolveCategoryName(categoryKey) : categoryKey;

  const txRows = params.transactions
    .map((tx) => {
      const typeLabel = tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
      const walletLabel = tx.wallet_id ? params.walletNames?.[tx.wallet_id] ?? '' : '';
      return `<tr>
        <td style="${bodyCell}">${escapeHtml(formatIsoDateSafe(tx.date))}</td>
        <td style="${bodyCell}">${escapeHtml(typeLabel)}</td>
        <td style="${bodyCell}">${escapeHtml(resolveLabel(tx.category))}</td>
        <td style="${bodyCell}">${escapeHtml(walletLabel || '-')}</td>
        <td style="${bodyCell}">${escapeHtml(tx.note ?? '')}</td>
        <td style="${bodyCell}; text-align:right;">${escapeHtml(formatCurrency(tx.amount))}</td>
      </tr>`;
    })
    .join('');

  const goals = params.goals ?? [];
  const goalsSection =
    goals.length > 0
      ? `
    <h2 style="margin-top:28px; margin-bottom:8px; font-size:16px;">Target Tabungan (${goals.length})</h2>
    <table style="width:100%; border-collapse:collapse;">
      <thead>
        <tr>
          <th style="${headerCell}">Nama Target</th>
          <th style="${headerCell}">Terkumpul</th>
          <th style="${headerCell}">Target</th>
          <th style="${headerCell}">Status</th>
        </tr>
      </thead>
      <tbody>
        ${goals
          .map(
            (g) => `<tr>
          <td style="${bodyCell}">${escapeHtml(`${g.emoji} ${g.name}`)}</td>
          <td style="${bodyCell}">${escapeHtml(formatCurrency(g.current_amount))}</td>
          <td style="${bodyCell}">${escapeHtml(formatCurrency(g.target_amount))}</td>
          <td style="${bodyCell}">${g.is_completed ? 'Selesai' : 'Berjalan'}</td>
        </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
      : '';

  const ownerRow = params.userName
    ? `<p style="margin:4px 0; color:${DEFAULT_PDF_MUTED};">Pengguna: ${escapeHtml(params.userName)}</p>`
    : '';

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Ekspor Laporan Tabungin</title>
  </head>
  <body style="font-family: Arial, sans-serif; padding: 24px; color: ${DEFAULT_PDF_TEXT};">
    <h1 style="margin-bottom:4px;">Laporan Keuangan Tabungin</h1>
    ${ownerRow}
    <p style="margin:4px 0;">Periode: ${escapeHtml(params.periodLabel)}</p>
    <p style="margin:4px 0;">Total Pemasukan: ${escapeHtml(formatCurrency(income))} · Total Pengeluaran: ${escapeHtml(formatCurrency(expense))}</p>
    <p style="margin:4px 0;"><strong>Selisih Kas: ${escapeHtml(formatSignedCurrency(net))}</strong></p>

    <h2 style="margin-top:20px; margin-bottom:8px; font-size:16px;">Transaksi (${params.transactions.length})</h2>
    <table style="width:100%; border-collapse:collapse;">
      <thead>
        <tr>
          <th style="${headerCell}">Tanggal</th>
          <th style="${headerCell}">Jenis</th>
          <th style="${headerCell}">Kategori</th>
          <th style="${headerCell}">Dompet</th>
          <th style="${headerCell}">Catatan</th>
          <th style="${headerCell}; text-align:right;">Nominal</th>
        </tr>
      </thead>
      <tbody>
        ${txRows || `<tr><td colspan="6" style="${bodyCell}">Tidak ada transaksi pada rentang ini.</td></tr>`}
      </tbody>
    </table>
    ${goalsSection}
  </body>
</html>`;
}

/**
 * Ekspor transaksi & target tabungan ke PDF ter-escape dan bagikan via Sharing API.
 */
export async function exportTransactionsToPDF(params: TransactionsPDFParams): Promise<void> {
  try {
    const html = buildTransactionsPdfHtml(params);
    const { uri } = await Print.printToFileAsync({ html });
    await shareFile(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Export Laporan Tabungin (PDF)',
      UTI: 'com.adobe.pdf',
    });
  } catch (error) {
    console.error('Failed to export PDF:', error);
    Alert.alert('Error', 'Gagal mengekspor data ke format PDF');
  }
}

/**
 * Export data to JSON format
 */
export async function exportToJSON(data: ExportData): Promise<void> {
  try {
    const json = JSON.stringify(data, null, 2);
    const fileName = `tabungin_backup_${new Date().toISOString().split('T')[0]}.json`;
    const fileUri = `${FileSystem.documentDirectory}${fileName}`;

    await FileSystem.writeAsStringAsync(fileUri, json);
    await shareFile(fileUri, {
      mimeType: 'application/json',
      dialogTitle: 'Export Data Tabungin',
      UTI: 'public.json',
    });
  } catch (error) {
    console.error('Failed to export JSON:', error);
    Alert.alert('Error', 'Gagal mengekspor data ke format JSON');
  }
}

/**
 * Export data to CSV format (escaped & formula-safe)
 */
export async function exportToCSV(data: ExportData): Promise<void> {
  try {
    let csv = '';

    // Transactions section
    csv += 'TRANSAKSI\n';
    csv += 'ID,Jenis,Kategori,Jumlah,Catatan,Tanggal,Dibuat Pada\n';

    for (const tx of data.transactions) {
      const date = formatIsoDateSafe(tx.date);
      const createdAt = formatIsoDateSafe(tx.created_at);
      csv += csvRow([tx.id, tx.type, tx.category, tx.amount, tx.note || '', date, createdAt]);
    }

    csv += '\n';

    // Goals section
    csv += 'TARGET TABUNGAN\n';
    csv += 'ID,Nama,Target,Saat Ini,Emoji,Warna,Tanggal Mulai,Estimasi Selesai,Dibuat Pada\n';

    for (const goal of data.goals) {
      const startDate = formatIsoDateSafe(goal.start_date);
      const estDate = formatIsoDateSafe(goal.estimated_date);
      const createdAt = formatIsoDateSafe(goal.created_at);
      csv += csvRow([
        goal.id,
        goal.name,
        goal.target_amount,
        goal.current_amount,
        goal.emoji,
        goal.color,
        startDate,
        estDate,
        createdAt,
      ]);
    }

    const fileName = `tabungin_export_${new Date().toISOString().split('T')[0]}.csv`;
    const fileUri = `${FileSystem.documentDirectory}${fileName}`;

    await FileSystem.writeAsStringAsync(fileUri, csv);
    await shareFile(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Data Tabungin (CSV)',
      UTI: 'public.comma-separated-values-text',
    });
  } catch (error) {
    console.error('Failed to export CSV:', error);
    Alert.alert('Error', 'Gagal mengekspor data ke format CSV');
  }
}

/**
 * Export data to plain text format (readable summary)
 */
export async function exportToTXT(data: ExportData): Promise<void> {
  try {
    let txt = `Laporan Keuangan Tabungin\n`;
    txt += `Tanggal Ekspor: ${formatDateLong(data.exportedAt)}\n`;
    txt += `Version: ${data.version}\n`;
    txt += `${'='.repeat(50)}\n\n`;

    // Transactions summary
    const income = data.transactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);

    const expense = data.transactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);

    txt += 'RINGKASAN TRANSAKSI\n';
    txt += '-'.repeat(30) + '\n';
    txt += `Total Transaksi: ${data.transactions.length}\n`;
    txt += `Total Pemasukan: ${formatCurrency(income)}\n`;
    txt += `Total Pengeluaran: ${formatCurrency(expense)}\n`;
    txt += `Saldo Bersih: ${formatCurrency(income - expense)}\n\n`;

    // Goals summary
    txt += 'RINGKASAN TARGET TABUNGAN\n';
    txt += '-'.repeat(30) + '\n';
    txt += `Total Target: ${data.goals.length}\n`;
    txt += `Target Selesai: ${data.goals.filter((g) => g.is_completed).length}\n`;
    txt += `Total Ditabung: ${formatCurrency(
      data.goals.reduce((s, g) => s + g.current_amount, 0),
    )}\n\n`;

    // Detailed transactions
    txt += 'DETAIL TRANSAKSI\n';
    txt += '-'.repeat(30) + '\n';

    for (const tx of data.transactions) {
      const date = formatDateLong(tx.date);
      const type = tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
      txt += `${date} - ${type}\n`;
      txt += `  Kategori: ${tx.category}\n`;
      txt += `  Jumlah: ${formatCurrency(tx.amount)}\n`;
      if (tx.note) {
        txt += `  Catatan: ${tx.note}\n`;
      }
      txt += `\n`;
    }

    // Detailed goals
    if (data.goals.length > 0) {
      txt += `\nDETAIL TARGET TABUNGAN\n`;
      txt += '-'.repeat(30) + '\n';

      for (const goal of data.goals) {
        const progress =
          goal.target_amount > 0
            ? Math.round((goal.current_amount / goal.target_amount) * 100)
            : 0;

        txt += `${goal.emoji} ${goal.name}\n`;
        txt += `  Target: ${formatCurrency(goal.target_amount)}\n`;
        txt += `  Saat Ini: ${formatCurrency(goal.current_amount)}\n`;
        txt += `  Progress: ${progress}%\n`;
        txt += `  Status: ${goal.is_completed ? 'Selesai' : 'Berjalan'}\n`;
        txt += `\n`;
      }
    }

    const fileName = `tabungin_laporan_${new Date().toISOString().split('T')[0]}.txt`;
    const fileUri = `${FileSystem.documentDirectory}${fileName}`;

    await FileSystem.writeAsStringAsync(fileUri, txt);
    await shareFile(fileUri, {
      mimeType: 'text/plain',
      dialogTitle: 'Export Laporan Tabungin (TXT)',
      UTI: 'public.plain-text',
    });
  } catch (error) {
    console.error('Failed to export TXT:', error);
    Alert.alert('Error', 'Gagal mengekspor data ke format TXT');
  }
}

/**
 * Export transactions only (filtered)
 */
export async function exportTransactionsOnly(
  transactions: Transaction[],
  format: ExportFormat = 'csv',
): Promise<void> {
  try {
    if (transactions.length === 0) {
      Alert.alert('Info', 'Tidak ada transaksi untuk diekspor');
      return;
    }

    switch (format) {
      case 'json':
        await exportToJSON({
          version: 1,
          exportedAt: Date.now(),
          transactions,
          goals: [],
        });
        break;

      case 'csv':
        await exportTransactionsToCSV(transactions);
        break;

      case 'pdf':
        await exportTransactionsToPDF({
          transactions,
          periodLabel: 'Transaksi Terpilih',
        });
        break;

      case 'txt':
        await exportTransactionsToTXT(transactions);
        break;
    }
  } catch (error) {
    console.error('Failed to export transactions:', error);
    Alert.alert('Error', 'Gagal mengekspor transaksi');
  }
}

/**
 * Export saving goals only (filtered)
 */
export async function exportGoalsOnly(
  goals: SavingGoal[],
  format: ExportFormat = 'csv',
): Promise<void> {
  try {
    if (goals.length === 0) {
      Alert.alert('Info', 'Tidak ada target tabungan untuk diekspor');
      return;
    }

    switch (format) {
      case 'json':
        await exportToJSON({
          version: 1,
          exportedAt: Date.now(),
          transactions: [],
          goals,
        });
        break;
      case 'csv':
        await exportGoalsToCSV(goals);
        break;
      case 'pdf':
        await exportTransactionsToPDF({
          transactions: [],
          goals,
          periodLabel: 'Target Tabungan',
        });
        break;
      case 'txt':
        await exportGoalsToTXT(goals);
        break;
    }
  } catch (error) {
    console.error('Failed to export goals:', error);
    Alert.alert('Error', 'Gagal mengekspor target tabungan');
  }
}

/**
 * Export transactions to CSV (escaped & formula-safe)
 */
async function exportTransactionsToCSV(transactions: Transaction[]): Promise<void> {
  let csv = 'ID,Jenis,Kategori,Jumlah,Catatan,Tanggal,Dibuat Pada\n';

  for (const tx of transactions) {
    const date = formatIsoDateSafe(tx.date);
    const createdAt = formatIsoDateSafe(tx.created_at);
    csv += csvRow([tx.id, tx.type, tx.category, tx.amount, tx.note || '', date, createdAt]);
  }

  const fileName = `tabungin_transaksi_${new Date().toISOString().split('T')[0]}.csv`;
  const fileUri = `${FileSystem.documentDirectory}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, csv);
  await shareFile(fileUri, {
    mimeType: 'text/csv',
    dialogTitle: 'Export Transaksi Tabungin (CSV)',
    UTI: 'public.comma-separated-values-text',
  });
}

/**
 * Export transactions to TXT
 */
async function exportTransactionsToTXT(transactions: Transaction[]): Promise<void> {
  let txt = `Laporan Transaksi Tabungin\n`;
  txt += `Tanggal: ${formatDateLong(Date.now())}\n`;
  txt += `Jumlah Transaksi: ${transactions.length}\n`;
  txt += `${'='.repeat(40)}\n\n`;

  const income = transactions
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amount, 0);

  const expense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amount, 0);

  txt += `Ringkasan:\n`;
  txt += `Total Pemasukan: ${formatCurrency(income)}\n`;
  txt += `Total Pengeluaran: ${formatCurrency(expense)}\n`;
  txt += `Saldo Bersih: ${formatCurrency(income - expense)}\n\n`;

  txt += `Detail:\n`;
  txt += `${'-'.repeat(40)}\n\n`;

  for (const tx of transactions) {
    const date = formatDateLong(tx.date);
    const type = tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    txt += `${date} - ${type}\n`;
    txt += `  Kategori: ${tx.category}\n`;
    txt += `  Jumlah: ${formatCurrency(tx.amount)}\n`;
    if (tx.note) {
      txt += `  Catatan: ${tx.note}\n`;
    }
    txt += `\n`;
  }

  const fileName = `tabungin_transaksi_${new Date().toISOString().split('T')[0]}.txt`;
  const fileUri = `${FileSystem.documentDirectory}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, txt);
  await shareFile(fileUri, {
    mimeType: 'text/plain',
    dialogTitle: 'Export Transaksi Tabungin (TXT)',
    UTI: 'public.plain-text',
  });
}

async function exportGoalsToCSV(goals: SavingGoal[]): Promise<void> {
  let csv = 'ID,Nama,Target,Saat Ini,Progress,Periode,Warna,Tanggal Mulai,Estimasi Selesai,Status\n';

  for (const goal of goals) {
    const progress =
      goal.target_amount > 0 ? Math.round((goal.current_amount / goal.target_amount) * 100) : 0;
    const startDate = formatIsoDateSafe(goal.start_date);
    const estimatedDate = formatIsoDateSafe(goal.estimated_date);
    csv += csvRow([
      goal.id,
      goal.name,
      goal.target_amount,
      goal.current_amount,
      `${progress}%`,
      goal.period_type,
      goal.color,
      startDate,
      estimatedDate,
      goal.is_completed ? 'Selesai' : 'Berjalan',
    ]);
  }

  const fileName = `tabungin_target_${new Date().toISOString().split('T')[0]}.csv`;
  const fileUri = `${FileSystem.documentDirectory}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, csv);
  await shareFile(fileUri, {
    mimeType: 'text/csv',
    dialogTitle: 'Export Target Tabungan Tabungin (CSV)',
    UTI: 'public.comma-separated-values-text',
  });
}

async function exportGoalsToTXT(goals: SavingGoal[]): Promise<void> {
  let txt = 'Laporan Target Tabungan Tabungin\n';
  txt += `Tanggal: ${formatDateLong(Date.now())}\n`;
  txt += `Jumlah Target: ${goals.length}\n`;
  txt += `${'='.repeat(40)}\n\n`;

  const totalTarget = goals.reduce((sum, goal) => sum + goal.target_amount, 0);
  const totalSaved = goals.reduce((sum, goal) => sum + goal.current_amount, 0);

  txt += 'Ringkasan:\n';
  txt += `Total target: ${formatCurrency(totalTarget)}\n`;
  txt += `Total terkumpul: ${formatCurrency(totalSaved)}\n`;
  txt += `Target selesai: ${goals.filter((goal) => goal.is_completed).length}\n\n`;

  txt += 'Detail:\n';
  txt += `${'-'.repeat(40)}\n\n`;

  for (const goal of goals) {
    const progress =
      goal.target_amount > 0 ? Math.round((goal.current_amount / goal.target_amount) * 100) : 0;
    txt += `${goal.emoji} ${goal.name}\n`;
    txt += `  Target: ${formatCurrency(goal.target_amount)}\n`;
    txt += `  Terkumpul: ${formatCurrency(goal.current_amount)}\n`;
    txt += `  Progress: ${progress}%\n`;
    txt += `  Periode: ${goal.period_type}\n`;
    txt += `  Status: ${goal.is_completed ? 'Selesai' : 'Berjalan'}\n`;
    txt += `  Mulai: ${formatDateLong(goal.start_date)}\n`;
    txt += `  Estimasi selesai: ${formatDateLong(goal.estimated_date)}\n\n`;
  }

  const fileName = `tabungin_target_${new Date().toISOString().split('T')[0]}.txt`;
  const fileUri = `${FileSystem.documentDirectory}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, txt);
  await shareFile(fileUri, {
    mimeType: 'text/plain',
    dialogTitle: 'Export Target Tabungan Tabungin (TXT)',
    UTI: 'public.plain-text',
  });
}

// ─── FULL BACKUP & RESTORE JSON (SCHEMA v2 / SQLite v16) ──────────────

/**
 * Bangun payload cadangan penuh dari seluruh 10 tabel domain di SQLite lokal.
 * Baris bertanda `pending_delete` tidak ikut dicadangkan.
 */
export async function buildFullBackupPayload(): Promise<FullBackupPayload> {
  const db = await getInitializedDatabase();
  const tables = {} as Record<BackupTableName, Record<string, unknown>[]>;

  for (const table of BACKUP_TABLES) {
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table}`);
    tables[table] = (rows ?? []).filter((row) => row.sync_status !== 'pending_delete');
  }

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: Date.now(),
    appVersion: getAppVersion(),
    tables,
  };
}

/**
 * Bangun file cadangan penuh JSON dari SQLite lokal lalu bagikan lewat Sharing API.
 */
export async function exportFullBackupToJSON(): Promise<FullBackupPayload | null> {
  try {
    const payload = await buildFullBackupPayload();
    const json = JSON.stringify(payload, null, 2);
    const fileName = `tabungin_full_backup_${new Date().toISOString().split('T')[0]}.json`;
    const fileUri = `${FileSystem.documentDirectory}${fileName}`;

    await FileSystem.writeAsStringAsync(fileUri, json);
    await shareFile(fileUri, {
      mimeType: 'application/json',
      dialogTitle: 'Cadangkan Penuh Data Tabungin (JSON)',
      UTI: 'public.json',
    });

    return payload;
  } catch (error) {
    console.error('Failed to export full JSON backup:', error);
    Alert.alert('Error', 'Gagal membuat cadangan penuh JSON');
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validasi payload cadangan JSON (string mentah atau objek hasil parse).
 */
export function validateBackupPayload(raw: string | unknown): BackupValidationResult {
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { valid: false, error: 'Konten cadangan JSON masih kosong.' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        valid: false,
        error: 'Format JSON tidak valid. Pastikan seluruh teks cadangan tersalin utuh.',
      };
    }
  }

  if (!isPlainObject(parsed)) {
    return { valid: false, error: 'Struktur cadangan tidak valid (harus berupa objek JSON).' };
  }

  if (parsed.format !== BACKUP_FORMAT) {
    return {
      valid: false,
      error: 'Berkas bukan format cadangan Tabungin yang valid.',
    };
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    parsed.schemaVersion < 1
  ) {
    return { valid: false, error: 'Versi skema cadangan tidak valid.' };
  }

  if (parsed.schemaVersion > BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Versi skema cadangan (v${parsed.schemaVersion}) tidak didukung (maks v${BACKUP_SCHEMA_VERSION}). Perbarui aplikasi terlebih dahulu.`,
    };
  }

  if (!isPlainObject(parsed.tables)) {
    return { valid: false, error: 'Bagian "tables" pada cadangan tidak ditemukan atau tidak valid.' };
  }

  const normalizedTables = {} as Record<BackupTableName, Record<string, unknown>[]>;
  const counts = {} as Record<BackupTableName, number>;
  let totalRows = 0;

  for (const table of BACKUP_TABLES) {
    const rawTableRows = parsed.tables[table];
    if (rawTableRows === undefined) {
      normalizedTables[table] = [];
      counts[table] = 0;
      continue;
    }

    if (!Array.isArray(rawTableRows)) {
      return {
        valid: false,
        error: `Data tabel "${table}" harus berupa array.`,
      };
    }

    for (const item of rawTableRows) {
      if (!isPlainObject(item)) {
        return {
          valid: false,
          error: `Baris pada tabel "${table}" tidak valid.`,
        };
      }
    }

    normalizedTables[table] = rawTableRows as Record<string, unknown>[];
    counts[table] = rawTableRows.length;
    totalRows += rawTableRows.length;
  }

  const exportedAt =
    typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt)
      ? parsed.exportedAt
      : Date.now();
  const appVersion =
    typeof parsed.appVersion === 'string' && parsed.appVersion.trim()
      ? parsed.appVersion.trim()
      : 'unknown';

  return {
    valid: true,
    payload: {
      format: BACKUP_FORMAT,
      schemaVersion: parsed.schemaVersion,
      exportedAt,
      appVersion,
      tables: normalizedTables,
    },
    counts,
    totalRows,
  };
}

function normalizeSqlValue(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

async function resolveAllowedColumns(
  db: Awaited<ReturnType<typeof getInitializedDatabase>>,
  table: BackupTableName,
): Promise<ReadonlySet<string>> {
  const whitelist = TABLE_COLUMN_WHITELIST[table];
  try {
    const pragmaRows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (Array.isArray(pragmaRows) && pragmaRows.length > 0) {
      const liveColumns = new Set(pragmaRows.map((col) => col.name));
      return new Set([...whitelist].filter((col) => liveColumns.has(col)));
    }
  } catch {
    // Fallback ke whitelist statis saat PRAGMA tidak tersedia (mis. FakeSqlite).
  }
  return whitelist;
}

/**
 * Pulihkan payload cadangan penuh secara atomik di dalam `runInTransaction`.
 * - Mode `'replace'` mengosongkan 10 tabel dalam urutan FK-safe sebelum memasukkan data.
 * - Mode `'merge'` melakukan `INSERT OR REPLACE` per baris berdasarkan Primary Key.
 * - Setiap nama kolom difilter ketat terhadap whitelist tabel untuk mencegah SQL injection.
 */
export async function restoreFullBackupPayload(
  payload: FullBackupPayload,
  mode: RestoreMode,
): Promise<{ restoredRows: number }> {
  const validation = validateBackupPayload(payload);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const db = await getInitializedDatabase();
  let restoredRows = 0;

  await runInTransaction(db, async () => {
    if (mode === 'replace') {
      for (const table of RESTORE_DELETE_ORDER) {
        await db.runAsync(`DELETE FROM ${table}`);
      }
    }

    for (const table of RESTORE_INSERT_ORDER) {
      const rows = validation.payload.tables[table];
      if (!rows || rows.length === 0) continue;

      const allowedColumns = await resolveAllowedColumns(db, table);

      for (const row of rows) {
        const columns = Object.keys(row).filter((col) => allowedColumns.has(col));
        if (columns.length === 0) continue;

        const placeholders = columns.map(() => '?').join(', ');
        const values = columns.map((col) => normalizeSqlValue(row[col]));

        await db.runAsync(
          `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
          values,
        );
        restoredRows += 1;
      }
    }
  });

  return { restoredRows };
}
