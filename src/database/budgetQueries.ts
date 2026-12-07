// Query database untuk tabel budgets (anggaran per kategori per bulan)
import { getInitializedDatabase } from './schema';
import { runInTransaction } from './transaction';
import { normalizeCategoryId } from '../utils/categoryResolver';
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';

export interface Budget {
    id: string;
    category: string;
    amount: number;
    month: number;  // 1-12
    year: number;
    created_at: number;
    wallet_id?: string | null;
}

export interface BudgetWithSpent extends Budget {
    spent: number;
    remaining: number;
    percentage: number;
}

function normalizeWalletId(walletId?: string | null): string | null {
    const trimmed = walletId?.trim();
    return trimmed ? trimmed : null;
}

/**
 * Ambil semua budget untuk bulan & tahun tertentu, serta hitung pengeluaran aktual.
 * Mendukung budget personal (wallet_id = NULL) maupun budget dompet bersama (wallet_id terisi)
 * dalam satu query pengeluaran terkelompok (zero N+1) dan mengecualikan transaksi transfer.
 */
export async function fetchBudgetsWithSpent(
    month: number,
    year: number,
    walletIdFilter?: string | null,
): Promise<BudgetWithSpent[]> {
    const db = await getInitializedDatabase();
    const normalizedFilter = normalizeWalletId(walletIdFilter);

    // Hitung rentang tanggal bulan ini dalam ms
    const startDate = new Date(year, month - 1, 1).getTime();
    const endDate = new Date(year, month, 0, 23, 59, 59, 999).getTime();

    const budgetParams: (string | number)[] = [month, year];
    let budgetQuery =
        "SELECT * FROM budgets WHERE month = ? AND year = ? AND sync_status != 'pending_delete'";
    if (normalizedFilter) {
        budgetQuery += ' AND wallet_id = ?';
        budgetParams.push(normalizedFilter);
    }
    budgetQuery += ' ORDER BY amount DESC';

    const rows = await db.getAllAsync<Budget>(budgetQuery, budgetParams);
    if (rows.length === 0) return [];

    // Satu query terkelompok menggantikan N+1 query per kategori,
    // mendukung scope wallet_id opsional dan mengecualikan transfer.
    const spentParams: (string | number)[] = [startDate, endDate];
    let spentQuery = `SELECT category, wallet_id, COALESCE(SUM(amount), 0) as total
        FROM transactions
        WHERE type = 'expense' AND type != 'transfer' AND date >= ? AND date <= ? AND sync_status != 'pending_delete'`;
    if (normalizedFilter) {
        spentQuery += ' AND wallet_id = ?';
        spentParams.push(normalizedFilter);
    }
    spentQuery += ' GROUP BY category, wallet_id';

    const spentRows = await db.getAllAsync<{
        category: string;
        wallet_id: string | null;
        total: number;
    }>(spentQuery, spentParams);

    const spentByCategory = new Map<string, number>();
    const spentByCategoryWallet = new Map<string, number>();
    for (const row of spentRows) {
        const amount = Number(row.total ?? 0);
        const canonicalCategory = normalizeCategoryId(row.category, [], 'expense');
        spentByCategory.set(
            canonicalCategory,
            (spentByCategory.get(canonicalCategory) ?? 0) + amount,
        );
        const rowWalletId = normalizeWalletId(row.wallet_id);
        if (rowWalletId) {
            const key = `${canonicalCategory}::${rowWalletId}`;
            spentByCategoryWallet.set(key, (spentByCategoryWallet.get(key) ?? 0) + amount);
        }
    }

    return rows.map((b) => {
        const scopedWalletId = normalizeWalletId(b.wallet_id);
        const effectiveWalletId = scopedWalletId ?? normalizedFilter;
        const canonicalCategory = normalizeCategoryId(b.category, [], 'expense');
        const spent = effectiveWalletId
            ? (spentByCategoryWallet.get(`${canonicalCategory}::${effectiveWalletId}`) ?? 0)
            : (spentByCategory.get(canonicalCategory) ?? 0);
        const remaining = Math.max(0, b.amount - spent);
        const percentage = b.amount > 0 ? Math.min(100, (spent / b.amount) * 100) : 0;
        return { ...b, wallet_id: scopedWalletId, spent, remaining, percentage };
    });
}

/**
 * Upsert budget (insert, update, atau reaktivasi baris pending_delete)
 * yang dibedakan per (category, month, year, COALESCE(wallet_id, '')).
 */
export async function upsertBudget(
    category: string,
    monthlyLimit: number,
    month: number,
    year: number,
    walletId?: string | null,
): Promise<Budget> {
    const db = await getInitializedDatabase();
    const normalizedWalletId = normalizeWalletId(walletId);
    const walletScopeKey = normalizedWalletId ?? '';

    return runInTransaction(db, async () => {
        const existing = await db.getFirstAsync<Budget & { sync_status?: string }>(
            `SELECT * FROM budgets
             WHERE category = ? AND month = ? AND year = ? AND COALESCE(wallet_id, '') = ?
             ORDER BY CASE WHEN sync_status = 'pending_delete' THEN 1 ELSE 0 END ASC, updated_at DESC`,
            [category, month, year, walletScopeKey],
        );

        if (existing) {
            const nextStatus =
                existing.sync_status === 'pending_create' ? 'pending_create' : 'pending_update';
            await db.runAsync(
                'UPDATE budgets SET amount = ?, wallet_id = ?, sync_status = ?, updated_at = ? WHERE id = ?',
                [monthlyLimit, normalizedWalletId, nextStatus, Date.now(), existing.id],
            );
            return {
                id: existing.id,
                category: existing.category,
                amount: monthlyLimit,
                month: existing.month,
                year: existing.year,
                created_at: existing.created_at,
                wallet_id: normalizedWalletId,
            };
        }

        const id = uuidv4();
        const created_at = Date.now();
        const updated_at = created_at;
        const sync_status = 'pending_create';

        await db.runAsync(
            'INSERT INTO budgets (id, category, amount, month, year, wallet_id, created_at, updated_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, category, monthlyLimit, month, year, normalizedWalletId, created_at, updated_at, sync_status],
        );
        return {
            id,
            category,
            amount: monthlyLimit,
            month,
            year,
            created_at,
            wallet_id: normalizedWalletId,
        };
    });
}

/**
 * Hapus budget
 */
export async function deleteBudget(id: string): Promise<void> {
    const db = await getInitializedDatabase();

    const row = await db.getFirstAsync<{ sync_status: string }>(
        'SELECT sync_status FROM budgets WHERE id = ?',
        [id],
    );
    if (!row) return;

    if (row.sync_status === 'pending_create') {
        await db.runAsync('DELETE FROM budgets WHERE id = ?', [id]);
    } else {
        await db.runAsync(
            "UPDATE budgets SET sync_status = 'pending_delete', updated_at = ? WHERE id = ?",
            [Date.now(), id],
        );
    }
}

/**
 * Ambil daftar wallet_id di mana pengguna aktif hanya berperan sebagai viewer.
 */
export async function fetchViewerWalletIds(userEmail?: string | null): Promise<Set<string>> {
    const normalizedEmail = userEmail?.trim().toLowerCase();
    if (!normalizedEmail) return new Set();

    try {
        const db = await getInitializedDatabase();
        const rows = await db.getAllAsync<{ wallet_id: string }>(
            "SELECT wallet_id FROM wallet_members WHERE lower(user_email) = ? AND status = 'active' AND role = 'viewer' AND sync_status != 'pending_delete'",
            [normalizedEmail],
        );
        return new Set(rows.map((row) => row.wallet_id));
    } catch (error) {
        console.error('Failed to fetch viewer wallet ids:', error);
        return new Set();
    }
}

/**
 * Ambil total anggaran dan pengeluaran bulan ini untuk summary dashboard
 */
export async function fetchBudgetSummary(
    month: number,
    year: number,
    walletId?: string | null,
): Promise<{
    totalBudget: number;
    totalSpent: number;
    categoriesOver: number;
}> {
    const budgets = await fetchBudgetsWithSpent(month, year, walletId);
    return {
        totalBudget: budgets.reduce((sum, b) => sum + b.amount, 0),
        totalSpent: budgets.reduce((sum, b) => sum + b.spent, 0),
        categoriesOver: budgets.filter((b) => b.spent > b.amount).length,
    };
}

