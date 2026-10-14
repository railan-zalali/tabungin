// Konstanta keyword command bar (PRD §10.3).
//
// Dipisah dari `commandParser.ts` agar kamus dapat diperluas tanpa menyentuh
// logika parser. Penambahan keyword baru cukup append ke array terkait.

export interface CategoryMatch {
    /** Nama kategori persis seperti di `EXPENSE_CATEGORIES` / `INCOME_CATEGORIES`. */
    category: string;
    /** Kata kunci (huruf kecil). Pencocokan case-insensitive + substring. */
    keywords: string[];
}

/**
 * Daftar kategori + kata kunci. Disusun mengikuti Lampiran C PRD (50 frasa uji).
 * `other_expense` / `other_income` adalah fallback bila keyword tidak cocok.
 */
export const COMMAND_CATEGORIES: CategoryMatch[] = [
    {
        category: 'Makan & Minum',
        keywords: ['kopi', 'makan', 'minum', 'bakso', 'nasi', 'ayam', 'sate', 'mie', 'boba', 'teh', 'es', 'resto', 'warteg', 'warung', 'kfc', 'mcd', 'mcdonald', 'starbucks', 'indomaret point', 'snack', 'cemilan'],
    },
    {
        category: 'Transport',
        keywords: ['grab', 'gojek', 'ojek', 'bensin', 'parkir', 'tol', 'kereta', 'bus', 'tiket', 'bluebird', 'transport', 'bbm', 'pertamax'],
    },
    {
        category: 'Belanja',
        keywords: ['belanja', 'indomaret', 'alfamart', 'shopee', 'tokopedia', 'lazada', 'bukalapak', 'mall', 'baju', 'sepatu', 'tas'],
    },
    {
        category: 'Hiburan',
        keywords: ['nonton', 'bioskop', 'netflix', 'spotify', 'youtube', 'game', 'steam', 'playstation', 'konser', 'hiburan'],
    },
    {
        category: 'Kesehatan',
        keywords: ['dokter', 'apotek', 'obat', 'rumah sakit', 'rs', 'klinik', 'vitamin', 'kesehatan', 'bpjs'],
    },
    {
        category: 'Pendidikan',
        keywords: ['buku', 'kursus', 'kelas', 'les', 'sekolah', 'kuliah', 'spp', 'pendidikan', 'training'],
    },
    {
        category: 'Tagihan',
        keywords: ['listrik', 'pln', 'air', 'pdam', 'wifi', 'internet', 'pulsa', 'kuota', 'tagihan', 'pdam', 'bpjs', 'asuransi', 'kredit'],
    },
    {
        category: 'Gaji',
        keywords: ['gaji', 'salary'],
    },
    {
        category: 'Freelance',
        keywords: ['freelance', 'project', 'klien', 'client'],
    },
    {
        category: 'Bisnis',
        keywords: ['bisnis', 'usaha', 'toko', 'jualan'],
    },
    {
        category: 'Investasi',
        keywords: ['investasi', 'reksadana', 'saham', 'crypto', 'bitcoin', 'deposito'],
    },
    {
        category: 'Hadiah',
        keywords: ['hadiah', 'kado', 'gift', 'bonus', 'thr'],
    },
    {
        category: 'Pemasukan',
        keywords: ['dari', 'transfer', 'pemasukan', 'refund', 'cashback'],
    },
];

/**
 * Sinonim untuk suffix nominal agar parser mengenali bahasa alami:
 *   "28rb"   → 28.000   (rb / ribu / k)
 *   "2jt"    → 2.000.000 (jt / juta)
 * Pemetaan mengikuti PRD §10.3.
 */
export const NUMBER_SUFFIX: Record<string, number> = {
    rb: 1_000,
    ribu: 1_000,
    k: 1_000,
    jt: 1_000_000,
    juta: 1_000_000,
};

/**
 * Stopwords yang diabaikan saat membentuk deskripsi (mis. "untuk", "di").
 */
export const STOPWORDS = new Set(['untuk', 'di', 'ke', 'dari', 'di ', 'dengan', 'sama', 'yang', 'ini', 'itu']);
