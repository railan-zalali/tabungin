// Wrapper OCR on-device menggunakan Google ML Kit
// (@react-native-ml-kit/text-recognition).
//
// ML Kit Text Recognition v2 (script Latin) mendukung Bahasa Indonesia dan
// Inggris secara on-device — tanpa traineddata manual seperti Tesseract.
// Modul native hanya perlu ter-link lewat autolinkingReact Native, jadi
// setelah `npm install` cukup rebuild development client (expo run:android).
//
// Kontrak modul native (NativeModules.TextRecognition):
//   recognize(imageUri: string, script?: string): Promise<{
//     text: string;
//     blocks: Array<{ text: string; lines: Array<{ text: string; ... }> }>;
//   }>
//
// Perhatian: tipe TS library v2 belum mengekspos confidence per line walau
// implementasi ML Kit punya nilainya — karena itu confidence dibaca secara
// defensif dan jatuh ke perkiraan heuristik bila tidak ada.
//
// Jika modul belum tersedia (belum di-build / autolinking gagal), UI akan
// melempar OcrUnavailableError dan menawarkan input manual — tidak pernah crash.
import { NativeModules } from "react-native";
import TextRecognition, {
    TextRecognitionScript,
    type TextRecognitionResult,
    type TextLine as MlkitTextLine,
} from "@react-native-ml-kit/text-recognition";
import type { OcrResult } from "../types/ocr";

export type OcrProgressCallback = (step: string, progress: number) => void;

const OCR_TIMEOUT_MS = 30_000;

interface TextRecognitionWithConfidence extends MlkitTextLine {
    confidence?: number;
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

function isNativeLinked(): boolean {
    return Boolean((NativeModules as Record<string, unknown>).TextRecognition);
}

function normalizeConfidence(value: number | undefined): number | null {
    if (value === undefined || !Number.isFinite(value)) return null;
    const percent = value <= 1 ? value * 100 : value;
    return Math.max(0, Math.min(100, Math.round(percent)));
}

function averageLineConfidence(result: TextRecognitionResult): number | null {
    const values = result.blocks
        .flatMap((block) => block.lines as TextRecognitionWithConfidence[])
        .map((line) => normalizeConfidence(line.confidence))
        .filter((value): value is number => value !== null);

    if (values.length === 0) return null;
    return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

/**
 * Perkiraan kualitas teks ketika engine tidak mengembalikan confidence.
 * Bukan pengganti confidence ML Kit, hanya sinyal kasar agar badge tidak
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

    static getInstance(): OcrService {
        if (!OcrService.instance) {
            OcrService.instance = new OcrService();
        }
        return OcrService.instance;
    }

    /** Apakah modul native terpasang. UI memakai ini untuk menonaktifkan scan. */
    isAvailable(): boolean {
        return isNativeLinked();
    }

    async initialize(): Promise<void> {
        if (!this.isAvailable()) {
            throw new OcrUnavailableError();
        }
        this.initialized = true;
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

        if (!this.isAvailable()) {
            throw new OcrUnavailableError();
        }

        onProgress?.("Membaca teks struk...", 35);
        const startedAt = Date.now();

        let timer: ReturnType<typeof setTimeout> | null = null;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new OcrTimeoutError()), OCR_TIMEOUT_MS);
        });

        try {
            const result = await Promise.race([
                TextRecognition.recognize(imageUri, TextRecognitionScript.LATIN),
                timeout,
            ]);

            const text = result?.text ?? "";
            const confidence =
                averageLineConfidence(result)
                ?? estimateConfidence(text);

            onProgress?.("Membaca teks struk...", 70);

            return {
                rawText: text,
                confidence,
                processingTimeMs: Date.now() - startedAt,
                wordCount: text.split(/\s+/).filter(Boolean).length,
                engine: "mlkit-text-recognition",
            };
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async dispose(): Promise<void> {
        // ML Kit tidak butuh teardown eksplisit; disiapkan untuk kontrak lama.
        this.initialized = false;
    }
}

export const ocrService = OcrService.getInstance();
export { OcrService };
