// Pencocokan merchant/teks struk ke kategori transaksi.
//
// Aturan PRD OCR Integration §4.7. Pemetaan di bawah memakai "kategori
// kanonik" (id legacy + nama umum) lalu dipetakan ke kategori milik user
// supaya hasilnya selalu berupa ID kategori yang benar-benar ada di picker.
//
// Kalau daftar kategori user belum tersedia (mis. saat unit test atau saat
// store kategori masih loading), fungsi mengembalikan id kanonik sebagai
// fallback. Pemanggil tetap harus memvalidasi id tersebut sebelum menyimpan.

export interface CategoryOption {
    id: string;
    name: string;
    type?: "income" | "expense" | "both";
}

export interface CategorySuggestion {
    /** ID kategori user, atau id kanonik bila kategori user belum tersedia. */
    category: string | null;
    /** 0–100. */
    confidence: number;
    /** Nama kategori kanonik yang cocok, berguna untuk telemetry/debug. */
    matchedCategory: string | null;
}

interface CanonicalCategory {
    id: string;
    name: string;
    aliases: string[];
}

const CANONICAL: Record<string, CanonicalCategory> = {
    food: {
        id: "food",
        name: "Makanan",
        aliases: ["makan & minum", "makanan & minuman", "makanan", "food", "kuliner"],
    },
    shopping: {
        id: "shopping",
        name: "Belanja",
        aliases: ["belanja", "shopping", "belanja harian"],
    },
    transport: {
        id: "transport",
        name: "Transportasi",
        aliases: ["transportasi", "transport", "transportasi & bbm"],
    },
    health: {
        id: "health",
        name: "Kesehatan",
        aliases: ["kesehatan", "health", "medis", "obat"],
    },
    bills: {
        id: "bills",
        name: "Tagihan",
        aliases: ["tagihan", "tagihan & utilitas", "bills", "utilitas"],
    },
    entertainment: {
        id: "entertainment",
        name: "Hiburan",
        aliases: ["hiburan", "entertainment", "rekreasi"],
    },
    education: {
        id: "education",
        name: "Pendidikan",
        aliases: ["pendidikan", "education", "edukasi"],
    },
    other_expense: {
        id: "other_expense",
        name: "Lainnya",
        aliases: ["lainnya", "lain-lain", "other", "other expense"],
    },
};

interface MatchRule {
    category: CanonicalCategory;
    keywords: string[];
}

// Merchant/ kata kunci diurutkan dari yang paling spesifik. Pencocokan
// dilakukan per token sehingga "mie" tidak ikut cocok dengan "member".
const MERCHANT_RULES: MatchRule[] = [
    {
        category: CANONICAL.food,
        keywords: [
            "kfc", "mcdonald", "mcd", "burger king", "pizza hut", "domino pizza",
            "starbucks", "kopi kenangan", "janji jiwa", "chatime", "mixue",
            "geprek", "warteg", "warung makan", "rumah makan", "restoran", "resto",
            "cafe", "kafe", "foodcourt", "food court", "bakso", "sate", "soto",
            "ayam geprek", "ayam bakar", "nasi goreng", "mie ayam", "martabak",
            "gofood", "grabfood", "shopeefood", "breadtalk", "jco", "dunkin",
        ],
    },
    {
        category: CANONICAL.shopping,
        keywords: [
            "indomaret", "alfamart", "alfamidi", "circle k", "lawson", "familymart",
            "hypermart", "giant", "transmart", "carrefour", "superindo", "supermarket",
            "minimarket", "tokopedia", "shopee", "lazada", "blibli", "ace hardware",
            "informa", "ikea", "uniqlo", "h&m", "zara", "matahari", "ramayana",
            "guardian", "watsons", "super drug", "hypermart",
        ],
    },
    {
        category: CANONICAL.transport,
        keywords: [
            "shell", "pertamina", "spbu", "bbm", "bensin", "solar", "parkir",
            "grab", "gojek", "uber", "maxim", "indriver", "bluebird", "taksi",
            "kai", "kereta", "mrt", "lrt", "transjakarta", "bus", "travel",
            "e-toll", "etoll", "tol", "bengkel", "servis motor", "servis mobil",
            "cuci mobil", "cuci motor", "tambal ban",
        ],
    },
    {
        category: CANONICAL.health,
        keywords: [
            "kimia farma", "apotek", "apotik", "klinik", "rumah sakit", "hospital",
            "dokter", "lab", "laboratorium", "optik", "vitamin", "obat", "farmasi",
            "halodoc", "alodokter", "dentist", "dokter gigi",
        ],
    },
    {
        category: CANONICAL.bills,
        keywords: [
            "pln", "listrik", "pdam", "air minum", "telkom", "indihome", "internet",
            "pulsa", "paket data", "bpjs", "asuransi", "iuran", "tagihan",
            "kartu kredit", "cicilan", "kredit", "wifi", "first media", "biznet",
        ],
    },
    {
        category: CANONICAL.entertainment,
        keywords: [
            "bioskop", "cinema", "cgv", "xxi", "cinepolis", "netflix", "spotify",
            "youtube premium", "steam", "game", "konser", "karaoke", "hotel",
            "wisata", "tiket nonton", "tiket konser",
        ],
    },
    {
        category: CANONICAL.education,
        keywords: [
            "sekolah", "kampus", "universitas", "kursus", "bimbingan belajar",
            "udemy", "coursera", "gramedia", "toko buku", "buku", "alat tulis",
            "spp", "uang kuliah",
        ],
    },
];

const KEYWORD_RULES: MatchRule[] = [
    {
        category: CANONICAL.transport,
        keywords: ["bbm", "bensin", "pertalite", "pertamax", "solar", "parkir", "tol", "tiket"],
    },
    {
        category: CANONICAL.health,
        keywords: ["obat", "resep", "dokter", "klinik", "vitamin", "apotek"],
    },
    {
        category: CANONICAL.bills,
        keywords: ["listrik", "pln", "pdam", "air", "internet", "pulsa", "tagihan", "bpjs"],
    },
    {
        category: CANONICAL.food,
        keywords: ["makan", "minum", "kopi", "teh", "roti", "snack", "cemilan"],
    },
    {
        category: CANONICAL.shopping,
        keywords: ["belanja", "diskon", "promo", "member", "kasir", "indomaret", "alfamart"],
    },
    {
        category: CANONICAL.entertainment,
        keywords: ["nonton", "bioskop", "game", "liburan", "hotel"],
    },
    {
        category: CANONICAL.education,
        keywords: ["buku", "kursus", "sekolah", "kampus"],
    },
];

function normalize(value: string): string {
    return value
        .toLowerCase()
        .replace(/&/g, " dan ")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function containsPhrase(haystack: string, phrase: string): boolean {
    const normalizedHaystack = ` ${normalize(haystack)} `;
    const normalizedPhrase = normalize(phrase);
    if (!normalizedPhrase) return false;
    return normalizedHaystack.includes(` ${normalizedPhrase} `);
}

function nameMatches(category: CategoryOption, canonical: CanonicalCategory): boolean {
    const normalizedName = normalize(category.name);
    return [canonical.name, canonical.id, ...canonical.aliases]
        .some((alias) => normalize(alias) === normalizedName);
}

/**
 * Cari kategori user yang paling cocok untuk kategori kanonik.
 * Prioritas: id yang sama → nama/alias yang sama → fallback id kanonik.
 */
function resolveUserCategory(
    canonical: CanonicalCategory,
    userCategories: CategoryOption[],
): string {
    const expenseCategories = userCategories.filter(
        (category) => !category.type || category.type === "expense" || category.type === "both",
    );

    const byId = expenseCategories.find((category) => category.id === canonical.id);
    if (byId) return byId.id;

    const byName = expenseCategories.find((category) => nameMatches(category, canonical));
    if (byName) return byName.id;

    return canonical.id;
}

function scoreMerchant(merchant: string | null): { rule: MatchRule; score: number } | null {
    if (!merchant) return null;
    const normalizedMerchant = normalize(merchant);
    if (!normalizedMerchant) return null;

    let best: { rule: MatchRule; score: number } | null = null;

    for (const rule of MERCHANT_RULES) {
        for (const keyword of rule.keywords) {
            if (!containsPhrase(normalizedMerchant, keyword)) continue;

            // Kata kunci panjang (mis. "kimia farma") lebih spesifik daripada
            // kata pendek ("lab"), jadi confidence-nya lebih tinggi.
            const specificity = Math.min(4, Math.max(0, normalize(keyword).split(" ").length - 1));
            const exact = normalizedMerchant === normalize(keyword);
            const score = Math.min(96, 88 + specificity + (exact ? 4 : 0));

            if (!best || score > best.score) {
                best = { rule, score };
            }
        }
    }

    return best;
}

function scoreKeywords(rawText: string): { rule: MatchRule; score: number; hits: number } | null {
    const normalizedText = ` ${normalize(rawText)} `;
    if (normalizedText.trim().length === 0) return null;

    let best: { rule: MatchRule; score: number; hits: number } | null = null;

    for (const rule of KEYWORD_RULES) {
        const hits = rule.keywords.filter((keyword) => normalizedText.includes(` ${normalize(keyword)} `)).length;
        if (hits === 0) continue;

        const score = Math.min(86, 68 + (hits - 1) * 5);
        if (!best || score > best.score) {
            best = { rule, score, hits };
        }
    }

    return best;
}

/**
 * Sarankan kategori pengeluaran berdasarkan merchant lalu isi teks struk.
 *
 * @param merchant Nama merchant hasil parser (boleh null).
 * @param rawText Teks lengkap struk.
 * @param userCategories Kategori milik user. Kosongkan bila belum dimuat;
 *   hasilnya berupa id kanonik yang tetap stabil untuk ditampilkan.
 */
export function suggestCategory(
    merchant: string | null,
    rawText: string,
    userCategories: CategoryOption[] = [],
): CategorySuggestion {
    const merchantMatch = scoreMerchant(merchant);
    if (merchantMatch) {
        return {
            category: resolveUserCategory(merchantMatch.rule.category, userCategories),
            confidence: Math.round(merchantMatch.score),
            matchedCategory: merchantMatch.rule.category.name,
        };
    }

    const keywordMatch = scoreKeywords(rawText);
    if (keywordMatch) {
        return {
            category: resolveUserCategory(keywordMatch.rule.category, userCategories),
            confidence: Math.round(keywordMatch.score),
            matchedCategory: keywordMatch.rule.category.name,
        };
    }

    return { category: null, confidence: 0, matchedCategory: null };
}

/**
 * Ubah daftar kategori user menjadi opsi ringan untuk parser.
 * Kategori income tidak perlu dipakai karena struk selalu pengeluaran.
 */
export function toCategoryOptions(
    categories: Array<{ id: string; name: string; type?: string }>,
): CategoryOption[] {
    return categories
        .filter((category) => category.type !== "income")
        .map((category) => ({
            id: category.id,
            name: category.name,
            type: category.type === "both" ? "both" : "expense",
        }));
}
