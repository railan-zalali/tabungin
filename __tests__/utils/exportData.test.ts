// Test utilitas export data (CSV/PDF/TXT/JSON) + Full Backup & Restore SQLite
import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { FakeSqlite, type Row } from '../../testUtils/fakeSqlite';
import { getInitializedDatabase } from '../../src/database/schema';
import {
    BACKUP_FORMAT,
    BACKUP_SCHEMA_VERSION,
    BACKUP_TABLES,
    buildFullBackupPayload,
    buildReportHtml,
    buildTransactionsPdfHtml,
    escapeCsvCell,
    escapeHtml,
    exportFullBackupToJSON,
    exportGoalsOnly,
    exportReportPDF,
    exportToCSV,
    exportToJSON,
    exportToTXT,
    exportTransactionsOnly,
    restoreFullBackupPayload,
    validateBackupPayload,
    type BackupTableName,
    type FullBackupPayload,
} from '../../src/utils/exportData';
import type { Transaction } from '../../src/types/transaction';
import type { SavingGoal } from '../../src/types/saving';

jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///documents/',
    writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
    moveAsync: jest.fn().mockResolvedValue(undefined),
    EncodingType: { UTF8: 'utf8', ASCII: 'ascii' },
}));

jest.mock('../../src/database/schema', () => ({
    getInitializedDatabase: jest.fn(),
}));

const writeAsStringAsync = FileSystem.writeAsStringAsync as jest.Mock;
const shareAsync = Sharing.shareAsync as jest.Mock;
const isAvailableAsync = Sharing.isAvailableAsync as jest.Mock;
const printToFileAsync = Print.printToFileAsync as jest.Mock;
const mockGetDb = getInitializedDatabase as jest.Mock;

/**
 * Ekstensi in-memory dari FakeSqlite yang mendukung seluruh 10 tabel backup,
 * transaksi BEGIN/COMMIT/ROLLBACK, DELETE FROM <table>, dan INSERT OR REPLACE.
 */
class BackupFakeSqlite extends FakeSqlite {
    store: Record<BackupTableName, Row[]> = {
        wallets: [],
        transaction_categories: [],
        transactions: [],
        budgets: [],
        saving_goals: [],
        saving_logs: [],
        debts: [],
        debt_payments: [],
        recurring_transactions: [],
        receipts: [],
    };
    executedSql: string[] = [];
    private snapshot: Record<BackupTableName, Row[]> | null = null;

    reset() {
        for (const table of BACKUP_TABLES) {
            this.store[table] = [];
        }
        this.wallets = this.store.wallets;
        this.transactions = this.store.transactions;
        this.executedSql = [];
        this.snapshot = null;
    }

    async execAsync(sql: string): Promise<void> {
        const normalized = sql.trim().toUpperCase();
        this.executedSql.push(normalized);
        if (normalized === 'BEGIN') {
            const copy = {} as Record<BackupTableName, Row[]>;
            for (const table of BACKUP_TABLES) {
                copy[table] = this.store[table].map((row) => ({ ...row }));
            }
            this.snapshot = copy;
        } else if (normalized === 'COMMIT') {
            this.snapshot = null;
        } else if (normalized === 'ROLLBACK' && this.snapshot) {
            this.store = this.snapshot;
            this.wallets = this.store.wallets;
            this.transactions = this.store.transactions;
            this.snapshot = null;
        }
    }

    override async getAllAsync<T>(sql: string, params: Array<string | number | null> = []): Promise<T[]> {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        this.executedSql.push(normalized);

        const selectAll = normalized.match(/^SELECT \* FROM (\w+)$/);
        if (selectAll && selectAll[1] in this.store) {
            const table = selectAll[1] as BackupTableName;
            return this.store[table].map((row) => ({ ...row })) as T[];
        }

        return super.getAllAsync<T>(sql, params);
    }

    override async runAsync(
        sql: string,
        params: Array<string | number | null> = [],
    ): Promise<{ changes: number }> {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        this.executedSql.push(normalized);

        const deleteAll = normalized.match(/^DELETE FROM (\w+)$/);
        if (deleteAll && deleteAll[1] in this.store) {
            const table = deleteAll[1] as BackupTableName;
            const changes = this.store[table].length;
            this.store[table] = [];
            if (table === 'wallets') this.wallets = this.store.wallets;
            if (table === 'transactions') this.transactions = this.store.transactions;
            return { changes };
        }

        const upsert = normalized.match(/^INSERT OR REPLACE INTO (\w+) \((.+?)\) VALUES \((.+?)\)$/);
        if (upsert && upsert[1] in this.store) {
            const table = upsert[1] as BackupTableName;
            const columns = upsert[2].split(',').map((c) => c.trim());
            const row: Row = {};
            columns.forEach((col, index) => {
                row[col] = params[index];
            });

            const existingIdx =
                row.id !== undefined
                    ? this.store[table].findIndex((item) => item.id === row.id)
                    : -1;
            if (existingIdx >= 0) {
                this.store[table][existingIdx] = row;
            } else {
                this.store[table].push(row);
            }
            return { changes: 1 };
        }

        return super.runAsync(sql, params);
    }
}

const tx = (over: Partial<Transaction> = {}): Transaction =>
    ({
        id: 'tx-1',
        type: 'expense',
        category: 'Makan & Minum',
        amount: 25000,
        note: 'Nasi goreng',
        date: Date.UTC(2026, 0, 15),
        created_at: Date.UTC(2026, 0, 15),
        ...over,
    }) as unknown as Transaction;

const goal = (over: Partial<SavingGoal> = {}): SavingGoal =>
    ({
        id: 'g-1',
        name: 'Liburan Bali',
        target_amount: 5000000,
        current_amount: 1250000,
        emoji: '🌴',
        photo_uri: null,
        saving_per_period: 500000,
        period_type: 'monthly',
        color: '#0EAD69',
        start_date: Date.UTC(2026, 0, 1),
        estimated_date: Date.UTC(2026, 11, 1),
        is_completed: false,
        reminder_enabled: 1,
        reminder_time: '08:00',
        created_at: Date.UTC(2026, 0, 1),
        ...over,
    }) as unknown as SavingGoal;

const data = {
    version: 1,
    exportedAt: Date.UTC(2026, 5, 2),
    transactions: [tx()],
    goals: [goal()],
};

const lastWritten = () => writeAsStringAsync.mock.calls[writeAsStringAsync.mock.calls.length - 1];

beforeEach(() => {
    jest.clearAllMocks();
    isAvailableAsync.mockResolvedValue(true);
});

describe('escapeHtml', () => {
    it('escapes XSS script tags and all HTML special characters', () => {
        expect(escapeHtml('<script>alert(1)</script>')).toBe(
            '&lt;script&gt;alert(1)&lt;/script&gt;',
        );
        expect(escapeHtml(`A & B "quoted" 'single'`)).toBe(
            'A &amp; B &quot;quoted&quot; &#39;single&#39;',
        );
    });

    it('escapes user-supplied fields in report and transactions PDF HTML', () => {
        const xss = '<script>alert(1)</script>';

        const reportHtml = buildReportHtml({
            expenseCategories: [{ category: xss, total: 50000, percentage: 100, count: 1 }],
            incomeCategories: [],
            totalIncome: 0,
            totalExpense: 50000,
            periodLabel: `<b>Bulan Ini</b>`,
            userName: `Rafi & "${xss}"`,
        });

        expect(reportHtml).not.toContain('<script>');
        expect(reportHtml).not.toContain('<b>Bulan Ini</b>');
        expect(reportHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(reportHtml).toContain('&lt;b&gt;Bulan Ini&lt;/b&gt;');

        const txHtml = buildTransactionsPdfHtml({
            transactions: [tx({ note: xss, category: xss, wallet_id: 'w-1' })],
            goals: [goal({ name: xss })],
            periodLabel: xss,
            userName: xss,
            walletNames: { 'w-1': `<img src=x onerror=alert(1)>` },
        });

        expect(txHtml).not.toContain('<script>');
        expect(txHtml).not.toContain('<img src=x');
        expect(txHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    });

    it('exportReportPDF renders escaped HTML with expo-print and shares PDF', async () => {
        await exportReportPDF({
            expenseCategories: [{ category: '<script>x</script>', total: 10000, percentage: 100, count: 1 }],
            incomeCategories: [],
            totalIncome: 0,
            totalExpense: 10000,
            periodLabel: 'Bulan Ini',
        });

        expect(printToFileAsync).toHaveBeenCalledWith({
            html: expect.stringContaining('&lt;script&gt;x&lt;/script&gt;'),
        });
        expect(shareAsync).toHaveBeenCalledWith(
            'mocked-uri',
            expect.objectContaining({ mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }),
        );
    });
});

describe('escapeCsvCell', () => {
    it('neutralizes spreadsheet formula prefixes (=, +, -, @, tab, CR)', () => {
        expect(escapeCsvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
        expect(escapeCsvCell('+cmd')).toBe(`"'+cmd"`);
        expect(escapeCsvCell('-1+2')).toBe(`"'-1+2"`);
        expect(escapeCsvCell('@SUM(1+1)')).toBe(`"'@SUM(1+1)"`);
        expect(escapeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
        expect(escapeCsvCell('\r=1+1')).toBe(`"'\r=1+1"`);
        expect(escapeCsvCell('  =SUM(A1)')).toBe(`"'  =SUM(A1)"`);
    });

    it('double-escapes embedded quotes and wraps in quotes', () => {
        expect(escapeCsvCell('"quoted"')).toBe(`"""quoted"""`);
        expect(escapeCsvCell('Kopi "Susu"')).toBe(`"Kopi ""Susu"""`);
        expect(escapeCsvCell(null)).toBe('""');
        expect(escapeCsvCell(undefined)).toBe('""');
    });
});

describe('exportToJSON', () => {
    it('writes pretty-printed JSON and shares it', async () => {
        await exportToJSON(data);

        const [uri, contents] = lastWritten();
        expect(uri).toMatch(/tabungin_backup_\d{4}-\d{2}-\d{2}\.json$/);
        expect(JSON.parse(contents)).toEqual(data);
        expect(shareAsync).toHaveBeenCalledWith(uri, {
            mimeType: 'application/json',
            dialogTitle: 'Export Data Tabungin',
            UTI: 'public.json',
        });
    });

    it('guards Sharing.shareAsync when sharing is unavailable', async () => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        isAvailableAsync.mockResolvedValueOnce(false);

        await exportToJSON(data);

        expect(shareAsync).not.toHaveBeenCalled();
        expect(alertSpy).toHaveBeenCalledWith(
            'Info',
            'Fitur berbagi berkas tidak tersedia di perangkat ini.',
        );
        alertSpy.mockRestore();
    });

    it('reports failure when writing throws', async () => {
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockRejectedValueOnce(new Error('disk full'));

        await exportToJSON(data);

        expect(errSpy).toHaveBeenCalledWith('Failed to export JSON:', expect.any(Error));
        expect(alertSpy).toHaveBeenCalledWith('Error', 'Gagal mengekspor data ke format JSON');
        errSpy.mockRestore();
        alertSpy.mockRestore();
    });
});

describe('exportToCSV', () => {
    it('writes transaction and goal sections with valid iOS CSV UTI', async () => {
        await exportToCSV(data);

        const [uri, contents] = lastWritten();
        expect(uri).toMatch(/tabungin_export_\d{4}-\d{2}-\d{2}\.csv$/);
        expect(contents).toContain('TRANSAKSI');
        expect(contents).toContain('TARGET TABUNGAN');
        expect(contents).toContain('"tx-1","expense","Makan & Minum","25000","Nasi goreng"');
        expect(contents).toContain('"g-1","Liburan Bali","5000000","1250000"');
        expect(shareAsync).toHaveBeenCalledWith(
            uri,
            expect.objectContaining({
                mimeType: 'text/csv',
                UTI: 'public.comma-separated-values-text',
            }),
        );
    });

    it('neutralizes formula injection and quotes inside exported CSV rows', async () => {
        await exportToCSV({
            ...data,
            transactions: [tx({ note: '=SUM(A1)', category: '+cmd "bad"' })],
        });

        const [, contents] = lastWritten() as [string, string];
        expect(contents).toContain(`"'+cmd ""bad"""`);
        expect(contents).toContain(`"'=SUM(A1)"`);
    });

    it('renders empty note for transactions without a note', async () => {
        await exportToCSV({ ...data, transactions: [tx({ note: null as never })] });

        expect(lastWritten()[1]).toContain('"25000","","2026-01-15"');
    });

    it('reports failure when writing throws', async () => {
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockRejectedValueOnce(new Error('nope'));

        await exportToCSV(data);

        expect(errSpy).toHaveBeenCalledWith('Failed to export CSV:', expect.any(Error));
        expect(alertSpy).toHaveBeenCalledWith('Error', 'Gagal mengekspor data ke format CSV');
        errSpy.mockRestore();
        alertSpy.mockRestore();
    });
});

describe('exportToTXT', () => {
    it('summarises income, expense, net balance and goals', async () => {
        await exportToTXT({
            ...data,
            transactions: [tx({ type: 'income', amount: 100000 }), tx({ type: 'expense', amount: 40000 })],
            goals: [goal({ is_completed: true, current_amount: 5000000 })],
        });

        const [, contents] = lastWritten() as [string, string];
        expect(contents).toContain('RINGKASAN TRANSAKSI');
        expect(contents).toContain('Total Transaksi: 2');
        expect(contents).toContain('Saldo Bersih:');
        expect(contents).toContain('Total Target: 1');
        expect(contents).toContain('Target Selesai: 1');
        expect(contents).toContain('DETAIL TRANSAKSI');
        expect(contents).toContain('DETAIL TARGET TABUNGAN');
        expect(contents).toContain('  Status: Selesai');
    });

    it('omits the goals detail block when there are no goals', async () => {
        await exportToTXT({ ...data, goals: [] });

        expect(lastWritten()[1]).not.toContain('DETAIL TARGET TABUNGAN');
    });

    it('omits notes that are empty', async () => {
        await exportToTXT({ ...data, transactions: [tx({ note: null as never })] });

        expect(lastWritten()[1]).not.toContain('Catatan:');
    });
});

describe('exportTransactionsOnly', () => {
    it('alerts and writes nothing when the list is empty', async () => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockClear();

        await exportTransactionsOnly([]);

        expect(alertSpy).toHaveBeenCalledWith('Info', 'Tidak ada transaksi untuk diekspor');
        expect(writeAsStringAsync).not.toHaveBeenCalled();
        alertSpy.mockRestore();
    });

    it('exports JSON format', async () => {
        writeAsStringAsync.mockClear();
        await exportTransactionsOnly([tx()], 'json');
        expect(lastWritten()[1]).toContain('"tx-1"');
    });

    it('exports CSV format with fixed UTI', async () => {
        await exportTransactionsOnly([tx()], 'csv');
        const [uri, contents] = lastWritten() as [string, string];
        expect(contents).toContain('ID,Jenis,Kategori,Jumlah,Catatan,Tanggal,Dibuat Pada');
        expect(contents).toContain('"tx-1","expense"');
        expect(shareAsync).toHaveBeenCalledWith(
            uri,
            expect.objectContaining({ UTI: 'public.comma-separated-values-text' }),
        );
    });

    it('exports TXT format with income/expense summary', async () => {
        await exportTransactionsOnly([tx({ type: 'income', amount: 90000 })], 'txt');
        const [, contents] = lastWritten() as [string, string];
        expect(contents).toContain('Laporan Transaksi Tabungin');
        expect(contents).toContain('Total Pemasukan:');
    });

    it('reports failure when exporting throws', async () => {
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockRejectedValueOnce(new Error('boom'));

        await exportTransactionsOnly([tx()], 'csv');

        expect(errSpy).toHaveBeenCalledWith('Failed to export transactions:', expect.any(Error));
        expect(alertSpy).toHaveBeenCalledWith('Error', 'Gagal mengekspor transaksi');
        errSpy.mockRestore();
        alertSpy.mockRestore();
    });
});

describe('exportGoalsOnly', () => {
    it('alerts and writes nothing when the list is empty', async () => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockClear();

        await exportGoalsOnly([]);

        expect(alertSpy).toHaveBeenCalledWith('Info', 'Tidak ada target tabungan untuk diekspor');
        expect(writeAsStringAsync).not.toHaveBeenCalled();
        alertSpy.mockRestore();
    });

    it('exports JSON format', async () => {
        await exportGoalsOnly([goal()], 'json');
        expect(lastWritten()[1]).toContain('"g-1"');
    });

    it('exports CSV format with computed progress and status', async () => {
        await exportGoalsOnly([goal()], 'csv');
        const [, contents] = lastWritten() as [string, string];
        expect(contents).toContain('Progress');
        expect(contents).toContain('"25%","monthly"');
        expect(contents).toContain('"Berjalan"');
    });

    it('exports TXT format with totals', async () => {
        await exportGoalsOnly([goal({ target_amount: 0 })], 'txt');
        const [, contents] = lastWritten() as [string, string];
        expect(contents).toContain('Laporan Target Tabungan Tabungin');
        expect(contents).toContain('  Progress: 0%');
    });

    it('reports failure when exporting throws', async () => {
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        writeAsStringAsync.mockRejectedValueOnce(new Error('boom'));

        await exportGoalsOnly([goal()], 'txt');

        expect(errSpy).toHaveBeenCalledWith('Failed to export goals:', expect.any(Error));
        expect(alertSpy).toHaveBeenCalledWith('Error', 'Gagal mengekspor target tabungan');
        errSpy.mockRestore();
        alertSpy.mockRestore();
    });
});

describe('validateBackupPayload', () => {
    const validSample: FullBackupPayload = {
        format: BACKUP_FORMAT,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: 1700000000000,
        appVersion: '1.0.0',
        tables: {
            wallets: [{ id: 'w-1', name: 'Dompet Utama', balance: 500000 }],
            transaction_categories: [],
            transactions: [{ id: 'tx-1', type: 'expense', amount: 25000, category: 'food', date: 1, created_at: 1 }],
            budgets: [],
            saving_goals: [],
            saving_logs: [],
            debts: [],
            debt_payments: [],
            recurring_transactions: [],
            receipts: [],
        },
    };

    it('accepts valid backup payload from JSON string or object and counts rows', () => {
        const fromString = validateBackupPayload(JSON.stringify(validSample));
        expect(fromString.valid).toBe(true);
        if (fromString.valid) {
            expect(fromString.totalRows).toBe(2);
            expect(fromString.counts.wallets).toBe(1);
            expect(fromString.counts.transactions).toBe(1);
            expect(fromString.counts.debts).toBe(0);
        }

        const fromObject = validateBackupPayload(validSample);
        expect(fromObject.valid).toBe(true);
    });

    it('rejects empty, malformed JSON, wrong format, or non-array table', () => {
        expect(validateBackupPayload('   ')).toEqual({
            valid: false,
            error: expect.stringContaining('kosong'),
        });
        expect(validateBackupPayload('{invalid-json')).toEqual({
            valid: false,
            error: expect.stringContaining('JSON tidak valid'),
        });
        expect(validateBackupPayload({ ...validSample, format: 'other-app' })).toEqual({
            valid: false,
            error: expect.stringContaining('bukan format cadangan Tabungin'),
        });
        expect(
            validateBackupPayload({
                ...validSample,
                tables: { ...validSample.tables, transactions: 'not-an-array' },
            }),
        ).toEqual({
            valid: false,
            error: expect.stringContaining('transactions'),
        });
    });

    it('rejects unsupported future schema versions', () => {
        const future = validateBackupPayload({
            ...validSample,
            schemaVersion: BACKUP_SCHEMA_VERSION + 1,
        });
        expect(future.valid).toBe(false);
        if (!future.valid) {
            expect(future.error).toContain(`v${BACKUP_SCHEMA_VERSION + 1}`);
        }
    });
});

describe('buildFullBackupPayload & restoreFullBackupPayload roundtrip', () => {
    const db = new BackupFakeSqlite();

    beforeEach(() => {
        db.reset();
        mockGetDb.mockResolvedValue(db);
    });

    it('builds full backup across all 10 tables and excludes pending_delete rows', async () => {
        db.store.wallets.push(
            { id: 'w-1', name: 'BCA', type: 'bank', color: '#0EAD69', balance: 1000000, is_default: 1, created_at: 1, sync_status: 'synced' },
            { id: 'w-del', name: 'Deleted', type: 'cash', color: '#000', balance: 0, is_default: 0, created_at: 1, sync_status: 'pending_delete' },
        );
        db.store.transactions.push({
            id: 'tx-1',
            type: 'expense',
            amount: 45000,
            category: 'cat_food',
            note: 'Makan siang',
            date: 100,
            created_at: 100,
            wallet_id: 'w-1',
            sync_status: 'synced',
        });
        db.store.receipts.push({
            id: 'rc-1',
            transaction_id: 'tx-1',
            raw_text: 'TOTAL 45000',
            ocr_confidence: 92,
            processing_status: 'done',
            created_at: 100,
            updated_at: 100,
            sync_status: 'synced',
        });
        db.store.saving_goals.push({
            id: 'sg-1',
            name: 'Dana Darurat',
            target_amount: 10000000,
            current_amount: 2000000,
            emoji: '🛡️',
            saving_per_period: 500000,
            period_type: 'monthly',
            color: '#0EAD69',
            start_date: 100,
            estimated_date: 200,
            is_completed: 0,
            reminder_enabled: 0,
            created_at: 100,
            sync_status: 'synced',
        });
        db.store.saving_logs.push({
            id: 'sl-1',
            goal_id: 'sg-1',
            amount: 500000,
            note: 'Setoran awal',
            date: 100,
            created_at: 100,
            sync_status: 'synced',
        });
        db.store.debts.push({
            id: 'd-1',
            user_id: 'u-1',
            type: 'debt',
            counterparty: 'Budi',
            amount: 300000,
            remaining_amount: 100000,
            status: 'active',
            created_at: 100,
            sync_status: 'synced',
        });
        db.store.debt_payments.push({
            id: 'dp-1',
            debt_id: 'd-1',
            amount: 200000,
            date: 100,
            created_at: 100,
            sync_status: 'synced',
        });

        const payload = await buildFullBackupPayload();

        expect(payload.format).toBe(BACKUP_FORMAT);
        expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
        expect(Object.keys(payload.tables).sort()).toEqual([...BACKUP_TABLES].sort());
        expect(payload.tables.wallets).toHaveLength(1);
        expect(payload.tables.wallets[0].id).toBe('w-1');
        expect(payload.tables.transactions).toHaveLength(1);
        expect(payload.tables.receipts).toHaveLength(1);
        expect(payload.tables.saving_goals).toHaveLength(1);
        expect(payload.tables.saving_logs).toHaveLength(1);
        expect(payload.tables.debts).toHaveLength(1);
        expect(payload.tables.debt_payments).toHaveLength(1);
    });

    it('restores in merge mode without deleting existing unrelated local rows', async () => {
        db.store.wallets.push(
            { id: 'w-existing', name: 'Dompet Lokal', balance: 250000, type: 'cash', color: '#111', is_default: 1, created_at: 1 },
            { id: 'w-shared', name: 'Nama Lama', balance: 100000, type: 'bank', color: '#222', is_default: 0, created_at: 2 },
        );

        const backup: FullBackupPayload = {
            format: BACKUP_FORMAT,
            schemaVersion: BACKUP_SCHEMA_VERSION,
            exportedAt: Date.now(),
            appVersion: '1.0.0',
            tables: {
                wallets: [
                    { id: 'w-shared', name: 'Nama Baru', balance: 500000, type: 'bank', color: '#222', is_default: 0, created_at: 2 },
                    { id: 'w-imported', name: 'GoPay', balance: 75000, type: 'e-wallet', color: '#333', is_default: 0, created_at: 3 },
                ],
                transaction_categories: [],
                transactions: [
                    { id: 'tx-imp', type: 'income', amount: 75000, category: 'cat_salary', date: 10, created_at: 10, wallet_id: 'w-imported' },
                ],
                budgets: [],
                saving_goals: [],
                saving_logs: [],
                debts: [],
                debt_payments: [],
                recurring_transactions: [],
                receipts: [],
            },
        };

        const result = await restoreFullBackupPayload(backup, 'merge');

        expect(result.restoredRows).toBe(3);
        expect(db.store.wallets).toHaveLength(3);
        expect(db.store.wallets.find((w) => w.id === 'w-existing')?.name).toBe('Dompet Lokal');
        expect(db.store.wallets.find((w) => w.id === 'w-shared')?.balance).toBe(500000);
        expect(db.store.wallets.find((w) => w.id === 'w-imported')?.name).toBe('GoPay');
        expect(db.store.transactions).toHaveLength(1);
        expect(db.executedSql).toContain('BEGIN');
        expect(db.executedSql).toContain('COMMIT');
        expect(db.executedSql.some((s) => s.startsWith('DELETE FROM'))).toBe(false);
    });

    it('restores in replace mode by clearing tables in FK-safe order and strips unknown/SQLi columns', async () => {
        db.store.wallets.push({ id: 'w-old', name: 'Old Wallet', balance: 999 });
        db.store.transactions.push({ id: 'tx-old', type: 'expense', amount: 123 });
        db.store.receipts.push({ id: 'rc-old', transaction_id: 'tx-old', raw_text: 'old' });

        const backup: FullBackupPayload = {
            format: BACKUP_FORMAT,
            schemaVersion: BACKUP_SCHEMA_VERSION,
            exportedAt: Date.now(),
            appVersion: '1.0.0',
            tables: {
                wallets: [
                    {
                        id: 'w-new',
                        name: 'Dompet Baru',
                        balance: 400000,
                        'id); DROP TABLE wallets; --': 'malicious',
                    },
                ],
                transaction_categories: [],
                transactions: [
                    { id: 'tx-new', type: 'expense', amount: 50000, category: 'cat_food', date: 20, created_at: 20, wallet_id: 'w-new' },
                ],
                budgets: [],
                saving_goals: [{ id: 'g-new', name: 'Laptop', target_amount: 1000000, current_amount: 100000, emoji: '💻', saving_per_period: 100000, period_type: 'monthly', color: '#0EAD69', start_date: 1, estimated_date: 2, is_completed: false, reminder_enabled: true, created_at: 1 }],
                saving_logs: [{ id: 'sl-new', goal_id: 'g-new', amount: 100000, date: 1, created_at: 1 }],
                debts: [{ id: 'd-new', user_id: 'u-1', type: 'debt', counterparty: 'Ani', amount: 50000, remaining_amount: 50000, status: 'active', created_at: 1 }],
                debt_payments: [{ id: 'dp-new', debt_id: 'd-new', amount: 10000, date: 1, created_at: 1 }],
                recurring_transactions: [],
                receipts: [{ id: 'rc-new', transaction_id: 'tx-new', raw_text: 'TOTAL 50000', ocr_confidence: 88, processing_status: 'done', created_at: 20, updated_at: 20 }],
            },
        };

        const result = await restoreFullBackupPayload(backup, 'replace');

        expect(result.restoredRows).toBe(7);
        expect(db.store.wallets).toEqual([{ id: 'w-new', name: 'Dompet Baru', balance: 400000 }]);
        expect(db.store.transactions.map((r) => r.id)).toEqual(['tx-new']);
        expect(db.store.receipts.map((r) => r.id)).toEqual(['rc-new']);
        // Boolean fields normalized to SQLite 0/1
        expect(db.store.saving_goals[0].is_completed).toBe(0);
        expect(db.store.saving_goals[0].reminder_enabled).toBe(1);

        // Verify FK-safe delete order (child before parent) & insert order (parent before child)
        const deleteStatements = db.executedSql.filter((s) => s.startsWith('DELETE FROM '));
        expect(deleteStatements.indexOf('DELETE FROM receipts')).toBeLessThan(
            deleteStatements.indexOf('DELETE FROM transactions'),
        );
        expect(deleteStatements.indexOf('DELETE FROM saving_logs')).toBeLessThan(
            deleteStatements.indexOf('DELETE FROM saving_goals'),
        );
        expect(deleteStatements.indexOf('DELETE FROM debt_payments')).toBeLessThan(
            deleteStatements.indexOf('DELETE FROM debts'),
        );

        const insertStatements = db.executedSql.filter((s) => s.startsWith('INSERT OR REPLACE INTO '));
        expect(insertStatements.some((s) => s.includes('DROP TABLE'))).toBe(false);
        expect(insertStatements.findIndex((s) => s.includes('INTO transactions'))).toBeLessThan(
            insertStatements.findIndex((s) => s.includes('INTO receipts')),
        );
        expect(insertStatements.findIndex((s) => s.includes('INTO saving_goals'))).toBeLessThan(
            insertStatements.findIndex((s) => s.includes('INTO saving_logs')),
        );
    });

    it('exportFullBackupToJSON writes full backup file and shares it', async () => {
        db.store.wallets.push({ id: 'w-1', name: 'Tunai', balance: 150000 });

        const payload = await exportFullBackupToJSON();

        expect(payload?.format).toBe(BACKUP_FORMAT);
        const [uri, contents] = lastWritten() as [string, string];
        expect(uri).toMatch(/tabungin_full_backup_\d{4}-\d{2}-\d{2}\.json$/);
        const parsed = JSON.parse(contents);
        expect(parsed.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
        expect(parsed.tables.wallets).toHaveLength(1);
        expect(shareAsync).toHaveBeenCalledWith(uri, {
            mimeType: 'application/json',
            dialogTitle: 'Cadangkan Penuh Data Tabungin (JSON)',
            UTI: 'public.json',
        });
    });
});
