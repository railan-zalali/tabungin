// Wrapper Tesseract on-device menggunakan react-native-tesseract-ocr.
//
// Library ini memerlukan native .so files (sudah terinstall via npm install
// react-native-tesseract-ocr) dan language data (traineddata) untuk Bahasa
// Indonesia dan Inggris. Language data harus ditempatkan di:
//   Android: app/src/main/assets/tessdata/ (ind.traineddata + eng.traineddata)
//
// PRD menilai Opsi B (native) lebih baik untuk performa (3-8x lebih cepat WASM)
// meski butuh custom dev client. Branch Redesign sudah menggunakan expo run:android
// dan expo-local-authentication yang memerlukan custom build — jadi development
// client bukan hambatan baru.
//
// Kontrak NativeModules.TesseractOcr:
//   initialize?(lang: string): Promise<void>
//   recognize(imagePath: string, language: string): Promise<string | {
//     text: string;
//     confidence?: number;       // 0-100
//     words?: Array<{ text: string; confidence?: number }>;
//   }>
//   dispose?(): void | Promise<void>
//
// Jika modul belum tersedia (belum di-build atau traineddata kekosok), UI akan
// melempar OcrUnavailableError dan menawarkan input manual — tidak pernah crash.
import { NativeModules } from "react-native";
import type { OcrResult } from "../types/ocr";

export type OcrProgressCallback = (step: string, progress: number) => void;

const OCR_TIMEOUT_MS = 30_000;
const OCR_LANGUAGE = "ind+eng";

interface NativeWord {
    text?: string;
    confidence?: number;
}

interface NativeOcrResponse {
    text?: string;
    confidence?: number;
    words?: NativeWord[];
    data?: { text?: string; confidence?: number };
}

interface TesseractNativeModule {
    initialize?: (language: string) => Promise<void>;
    recognize?: (imagePath: string, language: string) => Promise<string | NativeOcrResponse>;
    recognizeTokens?: (imagePath: string, language: string) => Promise<NativeOcrResponse>;
    dispose?: () => void | Promise<void>;
}

export class OcrUnavailableError extends Error {
    constructor(message = "Mesin OCR belum tersedia di perangkat ini.") {
        super(message);
        this.name = "OcrUnavailableError";
    }
}

export class OcrTimeoutError extends Error {
    constructor(message = "Analisis struk memakan waktu terlalu lama.") {
        super(message);
        this.name = "OcrTimeoutError";
    }
}

function getNativeModule(): TesseractNativeModule | null {
    const nativeModule = (NativeModules as Record<string, unknown>).TesseractOcr;
    return nativeModule ? (nativeModule as TesseractNativeModule) : null;
}

function normalizeConfidence(value: number | undefined): number | null {
    if (value === undefined || !Number.isFinite(value)) return null;
    const percent = value <= 1 ? value * 100 : value;
    return Math.max(0, Math.min(100, Math.round(percent)));
}

function averageWordConfidence(words: NativeWord[] | undefined): number | null {
    if (!words || words.length === 0) return null;

    const values = words
        .map((word) => normalizeConfidence(word.confidence))
        .filter((value): value is number => value !== null);

    if (values.length === 0) return null;
    return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

/**
 * Perkiraan kualitas teks ketika engine tidak mengembalikan confidence.
 * Bukan pengganti confidence Tesseract, hanya sinyal kasar agar badge tidak
 * selalu hijau/merah.
 */
function estimateConfidence(text: string): number {
    const words = text.split(/\s+/).filter((word) => word.length > 0);
    if (words.length === 0) return 0;

    const alphaNumericWords = words.filter((word) => /[a-zA-Z0-9]/.test(word)).length;
    const hasDigits = /\d/.test(text);
    const hasTotalKeyword = /\b(total|jumlah|bayar|grand\s*total)\b/i.test(text);
    const hasDate = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/.test(text);

    let score = 38;
    score += Math.min(22, words.length * 0.35);
    score += (alphaNumericWords / words.length) * 14;
    if (hasDigits) score += 8;
    if (hasTotalKeyword) score += 8;
    if (hasDate) score += 5;

    return Math.round(Math.max(10, Math.min(88, score)));
}

class OcrService {
    private static instance: OcrService | null = null;

    private initialized = false;
    private initializing: Promise<void> | null = null;

    static getInstance(): OcrService {
        if (!OcrService.instance) {
            OcrService.instance = new OcrService();
        }
        return OcrService.instance;
    }

    /** Apakah modul native terpasang. UI memakai ini untuk menonaktifkan scan. */
    isAvailable(): boolean {
        const module = getNativeModule();
        return Boolean(module && (module.recognize || module.recognizeTokens));
    }

    async initialize(): Promise<void> {
        if (!this.isAvailable()) {
            throw new OcrUnavailableError();
        }
        if (this.initialized) return;
        if (this.initializing) return this.initializing;

        this.initializing = (async () => {
            const module = getNativeModule();
            if (module?.initialize) {
                await module.initialize(OCR_LANGUAGE);
            }
            this.initialized = true;
        })();

        try {
            await this.initializing;
        } finally {
            this.initializing = null;
        }
    }

    /**
     * Baca teks dari gambar struk. Selalu membersihkan timer timeout dan
     * melempar error yang bisa ditangani UI (`OcrUnavailableError` /
     * `OcrTimeoutError` / error generik).
     */
    async recognizeText(
        imageUri: string,
        onProgress?: OcrProgressCallback,
    ): Promise<OcrResult> {
        if (!imageUri) {
            throw new Error("Gambar struk tidak ditemukan.");
        }

        onProgress?.("Menyiapkan mesin OCR...", 10);
        await this.initialize();

        const module = getNativeModule();
        const recognize = module?.recognize ?? module?.recognizeTokens;
        if (!module || !recognize) {
            throw new OcrUnavailableError();
        }

        onProgress?.("Membaca teks struk...", 35);
        const startedAt = Date.now();

        let timer: ReturnType<typeof setTimeout> | null = null;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new OcrTimeoutError()), OCR_TIMEOUT_MS);
        });

        try {
            const response = await Promise.race([
                recognize.call(module, imageUri, OCR_LANGUAGE),
                timeout,
            ]);

            const text = typeof response === "string"
                ? response
                : response?.text ?? response?.data?.text ?? "";
            const confidence =
                averageWordConfidence(typeof response === "string" ? undefined : response.words)
                ?? normalizeConfidence(typeof response === "string" ? undefined : response.confidence ?? response.data?.confidence)
                ?? estimateConfidence(text);

            onProgress?.("Membaca teks struk...", 70);

            return {
                rawText: text,
                confidence,
                processingTimeMs: Date.now() - startedAt,
                wordCount: text.split(/\s+/).filter(Boolean).length,
                engine: "tesseract-native",
            };
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async dispose(): Promise<void> {
        const module = getNativeModule();
        try {
            await module?.dispose?.();
        } catch (error) {
            console.warn("[OcrService] Gagal dispose engine:", error);
        } finally {
            this.initialized = false;
        }
    }
}

export const ocrService = OcrService.getInstance();
export { OcrService };
