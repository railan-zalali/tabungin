// Unit test helper grafik (PRD §8.4 / T4).
//
// Fokus pada kasus tepi yang sering merusak tampilan: rentang nol (semua nilai
// sama) dan nilai di luar 0..1.
import {
    buildDonutSegments,
    buildLinePoints,
    clamp,
    clamp01,
    mapRange,
    pointsToPath,
} from '../../src/components/charts/chartMath';

describe('chartMath', () => {
    describe('clamp01', () => {
        it('membatasi ke rentang 0..1', () => {
            expect(clamp01(0.5)).toBe(0.5);
            expect(clamp01(-2)).toBe(0);
            expect(clamp01(3)).toBe(1);
        });

        it('menjaga NaN tidak bocor ke strokeDashoffset', () => {
            expect(clamp01(Number.NaN)).toBe(0);
            expect(clamp01(Number.POSITIVE_INFINITY)).toBe(1);
            expect(clamp01(Number.NEGATIVE_INFINITY)).toBe(0);
        });
    });

    describe('clamp', () => {
        it('membatasi ke rentang khusus', () => {
            expect(clamp(5, 0, 10)).toBe(5);
            expect(clamp(-5, 0, 10)).toBe(0);
            expect(clamp(50, 0, 10)).toBe(10);
        });
    });

    describe('mapRange', () => {
        it('memetakan linier', () => {
            expect(mapRange(5, 0, 10, 0, 100)).toBe(50);
            expect(mapRange(0, 0, 10, 20, 30)).toBe(20);
            expect(mapRange(10, 0, 10, 20, 30)).toBe(30);
        });

        it('TIDAK meng-clamp nilai di luar rentang input (setara GSAP)', () => {
            // mapRange(-1, 0, 10, 0, 100) === -10
            expect(mapRange(-1, 0, 10, 0, 100)).toBe(-10);
            expect(mapRange(20, 0, 10, 0, 100)).toBe(200);
        });

        it('tidak division-by-zero saat rentang input nol', () => {
            expect(mapRange(5, 3, 3, 7, 9)).toBe(7);
        });
    });

    describe('buildLinePoints', () => {
        it('mengembalikan array kosong untuk input kosong', () => {
            expect(buildLinePoints([], 100, 50)).toEqual([]);
        });

        it('menempatkan titik pertama dan terakhir di tepi kiri/kanan', () => {
            const points = buildLinePoints([10, 20, 30], 100, 50, 0);
            expect(points).toHaveLength(3);
            expect(points[0]!.x).toBe(0);
            expect(points[2]!.x).toBe(100);
        });

        it('menaruh garis di tengah kotak saat semua nilai sama (rentang 0)', () => {
            const points = buildLinePoints([5, 5, 5], 100, 50, 0);
            points.forEach((p) => expect(p.y).toBe(25));
        });

        it('menaruh nilai terbesar di atas dan terkecil di bawah', () => {
            const points = buildLinePoints([0, 50, 100], 100, 50, 0);
            expect(points[0]!.y).toBe(50);
            expect(points[2]!.y).toBe(0);
        });

        it('menengahi satu titik tunggal di tengah secara horizontal', () => {
            const points = buildLinePoints([7], 100, 50, 0);
            expect(points).toHaveLength(1);
            expect(points[0]!.x).toBe(50);
        });
    });

    describe('pointsToPath', () => {
        it('menghasilkan path valid dari titik', () => {
            const path = pointsToPath([
                { x: 0, y: 10 },
                { x: 10, y: 20 },
            ]);
            expect(path).toBe('M0.00,10.00 L10.00,20.00');
        });

        it('mengembalikan string kosong tanpa titik', () => {
            expect(pointsToPath([])).toBe('');
        });
    });

    describe('buildDonutSegments (RPT-2)', () => {
        it('menormalisasi nilai menjadi pecahan berjumlah 1', () => {
            const segments = buildDonutSegments([50, 30, 20]);
            expect(segments).toHaveLength(3);
            expect(segments[0]).toEqual({ fraction: 0.5, offset: 0 });
            expect(segments[1]).toEqual({ fraction: 0.3, offset: 0.5 });
            expect(segments[2]).toEqual({ fraction: 0.2, offset: 0.8 });
            const total = segments.reduce((acc, s) => acc + s.fraction, 0);
            expect(total).toBeCloseTo(1);
        });

        it('mengabaikan nilai negatif dan non-finite', () => {
            const segments = buildDonutSegments([100, -50, Number.NaN]);
            expect(segments[0]).toEqual({ fraction: 1, offset: 0 });
        });

        it('total nol menjadi satu segmen penuh (empty state)', () => {
            expect(buildDonutSegments([])).toEqual([{ fraction: 1, offset: 0 }]);
            expect(buildDonutSegments([0, 0])).toEqual([{ fraction: 1, offset: 0 }]);
        });
    });
});