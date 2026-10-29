// Query database untuk tabel `receipts` (fitur OCR struk).
//
// Tabel ini menyimpan teks mentah OCR dan hasil ekstraksi. Penghapusan
// mengikuti pola tabel sync lain: baris yang belum pernah dikirim ke server
// dihapus permanen, baris yang sudah tersinkron ditandai `pending_delete`.
import "react-native-get-random-values";
import { v4 as uuidv4 } from "uuid";
import { getInitializedDatabase } from "./schema";
import type { OcrProcessingStatus, Receipt } from "../types/ocr";

export interface CreateReceiptInput {
    image_uri?: string | null;
    image_uri_remote?: string | null;
    raw_text?: string;
    ocr_confidence?: number;
    extracted_amount?: number | null;
    extracted_date?: number | null;
    extracted_merchant?: string | null;
    extracted_category?: string | null;
    processing_status?: OcrProcessingStatus;
    profile_id?: string | null;
    transaction_id?: string | null;
}

const RECEIPT_UPDATABLE_FIELDS: ReadonlySet<string> = new Set([
    "transaction_id",
    "image_uri",
    "image_uri_remote",
    "raw_text",
    "ocr_confidence",
    "extracted_amount",
    "extracted_date",
    "extracted_merchant",
    "extracted_category",
    "processing_status",
    "profile_id",
]);

function clampConfidence(value: number | undefined): number {
    if (!Number.isFinite(value ?? NaN)) return 0;
    return Math.max(0, Math.min(100, Number(value)));
}

/**
 * Simpan satu struk. Status default `pending`; store OCR akan mengubahnya
 * menjadi `processing`/`done`/`failed` mengikuti hasil pipeline.
 */
export async function insertReceipt(input: CreateReceiptInput): Promise<Receipt> {
    const db = await getInitializedDatabase();
    const id = uuidv4();
    const now = Date.now();
    const receipt: Receipt = {
        id,
        transaction_id: input.transaction_id ?? null,
        image_uri: input.image_uri ?? null,
        image_uri_remote: input.image_uri_remote ?? null,
        raw_text: input.raw_text ?? "",
        ocr_confidence: clampConfidence(input.ocr_confidence),
        extracted_amount: input.extracted_amount ?? null,
        extracted_date: input.extracted_date ?? null,
        extracted_merchant: input.extracted_merchant ?? null,
        extracted_category: input.extracted_category ?? null,
        processing_status: input.processing_status ?? "pending",
        created_at: now,
        updated_at: now,
        sync_status: "pending_create",
        profile_id: input.profile_id ?? null,
    };

    await db.runAsync(
        `INSERT INTO receipts (
            id, transaction_id, image_uri, image_uri_remote, raw_text, ocr_confidence,
            extracted_amount, extracted_date, extracted_merchant, extracted_category,
            processing_status, created_at, updated_at, sync_status, profile_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            receipt.id,
            receipt.transaction_id,
            receipt.image_uri,
            receipt.image_uri_remote,
            receipt.raw_text,
            receipt.ocr_confidence,
            receipt.extracted_amount,
            receipt.extracted_date,
            receipt.extracted_merchant,
            receipt.extracted_category,
            receipt.processing_status,
            receipt.created_at,
            receipt.updated_at,
            receipt.sync_status,
            receipt.profile_id,
        ],
    );

    return receipt;
}

export async function fetchReceiptById(id: string): Promise<Receipt | null> {
    const db = await getInitializedDatabase();
    return db.getFirstAsync<Receipt>(
        "SELECT * FROM receipts WHERE id = ? AND sync_status != 'pending_delete'",
        [id],
    );
}

export async function fetchReceiptByTransactionId(transactionId: string): Promise<Receipt | null> {
    const db = await getInitializedDatabase();
    return db.getFirstAsync<Receipt>(
        `SELECT * FROM receipts
         WHERE transaction_id = ? AND sync_status != 'pending_delete'
         ORDER BY created_at DESC LIMIT 1`,
        [transactionId],
    );
}

export async function fetchRecentReceipts(limit = 5): Promise<Receipt[]> {
    const db = await getInitializedDatabase();
    return db.getAllAsync<Receipt>(
        `SELECT * FROM receipts
         WHERE sync_status != 'pending_delete'
         ORDER BY created_at DESC LIMIT ?`,
        [limit],
    );
}

/**
 * Update field struk. Hanya kolom whitelist yang bisa diubah.
 * Baris `pending_create` tetap `pending_create` sampai server menerimanya.
 */
export async function updateReceipt(
    id: string,
    updates: Partial<Omit<Receipt, "id" | "created_at" | "sync_status">>,
): Promise<void> {
    const db = await getInitializedDatabase();
    const safeEntries = Object.entries(updates).filter(([key]) => RECEIPT_UPDATABLE_FIELDS.has(key));
    if (safeEntries.length === 0) return;

    const current = await db.getFirstAsync<{ sync_status: string }>(
        "SELECT sync_status FROM receipts WHERE id = ?",
        [id],
    );
    if (!current) return;

    const fields = safeEntries.map(([key]) => `${key} = ?`);
    const values: (string | number | null)[] = safeEntries.map(([, value]) => {
        if (typeof value === "number" && Number.isNaN(value)) return null;
        return value as string | number | null;
    });

    const nextStatus = current.sync_status === "pending_create" ? "pending_create" : "pending_update";

    await db.runAsync(
        `UPDATE receipts SET ${fields.join(", ")}, sync_status = ?, updated_at = ? WHERE id = ?`,
        [...values, nextStatus, Date.now(), id],
    );
}

/**
 * Hubungkan struk dengan transaksi yang baru disimpan. Kedua sisi diperbarui
 * dalam satu transaksi database agar tidak ada tautan setengah jadi.
 */
export async function linkReceiptToTransaction(
    receiptId: string,
    transactionId: string,
): Promise<void> {
    const db = await getInitializedDatabase();
    const now = Date.now();

    await db.withTransactionAsync(async () => {
        const receipt = await db.getFirstAsync<{ sync_status: string }>(
            "SELECT sync_status FROM receipts WHERE id = ?",
            [receiptId],
        );

        await db.runAsync(
            `UPDATE receipts
             SET transaction_id = ?, processing_status = 'done', sync_status = ?, updated_at = ?
             WHERE id = ?`,
            [transactionId, receipt?.sync_status === "synced" ? "pending_update" : "pending_create", now, receiptId],
        );

        await db.runAsync(
            `UPDATE transactions
             SET receipt_id = ?, source = 'ocr', sync_status = CASE
                    WHEN sync_status = 'pending_create' THEN 'pending_create'
                    ELSE 'pending_update'
                 END,
                 updated_at = ?
             WHERE id = ?`,
            [receiptId, now, transactionId],
        );
    });
}

export async function markReceiptFailed(id: string, rawText = ""): Promise<void> {
    await updateReceipt(id, {
        processing_status: "failed",
        raw_text: rawText,
        ocr_confidence: 0,
    });
}

export async function setReceiptRemoteUri(id: string, remoteUri: string | null): Promise<void> {
    await updateReceipt(id, { image_uri_remote: remoteUri });
}

/** Hapus referensi gambar lokal tanpa menghapus baris/teks OCR. */
export async function clearReceiptImage(id: string): Promise<void> {
    await updateReceipt(id, { image_uri: null });
}

/**
 * Hapus struk. Baris yang belum pernah tersinkron dihapus permanen; baris
 * yang sudah ada di server ditandai `pending_delete` agar ikut terhapus di
 * remote saat sync berikutnya.
 */
export async function deleteReceipt(id: string): Promise<void> {
    const db = await getInitializedDatabase();
    const current = await db.getFirstAsync<{ sync_status: string }>(
        "SELECT sync_status FROM receipts WHERE id = ?",
        [id],
    );
    if (!current) return;

    if (current.sync_status === "pending_create") {
        await db.runAsync("DELETE FROM receipts WHERE id = ?", [id]);
        return;
    }

    await db.runAsync(
        "UPDATE receipts SET sync_status = 'pending_delete', updated_at = ? WHERE id = ?",
        [Date.now(), id],
    );
}

/**
 * Ambil struk yang lebih tua dari batas waktu untuk auto-purge gambar.
 * Mengembalikan URI gambar agar pemanggil bisa menghapus file fisiknya.
 */
export async function fetchReceiptImagesOlderThan(cutoff: number): Promise<Receipt[]> {
    const db = await getInitializedDatabase();
    return db.getAllAsync<Receipt>(
        `SELECT * FROM receipts
         WHERE image_uri IS NOT NULL AND created_at < ? AND sync_status != 'pending_delete'`,
        [cutoff],
    );
}

export async function countReceipts(): Promise<number> {
    const db = await getInitializedDatabase();
    const row = await db.getFirstAsync<{ count: number }>("SELECT COUNT(*) as count FROM receipts");
    return row?.count ?? 0;
}
