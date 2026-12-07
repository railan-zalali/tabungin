// Integration test transactionQueries di atas SQLite fake in-memory.
// Menguji perilaku yang terikat SQL: filter, scope akses per profile,
// hard vs soft delete, dan penyesuaian saldo dompet.
import { FakeSqlite } from '../../testUtils/fakeSqlite';
import { getInitializedDatabase } from '../../src/database/schema';
import {
    insertTransaction,
    fetchTransactions,
    fetchTransactionsTotals,
    fetchTransactionById,
    fetchRecentTransactions,
    deleteTransaction,
    updateTransaction,
    fetchMonthlySummary,
    fetchCategorySummary,
    fetchMonthlyData,
    fetchCashflowSeries,
} from '../../src/database/transactionQueries';

jest.mock('../../src/database/schema', () => ({
    getInitializedDatabase: jest.fn(),
}));

// uuid unik per transaksi (mock global di jest.setup mengembalikan string tetap).
jest.mock('uuid', () => {
    let counter = 0;
    return { v4: jest.fn(() => `tx-${(counter += 1)}`) };
});

const db = new FakeSqlite();
const mockGetDb = getInitializedDatabase as jest.Mock;

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

const wallet = (over: Record<string, unknown> = {}) => ({
    id: 'w1',
    profile_id: 'p1',
    name: 'Dompet Utama',
    balance: 1000000,
    sync_status: 'synced',
    updated_at: NOW,
    ...over,
});

const expense = (over: Record<string, unknown> = {}) => ({
    type: 'expense' as const,
    amount: 50000,
    category: 'Makan & Minum',
    note: 'Nasi goreng',
    date: NOW - 2 * DAY,
    wallet_id: null as string | null,
    profile_id: 'p1',
    ...over,
});

beforeEach(() => {
    jest.clearAllMocks();
    db.transactions = [];
    db.wallets = [wallet()];
    mockGetDb.mockResolvedValue(db);
});

describe('insertTransaction', () => {
    it('stores a pending_create row and returns the generated id', async () => {
        const created = await insertTransaction(expense() as never);

        expect(created.id).toBe('tx-1');
        expect(db.transactions).toHaveLength(1);
        expect(db.transactions[0]).toMatchObject({
            id: 'tx-1',
            type: 'expense',
            amount: 50000,
            sync_status: 'pending_create',
            profile_id: 'p1',
        });
    });

    it('deduces the profile from the wallet and debits the balance', async () => {
        await insertTransaction(expense({ wallet_id: 'w1', profile_id: undefined }) as never);

        expect(db.transactions[0].profile_id).toBe('p1');
        expect(db.wallets[0].balance).toBe(950000);
    });

    it('credits the balance for income', async () => {
        await insertTransaction(
            expense({ type: 'income', amount: 250000, wallet_id: 'w1' }) as never,
        );

        expect(db.wallets[0].balance).toBe(1250000);
    });

    it('does not touch any balance when there is no wallet', async () => {
        await insertTransaction(expense() as never);

        expect(db.wallets[0].balance).toBe(1000000);
    });

    it('preserves pending_create sync_status on an unsynced wallet when adjusting balance', async () => {
        db.wallets = [wallet({ sync_status: 'pending_create' })];

        await insertTransaction(expense({ amount: 25000, wallet_id: 'w1' }) as never);

        expect(db.wallets[0].balance).toBe(975000);
        expect(db.wallets[0].sync_status).toBe('pending_create');
    });
});

describe('fetchTransactions', () => {
    beforeEach(async () => {
        await insertTransaction(
            expense({ date: NOW - 1 * DAY, category: 'Transport', note: 'Bensin' }) as never,
        );
        await insertTransaction(
            expense({ type: 'income', date: NOW - 3 * DAY, amount: 700000, category: 'Gaji' }) as never,
        );
        await insertTransaction(
            expense({ date: NOW - 10 * DAY, category: 'Lainnya', note: 'Hadiah' }) as never,
        );
    });

    it('returns rows newest first', async () => {
        const rows = await fetchTransactions();
        expect(rows).toHaveLength(3);
        expect(rows[0].category).toBe('Transport');
        expect(rows[2].category).toBe('Lainnya');
    });

    it('filters by transaction type', async () => {
        const income = await fetchTransactions({ type: 'income' });
        expect(income).toHaveLength(1);
        expect(income[0].amount).toBe(700000);
    });

    it('filters by a custom date range', async () => {
        const rows = await fetchTransactions({
            period: 'custom',
            startDate: NOW - 5 * DAY,
            endDate: NOW,
        });
        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row.category)).not.toContain('Lainnya');
    });

    it('matches note or category with a search query', async () => {
        const byNote = await fetchTransactions({ searchQuery: 'Bensin' });
        expect(byNote).toHaveLength(1);

        const byCategory = await fetchTransactions({ searchQuery: 'Gaji' });
        expect(byCategory).toHaveLength(1);
    });

    it('restricts results to the active profile', async () => {
        await insertTransaction(
            expense({ date: NOW - 1 * DAY, category: 'Milik profile lain', profile_id: 'p2' }) as never,
        );

        const mine = await fetchTransactions({ profile_id: 'p1' });
        expect(mine.map((row) => row.category)).not.toContain('Milik profile lain');

        const theirs = await fetchTransactions({ profile_id: 'p2' });
        expect(theirs).toHaveLength(1);
        expect(theirs[0].profile_id).toBe('p2');
    });
});

describe('pagination & totals', () => {
    beforeEach(async () => {
        for (let i = 0; i < 5; i += 1) {
            await insertTransaction(
                expense({
                    type: i % 2 === 0 ? 'expense' : 'income',
                    amount: 10000 * (i + 1),
                    category: `Kategori ${i}`,
                    date: NOW - i * DAY,
                }) as never,
            );
        }
    });

    it('tetap mengambil semua baris bila limit tidak dikirim', async () => {
        expect(await fetchTransactions()).toHaveLength(5);
    });

    it('membatasi baris sesuai limit dengan urutan yang sama', async () => {
        const page = await fetchTransactions({ limit: 2 });
        const all = await fetchTransactions();

        expect(page).toHaveLength(2);
        expect(page.map((row) => row.id)).toEqual(all.slice(0, 2).map((row) => row.id));
    });

    it('lanjut ke halaman berikutnya lewat offset', async () => {
        const all = await fetchTransactions();
        const page = await fetchTransactions({ limit: 2, offset: 2 });

        expect(page.map((row) => row.id)).toEqual(all.slice(2, 4).map((row) => row.id));
    });

    it('mengabaikan offset tanpa limit', async () => {
        expect(await fetchTransactions({ offset: 2 })).toHaveLength(5);
    });

    it('menghitung ringkasan daftar terlepas dari paginasi', async () => {
        await expect(fetchTransactionsTotals()).resolves.toEqual({
            count: 5,
            totalIncome: 60000,
            totalExpense: 90000,
        });
    });

    it('ringkasan membaca filter yang sama dengan daftarnya', async () => {
        await expect(fetchTransactionsTotals({ type: 'income' })).resolves.toEqual({
            count: 2,
            totalIncome: 60000,
            totalExpense: 0,
        });
    });

    it('ringkasan kosong bila tidak ada baris yang cocok', async () => {
        await expect(
            fetchTransactionsTotals({ period: 'custom', startDate: NOW + DAY, endDate: NOW + 2 * DAY }),
        ).resolves.toEqual({ count: 0, totalIncome: 0, totalExpense: 0 });
    });
});

describe('fetchTransactionById / fetchRecentTransactions', () => {
    beforeEach(async () => {
        await insertTransaction(expense({ date: NOW - 1 * DAY }) as never);
        await insertTransaction(expense({ date: NOW - 2 * DAY }) as never);
        await insertTransaction(expense({ date: NOW - 3 * DAY, profile_id: 'p2' }) as never);
    });

    it('hides transactions outside the requested profile scope', async () => {
        const foreign = db.transactions.find((row) => row.profile_id === 'p2')!;

        expect(await fetchTransactionById(foreign.id, 'p1')).toBeNull();
        expect((await fetchTransactionById(foreign.id, 'p2'))?.id).toBe(foreign.id);
    });

    it('honours the requested limit', async () => {
        const recent = await fetchRecentTransactions(2, 'p1');
        expect(recent).toHaveLength(2);
        expect(recent[0].date).toBeGreaterThan(recent[1].date);
    });
});

describe('deleteTransaction', () => {
    it('hard-deletes a row that never synced and reverts the balance', async () => {
        const created = await insertTransaction(
            expense({ amount: 150000, wallet_id: 'w1' }) as never,
        );
        expect(db.wallets[0].balance).toBe(850000);

        await deleteTransaction(created.id);

        expect(db.transactions).toHaveLength(0);
        expect(db.wallets[0].balance).toBe(1000000);
    });

    it('soft-deletes an already-synced row and reverts the balance', async () => {
        const created = await insertTransaction(
            expense({ amount: 150000, wallet_id: 'w1' }) as never,
        );
        db.transactions[0].sync_status = 'synced';

        await deleteTransaction(created.id);

        expect(db.transactions).toHaveLength(1);
        expect(db.transactions[0].sync_status).toBe('pending_delete');
        expect(db.wallets[0].balance).toBe(1000000);
    });

    it('ignores unknown ids', async () => {
        await deleteTransaction('missing');
        expect(db.transactions).toHaveLength(0);
    });
});

describe('updateTransaction', () => {
    it('adjusts the wallet balance when the amount changes', async () => {
        const created = await insertTransaction(
            expense({ amount: 100000, wallet_id: 'w1' }) as never,
        );
        expect(db.wallets[0].balance).toBe(900000);

        // Baris yang sudah terlanjur tersinkron -> perubahan jadi pending_update.
        db.transactions[0].sync_status = 'synced';
        await updateTransaction(created.id, { amount: 40000 });

        expect(db.transactions[0].amount).toBe(40000);
        expect(db.transactions[0].sync_status).toBe('pending_update');
        expect(db.wallets[0].balance).toBe(960000);
    });

    it('keeps pending_create status for rows that have not synced', async () => {
        const created = await insertTransaction(expense() as never);

        await updateTransaction(created.id, { note: 'Diperbaiki' });

        expect(db.transactions[0].sync_status).toBe('pending_create');
        expect(db.transactions[0].note).toBe('Diperbaiki');
    });

    it('drops non-whitelisted fields instead of writing them', async () => {
        const created = await insertTransaction(expense() as never);

        await updateTransaction(created.id, {
            category: 'Transport',
            id: 'hacked',
            sync_status: 'synced',
            created_at: 1,
        } as never);

        expect(db.transactions[0].category).toBe('Transport');
        expect(db.transactions[0].id).toBe(created.id);
        expect(db.transactions[0].created_at).toBe(created.created_at);
        expect(db.transactions[0].sync_status).toBe('pending_create');
    });

    it('does nothing when there is nothing safe to update', async () => {
        const created = await insertTransaction(expense() as never);
        const before = { ...db.transactions[0] };

        await updateTransaction(created.id, { id: 'hacked' } as never);

        expect(db.transactions[0]).toEqual(before);
    });

    it('ignores unknown ids', async () => {
        await expect(updateTransaction('missing', { amount: 1 })).resolves.toBeUndefined();
    });
});

describe('reports', () => {
    beforeEach(async () => {
        await insertTransaction(expense({ type: 'income', amount: 900000, category: 'Gaji', date: NOW }) as never);
        await insertTransaction(expense({ amount: 300000, category: 'Makan & Minum', date: NOW }) as never);
        await insertTransaction(expense({ amount: 200000, category: 'Makan & Minum', date: NOW - 1 * DAY }) as never);
        await insertTransaction(expense({ amount: 999999, category: 'Lama', date: NOW - 120 * DAY }) as never);
    });

    it('sums only this month for the monthly summary', async () => {
        const summary = await fetchMonthlySummary('p1');

        expect(summary.totalIncome).toBe(900000);
        expect(summary.totalExpense).toBe(500000);
    });

    it('groups category totals with percentages that add up to 100', async () => {
        const rows = await fetchCategorySummary('expense', NOW - 121 * DAY, NOW, 'p1');

        // Diurutkan dari total terbesar.
        expect(rows.map((row) => row.category)).toEqual(['Lama', 'Makan & Minum']);
        expect(rows[0]).toMatchObject({ total: 999999, count: 1 });
        expect(rows[1]).toMatchObject({ total: 500000, count: 2 });

        const totalPercentage = rows.reduce((sum, row) => sum + row.percentage, 0);
        expect(totalPercentage).toBeCloseTo(100, 5);
        expect(rows[1].percentage).toBeCloseTo((500000 / 1499999) * 100, 5);
    });

    it('returns six months of balances', async () => {
        const monthly = await fetchMonthlyData('p1');

        expect(monthly).toHaveLength(6);
        const current = monthly[monthly.length - 1];
        expect(current.totalIncome).toBe(900000);
        expect(current.totalExpense).toBe(500000);
        expect(current.balance).toBe(400000);
        // Bulan-bulan sebelumnya kosong (tak ada transaksi di rentang itu).
        expect(monthly.slice(0, 5).every((month) => month.totalIncome === 0)).toBe(true);
    });

    it('executes fetchMonthlyData in a single SQL query and excludes transfer rows', async () => {
        // Sisipkan baris transfer langsung di tabel transaksi
        db.transactions.push({
            id: 'tx-transfer',
            type: 'transfer',
            amount: 450000,
            category: 'Transfer',
            note: 'Pindah saldo',
            date: NOW,
            created_at: NOW,
            updated_at: NOW,
            sync_status: 'synced',
            wallet_id: 'w1',
            profile_id: 'p1',
        });

        const getAllSpy = jest.spyOn(db, 'getAllAsync');
        const getFirstSpy = jest.spyOn(db, 'getFirstAsync');

        const monthly = await fetchMonthlyData('p1');
        expect(getAllSpy).toHaveBeenCalledTimes(1);
        expect(getFirstSpy).toHaveBeenCalledTimes(0);

        const current = monthly[monthly.length - 1];
        expect(current.totalIncome).toBe(900000);
        expect(current.totalExpense).toBe(500000);

        const summary = await fetchMonthlySummary('p1');
        expect(summary).toEqual({ totalIncome: 900000, totalExpense: 500000 });

        const totals = await fetchTransactionsTotals({ profile_id: 'p1' });
        expect(totals).toEqual({ count: 4, totalIncome: 900000, totalExpense: 1499999 });

        getAllSpy.mockRestore();
        getFirstSpy.mockRestore();
    });
});

describe('fetchCashflowSeries', () => {
    beforeEach(async () => {
        db.wallets = [wallet({ id: 'w1' }), wallet({ id: 'w2', name: 'GoPay' })];
        await insertTransaction(
            expense({ type: 'income', amount: 800000, date: NOW - 2 * DAY, wallet_id: 'w1' }) as never,
        );
        await insertTransaction(
            expense({ type: 'expense', amount: 150000, date: NOW - 5 * DAY, wallet_id: 'w1' }) as never,
        );
        await insertTransaction(
            expense({ type: 'expense', amount: 250000, date: NOW - 20 * DAY, wallet_id: 'w2' }) as never,
        );
        await insertTransaction(
            expense({ type: 'expense', amount: 400000, date: NOW - 80 * DAY, wallet_id: 'w1' }) as never,
        );
        // Transfer dan soft-deleted harus dikecualikan
        db.transactions.push(
            {
                id: 'tx-transfer',
                type: 'transfer',
                amount: 999000,
                category: 'Transfer',
                note: null,
                date: NOW - 1 * DAY,
                created_at: NOW,
                updated_at: NOW,
                sync_status: 'synced',
                wallet_id: 'w1',
                profile_id: 'p1',
            },
            {
                id: 'tx-deleted',
                type: 'expense',
                amount: 777000,
                category: 'Makan & Minum',
                note: null,
                date: NOW - 1 * DAY,
                created_at: NOW,
                updated_at: NOW,
                sync_status: 'pending_delete',
                wallet_id: 'w1',
                profile_id: 'p1',
            },
        );
    });

    it('returns income & expense rows within the requested day window ordered ascending', async () => {
        const series7 = await fetchCashflowSeries(7);
        expect(series7).toHaveLength(2);
        expect(series7.map((row) => row.amount)).toEqual([150000, 800000]);

        const series30 = await fetchCashflowSeries(30);
        expect(series30).toHaveLength(3);
        expect(series30.map((row) => row.amount)).toEqual([250000, 150000, 800000]);

        const series90 = await fetchCashflowSeries(90);
        expect(series90).toHaveLength(4);
        expect(series90[0].amount).toBe(400000);
    });

    it('filters by walletId when provided and excludes transfers', async () => {
        const w1Series = await fetchCashflowSeries(90, 'w1');
        expect(w1Series).toHaveLength(3);
        expect(w1Series.map((row) => row.amount)).toEqual([400000, 150000, 800000]);

        const w2Series = await fetchCashflowSeries(90, 'w2');
        expect(w2Series).toHaveLength(1);
        expect(w2Series[0]).toMatchObject({ type: 'expense', amount: 250000 });
    });
});

describe('transfer antar-dompet (F1)', () => {
    beforeEach(() => {
        db.wallets = [
            wallet({ id: 'w1', name: 'BCA', balance: 1000000, sync_status: 'synced' }),
            wallet({ id: 'w2', name: 'GoPay', balance: 250000, sync_status: 'pending_create' }),
            wallet({ id: 'w3', name: 'Tunai', balance: 100000, sync_status: 'synced' }),
        ];
    });

    it('atomically debits source wallet, credits destination wallet, defaults category, and preserves pending_create', async () => {
        const created = await insertTransaction({
            type: 'transfer',
            amount: 500000,
            category: '',
            note: 'Top up GoPay',
            date: NOW,
            wallet_id: 'w1',
            to_wallet_id: 'w2',
            profile_id: 'p1',
        });

        expect(created).toMatchObject({
            type: 'transfer',
            amount: 500000,
            category: 'transfer',
            wallet_id: 'w1',
            to_wallet_id: 'w2',
        });
        expect(db.transactions).toHaveLength(1);
        expect(db.transactions[0]).toMatchObject({
            type: 'transfer',
            category: 'transfer',
            wallet_id: 'w1',
            to_wallet_id: 'w2',
            sync_status: 'pending_create',
        });

        const w1 = db.wallets.find((w) => w.id === 'w1')!;
        const w2 = db.wallets.find((w) => w.id === 'w2')!;
        expect(w1.balance).toBe(500000);
        expect(w1.sync_status).toBe('pending_update');
        expect(w2.balance).toBe(750000);
        expect(w2.sync_status).toBe('pending_create');
    });

    it('rejects same-wallet or missing-wallet transfers without modifying rows or balances', async () => {
        await expect(
            insertTransaction({
                type: 'transfer',
                amount: 100000,
                category: 'transfer',
                note: null,
                date: NOW,
                wallet_id: 'w1',
                to_wallet_id: 'w1',
                profile_id: 'p1',
            }),
        ).rejects.toThrow('Dompet asal dan dompet tujuan tidak boleh sama.');

        await expect(
            insertTransaction({
                type: 'transfer',
                amount: 100000,
                category: 'transfer',
                note: null,
                date: NOW,
                wallet_id: 'w1',
                to_wallet_id: null,
                profile_id: 'p1',
            }),
        ).rejects.toThrow('Transfer memerlukan dompet asal dan dompet tujuan.');

        expect(db.transactions).toHaveLength(0);
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(1000000);
    });

    it('reverses old 2-wallet deltas and applies new deltas on update (amount, wallets, and type switch)', async () => {
        const created = await insertTransaction({
            type: 'transfer',
            amount: 300000,
            category: 'transfer',
            note: 'Pindah dana',
            date: NOW,
            wallet_id: 'w1',
            to_wallet_id: 'w2',
            profile_id: 'p1',
        });
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(700000);
        expect(db.wallets.find((w) => w.id === 'w2')!.balance).toBe(550000);

        // Ubah nominal dan dompet asal/tujuan: w1 -> w2 (300rb) menjadi w2 -> w3 (200rb)
        db.transactions[0].sync_status = 'synced';
        await updateTransaction(created.id, {
            amount: 200000,
            wallet_id: 'w2',
            to_wallet_id: 'w3',
        });

        expect(db.transactions[0]).toMatchObject({
            amount: 200000,
            wallet_id: 'w2',
            to_wallet_id: 'w3',
            sync_status: 'pending_update',
        });
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(1000000);
        expect(db.wallets.find((w) => w.id === 'w2')!.balance).toBe(50000);
        expect(db.wallets.find((w) => w.id === 'w3')!.balance).toBe(300000);

        // Tolak update ke dompet yang sama
        await expect(
            updateTransaction(created.id, { to_wallet_id: 'w2' }),
        ).rejects.toThrow('Dompet asal dan dompet tujuan tidak boleh sama.');

        // Ubah tipe dari transfer -> expense: kembalikan w3, bersihkan to_wallet_id
        await updateTransaction(created.id, {
            type: 'expense',
            category: 'food',
        });
        expect(db.transactions[0].type).toBe('expense');
        expect(db.transactions[0].to_wallet_id).toBeNull();
        expect(db.wallets.find((w) => w.id === 'w2')!.balance).toBe(50000);
        expect(db.wallets.find((w) => w.id === 'w3')!.balance).toBe(100000);
    });

    it('rolls back both wallet balances on hard delete and soft delete', async () => {
        const unsynced = await insertTransaction({
            type: 'transfer',
            amount: 400000,
            category: 'transfer',
            note: null,
            date: NOW,
            wallet_id: 'w1',
            to_wallet_id: 'w2',
            profile_id: 'p1',
        });
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(600000);
        expect(db.wallets.find((w) => w.id === 'w2')!.balance).toBe(650000);

        await deleteTransaction(unsynced.id);
        expect(db.transactions).toHaveLength(0);
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(1000000);
        expect(db.wallets.find((w) => w.id === 'w2')!.balance).toBe(250000);

        const synced = await insertTransaction({
            type: 'transfer',
            amount: 150000,
            category: 'transfer',
            note: null,
            date: NOW,
            wallet_id: 'w1',
            to_wallet_id: 'w3',
            profile_id: 'p1',
        });
        db.transactions[0].sync_status = 'synced';

        await deleteTransaction(synced.id);
        expect(db.transactions).toHaveLength(1);
        expect(db.transactions[0].sync_status).toBe('pending_delete');
        expect(db.wallets.find((w) => w.id === 'w1')!.balance).toBe(1000000);
        expect(db.wallets.find((w) => w.id === 'w3')!.balance).toBe(100000);
    });

    it('excludes inserted transfers from all income/expense summaries while keeping them queryable', async () => {
        await insertTransaction(
            expense({ type: 'income', amount: 1000000, category: 'salary', date: NOW, wallet_id: 'w1' }) as never,
        );
        await insertTransaction(
            expense({ type: 'expense', amount: 200000, category: 'food', date: NOW, wallet_id: 'w1' }) as never,
        );
        await insertTransaction({
            type: 'transfer',
            amount: 500000,
            category: 'transfer',
            note: 'BCA ke GoPay',
            date: NOW,
            wallet_id: 'w1',
            to_wallet_id: 'w2',
            profile_id: 'p1',
        });

        const all = await fetchTransactions({ profile_id: 'p1' });
        expect(all).toHaveLength(3);
        const onlyTransfers = await fetchTransactions({ type: 'transfer', profile_id: 'p1' });
        expect(onlyTransfers).toHaveLength(1);

        await expect(fetchTransactionsTotals({ profile_id: 'p1' })).resolves.toEqual({
            count: 2,
            totalIncome: 1000000,
            totalExpense: 200000,
        });
        await expect(fetchMonthlySummary('p1')).resolves.toEqual({
            totalIncome: 1000000,
            totalExpense: 200000,
        });
        await expect(fetchCategorySummary('expense', NOW - DAY, NOW + DAY, 'p1')).resolves.toEqual([
            { category: 'food', total: 200000, count: 1, percentage: 100 },
        ]);
        const monthly = await fetchMonthlyData('p1');
        expect(monthly[monthly.length - 1]).toMatchObject({
            totalIncome: 1000000,
            totalExpense: 200000,
            balance: 800000,
        });
        const series = await fetchCashflowSeries(7, 'w1', 'p1');
        expect(series).toHaveLength(2);
        expect(series.map((r) => r.type).sort()).toEqual(['expense', 'income']);
    });
});
