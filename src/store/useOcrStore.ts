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
import type { OcrExtractedData, OcrScanState, Receipt } from "../types/ocr";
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

    processImage: (imageUri: string, options?: ProcessImageOptions) => Promise<OcrExtractedData | null>;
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
    return "Struk belum bisa dibaca. Pastikan pencahayaan cukup atau isi manual.";
}

export const useOcrStore = create<OcrStore>()(
    persist(
        (set, get) => ({
            ...INITIAL_SCAN_STATE,
            receiptId: null,
            saveReceiptImages: true,
            autoPurgeMonths: 6,

            processImage: async (imageUri, options = {}) => {
                if (get().status === "processing") return null;

                set({
                    ...INITIAL_SCAN_STATE,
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

                    const receipt = await insertReceipt({
                        image_uri: null,
                        processing_status: "processing",
                        profile_id: useProfileStore.getState().activeProfileId,
                    });
                    receiptId = receipt.id;
                    set({ receiptId });

                    set({ currentStep: "Menyiapkan gambar...", progress: 12 });
                    const processed = await preprocessReceiptImage(imageUri, {
                        targetWidth: 1200,
                        sourceWidth: options.sourceWidth,
                    });
                    processedUri = processed.processed ? processed.uri : null;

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

                    const ocrResult = await ocrService.recognizeText(processed.uri, (step, progress) => {
                        set({
                            currentStep: step,
                            progress: Math.min(72, 20 + Math.round(progress * 0.55)),
                        });
                    });

                    set({ currentStep: "Mengidentifikasi nominal...", progress: 80 });
                    const categories = toCategoryOptions(useCategoryStore.getState().categories);
                    const extracted = extractReceiptData(ocrResult.rawText, ocrResult.confidence, {
                        categories,
                    });

                    await updateReceipt(receipt.id, {
                        raw_text: ocrResult.rawText,
                        ocr_confidence: ocrResult.confidence,
                        extracted_amount: extracted.amount,
                        extracted_date: extracted.date,
                        extracted_merchant: extracted.merchant,
                        extracted_category: extracted.suggestedCategory,
                        processing_status: "done",
                    });

                    // Review memakai file tersimpan bila ada; kalau user memilih
                    // tidak menyimpan gambar, pakai gambar asli sampai reset.
                    set({
                        status: "review",
                        currentStep: "Hasil siap diperiksa",
                        progress: 100,
                        imageUri: savedImageUri ?? imageUri,
                        extractedData: extracted,
                        error: null,
                    });

                    if (savedImageUri) {
                        const profileId = useProfileStore.getState().activeProfileId;
                        const loggedIn = Boolean(useAuthStore.getState().user);
                        if (loggedIn && profileId) {
                            uploadReceiptImage(savedImageUri, receipt.id, profileId)
                                .then((remoteUri) => {
                                    if (remoteUri) {
                                        return setReceiptRemoteUri(receipt.id, remoteUri);
                                    }
                                    return undefined;
                                })
                                .catch((error) => console.warn("[OCR] Upload struk gagal:", error));
                        }
                    }

                    return extracted;
                } catch (error) {
                    console.warn("[OCR] Pipeline gagal:", error);
                    if (receiptId) {
                        await markReceiptFailed(receiptId).catch(() => undefined);
                    }
                    set({
                        status: "error",
                        currentStep: null,
                        progress: 0,
                        error: toFriendlyError(error),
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

            linkReceipt: (receiptId, transactionId) =>
                linkReceiptToTransaction(receiptId, transactionId),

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
