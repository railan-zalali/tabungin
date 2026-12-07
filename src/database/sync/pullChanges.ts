// PULL — ambil perubahan dari Supabase, plus penyimpanan kursor sync terakhir.
// Diekstrak dari database/sync.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import { getInitializedDatabase } from '../schema';
import { runInTransaction } from '../transaction';
import {
    SYNC_TABLES,
    unsupportedRemoteTables,
    shouldSkipRemoteTable,
    type SyncTable,
} from './syncTables';
import { mapRecordFromSupabase } from './syncUtils';
import type { SyncDb } from './syncTypes';

const LAST_SYNC_KEY = 'tabungin_last_sync_time';
const PAGE_SIZE = 500;

export function getTableSyncCursorKey(userId: string, tableName: string): string {
    return `tabungin_last_sync_${userId}_${tableName}`;
}

export async function getLastSyncTime(): Promise<number> {
    const raw = await AsyncStorage.getItem(LAST_SYNC_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
}

export async function setLastSyncTime(time: number): Promise<void> {
    await AsyncStorage.setItem(LAST_SYNC_KEY, time.toString());
}

export async function getTableLastSyncTime(userId: string, tableName: string): Promise<number> {
    const raw = await AsyncStorage.getItem(getTableSyncCursorKey(userId, tableName));
    return raw ? parseInt(raw, 10) || 0 : 0;
}

export async function setTableLastSyncTime(
    userId: string,
    tableName: string,
    time: number,
): Promise<void> {
    await AsyncStorage.setItem(getTableSyncCursorKey(userId, tableName), time.toString());
}

async function resolveCurrentUserId(): Promise<string | null> {
    try {
        const { data: userData } = await supabase.auth.getUser();
        if (userData?.user?.id) {
            return userData.user.id;
        }
        const { data: sessionData } = await supabase.auth.getSession();
        return sessionData?.session?.user?.id ?? null;
    } catch {
        return null;
    }
}

export function buildSafeUpsertStatement(table: SyncTable): {
    sql: string;
    syncColumns: string[];
} {
    const localOnly = new Set(table.localOnlyColumns ?? []);
    const syncColumns = table.columns.filter((col) => !localOnly.has(col));
    const columnsSql = syncColumns.join(', ');
    const placeholders = syncColumns.map(() => '?').join(', ');
    const updateAssignments = syncColumns
        .filter((col) => col !== 'id')
        .map((col) => `${col} = excluded.${col}`)
        .join(', ');

    const setClause = updateAssignments
        ? `${updateAssignments}, sync_status = 'synced'`
        : `sync_status = 'synced'`;

    return {
        syncColumns,
        sql: `INSERT INTO ${table.tableName} (${columnsSql}, sync_status) VALUES (${placeholders}, 'synced') ON CONFLICT(id) DO UPDATE SET ${setClause} WHERE ${table.tableName}.sync_status = 'synced'`,
    };
}

/**
 * PULL: Ambil perubahan dari Supabase dengan paginasi, kursor per tabel,
 * proteksi anti-overwrite untuk baris pending lokal, dan dukungan soft-delete tombstone.
 */
export async function pullChanges() {
    const db = await getInitializedDatabase();
    const userId = await resolveCurrentUserId();
    const legacyLastSync = await getLastSyncTime();
    let globalMaxUpdatedAt = legacyLastSync;

    for (const table of SYNC_TABLES) {
        if (unsupportedRemoteTables.has(table.tableName)) {
            continue;
        }

        try {
            const remoteUpdatedAtColumn = table.remoteUpdatedAtColumn ?? 'updated_at';
            const tableLastSync = userId
                ? await getTableLastSyncTime(userId, table.tableName)
                : legacyLastSync;

            // Paginasi loop agar >1000 baris tidak pernah terpotong
            const allRows: any[] = [];
            let offset = 0;
            let tableFailed = false;

            while (true) {
                const { data, error } = await supabase
                    .from(table.tableName)
                    .select('*')
                    .gt(remoteUpdatedAtColumn, tableLastSync)
                    .order(remoteUpdatedAtColumn, { ascending: true })
                    .range(offset, offset + PAGE_SIZE - 1);

                if (error) {
                    if (shouldSkipRemoteTable(table, error)) {
                        tableFailed = true;
                        break;
                    }
                    console.error(`Failed to pull ${table.tableName}:`, error);
                    tableFailed = true;
                    break;
                }

                if (!data || data.length === 0) {
                    break;
                }

                allRows.push(...data);

                if (data.length < PAGE_SIZE) {
                    break;
                }

                offset += PAGE_SIZE;
            }

            if (tableFailed || allRows.length === 0) {
                continue;
            }

            // [SELF-HEALING] Pastikan foreign key parent (wallet_id) ada di lokal sebelum insert
            // Karena shared wallet mungkin tidak ter-pull jika 'updated_at' nya lebih tua dari cursor
            if (['transactions', 'saving_goals', 'budgets', 'debts'].includes(table.tableName)) {
                const walletIds = [
                    ...new Set(
                        allRows
                            .filter((r: any) => r.deleted_at == null)
                            .map((r: any) => r.wallet_id)
                            .filter(Boolean),
                    ),
                ] as string[];
                if (walletIds.length > 0) {
                    await ensureLocalWalletsExist(db, walletIds);
                }
            }

            const { sql: upsertSql, syncColumns } = buildSafeUpsertStatement(table);
            let tableMaxUpdatedAt = tableLastSync;

            await runInTransaction(db, async () => {
                for (const row of allRows) {
                    const syncMarker = Math.max(
                        Number(row.deleted_at) || 0,
                        Number(row.updated_at) || 0,
                        Number(row[remoteUpdatedAtColumn]) || 0,
                        Number(row.created_at) || 0,
                    );

                    // Jangan pernah menimpa baris lokal yang masih memiliki perubahan pending
                    const existing = await db.getFirstAsync<{ sync_status: string }>(
                        `SELECT sync_status FROM ${table.tableName} WHERE id = ?`,
                        [row.id],
                    );

                    if (row.deleted_at != null) {
                        if (!existing || existing.sync_status === 'synced') {
                            await db.runAsync(
                                `DELETE FROM ${table.tableName} WHERE id = ? AND sync_status = 'synced'`,
                                [row.id],
                            );
                        }
                        if (syncMarker > tableMaxUpdatedAt) {
                            tableMaxUpdatedAt = syncMarker;
                        }
                        continue;
                    }

                    if (existing && existing.sync_status !== 'synced') {
                        // Pertahankan pending_create / pending_update / pending_delete lokal
                        if (syncMarker > tableMaxUpdatedAt) {
                            tableMaxUpdatedAt = syncMarker;
                        }
                        continue;
                    }

                    const localRow = mapRecordFromSupabase(table.tableName, row);
                    const values = syncColumns.map((col) => localRow[col] ?? null);

                    await db.runAsync(upsertSql, values);

                    if (syncMarker > tableMaxUpdatedAt) {
                        tableMaxUpdatedAt = syncMarker;
                    }
                }
            });

            // Perbarui kursor per tabel HANYA setelah transaksi tabel ini benar-benar sukses
            if (tableMaxUpdatedAt > tableLastSync) {
                if (userId) {
                    await setTableLastSyncTime(userId, table.tableName, tableMaxUpdatedAt);
                }
                if (tableMaxUpdatedAt > globalMaxUpdatedAt) {
                    globalMaxUpdatedAt = tableMaxUpdatedAt;
                }
            }
        } catch (e) {
            console.error(`Error processing pull for ${table.tableName}:`, e);
        }
    }

    if (globalMaxUpdatedAt > legacyLastSync) {
        await setLastSyncTime(globalMaxUpdatedAt);
    }
}

/**
 * Tarik wallet parent yang belum ada di lokal, agar foreign key
 * transaksi/tabungan/budget tidak rusak.
 */
async function ensureLocalWalletsExist(db: SyncDb, walletIds: string[]): Promise<void> {
    const placeholders = walletIds.map(() => '?').join(',');
    const existing = await db.getAllAsync<any>(
        `SELECT id FROM wallets WHERE id IN (${placeholders})`,
        walletIds,
    );
    const existingIds = new Set(existing.map((e: any) => e.id));
    const missingIds = walletIds.filter((id) => !existingIds.has(id));

    if (missingIds.length === 0) return;

    console.log(
        `[Sync] Menemukan wallet yang belum ada di lokal, menarik dari server...`,
        missingIds,
    );
    const { data: missingWallets } = await supabase
        .from('wallets')
        .select('*')
        .in('id', missingIds);

    if (!missingWallets || missingWallets.length === 0) return;

    const wTable = SYNC_TABLES.find((t) => t.tableName === 'wallets');
    if (!wTable) return;

    const { sql: upsertWalletSql, syncColumns } = buildSafeUpsertStatement(wTable);

    await runInTransaction(db, async () => {
        for (const w of missingWallets) {
            const existingWallet = await db.getFirstAsync<{ sync_status: string }>(
                'SELECT sync_status FROM wallets WHERE id = ?',
                [w.id],
            );
            if (existingWallet && existingWallet.sync_status !== 'synced') {
                continue;
            }
            const mappedW = mapRecordFromSupabase('wallets', w);
            const wValues = syncColumns.map((col) => mappedW[col] ?? null);
            await db.runAsync(upsertWalletSql, wValues);
        }
    });
}
