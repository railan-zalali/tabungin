import { calculateStreak, formatStreakLabel, toDayKey } from '../../src/utils/streakCalculator';

const DAY = 24 * 60 * 60 * 1000;

/** Bangun waktu lokal agar tidak ikut tergeser timezone test runner. */
const day = (offset: number, base = new Date(2026, 9, 12, 15, 0, 0)) =>
    toDayKey(base.getTime()) + offset * DAY;

const NOW = new Date(2026, 9, 12, 15, 0, 0).getTime();

describe('calculateStreak', () => {
    it('nol untuk riwayat kosong', () => {
        expect(calculateStreak([], NOW)).toEqual({ current: 0, best: 0, loggedToday: false });
    });

    it('hitung hari berturut-turut sampai hari ini', () => {
        const result = calculateStreak([day(0), day(-1), day(-2), day(-3)], NOW);
        expect(result).toEqual({ current: 4, best: 4, loggedToday: true });
    });

    // Kalau user belum mencatat hari ini, streak tetap dihitung sampai kemarin
    // supaya badge tidak hilang setiap pagi.
    it('masih menghitung sampai kemarin kalau belum catat hari ini', () => {
        const result = calculateStreak([day(-1), day(-2)], NOW);
        expect(result.current).toBe(2);
        expect(result.loggedToday).toBe(false);
    });

    it('putus kalau ada jeda lebih dari satu hari', () => {
        const result = calculateStreak([day(-1), day(-3), day(-4)], NOW);
        expect(result.current).toBe(1);
        expect(result.best).toBe(2);
    });

    it('beberapa transaksi di hari yang sama dihitung satu hari', () => {
        const result = calculateStreak([day(0), day(0), day(-1)], NOW);
        expect(result.current).toBe(2);
    });

    it('best ingat rekor lama yang tidak lagi berjalan', () => {
        // 10 hari beruntun dulu, lalu jeda, lalu 1 hari terakhir.
        const dates = [
            day(-30), day(-29), day(-28), day(-27), day(-26),
            day(-25), day(-24), day(-23), day(-22), day(-21),
            day(-1),
        ];
        const result = calculateStreak(dates, NOW);
        expect(result.current).toBe(1);
        expect(result.best).toBe(10);
    });

    it('urutan input tidak berpengaruh', () => {
        const result = calculateStreak([day(-2), day(0), day(-1)], NOW);
        expect(result.current).toBe(3);
    });

    it('mengabaikan transaksi bertanggal masa depan agar tidak mereset current ke 0', () => {
        const result = calculateStreak([day(-2), day(-1), day(0), day(3), day(10)], NOW);
        expect(result).toEqual({ current: 3, best: 3, loggedToday: true });
    });

    it('nol bila semua transaksi bertanggal masa depan', () => {
        const result = calculateStreak([day(1), day(5)], NOW);
        expect(result).toEqual({ current: 0, best: 0, loggedToday: false });
    });

    it('melaporkan best = 1 untuk riwayat satu hari di masa lalu', () => {
        const result = calculateStreak([day(-10)], NOW);
        expect(result).toEqual({ current: 0, best: 1, loggedToday: false });
    });
});

describe('formatStreakLabel', () => {
    it('tidak tampil untuk streak yang terlalu pendek', () => {
        // 1 hari tidak layak jadi "1 hari berturut-turut" di header.
        expect(formatStreakLabel({ current: 1, best: 9, loggedToday: true })).toBeNull();
        expect(formatStreakLabel({ current: 0, best: 0, loggedToday: false })).toBeNull();
    });

    it('menampilkan jumlah hari', () => {
        expect(formatStreakLabel({ current: 7, best: 7, loggedToday: true })).toBe(
            '7 hari berturut-turut',
        );
    });
});