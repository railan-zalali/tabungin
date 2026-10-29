// Pre-processing gambar struk sebelum OCR.
//
// Catatan penting: `expo-image-manipulator` hanya bisa resize/crop/rotate/
// compress — TIDAK menyediakan filter piksel (grayscale, contrast, sharpen).
// Jadi pipeline di sini fokus pada hal yang benar-benar didukung:
//   1. perkecil ke lebar optimal OCR (default 1200px, tanpa upscale),
//   2. kompres JPEG agar unggahan/IO cepat.
// Tesseract melakukan binarization/thresholding internal, sehingga gambar
// gelap tetap tertolong tanpa filter tambahan.
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

export interface PreprocessingOptions {
    /** Lebar target. Gambar yang lebih kecil tidak di-upscale. Default 1200. */
    targetWidth?: number;
    /** Kualitas JPEG 0–1. Default 0.82. */
    compress?: number;
    /** Lebar asli (dari image picker) untuk menghindari upscale. */
    sourceWidth?: number;
    /**
     * Dipertahankan agar pemanggil versi lama tidak pecah. Tidak ada efek:
     * expo-image-manipulator tidak punya filter grayscale/contrast.
     */
    grayscale?: boolean;
    contrast?: number;
    brightness?: number;
    sharpening?: boolean;
}

export interface PreprocessedImage {
    uri: string;
    width: number | null;
    /** true bila gambar benar-benar diubah; false bila memakai file asli. */
    processed: boolean;
}

/**
 * Siapkan gambar struk untuk OCR. Tidak pernah melempar error: bila
 * manipulasi gagal, file asli dikembalikan supaya alur scan tetap jalan.
 */
export async function preprocessReceiptImage(
    imageUri: string,
    options: PreprocessingOptions = {},
): Promise<PreprocessedImage> {
    if (!imageUri) {
        throw new Error("URI gambar struk kosong.");
    }

    const targetWidth = Math.max(320, Math.round(options.targetWidth ?? 1200));
    const compress = Math.min(1, Math.max(0.3, options.compress ?? 0.82));
    const sourceWidth = options.sourceWidth && options.sourceWidth > 0 ? options.sourceWidth : null;

    // Jangan upscale: foto 800px tidak akan jadi lebih tajam bila dipaksa 1200px.
    if (sourceWidth !== null && sourceWidth <= targetWidth) {
        return { uri: imageUri, width: sourceWidth, processed: false };
    }

    try {
        const result = await manipulateAsync(
            imageUri,
            [{ resize: { width: targetWidth } }],
            { compress, format: SaveFormat.JPEG },
        );

        return {
            uri: result.uri,
            width: result.width ?? targetWidth,
            processed: true,
        };
    } catch (error) {
        console.warn("[ImagePreprocessor] Gagal memproses gambar, memakai file asli:", error);
        return { uri: imageUri, width: sourceWidth, processed: false };
    }
}
