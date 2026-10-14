// Helper matematika bersama untuk komponen grafik (PRD §8.4 / T4).
//
// Padanan `gsap.utils` (§9.1): clamp + mapRange. Dipisah dari komponen agar
// mudah diuji tanpa render.

/**
 * Batasi ke rentang 0..1.
 *
 * `NaN` dipetakan ke 0. `±Infinity` tetap di-clamp ke ujung rentang — memakai
 * `isFinite` untuk keduanya akan salah, karena `Infinity` jelas bermaksud
 * "lebih besar dari semua nilai valid".
 *
 * Penting: nilai di luar rentang tidak boleh lolos ke `strokeDashoffset`,
 * karena akan membuat ring hilang atau berputar terbalik.
 */
export function clamp01(value: number): number {
    if (Number.isNaN(value)) return 0;
    if (value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
}

export function clamp(value: number, min: number, max: number): number {
    if (Number.isNaN(value)) return min;
    if (value <= min) return min;
    if (value >= max) return max;
    return value;
}

/**
 * Padanan `gsap.utils.mapRange`.
 *
 * Sengaja tidak meng-clamp hasil, sama seperti GSAP: nilai di luar rentang
 * masih berguna di beberapa tempat (mis. progress 1.2 saat animasi belum
 * selesai). Panggil `clamp()` di pemanggil bila hasil harus dibatasi.
 */
export function mapRange(
    value: number,
    inMin: number,
    inMax: number,
    outMin: number,
    outMax: number
): number {
    if (!Number.isFinite(value)) return outMin;
    if (inMax === inMin) return outMin;
    const t = (value - inMin) / (inMax - inMin);
    return outMin + t * (outMax - outMin);
}

/**
 * Susun titik-titik path SVG untuk sebuah seri.
 * Mengembalikan array `{x, y}` di dalam kotak `width x height` dengan padding.
 *
 * Flat (semua nilai sama) ditangani eksplisit: kalau rentang 0, garis digambar
 * di tengah kotak — tanpa ini sparkline akan meledak ke tepi atas/bawah.
 */
export function buildLinePoints(
    values: number[],
    width: number,
    height: number,
    padding = 4
): { x: number; y: number }[] {
    if (values.length === 0) return [];

    const innerW = Math.max(1, width - padding * 2);
    const innerH = Math.max(1, height - padding * 2);

    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;

    return values.map((value, index) => {
        const x = padding + (values.length === 1 ? innerW / 2 : (index / (values.length - 1)) * innerW);
        const y =
            range === 0
                ? padding + innerH / 2
                : padding + innerH - ((value - min) / range) * innerH;
        return { x, y };
    });
}

/** Ubah titik-titik menjadi string path `M x,y L x,y …`. */
export function pointsToPath(points: { x: number; y: number }[]): string {
    if (points.length === 0) return '';
    return points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(' ');
}

export interface DonutSegment {
    /** Pecahan 0..1 dari total (sudah dinormalisasi, jumlah = 1). */
    fraction: number;
    /** Offset pecahan dari awal lingkaran (0 = atas, searah jarum jam). */
    offset: number;
}

/**
 * Bagi total menjadi segmen donat (RPT-2). Nilai negatif/diabaikan → 0;
 * total 0 → satu segmen penuh (pemanggil menampilkan empty state).
 */
export function buildDonutSegments(values: number[]): DonutSegment[] {
    const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
    const total = clean.reduce((acc, v) => acc + v, 0);
    if (total <= 0) return [{ fraction: 1, offset: 0 }];
    let cursor = 0;
    return clean.map((v) => {
        const fraction = v / total;
        const segment = { fraction, offset: cursor };
        cursor += fraction;
        return segment;
    });
}