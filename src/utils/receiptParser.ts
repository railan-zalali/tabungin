// Parser teks struk hasil OCR.
//
// Semua fungsi di file ini murni (tidak menyentuh database/native) supaya
// mudah diuji. Aturan mengikuti PRD OCR Integration §4.6:
//   Amount  : baris TOTAL/GRAND TOTAL/JUMLAH/BAYAR → angka terbesar → null
//   Date    : DD/MM/YYYY, DD-MM-YYYY, DD MMM YYYY → null
//   Merchant: baris bermakna pertama sebelum konten numerik
import type { OcrExtractedData } from "../types/ocr";
import {
    suggestCategory,
    type CategoryOption,
} from "./categoryMatcher";

export interface ParsedAmount {
    value: number | null;
    confidence: number;
    /** OCR-3: kandidat nominal lain dari struk (maks 3, urut menurun). */
    candidates?: number[];
    /** Baris sumber, berguna untuk debugging/telemetry. */
    sourceLine?: string;
}

export interface ParsedDate {
    value: number | null;
    confidence: number;
    sourceLine?: string;
}

export interface ParsedMerchant {
    value: string | null;
    confidence: number;
    sourceLine?: string;
}

export interface ExtractReceiptOptions {
    /** Kategori milik user; dipakai untuk memetakan saran kategori. */
    categories?: CategoryOption[];
    /** Waktu acuan untuk validasi tanggal (default: Date.now()). */
    now?: number;
    /** Confidence mentah OCR (0–100) untuk mengoreksi overall confidence. */
    ocrConfidence?: number;
}

const MONTHS: Record<string, number> = {
    jan: 1, januari: 1, january: 1,
    feb: 2, februari: 2, february: 2,
    mar: 3, maret: 3, march: 3,
    apr: 4, april: 4,
    mei: 5, may: 5,
    jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7,
    agu: 8, agt: 8, ags: 8, agustus: 8, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, oct: 10, october: 10,
    nov: 11, november: 11,
    des: 12, desember: 12, dec: 12, december: 12,
};

const AMOUNT_KEYWORDS: Array<{ pattern: RegExp; score: number; exclude?: RegExp }> = [
    { pattern: /\bgrand\s*total\b/i, score: 0.98 },
    { pattern: /\btotal\s*(bayar|belanja|harga|akhir)\b/i, score: 0.96 },
    { pattern: /\bharga\s*jual\b/i, score: 0.95 },
    { pattern: /\b(total)\b/i, score: 0.94, exclude: /\bsub\s*total\b/i },
    { pattern: /\bjumlah\b/i, score: 0.9 },
    { pattern: /\bbayar\b/i, score: 0.86 },
    { pattern: /\bsub\s*total\b|\bsubtotal\b/i, score: 0.78 },
    { pattern: /\btunai\b|\bcash\b/i, score: 0.72 },
];

const IGNORED_TOTAL_LINE = /\b(total\s*(?:diskon|hemat|potongan|item|qty)|kembalian|kembali)\b/i;
const NON_AMOUNT_LINE = /\b(npwp|nik|telp|telpon|telepon|phone|hp|whatsapp|wa|no\.?\s*(rek|ref|struk|transaksi)|kode|barcode|member|poin|voucher)\b/i;
const DATE_LIKE = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/;
const DATE_OR_TIME_STRIP = /\b\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s+(?:jan(?:uari|uary)?|feb(?:ruari|ruary)?|mar(?:et|ch)?|apr(?:il)?|mei|may|jun(?:i|e)?|jul(?:i|y)?|agu(?:stus)?|agt|ags|aug(?:ust)?|sep(?:t|tember)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|des(?:ember)?|dec(?:ember)?)\.?\s+\d{2,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b/gi;

const MERCHANT_NOISE = /^(struk|nota|invoice|receipt|kasir|cashier|tanggal|date|tgl|jam|time|telp|telpon|telepon|phone|npwp|jl\.?|jalan|alamat|address|www\.|https?:|instagram|ig\s*:|fb\s*:|email|terima\s*kasih|selamat\s*(datang|belanja)|kembali|member|voucher|diskon|discount|total|subtotal|bayar|tunai|cash|ppn|pajak|tax|barcode|no\.?\s*(struk|nota|ref|transaksi)|kode|id\s*:)/i;

/** Normalisasi karakter umum yang salah dibaca OCR. */
export function normalizeOcrText(rawText: string): string {
    return (rawText ?? "")
        .replace(/\r\n?/g, "\n")
        .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
        .replace(/\u00a0/g, " ")
        .replace(/[ \t]+/g, " ")
        .split("\n")
        .map((line) => line.trim())
        .join("\n")
        .trim();
}

function toHalfWidthDigits(value: string): string {
    return value.replace(/[０-９]/g, (char) => String(char.charCodeAt(0) - 0xff10));
}

function parseSingleSeparatorGroups(groups: string[]): string {
    if (groups.length > 2) {
        const lastGroup = groups[groups.length - 1];
        const middleGroups = groups.slice(1, -1);
        // OCR kadang membaca koma desimal sebagai titik: "1.000.00" → 1000.00 (bukan 100000).
        if (
            lastGroup.length >= 1
            && lastGroup.length <= 2
            && middleGroups.every((group) => group.length === 3)
        ) {
            return `${groups.slice(0, -1).join("")}.${lastGroup}`;
        }
        return groups.join("");
    }
    return groups[1].length === 3 ? groups.join("") : groups.join(".");
}

/**
 * Ubah token angka gaya struk Indonesia menjadi integer.
 * Mendukung: `Rp 125.000`, `Rp125.000`, `125,000`, `125000`, `IDR 125.000`,
 * `1.234.567,00`, `1.000.00`, dan `12,50`.
 */
export function parseReceiptNumber(token: string): number | null {
    const normalized = toHalfWidthDigits(token)
        .replace(/rp\.?|idr/gi, "")
        .replace(/[^\d.,]/g, "")
        .replace(/^[.,]+|[.,]+$/g, "")
        .trim();

    if (!/\d/.test(normalized)) return null;

    let cleaned = normalized;
    const hasDot = cleaned.includes(".");
    const hasComma = cleaned.includes(",");

    if (hasDot && hasComma) {
        const lastDot = cleaned.lastIndexOf(".");
        const lastComma = cleaned.lastIndexOf(",");
        if (lastComma > lastDot) {
            // 1.234.567,89 → titik ribuan, koma desimal
            cleaned = cleaned.replace(/\./g, "").replace(",", ".");
        } else {
            // 1,234,567.89 → koma ribuan, titik desimal
            cleaned = cleaned.replace(/,/g, "");
        }
    } else if (hasDot) {
        cleaned = parseSingleSeparatorGroups(cleaned.split("."));
    } else if (hasComma) {
        cleaned = parseSingleSeparatorGroups(cleaned.split(","));
    }

    const value = Number.parseFloat(cleaned);
    if (!Number.isFinite(value)) return null;

    // Struk rupiah tidak memakai sen; bulatkan ke integer terdekat.
    return Math.round(value);
}

function isPlausibleAmount(value: number): boolean {
    return Number.isFinite(value) && value >= 100 && value <= 1_000_000_000;
}

/**
 * Cari nominal dari baris yang mengandung kata kunci total.
 * Bila nominal berada di baris berikutnya (struk terpotong), lihat 1 baris
 * setelahnya.
 */
export function parseAmount(rawText: string): ParsedAmount {
    const text = normalizeOcrText(rawText);
    if (!text) return { value: null, confidence: 0, candidates: [] };
    const lines = text.split("\n");

    for (const { pattern, score, exclude } of AMOUNT_KEYWORDS) {
        for (let index = 0; index < lines.length; index++) {
            const line = lines[index];
            if (IGNORED_TOTAL_LINE.test(line)) continue;
            if (!pattern.test(line)) continue;
            if (exclude && exclude.test(line)) continue;
            if (NON_AMOUNT_LINE.test(line) && !/\b(total|jumlah|bayar|harga\s*jual)\b/i.test(line)) continue;

            const sameLine = collectAmounts(line, { allowBareYearAmount: true });
            if (sameLine.length > 0) {
                // Baris total kadang memuat harga sebelum diskon dan total akhir.
                // Angka terbesar pada baris total adalah kandidat terkuat.
                // OCR-3: kandidat chips juga memuat alternate amounts dari
                // baris item bila di baris total hanya ada satu nilai.
                const value = Math.max(...sameLine);
                return {
                    value,
                    confidence: score,
                    sourceLine: line,
                    candidates: collectAmountCandidates(lines, line, sameLine),
                };
            }

            // Nominal mungkin terbungkus ke baris berikutnya.
            for (let offset = 1; offset <= 2 && index + offset < lines.length; offset++) {
                const nextLine = lines[index + offset];
                if (IGNORED_TOTAL_LINE.test(nextLine)) break;
                if (AMOUNT_KEYWORDS.some(({ pattern: nextPattern }) => nextPattern.test(nextLine))) break;
                const nextAmounts = collectAmounts(nextLine, { allowBareYearAmount: true });
                if (nextAmounts.length > 0) {
                    return {
                        value: Math.max(...nextAmounts),
                        confidence: Math.max(0.6, score - 0.12),
                        sourceLine: nextLine,
                        candidates: rankCandidates(nextAmounts),
                    };
                }
            }
        }
    }

    // Fallback: angka terbesar yang masuk akal. Turunkan confidence karena
    // tidak ada penanda semantik.
    const fallback: number[] = [];
    for (const line of lines) {
        if (NON_AMOUNT_LINE.test(line) || IGNORED_TOTAL_LINE.test(line)) continue;
        if (DATE_LIKE.test(line) && collectAmounts(line).length === 1) continue;
        fallback.push(...collectAmounts(line).filter(isPlausibleAmount));
    }
    const candidates = fallback;

    if (candidates.length === 0) return { value: null, confidence: 0, candidates: [] };

    const largest = Math.max(...candidates);
    const hasCurrencyMarker = /\b(rp|idr)\b/i.test(text);
    return {
        value: largest,
        confidence: hasCurrencyMarker ? 0.58 : 0.46,
        candidates: rankCandidates(candidates, largest),
    };
}

/**
 * OCR-3: susun kandidat nominal untuk UI review — maksimal 3, unik, urut
 * menurun. Nilai utama selalu di posisi pertama.
 */
function rankCandidates(values: number[], first?: number): number[] {
    const seen = new Set<number>();
    const ranked: number[] = [];
    const add = (value: number) => {
        if (!Number.isFinite(value) || seen.has(value)) return;
        seen.add(value);
        ranked.push(value);
    };
    if (typeof first === 'number') add(first);
    [...values]
        .sort((a, b) => b - a)
        .slice(0, 6)
        .forEach(add);
    return ranked.slice(0, 3);
}

/**
 * OCR-3: gabungkan angka baris total + alternate amounts dari baris item
 * (baris tanpa kata kunci nominal) sebagai kandidat chips review.
 */
function collectAmountCandidates(lines: string[], totalLine: string, sameLine: number[]): number[] {
    if (sameLine.length >= 3) return rankCandidates(sameLine);
    const alternates: number[] = [];
    for (const line of lines) {
        if (line === totalLine) continue;
        if (NON_AMOUNT_LINE.test(line) || IGNORED_TOTAL_LINE.test(line)) continue;
        if (DATE_LIKE.test(line) && collectAmounts(line).length === 1) continue;
        if (AMOUNT_KEYWORDS.some(({ pattern }) => pattern.test(line))) continue;
        alternates.push(...collectAmounts(line).filter(isPlausibleAmount));
    }
    return rankCandidates([...sameLine, ...alternates]);
}

function collectAmounts(
    line: string,
    options: { allowBareYearAmount?: boolean } = {},
): number[] {
    // Buang token tanggal/jam terlebih dulu supaya tahun atau jam bertitik
    // (mis. 25/10/2026 atau 12.04.26) tidak terbaca sebagai nominal.
    const sanitized = line.replace(DATE_OR_TIME_STRIP, " ");
    const matches = sanitized.match(/(?:rp\.?\s*|idr\s*)?\d[\d.,]*/gi) ?? [];
    const values: number[] = [];

    for (const match of matches) {
        const value = parseReceiptNumber(match);
        if (value === null || !isPlausibleAmount(value)) continue;

        // Hanya saring angka 4-digit polos (2000–2100) yang tampak seperti tahun
        // tanpa konteks mata uang/pemisah ribuan/baris TOTAL — sehingga nominal
        // sah seperti "Rp 2.000" atau "TOTAL 2.000" tetap diterima.
        const trimmedMatch = match.trim();
        const hasCurrencyPrefix = /^(?:rp\.?|idr)\s*/i.test(trimmedMatch);
        const hasSeparator = /[.,]/.test(trimmedMatch);
        const isBareFourDigitYear =
            !hasCurrencyPrefix
            && !hasSeparator
            && /^\d{4}$/.test(trimmedMatch)
            && value >= 2000
            && value <= 2100;

        if (isBareFourDigitYear && !options.allowBareYearAmount) {
            continue;
        }
        values.push(value);
    }

    return values;
}

function buildDate(year: number, month: number, day: number): number | null {
    if (year < 100) year += 2000;
    if (year < 2000 || year > 2100) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }
    return date.getTime();
}

interface DateCandidate {
    value: number;
    confidence: number;
    sourceLine: string;
    hasKeyword: boolean;
}

/**
 * Cari tanggal struk. Format Indonesia (DD/MM/YYYY) diprioritaskan saat
 * ambigu; format US (MM/DD/YYYY) hanya dipakai jika komponen pertama > 12.
 */
export function parseDate(rawText: string, now = Date.now()): ParsedDate {
    const text = normalizeOcrText(rawText);
    if (!text) return { value: null, confidence: 0 };

    const lines = text.split("\n");
    const candidates: DateCandidate[] = [];
    const maxFuture = now + 24 * 60 * 60 * 1000;

    for (const line of lines) {
        const hasKeyword = /\b(tanggal|date|tgl)\b/i.test(line);
        const lower = line.toLowerCase();

        // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (pemisah harus konsisten; tolak jam bertitik HH.MM.SS seperti 12.04.26).
        const numericMatches = line.matchAll(/\b(\d{1,2})\s*([/.-])\s*(\d{1,2})\s*\2\s*(\d{2,4})\b/g);
        for (const numeric of numericMatches) {
            const first = Number(numeric[1]);
            const separator = numeric[2];
            const second = Number(numeric[3]);
            const yearStr = numeric[4];
            const year = Number(yearStr);
            const matchStart = numeric.index ?? 0;
            const before = line.slice(Math.max(0, matchStart - 16), matchStart);
            const after = line.slice(matchStart + numeric[0].length, matchStart + numeric[0].length + 8);

            // Cegah jam bertitik (mis. "12.04.26" = 12:04:26, "Jam 12.04.26", atau diikuti WIB/WITA/WIT)
            // terbaca sebagai tanggal. Tanggal bertitik yang valid memakai tahun 4 digit (DD.MM.YYYY).
            const isDottedTimestamp =
                separator === "."
                && yearStr.length === 2
                && first >= 0
                && first <= 23
                && second >= 0
                && second <= 59
                && year >= 0
                && year <= 59;
            const hasAdjacentTimeContext =
                /\b(?:jam|waktu|time|pukul)\s*[:.]?\s*$/i.test(before)
                || /^\s*(?:wib|wita|wit)\b/i.test(after);
            if (isDottedTimestamp || hasAdjacentTimeContext) {
                continue;
            }

            const dayFirst = first > 12 || second <= 12;
            const day = dayFirst ? first : second;
            const month = dayFirst ? second : first;
            const value = buildDate(year, month, day);
            if (value !== null && value <= maxFuture) {
                candidates.push({
                    value,
                    confidence: (year < 100 ? 0.82 : 0.93) + (hasKeyword ? 0.04 : 0),
                    sourceLine: line,
                    hasKeyword,
                });
            }
        }

        // DD MMM YYYY / DD MMMM YYYY
        const named = line.match(/(\d{1,2})\s+([a-zA-Z]{3,9})\.?\s+(\d{2,4})/);
        if (named) {
            const month = MONTHS[named[2].toLowerCase()];
            if (month) {
                const value = buildDate(Number(named[3]), month, Number(named[1]));
                if (value !== null && value <= maxFuture) {
                    candidates.push({
                        value,
                        confidence: (named[3].length === 4 ? 0.95 : 0.84) + (hasKeyword ? 0.03 : 0),
                        sourceLine: line,
                        hasKeyword,
                    });
                }
            }
        }

        // YYYY-MM-DD
        const iso = line.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
        if (iso) {
            const value = buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
            if (value !== null && value <= maxFuture) {
                candidates.push({
                    value,
                    confidence: 0.94 + (hasKeyword ? 0.03 : 0),
                    sourceLine: line,
                    hasKeyword,
                });
            }
        }

        // Kata kunci "tanggal" tanpa format yang dikenal → jangan menebak.
        if (hasKeyword && candidates.length === 0 && lower.includes(":")) {
            continue;
        }
    }

    if (candidates.length === 0) return { value: null, confidence: 0 };

    candidates.sort((left, right) => {
        if (left.hasKeyword !== right.hasKeyword) return left.hasKeyword ? -1 : 1;
        return right.confidence - left.confidence;
    });

    const best = candidates[0];
    return {
        value: best.value,
        confidence: Math.min(0.98, best.confidence),
        sourceLine: best.sourceLine,
    };
}

function toTitleCase(value: string): string {
    return value
        .toLowerCase()
        .split(/\s+/)
        .map((word) => {
            if (word.length <= 2) return word.toUpperCase();
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(" ");
}

function cleanMerchantLine(line: string): string {
    return line
        .replace(/^[\s*#\-–—•·|]+/, "")
        .replace(/[\s*#\-–—•·|]+$/, "")
        .replace(/\s{2,}/g, " ")
        .trim();
}

/**
 * Merchant = baris bermakna pertama sebelum konten numerik.
 * Baris header (struk/nota/telpon) dan baris angka dilewati.
 */
export function parseMerchant(rawText: string): ParsedMerchant {
    const text = normalizeOcrText(rawText);
    if (!text) return { value: null, confidence: 0 };
    const lines = text.split("\n").slice(0, 12);

    for (let index = 0; index < lines.length; index++) {
        const line = cleanMerchantLine(lines[index]);
        if (line.length < 3) continue;
        if (MERCHANT_NOISE.test(line)) continue;

        const digitCount = (line.match(/\d/g) ?? []).length;
        const letterCount = (line.match(/[a-zA-Z]/g) ?? []).length;
        if (letterCount < 2) continue;
        if (digitCount > 0 && digitCount >= letterCount) continue;

        // Baris pertama yang mengandung nominal biasanya sudah masuk area
        // item; berhenti supaya tidak mengambil nama produk.
        const hasAmount = collectAmounts(line).length > 0;
        if (hasAmount) break;

        const cleaned = line.replace(/\s+/g, " ").slice(0, 50).trim();
        if (!cleaned) continue;

        const value = toTitleCase(cleaned);
        return {
            value,
            confidence: index <= 2 ? 0.92 : digitCount > 0 ? 0.68 : 0.82,
            sourceLine: line,
        };
    }

    return { value: null, confidence: 0 };
}

function roundConfidence(value: number): number {
    return Math.round(Math.max(0, Math.min(100, value)));
}

/**
 * Gabungkan hasil parser field menjadi `OcrExtractedData` siap dipakai form.
 *
 * Field dengan confidence rendah tetap dikembalikan apa adanya agar UI bisa
 * menampilkan badge merah; keputusan mengosongkan field dilakukan di UI.
 */
export function extractReceiptData(
    rawText: string,
    ocrConfidence = 0,
    options: ExtractReceiptOptions = {},
): OcrExtractedData {
    const amount = parseAmount(rawText);
    const date = parseDate(rawText, options.now);
    const merchant = parseMerchant(rawText);

    const category = suggestCategory(
        merchant.value,
        rawText,
        options.categories ?? [],
    );

    const amountConfidence = roundConfidence(amount.confidence * 100);
    const dateConfidence = roundConfidence(date.confidence * 100);
    const merchantConfidence = roundConfidence(merchant.confidence * 100);
    const categoryConfidence = roundConfidence(category.confidence);

    const weighted =
        amountConfidence * 0.45 +
        dateConfidence * 0.15 +
        merchantConfidence * 0.2 +
        categoryConfidence * 0.2;

    // OCR mentah yang buruk harus menurunkan keyakinan keseluruhan, bukan
    // sebaliknya. Gunakan nilai terendah antara weighted dan sinyal OCR.
    const overall =
        ocrConfidence > 0
            ? Math.min(weighted, ocrConfidence + 5)
            : weighted;

    return {
        amount: amount.value,
        amountConfidence,
        amountCandidates: amount.candidates ?? [],
        date: date.value,
        dateConfidence,
        merchant: merchant.value,
        merchantConfidence,
        suggestedCategory: category.category,
        categoryConfidence,
        rawText: normalizeOcrText(rawText),
        overallConfidence: roundConfidence(overall),
    };
}
