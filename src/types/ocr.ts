// Tipe data untuk fitur scan struk (OCR).
//
// Semua nilai confidence memakai skala 0–100 agar bisa langsung dipakai
// komponen badge dan disimpan apa adanya di kolom `ocr_confidence`.

export type OcrProcessingStatus = 'pending' | 'processing' | 'done' | 'failed';

export type TransactionSource = 'manual' | 'ocr' | 'recurring' | 'import';

/** Hasil mentah dari engine OCR (sebelum parsing field). */
export interface OcrResult {
    rawText: string;
    /** Rata-rata confidence token Tesseract, 0–100. */
    confidence: number;
    processingTimeMs: number;
    wordCount: number;
    /** Nama engine yang benar-benar dipakai (mis. `tesseract-native`). */
    engine: OcrEngineName;
}

export type OcrEngineName = 'tesseract-native' | 'unavailable';

/** Field transaksi yang berhasil diekstrak dari teks struk. */
export interface OcrExtractedData {
    amount: number | null;
    amountConfidence: number;
    date: number | null;
    dateConfidence: number;
    merchant: string | null;
    merchantConfidence: number;
    suggestedCategory: string | null;
    categoryConfidence: number;
    rawText: string;
    overallConfidence: number;
}

/** Baris tabel `receipts` (SQLite). */
export interface Receipt {
    id: string;
    transaction_id: string | null;
    image_uri: string | null;
    image_uri_remote: string | null;
    raw_text: string;
    ocr_confidence: number;
    extracted_amount: number | null;
    extracted_date: number | null;
    extracted_merchant: string | null;
    extracted_category: string | null;
    processing_status: OcrProcessingStatus;
    created_at: number;
    updated_at: number;
    sync_status: string;
    profile_id: string | null;
}

/** State alur scan struk. */
export interface OcrScanState {
    status: 'idle' | 'capturing' | 'processing' | 'review' | 'error';
    /** Contoh: "Membaca teks struk..." */
    currentStep: string | null;
    progress: number;
    imageUri: string | null;
    extractedData: OcrExtractedData | null;
    error: string | null;
}

/** Data yang dikirim kembali ke form tambah transaksi. */
export interface OcrPrefill {
    amount: number | null;
    date: number | null;
    merchant: string | null;
    category: string | null;
    receiptId: string;
    imageUri: string | null;
    confidence: number;
    amountConfidence: number;
    dateConfidence: number;
    merchantConfidence: number;
    categoryConfidence: number;
}

export type ConfidenceTier = 'high' | 'medium' | 'low';

/**
 * Tingkat keyakinan untuk badge:
 * > 90 hijau, 60–90 kuning, < 60 merah.
 */
export function getConfidenceTier(confidence: number): ConfidenceTier {
    if (confidence > 90) return 'high';
    if (confidence >= 60) return 'medium';
    return 'low';
}

/** Apakah nilai field aman dipakai langsung (di atas ambang merah). */
export function isConfidenceUsable(confidence: number): boolean {
    return getConfidenceTier(confidence) !== 'low';
}
