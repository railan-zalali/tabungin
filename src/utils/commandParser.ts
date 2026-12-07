// CommandParser — parser lokal untuk command bar Tabungin (PRD §10.3).
//
// Spesifikasi:
//   - Deteksi jumlah : regex + suffix (rb/ribu/k, jt/juta). Boleh pakai "." atau ",".
//   - Deteksi arah   : awalan "+" → income, tanpa awalan → expense (default).
//   - Deteksi kategori : keyword dictionary (lihat `commandKeywords.ts`).
//   - Deskripsi      : sisa string setelah jumlah & unit dihapus, capitalize.
//   - Gagal parse    : kembalikan `null` (CommandBar trigger shake + hint error).
//   - Tidak ada API  : murni client. Tidak ada network, tidak ada AI cloud.
//
// Performansi (PRD §11): parse < 50 ms; tidak ada operasi async.

import { COMMAND_CATEGORIES, NUMBER_SUFFIX, STOPWORDS } from '../constants/commandKeywords';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../constants/categories';

export type CommandDirection = 'income' | 'expense';

export interface ParseResult {
    /** Nominal dalam rupiah (satuan penuh, tanpa suffix). */
    amount: number;
    /** Arah transaksi. */
    type: CommandDirection;
    /** Nama kategori persis seperti di `Transaction.category`. */
    category: string;
    /** Keterangan bebas (sisa string). Selalu non-kosong bila parse berhasil. */
    description: string;
    /** Nama ikon MaterialCommunityIcons untuk hint. */
    icon: string;
    /**
     * CMD-5: false bilakategori jatuh ke default (kategori tidak dikenal).
     * CommandBar menampilkan catatan "disimpan sebagai Lainnya/Pemasukan".
     */
    categoryMatched: boolean;
}

// Pola jumlah: tiga cabang agar suffix, titik ribuan Indonesia, dan angka polos
// semua terbaca dengan benar.
//   Cabang 1: angka + suffix (rb/ribu/k/jt/juta), opsional dengan desimal.
//              `\b` di akhir suffix mencegah 'k' terambil dari kata seperti
//              "kopi" (yang akan salah dikenali sebagai suffix 'k').
//   Cabang 2: angka dengan pemisah titik ribuan Indonesia tanpa suffix
//              (mis. "28.000", "1.500.000", "+2.500.000").
//   Cabang 3: angka 4+ digit tanpa suffix (dianggap rupiah penuh).
// Contoh yang cocok: "28rb", "1.5jt", "500 ribu", "2 juta", "28.000", "28000".
const AMOUNT_PATTERN_WITH_SUFFIX = /(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b/i;
const AMOUNT_PATTERN_DOT_THOUSANDS = /\b(\d{1,3}(?:\.\d{3})+)\b/;
const AMOUNT_PATTERN_PLAIN = /\b(\d{4,})\b/;

/**
 * Parse string bebas dari command bar. Mengembalikan `null` bila input kosong
 * atau tidak dapat menemukan angka — sesuai PRD §10.3.
 */
export function parseCommand(input: string): ParseResult | null {
    const raw = input.trim();
    if (!raw) return null;

    // 1. Deteksi arah lewat awalan '+'.
    const isIncome = raw.startsWith('+');
    const cleaned = isIncome ? raw.slice(1).trim() : raw;

    // 2. Cari jumlah: bandingkan posisi kemunculan antara suffix, titik ribuan,
    //    dan angka polos (tie-breaker: suffix > titik ribuan > polos).
    const matchSuffix = cleaned.match(AMOUNT_PATTERN_WITH_SUFFIX);
    const matchDotThousands = cleaned.match(AMOUNT_PATTERN_DOT_THOUSANDS);
    const matchPlain = cleaned.match(AMOUNT_PATTERN_PLAIN);
    const match = pickEarlierMatch(pickEarlierMatch(matchSuffix, matchDotThousands), matchPlain);
    if (!match || !match[1]) return null;

    const isDotThousands = match === matchDotThousands;
    const numericPart = isDotThousands
        ? match[1].replace(/\./g, '')
        : match[1].replace(',', '.');
    const base = Number.parseFloat(numericPart);
    if (!Number.isFinite(base) || base <= 0) return null;

    const suffix = isDotThousands ? '' : ((match[2] ?? '') as string).toLowerCase();
    const multiplier = NUMBER_SUFFIX[suffix] ?? 1;
    const amount = Math.round(base * multiplier);

    // 3. Hapus jumlah dari string → sisa untuk deskripsi + pencocokan kategori.
    const remainder = cleaned.replace(match[0], '').replace(/\s+/g, ' ').trim();
    const lowerRemainder = remainder.toLowerCase();

    // 4. Pencocokan kategori: cari keyword pertama yang cocok sebagai whole-word
    // (pakai word boundary) — agar "es" tidak salah cocok di "investasi" atau
    // "kopi" tidak terpotong dari kata lain. Pencocokan case-insensitive.
    let detectedCategory: string | null = null;
    for (const entry of COMMAND_CATEGORIES) {
        for (const keyword of entry.keywords) {
            if (containsWord(lowerRemainder, keyword)) {
                detectedCategory = entry.category;
                break;
            }
        }
        if (detectedCategory) break;
    }

    const type: CommandDirection = isIncome ? 'income' : 'expense';
    const category = detectedCategory ?? defaultCategoryForType(type);
    const description = buildDescription(remainder, detectedCategory);

    return {
        amount,
        type,
        category,
        description,
        icon: iconForCategory(category),
        categoryMatched: detectedCategory !== null,
    };
}

/**
 * Pilih match yang muncul lebih dulu di string input. Dipakai untuk
 * memutuskan antara match dengan suffix (mis. "28rb") dan match angka panjang
 * polos (mis. "28000") agar tidak dobel.
 */
function pickEarlierMatch<T extends RegExpMatchArray | null>(a: T, b: T): T {
    if (a && b) return (a.index ?? 0) <= (b.index ?? 0) ? a : b;
    return a ?? b;
}

/**
 * Cek apakah `needle` muncul sebagai whole-word di `haystack` (case-insensitive).
 * Dipakai untuk pencocokan kategori sehingga "es" tidak cocok di "investasi".
 * Karakter non-alfanumerik di needle di-escape agar aman untuk simbol.
 */
function containsWord(haystack: string, needle: string): boolean {
    if (!needle) return false;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Batas kata: karakter non-word di kiri/kanan ATAU awal/akhir string.
    const pattern = `(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`;
    return new RegExp(pattern, 'i').test(haystack);
}

/**
 * Kategori default bila tidak ada keyword cocok. Pemasukan → "Pemasukan",
 * pengeluaran → "Lainnya" (sesuai `EXPENSE_CATEGORIES`).
 */
function defaultCategoryForType(type: CommandDirection): string {
    if (type === 'income') return 'Pemasukan';
    // Pilih kategori expense pertama yang bernama "Lainnya" bila ada.
    const fallback = EXPENSE_CATEGORIES.find((c) => c.name === 'Lainnya');
    return fallback?.name ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]?.name ?? 'Lainnya';
}

/**
 * Bangun deskripsi dari sisa string: hapus stopwords, hapus kata yang menjadi
 * keyword pencocokan, kapitalisasi huruf pertama. Hasil selalu non-kosong
 * (fallback ke nama kategori bila string benar-benar habis).
 */
function buildDescription(remainder: string, matchedCategory: string | null): string {
    if (!remainder) {
        return matchedCategory ?? 'Transaksi';
    }
    const tokens = remainder
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !STOPWORDS.has(t.toLowerCase()));

    // Jika deskripsi hanya berisi keyword kategori, jangan tampilkan dobel.
    if (tokens.length === 0) return matchedCategory ?? capitalize(remainder);

    const cleaned = tokens.join(' ');
    return capitalize(cleaned);
}

function capitalize(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Pilih ikon untuk hint baris. Pencocokan ke daftar kategori yang sudah ada
 * (Lengkap: src/constants/categories.ts). Fallback ke `swap-horizontal`.
 */
function iconForCategory(category: string): string {
    const all = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
    const found = all.find((c) => c.name === category);
    if (found) return found.icon;
    // Pencocokan longgar: awalan kata
    const loose = all.find((c) => category.toLowerCase().includes(c.name.toLowerCase().split(' ')[0]!));
    return loose?.icon ?? 'swap-horizontal';
}

/**
 * Utilitas untuk teks hint baris (CommandBar). Mengembalikan ringkasan 1 baris
 * sesuai state parse (lihat PRD §8.5, CMD-5):
 *   - tanpa nominal → instruksi menulis nominal;
 *   - ada angka tapi absurde (mis. "+0") → pesan nominal tidak masuk akal;
 *   - kategori tidak dikenal → catatan jatuh ke Lainnya/Pemasukan.
 */
export function buildHint(result: ParseResult | null, raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return 'Contoh: 28rb kopi · +500rb gaji';
    if (!result) {
        // CMD-5: bedakan "tidak ada nominal" vs "nominal tidak masuk akal".
        return /\d/.test(trimmed)
            ? 'Belum terbaca. Nominal tidak masuk akal, coba: 28rb kopi'
            : 'Belum terbaca. Tulis nominalnya, coba: 28rb kopi';
    }
    const dir = result.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    const categoryNote = result.categoryMatched
        ? ''
        : result.type === 'income'
            ? ' · kategori tidak dikenal, disimpan sebagai Pemasukan'
            : ' · kategori tidak dikenal, disimpan sebagai Lainnya';
    return `${dir} · ${result.category} · Rp ${result.amount.toLocaleString('id-ID')}${categoryNote}`;
}
