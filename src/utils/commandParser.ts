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
     * ID dompet eksplisit bila pengguna menyebutkannya
     * ("28rb kopi ke BCA", Q5 PRD §15). `null` = pakai dompet default.
     */
    walletId: string | null;
}

export interface WalletCandidate {
    id: string;
    name?: string | null;
}

// Pola jumlah: dua cabang agar angka panjang tanpa suffix tetap terbaca.
//   Cabang 1: angka + suffix (rb/ribu/k/jt/juta), opsional dengan desimal.
//              `\b` di akhir suffix mencegah 'k' terambil dari kata seperti
//              "kopi" (yang akan salah dikenali sebagai suffix 'k').
//   Cabang 2: angka 4+ digit tanpa suffix (dianggap rupiah penuh).
// Contoh yang cocok: "28rb", "1.5jt", "500 ribu", "2 juta", "28000", "350000".
const AMOUNT_PATTERN_WITH_SUFFIX = /(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b/i;
const AMOUNT_PATTERN_PLAIN = /\b(\d{4,})\b/;

/**
 * Parse string bebas dari command bar. Mengembalikan `null` bila input kosong
 * atau tidak dapat menemukan angka — sesuai PRD §10.3.
 *
 * `wallets` opsional (Q5 §15): bila diisi, parser mengenali penyebutan
 * dompet eksplisit ("…ke BCA", "…di Dompet Utama", "…pakai Cash").
 * Tanpa daftar, `walletId` selalu `null` (kompatibel penuh).
 */
export function parseCommand(input: string, wallets: WalletCandidate[] = []): ParseResult | null {
    const raw = input.trim();
    if (!raw) return null;

    // 1. Deteksi arah lewat awalan '+'.
    const isIncome = raw.startsWith('+');
    const cleaned = isIncome ? raw.slice(1).trim() : raw;

    // 2. Cari jumlah. Dua strategi: dengan suffix dulu, lalu angka panjang polos.
    const matchSuffix = cleaned.match(AMOUNT_PATTERN_WITH_SUFFIX);
    const matchPlain = cleaned.match(AMOUNT_PATTERN_PLAIN);
    // Pilih match yang muncul lebih dulu di string — agar "100rb" lebih diutamakan
    // daripada "100" di "100rb kopi" (suffix match selalu menang pada posisi awal).
    const match = pickEarlierMatch(matchSuffix, matchPlain);
    if (!match || !match[1]) return null;

    const numericPart = match[1].replace(',', '.');
    const base = Number.parseFloat(numericPart);
    if (!Number.isFinite(base) || base <= 0) return null;

    const suffix = ((match[2] ?? '') as string).toLowerCase();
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

    // 5. Dompet eksplisit (Q5 §15): cocokkan nama dompet di sisa string.
    const { walletId, cleanedRemainder } = matchWallet(remainder, wallets);
    const description = buildDescription(cleanedRemainder, detectedCategory);

    return {
        amount,
        type,
        category,
        description,
        icon: iconForCategory(category),
        walletId,
    };
}

/**
 * Cocokkan penyebutan dompet eksplisit di sisa string (Q5 PRD §15).
 *
 * Aturan:
 *   - Nama multi-kata ("Dompet Utama") boleh disebut langsung.
 *   - Nama satu kata ("BCA", "Cash") harus whole-word agar "Cash" tidak
 *     cocok di "cashback".
 *   - Bila beberapa cocok, nama TERPANJANG menang ("Dompet BCA" > "BCA").
 *   - Preposisi pendahulu (ke/di/pakai/pake/dengan/via/lewat) ikut dibuang
 *     dari sisa string supaya deskripsi bersih.
 *
 * Mengembalikan id dompet + sisa string yang sudah dibersihkan.
 */
const WALLET_PREPOSITIONS = ['ke', 'di', 'pakai', 'pake', 'dengan', 'via', 'lewat'];

function matchWallet(
    remainder: string,
    wallets: WalletCandidate[]
): { walletId: string | null; cleanedRemainder: string } {
    if (wallets.length === 0 || !remainder.trim()) {
        return { walletId: null, cleanedRemainder: remainder };
    }

    const sorted = [...wallets].sort((a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0));
    for (const wallet of sorted) {
        // Defensif: data dompet parsial (mis. stub test tanpa nama) dilewati.
        const name = wallet.name?.trim() ?? '';
        if (!name) continue;
        if (!containsWord(remainder.toLowerCase(), name.toLowerCase())) continue;

        // Buang penyebutan + preposisi opsional di depannya.
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const prep = `(?:${WALLET_PREPOSITIONS.join('|')})`;
        const mentionPattern = new RegExp(
            `(?:^|\\s)${prep}\\s+${escaped}(?=\\s|$)|(?:^|\\s)${escaped}(?=\\s|$)`,
            'i'
        );
        const cleaned = remainder.replace(mentionPattern, ' ').replace(/\s+/g, ' ').trim();
        return { walletId: wallet.id, cleanedRemainder: cleaned };
    }
    return { walletId: null, cleanedRemainder: remainder };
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
 * sesuai state parse (lihat PRD §8.5).
 */
export function buildHint(result: ParseResult | null, raw: string): string {
    if (!raw.trim()) return 'Contoh: 28rb kopi · +500rb gaji';
    if (!result) return 'Belum terbaca. Coba: 28rb kopi';
    const dir = result.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    return `${dir} · ${result.category} · Rp ${result.amount.toLocaleString('id-ID')}`;
}
