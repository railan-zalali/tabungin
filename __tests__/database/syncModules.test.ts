// Test unit modul sync hasil pemisahan dari sync.ts monolitik:
// konfigurasi tabel, mapping SQLite <-> Supabase, dan kursor sync terakhir.
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
    buildSafeUpsertStatement,
    getLastSyncTime,
    getTableLastSyncTime,
    getTableSyncCursorKey,
    pullChanges,
    setLastSyncTime,
    setTableLastSyncTime,
} from '../../src/database/sync/pullChanges';
import {
    SYNC_TABLES,
    isRemoteMissingTableError,
    shouldSkipRemoteTable,
    tableRequiresRemoteWallet,
    unsupportedRemoteTables,
} from '../../src/database/sync/syncTables';
import {
    isRowSyncableForRemoteWallet,
    mapRecordFromSupabase,
    mapRecordToSupabase,
} from '../../src/database/sync/syncUtils';
import { getInitializedDatabase } from '../../src/database/schema';
import { supabase } from '../../src/lib/supabase';
import type { SyncTable } from '../../src/database/sync/syncTypes';

// pullChanges mengimpor schema — cukup disediakan stub agar modul terpisah.
jest.mock('../../src/database/schema', () => ({
    getInitializedDatabase: jest.fn(),
}));

const mockAsyncStorage = AsyncStorage as unknown as {
    getItem: jest.Mock;
    setItem: jest.Mock;
};

describe('SYNC_TABLES', () => {
    it('memiliki nama tabel unik dengan kolom yang tidak kosong', () => {
        const names = SYNC_TABLES.map((table) => table.tableName);
        expect(new Set(names).size).toBe(names.length);
        for (const table of SYNC_TABLES) {
            expect(table.columns.length).toBeGreaterThan(0);
        }
    });

    it('mendaftarkan tabel debt dan turunannya', () => {
        const names = SYNC_TABLES.map((table) => table.tableName);
        expect(names).toEqual(expect.arrayContaining(['debts', 'debt_payments']));

        const debts = SYNC_TABLES.find((table) => table.tableName === 'debts')!;
        expect(debts.columns).toEqual(
            expect.arrayContaining(['type', 'counterparty', 'amount', 'remaining_amount', 'due_date']),
        );

        // Keduanya opsional: bila Supabase belum menjalankan migrasi
        // 20261003000001_debt_tracking.sql, sync melewati dengan satu warning
        // alih-alih membuang PGRST205 di setiap siklus.
        expect(debts.optional).toBe(true);
        expect(SYNC_TABLES.find((table) => table.tableName === 'debt_payments')!.optional).toBe(true);
    });

    it('menyertakan receipt_id dan source pada transactions serta melindungi receipts.image_uri lokal', () => {
        const txTable = SYNC_TABLES.find((table) => table.tableName === 'transactions')!;
        expect(txTable.columns).toEqual(expect.arrayContaining(['receipt_id', 'source']));

        const receiptsTable = SYNC_TABLES.find((table) => table.tableName === 'receipts')!;
        expect(receiptsTable.columns).not.toContain('image_uri');
        expect(receiptsTable.localOnlyColumns).toContain('image_uri');

        const { sql, syncColumns } = buildSafeUpsertStatement(receiptsTable);
        expect(syncColumns).not.toContain('image_uri');
        expect(sql).toContain('ON CONFLICT(id) DO UPDATE SET');
        expect(sql).toContain("WHERE receipts.sync_status = 'synced'");
        expect(sql).not.toContain('INSERT OR REPLACE');
    });
});

describe('tableRequiresRemoteWallet', () => {
    it('menandai tabel yang bergantung pada wallet parent', () => {
        expect(tableRequiresRemoteWallet('transactions')).toBe(true);
        expect(tableRequiresRemoteWallet('saving_goals')).toBe(true);
        expect(tableRequiresRemoteWallet('debts')).toBe(true);
    });

    it('tidak mewajibkan wallet untuk tabel bebas wallet', () => {
        expect(tableRequiresRemoteWallet('debt_payments')).toBe(false);
        expect(tableRequiresRemoteWallet('profiles')).toBe(false);
    });
});

describe('isRemoteMissingTableError / shouldSkipRemoteTable', () => {
    it('mengenali error tabel tidak ada di Supabase', () => {
        expect(isRemoteMissingTableError({ code: 'PGRST205' })).toBe(true);
        expect(isRemoteMissingTableError({ message: "Could not find the table 'debts' in the schema cache" })).toBe(true);
        expect(isRemoteMissingTableError({ code: 'OTHER', message: 'boom' })).toBe(false);
        expect(isRemoteMissingTableError(undefined)).toBe(false);
    });

    it('melewati hanya tabel opsional yang hilang dan mencatatnya', () => {
        const optional: SyncTable = { tableName: 'some_optional', columns: ['id'], optional: true };
        const required: SyncTable = { tableName: 'some_required', columns: ['id'] };

        try {
            expect(shouldSkipRemoteTable(required, { code: 'PGRST205' })).toBe(false);
            expect(unsupportedRemoteTables.has('some_required')).toBe(false);

            expect(shouldSkipRemoteTable(optional, { code: 'PGRST205' })).toBe(true);
            expect(unsupportedRemoteTables.has('some_optional')).toBe(true);

            // Error lain tidak membuat tabel ditinggalkan.
            expect(shouldSkipRemoteTable(optional, { code: 'OTHER' })).toBe(false);
        } finally {
            unsupportedRemoteTables.delete('some_optional');
        }
    });

    it('melewati debts bila Supabase belum dijalankan migrasinya', () => {
        const debts = SYNC_TABLES.find((table) => table.tableName === 'debts')!;
        const missingTable = { code: 'PGRST205', message: "Could not find the table 'public.debts'" };

        try {
            expect(shouldSkipRemoteTable(debts, missingTable)).toBe(true);
            expect(unsupportedRemoteTables.has('debts')).toBe(true);
        } finally {
            unsupportedRemoteTables.delete('debts');
        }
    });
});

describe('mapRecordToSupabase / mapRecordFromSupabase', () => {
    it('mengubah flag 0/1 menjadi boolean saat push', () => {
        const pushed = mapRecordToSupabase('saving_goals', {
            id: 'g1',
            is_completed: 1,
            reminder_enabled: 0,
        });

        expect(pushed.is_completed).toBe(true);
        expect(pushed.reminder_enabled).toBe(false);
    });

    it('mengubah boolean menjadi 0/1 saat pull', () => {
        const pulled = mapRecordFromSupabase('saving_goals', {
            id: 'g1',
            is_completed: true,
            reminder_enabled: false,
        });

        expect(pulled.is_completed).toBe(1);
        expect(pulled.reminder_enabled).toBe(0);
    });

    it('mengubah is_default wallet menjadi boolean saat push dan 0/1 saat pull', () => {
        expect(mapRecordToSupabase('wallets', { id: 'w1', is_default: 1 }).is_default).toBe(true);
        expect(mapRecordToSupabase('wallets', { id: 'w2', is_default: 0 }).is_default).toBe(false);
        expect(mapRecordFromSupabase('wallets', { id: 'w1', is_default: true }).is_default).toBe(1);
        expect(mapRecordFromSupabase('wallets', { id: 'w2', is_default: false }).is_default).toBe(0);
    });

    it('melengkapi kolom sharing yang belum terisi', () => {
        const sharedAt = 1_700_000_000_000;
        const pushed = mapRecordToSupabase('wallet_goals_shared', { shared_at: sharedAt });

        expect(pushed.created_at).toBe(sharedAt);
        expect(pushed.updated_at).toBe(sharedAt);
        expect(pushed.permission_level).toBe('read_write');
    });

    it('mempertahankan kolom sharing yang sudah terisi', () => {
        const pushed = mapRecordToSupabase('wallet_goals_shared', {
            shared_at: 1,
            created_at: 2,
            updated_at: 3,
            permission_level: 'read_only',
        });

        expect(pushed.created_at).toBe(2);
        expect(pushed.updated_at).toBe(3);
        expect(pushed.permission_level).toBe('read_only');
    });

    it('melewatkan tabel tanpa konversi khusus', () => {
        const row = { id: 'd1', amount: 5000, note: null };
        expect(mapRecordToSupabase('debts', row)).toEqual(row);
        expect(mapRecordFromSupabase('debts', row)).toEqual(row);
        // Tidak memutasi objek asli.
        expect(mapRecordToSupabase('debts', row)).not.toBe(row);
    });
});

describe('isRowSyncableForRemoteWallet', () => {
    const set = new Set(['w1']);

    it('mengizinkan row tanpa wallet (personal)', () => {
        expect(isRowSyncableForRemoteWallet({ wallet_id: null }, set)).toBe(true);
        expect(isRowSyncableForRemoteWallet({}, set)).toBe(true);
    });

    it('mengizinkan row yang wallet-nya sudah ada di remote', () => {
        expect(isRowSyncableForRemoteWallet({ wallet_id: 'w1' }, set)).toBe(true);
    });

    it('menahan row yang wallet-nya belum ter-sinkron', () => {
        expect(isRowSyncableForRemoteWallet({ wallet_id: 'baru' }, set)).toBe(false);
    });
});

describe('getLastSyncTime / setLastSyncTime', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('mengembalikan 0 bila belum pernah tersinkron', async () => {
        mockAsyncStorage.getItem.mockResolvedValue(null);

        await expect(getLastSyncTime()).resolves.toBe(0);
        expect(mockAsyncStorage.getItem).toHaveBeenCalledWith('tabungin_last_sync_time');
    });

    it('menyimpan dan membaca kembali kursor waktu', async () => {
        mockAsyncStorage.getItem.mockResolvedValue(null);

        await setLastSyncTime(1_700_000_000_000);

        expect(mockAsyncStorage.setItem).toHaveBeenCalledWith('tabungin_last_sync_time', '1700000000000');

        mockAsyncStorage.getItem.mockResolvedValue('1700000000000');
        await expect(getLastSyncTime()).resolves.toBe(1_700_000_000_000);
    });

    it('menyimpan dan membaca kursor per tabel dengan cakupan userId', async () => {
        const key = getTableSyncCursorKey('user-1', 'transactions');
        expect(key).toBe('tabungin_last_sync_user-1_transactions');

        await setTableLastSyncTime('user-1', 'transactions', 1_700_000_123_000);
        expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(key, '1700000123000');

        mockAsyncStorage.getItem.mockResolvedValue('1700000123000');
        await expect(getTableLastSyncTime('user-1', 'transactions')).resolves.toBe(1_700_000_123_000);
    });
});

describe('pullChanges anti-overwrite, tombstone & pagination', () => {
    const mockGetDb = getInitializedDatabase as jest.Mock;
    const mockFrom = supabase.from as jest.Mock;
    const mockGetUser = supabase.auth.getUser as jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        mockAsyncStorage.getItem.mockResolvedValue(null);
        mockGetUser.mockResolvedValue({ data: { user: { id: 'user-42' } } });
    });

    it('tidak menimpa baris pending_create/pending_update/pending_delete dan memproses tombstone untuk baris synced', async () => {
        const localStatusById: Record<string, string> = {
            'tx-pending-create': 'pending_create',
            'tx-pending-update': 'pending_update',
            'tx-pending-delete': 'pending_delete',
            'tx-synced-update': 'synced',
            'tx-synced-tombstone': 'synced',
            'tx-pending-tombstone': 'pending_update',
        };

        const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
        const execAsync = jest.fn().mockResolvedValue(undefined);
        const getFirstAsync = jest.fn(async (_sql: string, params: string[]) => {
            const status = localStatusById[params[0]];
            return status ? { sync_status: status } : null;
        });
        const getAllAsync = jest.fn().mockResolvedValue([]);

        mockGetDb.mockResolvedValue({
            execAsync,
            runAsync,
            getFirstAsync,
            getAllAsync,
        });

        const remoteTransactions = [
            { id: 'tx-pending-create', type: 'expense', amount: 1000, category: 'food', note: 'remote', date: 10, created_at: 10, updated_at: 200 },
            { id: 'tx-pending-update', type: 'expense', amount: 2000, category: 'food', note: 'remote', date: 10, created_at: 10, updated_at: 210 },
            { id: 'tx-pending-delete', type: 'expense', amount: 3000, category: 'food', note: 'remote', date: 10, created_at: 10, updated_at: 220 },
            { id: 'tx-synced-update', type: 'expense', amount: 4000, category: 'food', note: 'updated', date: 10, created_at: 10, updated_at: 230, receipt_id: 'rcpt-1', source: 'ocr' },
            { id: 'tx-synced-tombstone', type: 'expense', amount: 5000, category: 'food', note: 'gone', date: 10, created_at: 10, updated_at: 240, deleted_at: 250 },
            { id: 'tx-pending-tombstone', type: 'expense', amount: 6000, category: 'food', note: 'local-dirty', date: 10, created_at: 10, updated_at: 245, deleted_at: 260 },
        ];

        mockFrom.mockImplementation((tableName: string) => {
            const chain: Record<string, jest.Mock> = {
                select: jest.fn(),
                gt: jest.fn(),
                order: jest.fn(),
                range: jest.fn(),
                in: jest.fn(),
            };
            chain.select.mockReturnValue(chain);
            chain.gt.mockReturnValue(chain);
            chain.order.mockReturnValue(chain);
            chain.in.mockResolvedValue({ data: [], error: null });
            chain.range.mockResolvedValue({
                data: tableName === 'transactions' ? remoteTransactions : [],
                error: null,
            });
            return chain;
        });

        await pullChanges();

        // Hanya tx-synced-update yang di-upsert, dan tx-synced-tombstone yang di-delete.
        // Baris pending_create / pending_update / pending_delete tidak boleh disentuh!
        const upsertCalls = runAsync.mock.calls.filter(([sql]) =>
            String(sql).includes('ON CONFLICT(id) DO UPDATE'),
        );
        expect(upsertCalls).toHaveLength(1);
        expect(upsertCalls[0][1]).toEqual(
            expect.arrayContaining(['tx-synced-update', 'rcpt-1', 'ocr']),
        );

        const deleteCalls = runAsync.mock.calls.filter(([sql]) =>
            String(sql).startsWith('DELETE FROM transactions'),
        );
        expect(deleteCalls).toHaveLength(1);
        expect(deleteCalls[0][1]).toEqual(['tx-synced-tombstone']);

        // Kursor per-tabel tersimpan dengan userId dan nilai maksimum marker (260).
        expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
            'tabungin_last_sync_user-42_transactions',
            '260',
        );
    });

    it('mempaginasi pull melampaui 500 baris hingga seluruh halaman selesai', async () => {
        const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
        const execAsync = jest.fn().mockResolvedValue(undefined);
        const getFirstAsync = jest.fn().mockResolvedValue(null);
        const getAllAsync = jest.fn().mockResolvedValue([]);

        mockGetDb.mockResolvedValue({
            execAsync,
            runAsync,
            getFirstAsync,
            getAllAsync,
        });

        const page1 = Array.from({ length: 500 }, (_, i) => ({
            id: `p-${i}`,
            user_id: 'user-42',
            name: `Profile ${i}`,
            icon: 'account',
            color: '#1DB954',
            created_at: 100 + i,
            updated_at: 100 + i,
        }));
        const page2 = [
            {
                id: 'p-500',
                user_id: 'user-42',
                name: 'Profile 500',
                icon: 'account',
                color: '#1DB954',
                created_at: 600,
                updated_at: 600,
            },
        ];

        const rangeCalls: Array<[number, number]> = [];
        mockFrom.mockImplementation((tableName: string) => {
            const chain: Record<string, jest.Mock> = {
                select: jest.fn(),
                gt: jest.fn(),
                order: jest.fn(),
                range: jest.fn(),
            };
            chain.select.mockReturnValue(chain);
            chain.gt.mockReturnValue(chain);
            chain.order.mockReturnValue(chain);
            chain.range.mockImplementation(async (from: number, to: number) => {
                if (tableName === 'profiles') {
                    rangeCalls.push([from, to]);
                    return { data: from === 0 ? page1 : page2, error: null };
                }
                return { data: [], error: null };
            });
            return chain;
        });

        await pullChanges();

        expect(rangeCalls).toEqual([
            [0, 499],
            [500, 999],
        ]);
        expect(runAsync).toHaveBeenCalledTimes(501);
        expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
            'tabungin_last_sync_user-42_profiles',
            '600',
        );
    });
});
