// Unit & integration test untuk budgetQueries (Fase 2B — Shared Budget F2).
// Menguji isolasi spent budget personal vs dompet bersama, pengecualian transfer,
// reaktivasi soft-delete tanpa konflik UNIQUE, dan resolusi peran viewer.
import { getInitializedDatabase } from '../../src/database/schema';
import {
    deleteBudget,
    fetchBudgetSummary,
    fetchBudgetsWithSpent,
    fetchViewerWalletIds,
    upsertBudget,
} from '../../src/database/budgetQueries';

jest.mock('../../src/database/schema', () => ({
    getInitializedDatabase: jest.fn(),
}));

jest.mock('uuid', () => {
    let counter = 0;
    return { v4: jest.fn(() => `budget-${(counter += 1)}`) };
});

type Value = string | number | null;
type Row = Record<string, any>;

function normalize(sql: string): string {
    return sql.replace(/\s+/g, ' ').trim();
}

/**
 * In-memory SQLite double khusus untuk tabel budgets, transactions, dan wallet_members.
 * Menegakkan UNIQUE(category, month, year, COALESCE(wallet_id, '')) pada INSERT
 * untuk memastikan reaktivasi baris pending_delete berjalan lewat UPDATE tanpa konflik UNIQUE.
 */
class BudgetFakeSqlite {
    budgets: Row[] = [];
    transactions: Row[] = [];
    wallet_members: Row[] = [];

    async withTransactionAsync<T>(work: () => Promise<T>): Promise<T> {
        return work();
    }

    async runAsync(sql: string, params: Value[] = []): Promise<{ changes: number }> {
        const query = normalize(sql);

        if (query.startsWith('INSERT INTO budgets ')) {
            const colsMatch = query.match(/^INSERT INTO budgets \((.+?)\) VALUES \((.+?)\)$/);
            if (!colsMatch) throw new Error(`BudgetFakeSqlite: INSERT tak dikenal -> "${query}"`);
            const cols = colsMatch[1].split(',').map((c) => c.trim());
            const row: Row = {};
            cols.forEach((col, i) => {
                row[col] = params[i];
            });

            const scopeKey = `${row.category}::${row.month}::${row.year}::${row.wallet_id ?? ''}`;
            const duplicate = this.budgets.some(
                (b) => `${b.category}::${b.month}::${b.year}::${b.wallet_id ?? ''}` === scopeKey,
            );
            if (duplicate) {
                throw new Error('UNIQUE constraint failed: budgets.category, budgets.month, budgets.year, budgets.wallet_id');
            }

            this.budgets.push(row);
            return { changes: 1 };
        }

        if (
            query ===
            'UPDATE budgets SET amount = ?, wallet_id = ?, sync_status = ?, updated_at = ? WHERE id = ?'
        ) {
            const [amount, walletId, syncStatus, updatedAt, id] = params;
            const row = this.budgets.find((b) => b.id === id);
            if (!row) return { changes: 0 };
            row.amount = amount;
            row.wallet_id = walletId;
            row.sync_status = syncStatus;
            row.updated_at = updatedAt;
            return { changes: 1 };
        }

        if (query === "UPDATE budgets SET sync_status = 'pending_delete', updated_at = ? WHERE id = ?") {
            const [updatedAt, id] = params;
            const row = this.budgets.find((b) => b.id === id);
            if (!row) return { changes: 0 };
            row.sync_status = 'pending_delete';
            row.updated_at = updatedAt;
            return { changes: 1 };
        }

        if (query === 'DELETE FROM budgets WHERE id = ?') {
            const before = this.budgets.length;
            this.budgets = this.budgets.filter((b) => b.id !== params[0]);
            return { changes: before - this.budgets.length };
        }

        throw new Error(`BudgetFakeSqlite: runAsync tak dikenal -> "${query}"`);
    }

    async getFirstAsync<T>(sql: string, params: Value[] = []): Promise<T | null> {
        const rows = await this.getAllAsync<T>(sql, params);
        return rows[0] ?? null;
    }

    async getAllAsync<T>(sql: string, params: Value[] = []): Promise<T[]> {
        const query = normalize(sql);

        // Lookup by scope untuk upsertBudget
        if (
            query.startsWith(
                "SELECT * FROM budgets WHERE category = ? AND month = ? AND year = ? AND COALESCE(wallet_id, '') = ?",
            )
        ) {
            const [category, month, year, walletScopeKey] = params;
            const matches = this.budgets
                .filter(
                    (b) =>
                        b.category === category
                        && b.month === month
                        && b.year === year
                        && (b.wallet_id ?? '') === walletScopeKey,
                )
                .sort((a, b) => {
                    const aDel = a.sync_status === 'pending_delete' ? 1 : 0;
                    const bDel = b.sync_status === 'pending_delete' ? 1 : 0;
                    if (aDel !== bDel) return aDel - bDel;
                    return Number(b.updated_at ?? 0) - Number(a.updated_at ?? 0);
                });
            return matches.map((row) => ({ ...row })) as T[];
        }

        // Lookup sync_status untuk deleteBudget
        if (query === 'SELECT sync_status FROM budgets WHERE id = ?') {
            const found = this.budgets.find((b) => b.id === params[0]);
            return (found ? [{ sync_status: found.sync_status }] : []) as T[];
        }

        // Fetch budgets untuk bulan/tahun + filter wallet opsional
        if (
            query.startsWith(
                "SELECT * FROM budgets WHERE month = ? AND year = ? AND sync_status != 'pending_delete'",
            )
        ) {
            const [month, year, walletId] = params;
            const hasWalletFilter = query.includes('AND wallet_id = ?');
            const matches = this.budgets
                .filter(
                    (b) =>
                        b.month === month
                        && b.year === year
                        && b.sync_status !== 'pending_delete'
                        && (!hasWalletFilter || b.wallet_id === walletId),
                )
                .sort((a, b) => Number(b.amount) - Number(a.amount));
            return matches.map((row) => ({ ...row })) as T[];
        }

        // Grouped spent query dari transactions
        if (
            query.startsWith(
                'SELECT category, wallet_id, COALESCE(SUM(amount), 0) as total FROM transactions',
            )
        ) {
            const [startDate, endDate, walletId] = params;
            const hasWalletFilter = query.includes('AND wallet_id = ?');
            const excludeTransfer = query.includes("type != 'transfer'");
            const onlyExpense = query.includes("type = 'expense'");

            const filtered = this.transactions.filter((tx) => {
                if (onlyExpense && tx.type !== 'expense') return false;
                if (excludeTransfer && tx.type === 'transfer') return false;
                if (tx.sync_status === 'pending_delete') return false;
                if (Number(tx.date) < Number(startDate) || Number(tx.date) > Number(endDate)) {
                    return false;
                }
                if (hasWalletFilter && tx.wallet_id !== walletId) return false;
                return true;
            });

            const buckets = new Map<string, { category: string; wallet_id: string | null; total: number }>();
            for (const tx of filtered) {
                const wId = tx.wallet_id ?? null;
                const key = `${tx.category}::${wId ?? ''}`;
                const existing = buckets.get(key);
                if (existing) {
                    existing.total += Number(tx.amount ?? 0);
                } else {
                    buckets.set(key, {
                        category: tx.category,
                        wallet_id: wId,
                        total: Number(tx.amount ?? 0),
                    });
                }
            }
            return Array.from(buckets.values()) as T[];
        }

        // Viewer wallet lookup
        if (
            query ===
            "SELECT wallet_id FROM wallet_members WHERE lower(user_email) = ? AND status = 'active' AND role = 'viewer' AND sync_status != 'pending_delete'"
        ) {
            const email = String(params[0] ?? '').toLowerCase();
            return this.wallet_members
                .filter(
                    (m) =>
                        String(m.user_email ?? '').toLowerCase() === email
                        && m.status === 'active'
                        && m.role === 'viewer'
                        && m.sync_status !== 'pending_delete',
                )
                .map((m) => ({ wallet_id: m.wallet_id })) as T[];
        }

        throw new Error(`BudgetFakeSqlite: getAllAsync tak dikenal -> "${query}"`);
    }
}

const db = new BudgetFakeSqlite();
const mockGetDb = getInitializedDatabase as jest.Mock;

const MONTH = 12;
const YEAR = 2026;
const IN_MONTH_DATE = new Date(YEAR, MONTH - 1, 10, 12, 0, 0).getTime();
const PREV_MONTH_DATE = new Date(YEAR, MONTH - 2, 15, 12, 0, 0).getTime();

beforeEach(() => {
    jest.clearAllMocks();
    db.budgets = [];
    db.transactions = [];
    db.wallet_members = [];
    mockGetDb.mockResolvedValue(db);
});

describe('budgetQueries — Shared Budget (F2)', () => {
    it('isolates spent for wallet-scoped shared budget vs personal global budget in a single grouped query', async () => {
        const personalBudget = await upsertBudget('food', 1_000_000, MONTH, YEAR, null);
        const sharedBudget = await upsertBudget('food', 500_000, MONTH, YEAR, 'w-shared');

        expect(personalBudget.wallet_id).toBeNull();
        expect(sharedBudget.wallet_id).toBe('w-shared');
        expect(personalBudget.id).not.toBe(sharedBudget.id);

        db.transactions.push(
            {
                id: 'tx-personal',
                type: 'expense',
                amount: 200_000,
                category: 'food',
                wallet_id: 'w-personal',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                id: 'tx-shared-canonical',
                type: 'expense',
                amount: 150_000,
                category: 'food',
                wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                // Nama kategori legacy harus ikut cocok dengan ID kanonis 'food'
                id: 'tx-shared-legacy',
                type: 'expense',
                amount: 50_000,
                category: 'Makan & Minum',
                wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                // Transaksi bulan sebelumnya tidak boleh dihitung
                id: 'tx-old',
                type: 'expense',
                amount: 900_000,
                category: 'food',
                wallet_id: 'w-shared',
                date: PREV_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                // Pemasukan tidak boleh dihitung
                id: 'tx-income',
                type: 'income',
                amount: 400_000,
                category: 'food',
                wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                // Baris pending_delete tidak boleh dihitung
                id: 'tx-deleted',
                type: 'expense',
                amount: 300_000,
                category: 'food',
                wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'pending_delete',
            },
        );

        const getAllSpy = jest.spyOn(db, 'getAllAsync');
        const allBudgets = await fetchBudgetsWithSpent(MONTH, YEAR);

        // Zero N+1: 1 query daftar budgets + 1 query agregasi transactions terkelompok
        expect(getAllSpy).toHaveBeenCalledTimes(2);
        getAllSpy.mockRestore();

        expect(allBudgets).toHaveLength(2);
        const personal = allBudgets.find((b) => b.wallet_id === null)!;
        const shared = allBudgets.find((b) => b.wallet_id === 'w-shared')!;

        expect(shared.spent).toBe(200_000);
        expect(shared.remaining).toBe(300_000);
        expect(shared.percentage).toBe(40);

        expect(personal.spent).toBe(400_000);
        expect(personal.remaining).toBe(600_000);
        expect(personal.percentage).toBe(40);

        // Filter walletIdFilter hanya mengembalikan budget dompet tersebut
        const onlyShared = await fetchBudgetsWithSpent(MONTH, YEAR, 'w-shared');
        expect(onlyShared).toHaveLength(1);
        expect(onlyShared[0].id).toBe(sharedBudget.id);
        expect(onlyShared[0].spent).toBe(200_000);

        const sharedSummary = await fetchBudgetSummary(MONTH, YEAR, 'w-shared');
        expect(sharedSummary).toEqual({
            totalBudget: 500_000,
            totalSpent: 200_000,
            categoriesOver: 0,
        });
    });

    it('excludes transfer transactions from both personal and shared budget spent', async () => {
        await upsertBudget('food', 600_000, MONTH, YEAR, null);
        await upsertBudget('food', 400_000, MONTH, YEAR, 'w-shared');

        db.transactions.push(
            {
                id: 'tx-expense',
                type: 'expense',
                amount: 120_000,
                category: 'food',
                wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                id: 'tx-transfer-shared',
                type: 'transfer',
                amount: 500_000,
                category: 'food',
                wallet_id: 'w-shared',
                to_wallet_id: 'w-personal',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
            {
                id: 'tx-transfer-personal',
                type: 'transfer',
                amount: 250_000,
                category: 'food',
                wallet_id: 'w-personal',
                to_wallet_id: 'w-shared',
                date: IN_MONTH_DATE,
                sync_status: 'synced',
            },
        );

        const budgets = await fetchBudgetsWithSpent(MONTH, YEAR);
        const personal = budgets.find((b) => b.wallet_id === null)!;
        const shared = budgets.find((b) => b.wallet_id === 'w-shared')!;

        expect(shared.spent).toBe(120_000);
        expect(personal.spent).toBe(120_000);
    });

    it('reactivates a soft-deleted budget without UNIQUE conflict and preserves pending_create on unsynced updates', async () => {
        const created = await upsertBudget('transport', 300_000, MONTH, YEAR, 'w-shared');
        expect(db.budgets[0].sync_status).toBe('pending_create');

        // Update sebelum tersinkron wajib mempertahankan pending_create
        const updatedUnsynced = await upsertBudget('transport', 350_000, MONTH, YEAR, 'w-shared');
        expect(updatedUnsynced.id).toBe(created.id);
        expect(updatedUnsynced.amount).toBe(350_000);
        expect(db.budgets[0].sync_status).toBe('pending_create');

        // Simulasikan sudah tersinkron lalu hapus (soft delete -> pending_delete)
        db.budgets[0].sync_status = 'synced';
        await deleteBudget(created.id);
        expect(db.budgets[0].sync_status).toBe('pending_delete');
        expect(await fetchBudgetsWithSpent(MONTH, YEAR)).toHaveLength(0);

        // Buat ulang untuk kategori/bulan/dompet yang sama -> reaktivasi tanpa konflik UNIQUE
        const reactivated = await upsertBudget('transport', 450_000, MONTH, YEAR, 'w-shared');
        expect(reactivated.id).toBe(created.id);
        expect(reactivated.amount).toBe(450_000);
        expect(reactivated.wallet_id).toBe('w-shared');
        expect(db.budgets).toHaveLength(1);
        expect(db.budgets[0].sync_status).toBe('pending_update');

        const active = await fetchBudgetsWithSpent(MONTH, YEAR);
        expect(active).toHaveLength(1);
        expect(active[0]).toMatchObject({
            id: created.id,
            amount: 450_000,
            wallet_id: 'w-shared',
        });
    });

    it('hard-deletes an unsynced pending_create budget', async () => {
        const created = await upsertBudget('bills', 200_000, MONTH, YEAR, null);
        await deleteBudget(created.id);
        expect(db.budgets).toHaveLength(0);
    });

    it('resolves viewer-only wallet ids accurately for current user email', async () => {
        db.wallet_members.push(
            { wallet_id: 'w-view', user_email: 'Salsa@Example.com', role: 'viewer', status: 'active', sync_status: 'synced' },
            { wallet_id: 'w-edit', user_email: 'salsa@example.com', role: 'editor', status: 'active', sync_status: 'synced' },
            { wallet_id: 'w-pending', user_email: 'salsa@example.com', role: 'viewer', status: 'pending', sync_status: 'synced' },
            { wallet_id: 'w-deleted', user_email: 'salsa@example.com', role: 'viewer', status: 'active', sync_status: 'pending_delete' },
            { wallet_id: 'w-other', user_email: 'rafi@example.com', role: 'viewer', status: 'active', sync_status: 'synced' },
        );

        const viewerIds = await fetchViewerWalletIds('salsa@example.com');
        expect(Array.from(viewerIds)).toEqual(['w-view']);
    });
});
