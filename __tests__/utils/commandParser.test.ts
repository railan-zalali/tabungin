// Unit test untuk CommandParser (PRD §10.3 + Lampiran C).
//
// Target: ≥ 80% parse rate pada 50 frasa representatif dari berbagai persona
// (Dinda, Bagas, Bu Tati, dst.). Input tidak valid tidak boleh crash.
import { parseCommand, buildHint, type ParseResult } from '../../src/utils/commandParser';

interface PhraseExpectation {
    input: string;
    label: string;
    expect: (r: ParseResult) => boolean;
}

const PHRASES: PhraseExpectation[] = [
    // === Lampiran C PRD — contoh resmi =============================
    { input: '28rb kopi', label: 'Lampiran C #1', expect: (r) => r.amount === 28_000 && r.type === 'expense' && r.category === 'Makan & Minum' },
    { input: '28000 kopi', label: 'Lampiran C #2', expect: (r) => r.amount === 28_000 && r.type === 'expense' && r.category === 'Makan & Minum' },
    { input: '+2jt gaji', label: 'Lampiran C #3', expect: (r) => r.amount === 2_000_000 && r.type === 'income' && r.category === 'Gaji' },
    { input: '+500rb dari Salsa', label: 'Lampiran C #4', expect: (r) => r.amount === 500_000 && r.type === 'income' && r.category === 'Pemasukan' },
    { input: '15rb parkir', label: 'Lampiran C #5', expect: (r) => r.amount === 15_000 && r.type === 'expense' && r.category === 'Transport' },
    { input: '120rb indomaret', label: 'Lampiran C #6', expect: (r) => r.amount === 120_000 && r.type === 'expense' && r.category === 'Belanja' },
    { input: '350rb tagihan listrik', label: 'Lampiran C #7', expect: (r) => r.amount === 350_000 && r.type === 'expense' && r.category === 'Tagihan' },
    { input: '1.5jt sewa', label: 'Lampiran C #8', expect: (r) => r.amount === 1_500_000 && r.type === 'expense' },
    // === Dinda (karyawan) — pencatatan harian ======================
    { input: '45rb mcd', label: 'Dinda #1', expect: (r) => r.amount === 45_000 && r.category === 'Makan & Minum' },
    { input: '12rb ojek', label: 'Dinda #2', expect: (r) => r.amount === 12_000 && r.category === 'Transport' },
    { input: '8k boba', label: 'Dinda #3', expect: (r) => r.amount === 8_000 && r.category === 'Makan & Minum' },
    { input: '20rb bensin', label: 'Dinda #4', expect: (r) => r.amount === 20_000 && r.category === 'Transport' },
    { input: '150rb shopee', label: 'Dinda #5', expect: (r) => r.amount === 150_000 && r.category === 'Belanja' },
    { input: '50rb grab', label: 'Dinda #6', expect: (r) => r.amount === 50_000 && r.category === 'Transport' },
    { input: '10rb warteg', label: 'Dinda #7', expect: (r) => r.amount === 10_000 && r.category === 'Makan & Minum' },
    { input: '90rb nonton bioskop', label: 'Dinda #8', expect: (r) => r.amount === 90_000 && r.category === 'Hiburan' },
    { input: '230rb belanja baju', label: 'Dinda #9', expect: (r) => r.amount === 230_000 && r.category === 'Belanja' },
    { input: '70rb parkir mall', label: 'Dinda #10', expect: (r) => r.amount === 70_000 && r.category === 'Transport' },
    // === Bagas (freelancer) — pemasukan tidak teratur ===============
    { input: '+2.5jt dari Klien Budi', label: 'Bagas #1', expect: (r) => r.amount === 2_500_000 && r.type === 'income' },
    { input: '+750rb freelance', label: 'Bagas #2', expect: (r) => r.amount === 750_000 && r.type === 'income' && r.category === 'Freelance' },
    { input: '+1.2jt project', label: 'Bagas #3', expect: (r) => r.amount === 1_200_000 && r.type === 'income' && r.category === 'Freelance' },
    { input: '+300rb transfer mama', label: 'Bagas #4', expect: (r) => r.amount === 300_000 && r.type === 'income' },
    { input: '+5jt bonus', label: 'Bagas #5', expect: (r) => r.amount === 5_000_000 && r.type === 'income' && r.category === 'Hadiah' },
    { input: '+80rb cashback', label: 'Bagas #6', expect: (r) => r.amount === 80_000 && r.type === 'income' },
    { input: '+1.5jt investasi', label: 'Bagas #7', expect: (r) => r.amount === 1_500_000 && r.type === 'income' && r.category === 'Investasi' },
    // === Bu Tati (pedagang) — banyak piutang/utang ===================
    { input: '200rb bayar utang', label: 'Bu Tati #1', expect: (r) => r.amount === 200_000 && r.type === 'expense' },
    { input: '+450rb piutang Andi', label: 'Bu Tati #2', expect: (r) => r.amount === 450_000 && r.type === 'income' },
    { input: '30rb bensin', label: 'Bu Tati #3', expect: (r) => r.amount === 30_000 && r.category === 'Transport' },
    { input: '180rb belanja stok', label: 'Bu Tati #4', expect: (r) => r.amount === 180_000 && r.category === 'Belanja' },
    { input: '+800rb jualan', label: 'Bu Tati #5', expect: (r) => r.amount === 800_000 && r.type === 'income' && r.category === 'Bisnis' },
    // === Rafi & Salsa (pasangan, shared) =============================
    { input: '125rb listrik', label: 'Shared #1', expect: (r) => r.amount === 125_000 && r.category === 'Tagihan' },
    { input: '200rb wifi', label: 'Shared #2', expect: (r) => r.amount === 200_000 && r.category === 'Tagihan' },
    { input: '95rb pdam', label: 'Shared #3', expect: (r) => r.amount === 95_000 && r.category === 'Tagihan' },
    { input: '+1jt pulsa', label: 'Shared #4', expect: (r) => r.amount === 1_000_000 && r.type === 'income' && r.category === 'Tagihan' },
    { input: '85rb dokter', label: 'Shared #5', expect: (r) => r.amount === 85_000 && r.category === 'Kesehatan' },
    // === Format angka tambahan ======================================
    { input: '1,5jt makan', label: 'Format #1', expect: (r) => r.amount === 1_500_000 },
    { input: '25000 makan', label: 'Format #2', expect: (r) => r.amount === 25_000 },
    { input: '2.5jt', label: 'Format #3', expect: (r) => r.amount === 2_500_000 },
    { input: '3,75jt', label: 'Format #4', expect: (r) => r.amount === 3_750_000 },
    { input: '500 ribu', label: 'Format #5', expect: (r) => r.amount === 500_000 },
    { input: '2 juta', label: 'Format #6', expect: (r) => r.amount === 2_000_000 },
    // === Kasus wajar lainnya =========================================
    { input: '60rb bakso', label: 'Lain #1', expect: (r) => r.amount === 60_000 && r.category === 'Makan & Minum' },
    { input: '25rb mie', label: 'Lain #2', expect: (r) => r.amount === 25_000 && r.category === 'Makan & Minum' },
    { input: '40rb steam', label: 'Lain #3', expect: (r) => r.amount === 40_000 && r.category === 'Hiburan' },
    { input: '15rb spp', label: 'Lain #4', expect: (r) => r.amount === 15_000 && r.category === 'Pendidikan' },
    { input: '300rb reksadana', label: 'Lain #5', expect: (r) => r.amount === 300_000 && r.category === 'Investasi' },
    { input: '100rb spa', label: 'Lain #6', expect: (r) => r.amount === 100_000 && r.type === 'expense' },
    // === Input yang GAGAL parse (tidak boleh crash) ==================
    { input: 'kopi', label: 'Gagal #1', expect: () => false },
    { input: '', label: 'Gagal #2', expect: () => false },
    { input: '   ', label: 'Gagal #3', expect: () => false },
    { input: '+0 kopi', label: 'Gagal #4', expect: () => false },
];

describe('CommandParser', () => {
    describe('frasa representatif (≥ 50)', () => {
        PHRASES.forEach((phrase) => {
            const { input, label, expect: checkExpectation } = phrase;
            it(`"${input}" (${label})`, () => {
                const result = parseCommand(input);
                if (label.startsWith('Gagal')) {
                    expect(result).toBeNull();
                } else {
                    expect(result).not.toBeNull();
                    if (result) {
                        expect(checkExpectation(result)).toBe(true);
                    }
                }
            });
        });
    });

    it('parse rate ≥ 80% pada set frasa representatif', () => {
        const validPhrases = PHRASES.filter((p) => !p.label.startsWith('Gagal'));
        const successCount = validPhrases.filter((p) => {
            const r = parseCommand(p.input);
            return r !== null && p.expect(r);
        }).length;
        const rate = successCount / validPhrases.length;
        expect(rate).toBeGreaterThanOrEqual(0.8);
    });

    describe('dompet eksplisit (Q5 §15)', () => {
        const wallets = [
            { id: 'bca', name: 'BCA' },
            { id: 'utama', name: 'Dompet Utama' },
            { id: 'cash', name: 'Cash' },
        ];

        it('"28rb kopi ke BCA" → walletId bca, deskripsi bersih', () => {
            const r = parseCommand('28rb kopi ke BCA', wallets);
            expect(r).not.toBeNull();
            expect(r?.walletId).toBe('bca');
            expect(r?.description).toBe('Kopi');
        });

        it('"50rb bensin di dompet utama" → nama panjang menang', () => {
            const r = parseCommand('50rb bensin di dompet utama', wallets);
            expect(r?.walletId).toBe('utama');
        });

        it('tanpa penyebutan → walletId null (kompatibel)', () => {
            const r = parseCommand('28rb kopi', wallets);
            expect(r?.walletId).toBeNull();
        });

        it('tanpa daftar dompet → walletId null', () => {
            expect(parseCommand('28rb kopi ke BCA')?.walletId).toBeNull();
        });

        it('"cashback" tidak salah cocok dengan dompet "Cash"', () => {
            const r = parseCommand('+80rb cashback', wallets);
            expect(r?.walletId).toBeNull();
        });

        it('"15rb parkir pakai cash" → cash', () => {
            expect(parseCommand('15rb parkir pakai cash', wallets)?.walletId).toBe('cash');
        });
    });

    describe('buildHint', () => {
        it('mengembalikan placeholder saat input kosong', () => {
            const hint = buildHint(null, '');
            expect(hint.toLowerCase()).toContain('contoh');
        });

        it('mengembalikan pesan gagal saat parse null dan ada teks', () => {
            const hint = buildHint(null, 'kopi');
            expect(hint.toLowerCase()).toContain('belum terbaca');
        });

        it('merangkum hasil parse', () => {
            const r = parseCommand('28rb kopi');
            expect(r).not.toBeNull();
            if (r) {
                const hint = buildHint(r, '28rb kopi');
                expect(hint).toContain('Pengeluaran');
                expect(hint).toContain('Makan & Minum');
                expect(hint).toContain('28.000');
            }
        });
    });
});
