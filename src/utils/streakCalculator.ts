// Hitung streak pencatatan harian (Konsep C §C.1.6).
//
// Sengaja hanya indikator tampilan, tanpa badge/reward system. Kalau nanti
// terbukti jadi stressor, hapus saja tampilannya di Dashboard — tidak ada
// dependensi lain ke nilai ini.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Tanggal lokal (bukan UTC) sebagai kunci hari, agar "hari ini" sesuai zona user. */
export function toDayKey(timestamp: number): number {
    const d = new Date(timestamp);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export interface StreakResult {
    /** Hari berturut-turut sampai hari ini (atau kemarin, kalau belum mencatat hari ini). */
    current: number;
    /** Rekor streak terpanjang yang pernah tercapai. */
    best: number;
    /** True kalau user sudah mencatat sesuatu hari ini juga. */
    loggedToday: boolean;
}

/**
 * @param transactionDates timestamp transaksi (ms)
 * @param now sekarang, default Date.now()
 */
export function calculateStreak(transactionDates: number[], now: number = Date.now()): StreakResult {
    if (transactionDates.length === 0) {
        return { current: 0, best: 0, loggedToday: false };
    }

    const nowDate = new Date(now);
    const today = toDayKey(now);
    const endOfToday = new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate(),
        23,
        59,
        59,
        999,
    ).getTime();

    // Abaikan transaksi bertanggal masa depan (mis. terjadwal) agar tidak
    // menggeser hari terakhir dan mereset streak aktif ke 0.
    const validDates = transactionDates.filter((ts) => ts <= endOfToday);
    if (validDates.length === 0) {
        return { current: 0, best: 0, loggedToday: false };
    }

    // ponytail: Set hari unik lalu sort — O(n log n) untuk n transaksi.
    // Kalau dataset tumbuh sampai puluhan ribu, ganti dengan query SQL
    // DISTINCT(date) yang dikelompokkan per hari.
    const days = Array.from(new Set(validDates.map(toDayKey))).sort((a, b) => a - b);

    const loggedToday = days[days.length - 1] === today;

    // Berhenti kalau jeda >= 2 hari: streak dihitung sampai kemarin saja.
    let current = 0;
    let cursor = loggedToday ? today : today - DAY_MS;
    for (let i = days.length - 1; i >= 0; i--) {
        if (days[i] !== cursor) break;
        current++;
        cursor -= DAY_MS;
    }

    let best = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
        run = days[i] - days[i - 1] === DAY_MS ? run + 1 : 1;
        if (run > best) best = run;
    }

    return { current, best: Math.max(best, current), loggedToday };
}

/** Label siap tampil; null kalau belum ada streak yang layak ditampilkan. */
export function formatStreakLabel(streak: StreakResult): string | null {
    if (streak.current < 2) return null;
    return `${streak.current} hari berturut-turut`;
}