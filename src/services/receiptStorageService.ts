// Penyimpanan gambar struk: lokal (wajib) + Supabase Storage (opsional).
//
// Struktur lokal mengikuti PRD §4.8:
//   {documentDirectory}/receipts/{year}/{month}/{receiptId}.jpg
//
// Kebijakan retensi:
//   - gambar lama bisa dibersihkan tanpa menghapus teks/hasil OCR,
//   - kegagalan storage tidak boleh menggagalkan penyimpanan transaksi.
import * as FileSystem from "expo-file-system/legacy";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
    clearReceiptImage,
    fetchReceiptImagesOlderThan,
} from "../database/receiptQueries";

const RECEIPTS_DIR = `${FileSystem.documentDirectory ?? ""}receipts/`;
const STORAGE_BUCKET = "tabungin-receipts";

export interface ReceiptStorageResult {
    uri: string | null;
    saved: boolean;
}

function pad(value: number): string {
    return String(value).padStart(2, "0");
}

export function getReceiptFolder(date = Date.now()): string {
    const value = new Date(date);
    return `${RECEIPTS_DIR}${value.getFullYear()}/${pad(value.getMonth() + 1)}/`;
}

export function getReceiptImagePath(receiptId: string, date = Date.now()): string {
    return `${getReceiptFolder(date)}${receiptId}.jpg`;
}

/**
 * Salin gambar hasil capture ke folder struk permanen.
 * Mengembalikan `saved: false` bila penyalinan gagal agar pemanggil bisa
 * tetap menyimpan hasil OCR tanpa gambar.
 */
export async function persistReceiptImage(
    sourceUri: string,
    receiptId: string,
    date = Date.now(),
): Promise<ReceiptStorageResult> {
    if (!sourceUri) return { uri: null, saved: false };

    try {
        const folder = getReceiptFolder(date);
        const info = await FileSystem.getInfoAsync(folder);
        if (!info.exists) {
            await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
        }

        const targetUri = getReceiptImagePath(receiptId, date);
        if (sourceUri === targetUri) {
            return { uri: targetUri, saved: true };
        }

        await FileSystem.copyAsync({ from: sourceUri, to: targetUri });
        return { uri: targetUri, saved: true };
    } catch (error) {
        console.warn("[ReceiptStorage] Gagal menyimpan gambar struk:", error);
        return { uri: null, saved: false };
    }
}

/**
 * Hapus file gambar struk. Hanya file di folder `receipts/` yang boleh
 * dihapus supaya URI lain (mis. foto galeri user) tidak ikut terhapus.
 */
export async function deleteReceiptImage(uri: string | null | undefined): Promise<void> {
    if (!uri) return;
    if (!uri.includes("/receipts/") && !uri.includes("\\receipts\\")) return;

    try {
        await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch (error) {
        console.warn("[ReceiptStorage] Gagal menghapus gambar struk:", error);
    }
}

/**
 * Unggah gambar ke bucket privat `tabungin-receipts`.
 * Path: {profileId}/{year}/{month}/{receiptId}.jpg
 * Best-effort: gagal/offline hanya menghasilkan warning.
 */
export async function uploadReceiptImage(
    localUri: string | null,
    receiptId: string,
    profileId: string | null,
    date = Date.now(),
): Promise<string | null> {
    if (!localUri || !profileId || !isSupabaseConfigured) return null;

    const value = new Date(date);
    const remotePath = `${profileId}/${value.getFullYear()}/${pad(value.getMonth() + 1)}/${receiptId}.jpg`;

    try {
        const response = await fetch(localUri);
        const image = await response.arrayBuffer();

        const { error } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(remotePath, image, {
                contentType: "image/jpeg",
                upsert: true,
            });

        if (error) {
            console.warn("[ReceiptStorage] Upload struk dilewati:", error.message);
            return null;
        }

        return remotePath;
    } catch (error) {
        console.warn("[ReceiptStorage] Upload struk gagal:", error);
        return null;
    }
}

/**
 * Bersihkan gambar struk yang lebih tua dari `months` bulan. Baris receipt
 * dan teks OCR tetap disimpan; hanya referensi gambar yang dikosongkan.
 * @returns jumlah gambar yang dibersihkan.
 */
export async function purgeOldReceiptImages(months = 6): Promise<number> {
    const safeMonths = Math.max(1, Math.round(months));
    const cutoff = Date.now() - safeMonths * 30 * 24 * 60 * 60 * 1000;

    const receipts = await fetchReceiptImagesOlderThan(cutoff);
    let purged = 0;

    for (const receipt of receipts) {
        await deleteReceiptImage(receipt.image_uri);
        await clearReceiptImage(receipt.id);
        purged += 1;
    }

    return purged;
}
