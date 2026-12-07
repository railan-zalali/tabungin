// Zustand store untuk alur scan struk.
//
// Store ini memisahkan concern OCR dari domain transaksi (PRD §3.1):
//   capture → preprocess → OCR → parse → receipt row → review
//
// Semua kegagalan berhenti di state `error`; transaksi manual tetap bisa
// disimpan. Preferensi retensi gambar dipersist, state proses tidak.
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { OcrErrorKind, OcrExtractedData, OcrScanState, Receipt } from "../types/ocr";
import { ocrService, OcrTimeoutError, OcrUnavailableError } from "../services/ocrService";
import { preprocessReceiptImage } from "../utils/imagePreprocessor";
import { extractReceiptData } from "../utils/receiptParser";
import { toCategoryOptions } from "../utils/categoryMatcher";
import {
    deleteReceipt,
    fetchReceiptById,
    fetchReceiptByTransactionId,
    insertReceipt,
    updateReceipt,
    markReceiptFailed,
    setReceiptRemoteUri,
    linkReceiptToTransaction,
} from "../database/receiptQueries";
import {
    deleteReceiptImage as deleteReceiptFile,
    persistReceiptImage,
    purgeOldReceiptImages,
    uploadReceiptImage,
} from "../services/receiptStorageService";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { useCategoryStore } from "./useCategoryStore";
import { useProfileStore } from "./useProfileStore";
import { useAuthStore } from "./useAuthStore";

interface ProcessImageOptions {
    /** Lebar asli gambar dari image picker (menghindari upscale). */
    sourceWidth?: number;
}

interface OcrStore extends OcrScanState {
    /** Baris receipt yang sedang diproses/ditinjau. */
    receiptId: string | null;
    saveReceiptImages: boolean;
    autoPurgeMonths: number;
    /** OCR-5: jenis kesalahan untuk UI salah-sesuai-aksi. */
    errorKind: OcrErrorKind | null;

    processImage: (imageUri: string, options?: ProcessImageOptions) => Promise<OcrExtractedData | null>;
    /**
     * OCR-4: kembali ke idle — status di-reset dan pipeline berhenti di
     * checkpoint berikutnya (stage antar-langkah memeriksa cancelRequested).
     */
    cancelScan: () => Promise<void>;
    setSaveReceiptImages: (enabled: boolean) => void;
    setAutoPurgeMonths: (months: number) => void;
    getReceiptByTransactionId: (transactionId: string) => Promise<Receipt | null>;
    getReceiptById: (receiptId: string) => Promise<Receipt | null>;
    linkReceipt: (receiptId: string, transactionId: string) => Promise<void>;
    deleteReceiptImage: (receiptId: string, imageUri: string | null) => Promise<void>;
    /**
     * Buang hasil scan yang tidak jadi dipakai: hapus baris receipt dan file
     * gambarnya. Baris yang sudah tertaut ke transaksi tidak pernah dihapus.
     */
    discardReceipt: (receiptId: string) => Promise<void>;
    /** `discardReceipt` untuk receipt yang sedang aktif, sekaligus reset state. */
    discardCurrentScan: () => Promise<void>;
    purgeOldImages: () => Promise<number>;
    reset: () => void;
}

const INITIAL_SCAN_STATE: OcrScanState = {
    status: "idle",
    currentStep: null,
    progress: 0,
    imageUri: null,
    extractedData: null,
    error: null,
};

function toFriendlyError(error: unknown): string {
    if (error instanceof OcrUnavailableError) {
        return "Mesin OCR belum aktif di build ini. Isi transaksi secara manual, ya.";
    }
    if (error instanceof OcrTimeoutError) {
        return "Analisis struk memakan waktu terlalu lama. Coba foto lain atau isi manual.";
    }
    const message = error instanceof Error ? error.message : "";
    if (/permission|izin/i.test(message)) {
        return "Izin kamera diperlukan untuk scan struk.";
    }
    if (/buram|gelap|blur|dark|kualitas|quality/i.test(message)) {
        return "Struk buram atau gelap: teks tidak terbaca. Coba foto ulang dengan pencahayaan lebih baik, atau isi manual.";
    }
    return "Struk belum bisa dibaca. Pastikan pencahayaan cukup atau isi manual.";
}

/** Sentinel batin: pipeline dibatalkan pengguna (OCR-4). */
const CANCELLED = "__ocr_cancelled__";

/** OCR-5: kategori kesalahan yang menentukan tindakan yang ditawarkan UI. */
function classifyOcrError(error: unknown): OcrErrorKind {
    if (error instanceof OcrUnavailableError) return "engine";
    if (error instanceof OcrTimeoutError) return "timeout";
    const message = error instanceof Error ? error.message : "";
    if (/permission|izin/i.test(message)) return "permission";
    if (/buram|gelap|blur|dark|kualitas|quality/i.test(message)) return "quality";
    return "generic";
}

// Token monolitik pembatalan pipeline (OCR-4). Setiap scan baru atau pembatalan
// menaikkan counter sehingga scan #1 yang dibatalkan tidak pernah berpacu dengan
// scan #2 yang langsung dimulai.
let activeScanToken = 0;

const RECEIPT_STORAGE_BUCKET = "tabungin-receipts";

export const useOcrStore = create<OcrStore>()(
    persist(
        (set, get) => ({
            ...INITIAL_SCAN_STATE,
            receiptId: null,
            errorKind: null,
            saveReceiptImages: true,
            autoPurgeMonths: 6,

            cancelScan: async () => {
                activeScanToken += 1;
                const { receiptId } = get();
                // Reset visual sekarang; pipeline lama berhenti di checkpoint
                // berikutnya karena token tidak lagi cocok.
                set({ ...INITIAL_SCAN_STATE, receiptId: null, errorKind: null });
                if (receiptId) {
                    await get().discardReceipt(receiptId);
                }
            },

            processImage: async (imageUri, options = {}) => {
                if (get().status === "processing") return null;

                const scanToken = ++activeScanToken;
                const isStale = () => scanToken !== activeScanToken;

                set({
                    ...INITIAL_SCAN_STATE,
                    errorKind: null,
                    status: "processing",
                    currentStep: "Menyiapkan gambar...",
                    progress: 6,
                    imageUri,
                });

                let receiptId: string | null = null;
                let processedUri: string | null = null;

                try {
                    // Kategori dimuat lebih awal supaya saran langsung memakai
                    // ID kategori milik user, bukan id legacy.
                    if (useCategoryStore.getState().categories.length === 0) {
                        await useCategoryStore.getState().loadCategories().catch(() => undefined);
                    }
                    if (isStale()) throw new Error(CANCELLED);

                    const receipt = await insertReceipt({
                        image_uri: null,
                        processing_status: "processing",
                        profile_id: useProfileStore.getState().activeProfileId,
                    });
                    receiptId = receipt.id;
                    if (isStale()) throw new Error(CANCELLED);
                    set({ receiptId });

                    set({ currentStep: "Menyiapkan gambar...", progress: 12 });
                    const processed = await preprocessReceiptImage(imageUri, {
                        targetWidth: 1200,
                        sourceWidth: options.sourceWidth,
                    });
                    processedUri = processed.processed ? processed.uri : null;

                    // OCR-4 checkpoint: pembatalan berlaku di sela-sela tahap.
                    if (isStale()) throw new Error(CANCELLED);

                    const shouldSave = get().saveReceiptImages;
                    let savedImageUri: string | null = null;
                    if (shouldSave) {
                        set({ currentStep: "Menyimpan struk...", progress: 18 });
                        const stored = await persistReceiptImage(processed.uri, receipt.id);
                        savedImageUri = stored.uri;
                        if (savedImageUri) {
                            await updateReceipt(receipt.id, { image_uri: savedImageUri });
                        }
                    }
                    if (isStale()) throw new Error(CANCELLED);

                    const ocrResult = await ocrService.recognizeText(processed.uri, (step, progress) => {
                        if (isStale()) return;
                        set({
                            currentStep: step,
                            progress: Math.min(72, 20 + Math.round(progress * 0.55)),
                        });
                    });

                    if (isStale()) throw new Error(CANCELLED);

                    // OCR-5: gambar buram/gelap — OCR tidak menemukan teks.
                    if (!ocrResult.rawText?.trim()) {
                        throw new Error("Struk buram atau gelap: teks tidak terbaca.");
                    }

                    set({ currentStep: "Mengidentifikasi nominal...", progress: 80 });
                    const categories = toCategoryOptions(useCategoryStore.getState().categories);
                    const extracted = extractReceiptData(ocrResult.rawText, ocrResult.confidence, {
                        categories,
                    });

                    if (isStale()) throw new Error(CANCELLED);

                    await updateReceipt(receipt.id, {
                        raw_text: ocrResult.rawText,
                        ocr_confidence: ocrResult.confidence,
                        extracted_amount: extracted.amount,
                        extracted_date: extracted.date,
                        extracted_merchant: extracted.merchant,
                        extracted_category: extracted.suggestedCategory,
                        processing_status: "done",
                    });

                    if (isStale()) throw new Error(CANCELLED);

                    // Review memakai file tersimpan bila ada; upload ke cloud ditunda
                    // sampai transaksi benar-benar dikonfirmasi & ditautkan di `linkReceipt`.
                    set({
                        status: "review",
                        currentStep: "Hasil siap diperiksa",
                        progress: 100,
                        imageUri: savedImageUri ?? imageUri,
                        extractedData: extracted,
                        error: null,
                    });

                    return extracted;
                } catch (error) {
                    // OCR-4: batal/stale bukan kegagalan — bersihkan receipt milik scan ini
                    // tanpa menimpa state scan baru bila token sudah berubah.
                    const isCancelled =
                        (error instanceof Error && error.message === CANCELLED) || isStale();
                    if (isCancelled) {
                        if (receiptId) {
                            await get().discardReceipt(receiptId).catch(() => undefined);
                        }
                        if (!isStale()) {
                            set({ ...INITIAL_SCAN_STATE, receiptId: null, errorKind: null });
                        }
                        return null;
                    }

                    console.warn("[OCR] Pipeline gagal:", error);
                    if (receiptId) {
                        await markReceiptFailed(receiptId).catch(() => undefined);
                    }
                    set({
                        status: "error",
                        currentStep: null,
                        progress: 0,
                        error: toFriendlyError(error),
                        errorKind: classifyOcrError(error),
                        extractedData: null,
                        receiptId,
                    });
                    return null;
                } finally {
                    // File hasil manipulasi adalah temp; file asli (galeri) tidak
                    // pernah dihapus di sini.
                    if (processedUri) {
                        deleteReceiptFile(processedUri).catch(() => undefined);
                    }
                }
            },

            setSaveReceiptImages: (enabled) => set({ saveReceiptImages: enabled }),

            setAutoPurgeMonths: (months) =>
                set({ autoPurgeMonths: Math.max(1, Math.min(60, Math.round(months))) }),

            getReceiptByTransactionId: (transactionId) => fetchReceiptByTransactionId(transactionId),

            getReceiptById: (receiptId) => fetchReceiptById(receiptId),

            linkReceipt: async (receiptId, transactionId) => {
                await linkReceiptToTransaction(receiptId, transactionId);

                // P1-UI-02: unggah gambar struk ke Supabase Storage HANYA setelah
                // user mengonfirmasi simpan transaksi. Best-effort di latar belakang.
                try {
                    const receipt = await fetchReceiptById(receiptId);
                    const localUri = receipt?.image_uri;
                    const profileId = receipt?.profile_id ?? useProfileStore.getState().activeProfileId;
                    const loggedIn = Boolean(useAuthStore.getState().user);
                    if (localUri && loggedIn && profileId && !receipt?.image_uri_remote) {
                        uploadReceiptImage(localUri, receiptId, profileId)
                            .then((remoteUri) => {
                                if (remoteUri) {
                                    return setReceiptRemoteUri(receiptId, remoteUri);
                                }
                                return undefined;
                            })
                            .catch((error) => console.warn("[OCR] Upload struk gagal:", error));
                    }
                } catch (error) {
                    console.warn("[OCR] Gagal menyiapkan upload struk:", error);
                }
            },

            deleteReceiptImage: async (receiptId, imageUri) => {
                await deleteReceiptFile(imageUri);
                await updateReceipt(receiptId, { image_uri: null });
            },

            purgeOldImages: () => purgeOldReceiptImages(get().autoPurgeMonths),

            discardReceipt: async (receiptId) => {
                try {
                    const receipt = await fetchReceiptById(receiptId);
                    if (!receipt || receipt.transaction_id) return;

                    await deleteReceiptFile(receipt.image_uri);
                    if (receipt.image_uri_remote && isSupabaseConfigured && supabase?.storage) {
                        try {
                            await supabase.storage
                                .from(RECEIPT_STORAGE_BUCKET)
                                .remove([receipt.image_uri_remote]);
                        } catch (remoteError) {
                            console.warn("[OCR] Gagal menghapus struk remote:", remoteError);
                        }
                    }
                    await deleteReceipt(receiptId);
                } catch (error) {
                    console.warn("[OCR] Gagal membuang struk sementara:", error);
                }
            },

            discardCurrentScan: async () => {
                const { receiptId } = get();
                set({ ...INITIAL_SCAN_STATE, receiptId: null });
                if (receiptId) {
                    await get().discardReceipt(receiptId);
                }
            },

            reset: () => set({ ...INITIAL_SCAN_STATE, receiptId: null }),
        }),
        {
            name: "ocr-storage",
            storage: createJSONStorage(() => AsyncStorage),
            partialize: (state) => ({
                saveReceiptImages: state.saveReceiptImages,
                autoPurgeMonths: state.autoPurgeMonths,
            }),
            version: 1,
        },
    ),
);
