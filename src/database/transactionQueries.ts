// Query database untuk tabel transactions
import { getInitializedDatabase } from "./schema";
import { runInTransaction } from "./transaction";
import type {
  Transaction,
  TransactionInput,
  TransactionFilter,
  DailySummary,
  MonthlySummary,
  CategorySummary,
} from "../types/transaction";
import { startOfDay, endOfDay, startOfMonth } from "../utils/date";
import "react-native-get-random-values";
import { v4 as uuidv4 } from "uuid";

function applyAccessibleTransactionScope(
  query: string,
  params: (string | number)[],
  profileId?: string,
  userEmail?: string,
): string {
  if (profileId && userEmail) {
    query += ` AND (
      wallet_id IN (
        SELECT id
        FROM wallets
        WHERE sync_status != 'pending_delete'
          AND (
            profile_id = ?
            OR id IN (
              SELECT wallet_id
              FROM wallet_members
              WHERE lower(user_email) = lower(?)
                AND status = 'active'
                AND sync_status != 'pending_delete'
            )
          )
      )
      OR (wallet_id IS NULL AND profile_id = ?)
    )`;
    params.push(profileId, userEmail, profileId);
  } else if (profileId) {
    query += " AND profile_id = ?";
    params.push(profileId);
  }

  return query;
}

async function adjustWalletBalance(
  db: Awaited<ReturnType<typeof getInitializedDatabase>>,
  walletId: string,
  delta: number,
  updatedAt: number,
): Promise<void> {
  const wallet = await db.getFirstAsync<{ balance: number; sync_status: string }>(
    "SELECT balance, sync_status FROM wallets WHERE id = ?",
    [walletId],
  );
  if (!wallet) return;

  const nextBalance = Number(wallet.balance ?? 0) + delta;
  const nextSyncStatus =
    wallet.sync_status === "pending_create" ? "pending_create" : "pending_update";

  await db.runAsync(
    "UPDATE wallets SET balance = ?, sync_status = ?, updated_at = ? WHERE id = ?",
    [nextBalance, nextSyncStatus, updatedAt, walletId],
  );
}

async function applyTransactionBalanceEffect(
  db: Awaited<ReturnType<typeof getInitializedDatabase>>,
  tx: {
    type: Transaction["type"];
    amount: number;
    wallet_id?: string | null;
    to_wallet_id?: string | null;
  },
  direction: 1 | -1,
  updatedAt: number,
): Promise<void> {
  if (tx.type === "transfer") {
    if (tx.wallet_id) {
      await adjustWalletBalance(db, tx.wallet_id, -tx.amount * direction, updatedAt);
    }
    if (tx.to_wallet_id) {
      await adjustWalletBalance(db, tx.to_wallet_id, tx.amount * direction, updatedAt);
    }
    return;
  }

  if (tx.wallet_id) {
    const baseDelta = tx.type === "income" ? tx.amount : -tx.amount;
    await adjustWalletBalance(db, tx.wallet_id, baseDelta * direction, updatedAt);
  }
}

function validateTransferWallets(
  walletId?: string | null,
  toWalletId?: string | null,
): void {
  const fromId = walletId?.trim() || "";
  const destId = toWalletId?.trim() || "";
  if (!fromId || !destId) {
    throw new Error("Transfer memerlukan dompet asal dan dompet tujuan.");
  }
  if (fromId === destId) {
    throw new Error("Dompet asal dan dompet tujuan tidak boleh sama.");
  }
}

/**
 * Tambah transaksi baru (termasuk transfer antar-dompet 2-dompet secara atomik)
 */
export async function insertTransaction(
  data: TransactionInput,
): Promise<Transaction> {
  const isTransfer = data.type === "transfer";
  if (isTransfer) {
    validateTransferWallets(data.wallet_id, data.to_wallet_id);
  }

  const resolvedCategory = isTransfer ? data.category?.trim() || "transfer" : data.category;
  const resolvedToWalletId = isTransfer ? (data.to_wallet_id?.trim() ?? null) : null;
  const source = data.source ?? "manual";
  const db = await getInitializedDatabase();
  const id = uuidv4();
  const created_at = Date.now();
  const updated_at = created_at;
  const sync_status = "pending_create";
  let resolvedProfileId = data.profile_id || null;

  if (data.wallet_id) {
    const wallet = await db.getFirstAsync<{ profile_id: string | null }>(
      "SELECT profile_id FROM wallets WHERE id = ?",
      [data.wallet_id],
    );
    if (wallet?.profile_id) {
      resolvedProfileId = wallet.profile_id;
    }
  }

  await runInTransaction(db, async () => {
    await db.runAsync(
      "INSERT INTO transactions (id, type, amount, category, note, date, created_at, updated_at, sync_status, wallet_id, to_wallet_id, profile_id, receipt_id, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        id,
        data.type,
        data.amount,
        resolvedCategory,
        data.note || null,
        data.date,
        created_at,
        updated_at,
        sync_status,
        data.wallet_id || null,
        resolvedToWalletId,
        resolvedProfileId,
        data.receipt_id || null,
        source,
      ],
    );

    // Update saldo wallet (pertahankan pending_create bila dompet belum tersinkron)
    await applyTransactionBalanceEffect(
      db,
      {
        type: data.type,
        amount: data.amount,
        wallet_id: data.wallet_id || null,
        to_wallet_id: resolvedToWalletId,
      },
      1,
      updated_at,
    );
  });

  return {
    id,
    created_at,
    ...data,
    category: resolvedCategory,
    to_wallet_id: resolvedToWalletId,
    source,
    profile_id: resolvedProfileId || undefined,
  };
}

/**
 * Ambil semua transaksi dengan filter opsional
 */
export type TransactionQueryFilter = TransactionFilter & {
  userEmail?: string;
  limit?: number;
  offset?: number;
};

/**
 * Susun klausul WHERE beserta parameternya untuk semua bacaan transaksi.
 * Dipakai bersama oleh fetchTransactions() dan fetchTransactionsTotals()
 * supaya daftar baris dan ringkasannya tidak pernah membaca cakupan berbeda.
 */
function buildTransactionsWhere(filter?: TransactionQueryFilter): {
  where: string;
  params: (string | number)[];
} {
  let where = " WHERE sync_status != 'pending_delete'";
  const params: (string | number)[] = [];

  if (filter?.type && filter.type !== "all") {
    where += " AND type = ?";
    params.push(filter.type);
  }

  if (filter?.period) {
    const now = Date.now();
    const today = new Date();
    if (filter.period === "today") {
      where += " AND date >= ? AND date <= ?";
      params.push(startOfDay(today).getTime(), endOfDay(today).getTime());
    } else if (filter.period === "week") {
      const weekAgo = new Date(today);
      weekAgo.setDate(today.getDate() - 7);
      where += " AND date >= ?";
      params.push(weekAgo.getTime());
    } else if (filter.period === "month") {
      where += " AND date >= ?";
      params.push(startOfMonth().getTime());
    } else if (filter.period === "custom" && filter.startDate && filter.endDate) {
      where += " AND date >= ? AND date <= ?";
      params.push(filter.startDate, filter.endDate);
    }
  }

  if (filter?.searchQuery) {
    where += " AND (note LIKE ? OR category LIKE ?)";
    const s = `%${filter.searchQuery}%`;
    params.push(s, s);
  }

  where = applyAccessibleTransactionScope(where, params, filter?.profile_id, filter?.userEmail);

  return { where, params };
}

export async function fetchTransactions(filter?: TransactionQueryFilter): Promise<Transaction[]> {
  const db = await getInitializedDatabase();
  const { where, params } = buildTransactionsWhere(filter);

  let query = "SELECT * FROM transactions" + where + " ORDER BY date DESC, created_at DESC";

  // Pagination opsional (§6.4): default tetap mengambil semua baris agar
  // perilaku pemanggil lama tidak berubah. `offset` hanya dipakai bersama
  // `limit`, karena urutan halaman ditentukan oleh ORDER BY di atas.
  if (filter?.limit != null) {
    query += " LIMIT ?";
    params.push(filter.limit);
    if (filter.offset) {
      query += " OFFSET ?";
      params.push(filter.offset);
    }
  }

  return await db.getAllAsync<Transaction>(query, params);
}

export interface TransactionTotals {
  count: number;
  totalIncome: number;
  totalExpense: number;
}

/**
 * Ringkasan daftar transaksi (jumlah + total pemasukan/pengeluaran) dihitung
 * langsung oleh SQL. Terpisah dari baris yang dimuat sehingga angka di layar
 * tetap utuh walaupun daftarnya dipaginasi.
 */
export async function fetchTransactionsTotals(
  filter?: TransactionQueryFilter,
): Promise<TransactionTotals> {
  const db = await getInitializedDatabase();
  const { where, params } = buildTransactionsWhere(filter);

  const rows = await db.getAllAsync<{ type: string; total: number; count: number }>(
    "SELECT type, COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM transactions" +
      where +
      " AND type != 'transfer' GROUP BY type",
    params,
  );

  const totals: TransactionTotals = { count: 0, totalIncome: 0, totalExpense: 0 };
  for (const row of rows) {
    if (row.type === "income") {
      totals.count += Number(row.count ?? 0);
      totals.totalIncome += Number(row.total ?? 0);
    } else if (row.type === "expense") {
      totals.count += Number(row.count ?? 0);
      totals.totalExpense += Number(row.total ?? 0);
    }
  }

  return totals;
}

/**
 * Ambil satu transaksi berdasarkan ID dengan scope akses user yang sama
 */
export async function fetchTransactionById(
  id: string,
  profileId?: string,
  userEmail?: string,
): Promise<Transaction | null> {
  const db = await getInitializedDatabase();
  let query = "SELECT * FROM transactions WHERE id = ? AND sync_status != 'pending_delete'";
  const params: (string | number)[] = [id];

  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);

  return await db.getFirstAsync<Transaction>(query, params);
}

/**
 * Ambil 5 transaksi terbaru
 */
export async function fetchRecentTransactions(
  limit = 5,
  profileId?: string,
  userEmail?: string,
): Promise<Transaction[]> {
  const db = await getInitializedDatabase();
  let query = "SELECT * FROM transactions WHERE sync_status != 'pending_delete'";
  const params: any[] = [];

  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);

  query += " ORDER BY date DESC, created_at DESC LIMIT ?";
  params.push(limit);

  return await db.getAllAsync<Transaction>(query, params);
}

/**
 * Ambil tanggal transaksi untuk menghitung streak pencatatan (Konsep C §C.1.6).
 * Hanya perlu kolom `date`; komponen yang lain tidak ikut terbawa.
 */
export async function fetchTransactionDates(
  profileId?: string,
  userEmail?: string,
): Promise<number[]> {
  const db = await getInitializedDatabase();
  let query = "SELECT date FROM transactions WHERE sync_status != 'pending_delete'";
  const params: any[] = [];

  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);

  const rows = await db.getAllAsync<{ date: number }>(query, params);
  return rows.map((row) => row.date);
}

/**
 * Hapus transaksi berdasarkan ID
 * Menandai status sebagai pending_delete untuk disinkronkan
 */
export async function deleteTransaction(id: string): Promise<void> {
  const db = await getInitializedDatabase();

  // Cek status sync dan data transaksi dulu
  const current = await db.getFirstAsync<{
    sync_status: string;
    wallet_id: string | null;
    to_wallet_id: string | null;
    type: Transaction["type"];
    amount: number;
  }>(
    "SELECT sync_status, wallet_id, to_wallet_id, type, amount FROM transactions WHERE id = ?",
    [id],
  );

  if (!current) return;

  await runInTransaction(db, async () => {
    const now = Date.now();
    // Revert saldo wallet (1 dompet untuk income/expense, 2 dompet untuk transfer)
    await applyTransactionBalanceEffect(db, current, -1, now);

    if (current.sync_status === "pending_create") {
      // Belum pernah disync ke server, aman untuk hard delete
      await db.runAsync("DELETE FROM transactions WHERE id = ?", [id]);
    } else {
      // Soft delete: tandai untuk dihapus saat sync berikutnya
      await db.runAsync(
        "UPDATE transactions SET sync_status = 'pending_delete', updated_at = ? WHERE id = ?",
        [now, id],
      );
    }
  });
}

/**
 * Update transaksi
 * Hanya kolom yang ada di whitelist yang boleh diupdate (mencegah SQL injection)
 */
const TRANSACTION_UPDATABLE_FIELDS: ReadonlySet<string> = new Set([
  "type",
  "amount",
  "category",
  "note",
  "date",
  "wallet_id",
  "to_wallet_id",
  "profile_id",
  "receipt_id",
  "source",
]);

export async function updateTransaction(
  id: string,
  data: Partial<TransactionInput>,
): Promise<void> {
  const db = await getInitializedDatabase();
  const safeEntries = Object.entries(data).filter(([key]) => TRANSACTION_UPDATABLE_FIELDS.has(key));
  if (safeEntries.length === 0) return;

  const current = await db.getFirstAsync<{
    type: Transaction["type"];
    amount: number;
    category: string;
    wallet_id: string | null;
    to_wallet_id: string | null;
    profile_id: string | null;
    sync_status: string;
  }>(
    "SELECT type, amount, category, wallet_id, to_wallet_id, profile_id, sync_status FROM transactions WHERE id = ?",
    [id],
  );
  if (!current) return;

  const nextType = data.type ?? current.type;
  const nextToWalletId =
    nextType === "transfer"
      ? data.to_wallet_id !== undefined
        ? (data.to_wallet_id?.trim() || null)
        : current.to_wallet_id
      : null;

  const nextCategory =
    nextType === "transfer"
      ? (data.category !== undefined ? data.category.trim() : current.category?.trim()) || "transfer"
      : (data.category ?? current.category);

  const nextTransaction = {
    ...current,
    ...data,
    type: nextType,
    category: nextCategory,
    wallet_id: data.wallet_id !== undefined ? (data.wallet_id ?? null) : current.wallet_id,
    to_wallet_id: nextToWalletId,
    profile_id: data.profile_id !== undefined ? (data.profile_id ?? null) : current.profile_id,
  };

  if (nextTransaction.type === "transfer") {
    validateTransferWallets(nextTransaction.wallet_id, nextTransaction.to_wallet_id);
  }

  if (nextTransaction.wallet_id) {
    const wallet = await db.getFirstAsync<{ profile_id: string | null }>(
      "SELECT profile_id FROM wallets WHERE id = ?",
      [nextTransaction.wallet_id],
    );
    if (wallet) {
      nextTransaction.profile_id = wallet.profile_id;
    }
  }

  // Cek apakah transaksi ini pending_create, jika ya biarkan pending_create, jika tidak ubah jadi pending_update
  let newStatus = "pending_update";
  if (current.sync_status === "pending_create") {
    newStatus = "pending_create";
  }

  const balanceAffectsWallet =
    current.wallet_id !== nextTransaction.wallet_id ||
    current.to_wallet_id !== nextTransaction.to_wallet_id ||
    current.amount !== nextTransaction.amount ||
    current.type !== nextTransaction.type;

  const mappedEntries: Array<readonly [string, unknown]> = safeEntries.map(([key]) => {
    if (key === "wallet_id") return [key, nextTransaction.wallet_id] as const;
    if (key === "to_wallet_id") return [key, nextTransaction.to_wallet_id] as const;
    if (key === "category") return [key, nextTransaction.category] as const;
    if (key === "profile_id") return [key, nextTransaction.profile_id] as const;
    return [key, nextTransaction[key as keyof typeof nextTransaction]] as const;
  });

  if (
    !mappedEntries.some(([key]) => key === "to_wallet_id") &&
    nextTransaction.to_wallet_id !== current.to_wallet_id
  ) {
    mappedEntries.push(["to_wallet_id", nextTransaction.to_wallet_id]);
  }
  if (
    !mappedEntries.some(([key]) => key === "category") &&
    nextTransaction.category !== current.category
  ) {
    mappedEntries.push(["category", nextTransaction.category]);
  }
  if (
    !mappedEntries.some(([key]) => key === "profile_id") &&
    nextTransaction.profile_id !== current.profile_id
  ) {
    mappedEntries.push(["profile_id", nextTransaction.profile_id]);
  }

  const fields = mappedEntries.map(([key]) => `${key} = ?`).join(", ");

  await runInTransaction(db, async () => {
    const now = Date.now();
    if (balanceAffectsWallet) {
      await applyTransactionBalanceEffect(db, current, -1, now);
    }

    const values = [...mappedEntries.map(([, val]) => val), newStatus, now, id];
    await db.runAsync(
      `UPDATE transactions SET ${fields}, sync_status = ?, updated_at = ? WHERE id = ?`,
      values as (string | number | null)[],
    );

    if (balanceAffectsWallet) {
      await applyTransactionBalanceEffect(db, nextTransaction, 1, now);
    }
  });
}

/**
 * Hitung ringkasan bulan ini (mengecualikan transfer)
 */
export async function fetchMonthlySummary(profileId?: string, userEmail?: string): Promise<{
  totalIncome: number;
  totalExpense: number;
}> {
  const db = await getInitializedDatabase();
  const start = startOfMonth().getTime();
  const params: (string | number)[] = [start];
  let query =
    "SELECT type, COALESCE(SUM(amount), 0) as total FROM transactions WHERE sync_status != 'pending_delete' AND type != 'transfer' AND date >= ?";
  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);
  query += " GROUP BY type";

  const rows = await db.getAllAsync<{ type: string; total: number }>(query, params);

  let totalIncome = 0;
  let totalExpense = 0;
  for (const row of rows) {
    if (row.type === "income") totalIncome += Number(row.total ?? 0);
    else if (row.type === "expense") totalExpense += Number(row.total ?? 0);
  }

  return { totalIncome, totalExpense };
}

/**
 * Hitung ringkasan per kategori untuk laporan (mengecualikan transfer)
 */
export async function fetchCategorySummary(
  type: "expense" | "income",
  startDate: number,
  endDate: number,
  profileId?: string,
  userEmail?: string,
): Promise<CategorySummary[]> {
  const db = await getInitializedDatabase();
  let query = `SELECT category, SUM(amount) as total, COUNT(*) as count
     FROM transactions
     WHERE type = ? AND type != 'transfer' AND date >= ? AND date <= ?`;
  const params: any[] = [type, startDate, endDate];

  query += " AND sync_status != 'pending_delete'";
  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);

  query += ` GROUP BY category ORDER BY total DESC`;

  const rows = await db.getAllAsync<{ category: string; total: number; count: number }>(
    query,
    params,
  );

  const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);

  return rows.map((r) => ({
    category: r.category,
    total: r.total,
    count: r.count,
    percentage: grandTotal > 0 ? (r.total / grandTotal) * 100 : 0,
  }));
}

/**
 * Ambil data per bulan untuk 6 bulan terakhir dalam satu query SQLite
 * (menggantikan 12 query berurutan, mengecualikan transfer).
 */
export async function fetchMonthlyData(profileId?: string, userEmail?: string): Promise<MonthlySummary[]> {
  const db = await getInitializedDatabase();
  const now = new Date();
  const buckets: MonthlySummary[] = [];
  const bucketByKey = new Map<string, MonthlySummary>();

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1, 0, 0, 0, 0);
    const entry: MonthlySummary = {
      month: d.getMonth() + 1,
      year: d.getFullYear(),
      totalIncome: 0,
      totalExpense: 0,
      balance: 0,
    };
    buckets.push(entry);
    bucketByKey.set(`${entry.year}-${entry.month}`, entry);
  }

  const windowStart = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0).getTime();
  const windowEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).getTime();

  let query =
    "SELECT type, amount, date FROM transactions WHERE sync_status != 'pending_delete' AND type != 'transfer' AND date >= ? AND date <= ?";
  const params: (string | number)[] = [windowStart, windowEnd];
  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);

  const rows = await db.getAllAsync<{ type: string; amount: number; date: number }>(query, params);

  for (const row of rows) {
    const d = new Date(row.date);
    const entry = bucketByKey.get(`${d.getFullYear()}-${d.getMonth() + 1}`);
    if (!entry) continue;
    if (row.type === "income") {
      entry.totalIncome += Number(row.amount ?? 0);
    } else if (row.type === "expense") {
      entry.totalExpense += Number(row.amount ?? 0);
    }
  }

  for (const entry of buckets) {
    entry.balance = entry.totalIncome - entry.totalExpense;
  }

  return buckets;
}

export interface CashflowRow {
  type: "income" | "expense";
  amount: number;
  date: number;
}

/**
 * Ambil deret arus kas (income & expense, mengecualikan transfer) langsung dari
 * SQLite untuk `days` hari terakhir (7 / 30 / 90 hari) dengan filter dompet opsional.
 */
export async function fetchCashflowSeries(
  days: number,
  walletId?: string | null,
  profileId?: string,
  userEmail?: string,
): Promise<CashflowRow[]> {
  const db = await getInitializedDatabase();
  const now = Date.now();
  const safeDays = Math.max(1, Math.floor(days));
  const from = now - safeDays * 24 * 60 * 60 * 1000;

  let query =
    "SELECT type, amount, date FROM transactions WHERE sync_status != 'pending_delete' AND type != 'transfer' AND date >= ? AND date <= ?";
  const params: (string | number)[] = [from, now];

  if (walletId) {
    query += " AND wallet_id = ?";
    params.push(walletId);
  }

  query = applyAccessibleTransactionScope(query, params, profileId, userEmail);
  query += " ORDER BY date ASC";

  const rows = await db.getAllAsync<{ type: string; amount: number; date: number }>(query, params);
  return rows
    .filter((row): row is CashflowRow => row.type === "income" || row.type === "expense")
    .map((row) => ({
      type: row.type,
      amount: Number(row.amount ?? 0),
      date: row.date,
    }));
}

