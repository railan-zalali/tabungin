// Handle payload Supabase Realtime -> SQLite.
// Diekstrak dari database/sync.ts.
import { getInitializedDatabase } from '../schema';
import { runInTransaction } from '../transaction';
import { SYNC_TABLES } from './syncTables';
import { mapRecordFromSupabase } from './syncUtils';
import { buildSafeUpsertStatement, pullChanges } from './pullChanges';
import { runSerializedSyncTask } from './syncQueue';

/**
 * Handle payload dari Supabase Realtime
 * @returns boolean true jika ada perubahan data lokal, false jika tidak
 */
export async function handleRealtimePayload(tableName: string, payload: any): Promise<boolean> {
    const db = await getInitializedDatabase();
    const tableDef = SYNC_TABLES.find((t) => t.tableName === tableName);
    if (!tableDef) return false;

    try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            if (!row || !row.id) return false;

            // Filter: jangan timpa baris lokal yang masih memiliki perubahan pending
            // (pending_create, pending_update, atau pending_delete)
            const existing = await db.getFirstAsync<{ sync_status: string }>(
                `SELECT sync_status FROM ${tableName} WHERE id = ?`,
                [row.id],
            );
            if (existing && existing.sync_status !== 'synced') {
                return false;
            }

            // Tangani soft-delete tombstone dari event UPDATE
            if (row.deleted_at != null) {
                await runInTransaction(db, async () => {
                    await db.runAsync(
                        `DELETE FROM ${tableName} WHERE id = ? AND sync_status = 'synced'`,
                        [row.id],
                    );
                });
                return true;
            }

            // [SELF-HEALING] Jika transaksi/tabungan/budget/utang perlu wallet tapi walletnya belum ada
            if (['transactions', 'saving_goals', 'budgets', 'debts'].includes(tableName) && row.wallet_id) {
                const existingWallet = await db.getFirstAsync(`SELECT id FROM wallets WHERE id = ?`, [
                    row.wallet_id,
                ]);
                if (!existingWallet) {
                    console.log(`[Realtime] Parent wallet not found locally. Triggering serialized pull...`);
                    await runSerializedSyncTask(() => pullChanges());
                    return true;
                }
            }

            const localRow = mapRecordFromSupabase(tableName, row);
            const { sql: upsertSql, syncColumns } = buildSafeUpsertStatement(tableDef);
            const values = syncColumns.map((col) => localRow[col] ?? null);

            await runInTransaction(db, async () => {
                await db.runAsync(upsertSql, values);
            });
            return true;
        }

        if (payload.eventType === 'DELETE') {
            const row = payload.old;
            if (!row || !row.id) return false;

            const existing = await db.getFirstAsync<{ sync_status: string }>(
                `SELECT sync_status FROM ${tableName} WHERE id = ?`,
                [row.id],
            );
            if (existing && existing.sync_status !== 'synced') {
                return false;
            }

            await runInTransaction(db, async () => {
                await db.runAsync(
                    `DELETE FROM ${tableName} WHERE id = ? AND sync_status = 'synced'`,
                    [row.id],
                );
            });
            return true;
        }
    } catch (e) {
        console.error(`[Realtime] Error handling payload for ${tableName}:`, e);
    }
    return false;
}
