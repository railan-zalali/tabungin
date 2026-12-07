import { getInitializedDatabase } from './schema';
import { runInTransaction } from './transaction';
import { calculateNextOccurrence, type RecurringTransaction } from './recurringQueries';
import { insertTransaction } from './transactionQueries';

const MAX_CATCHUP_OCCURRENCES = 24;

/**
 * Memproses semua transaksi berulang yang jatuh tempo (termasuk catch-up jadwal
 * yang terlewat hingga maks 24 siklus per aturan per eksekusi) dan membuat transaksi aktual.
 */
export async function processDueRecurringTransactions(userId: string): Promise<number> {
    const db = await getInitializedDatabase();
    const now = Date.now();
    let generatedCount = 0;

    // Ambil transaksi berulang yang aktif dan sudah masuk waktunya (next_occurrence <= now)
    const dueRecurring = await db.getAllAsync<RecurringTransaction>(
        `SELECT * FROM recurring_transactions
         WHERE user_id = ? AND is_active = 1 AND sync_status != 'pending_delete' AND next_occurrence <= ?
         ORDER BY next_occurrence ASC`,
        [userId, now]
    );

    if (dueRecurring.length === 0) return 0;

    await runInTransaction(db, async () => {
        for (const recurring of dueRecurring) {
            let currentOccurrence = recurring.next_occurrence;
            let lastGenerated = recurring.last_generated_at;
            let deactivated = false;
            let occurrencesProcessed = 0;

            while (currentOccurrence <= now && occurrencesProcessed < MAX_CATCHUP_OCCURRENCES) {
                // Jika ada end_date dan jadwal ini sudah melampauinya, nonaktifkan aturan
                if (recurring.end_date && currentOccurrence > recurring.end_date) {
                    deactivated = true;
                    break;
                }

                // Generate transaksi (insertTransaction akan gabung ke transaksi aktif via runInTransaction)
                await insertTransaction({
                    wallet_id: recurring.wallet_id || null,
                    category: recurring.category,
                    amount: recurring.amount,
                    type: recurring.type,
                    note: recurring.note ? `[Auto] ${recurring.note}` : '[Auto] Transaksi Rutin',
                    date: currentOccurrence,
                    source: 'recurring',
                });

                generatedCount++;
                occurrencesProcessed++;
                lastGenerated = currentOccurrence;

                // Hitung jadwal berikutnya dari occurrence yang baru dibuat
                const nextOccurrence = calculateNextOccurrence({
                    ...recurring,
                    last_generated_at: currentOccurrence,
                });

                if (nextOccurrence <= currentOccurrence) {
                    // Guard terhadap infinite loop jika jadwal tidak maju
                    deactivated = true;
                    break;
                }

                currentOccurrence = nextOccurrence;
            }

            if (recurring.end_date && currentOccurrence > recurring.end_date) {
                deactivated = true;
            }

            // Update recurring_transactions sekali per aturan setelah catch-up selesai
            await db.runAsync(
                `UPDATE recurring_transactions
                 SET last_generated_at = ?, next_occurrence = ?, is_active = ?, updated_at = ?,
                 sync_status = CASE WHEN sync_status = 'pending_create' THEN 'pending_create' ELSE 'pending_update' END
                 WHERE id = ?`,
                [lastGenerated, currentOccurrence, deactivated ? 0 : 1, now, recurring.id]
            );
        }
    });

    return generatedCount;
}
