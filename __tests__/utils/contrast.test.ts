// Unit test util kontras WCAG (keputusan warna Q2 PRD §15).
import { contrastRatio, pickOnColor } from '../../src/utils/contrast';

describe('contrast', () => {
    it('rasio putih-hitam mendekati 21', () => {
        expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 0);
    });

    it('brand #0EAD69 + putih di bawah AA (fakta pendorong onPrimary)', () => {
        expect(contrastRatio('#0EAD69', '#FFFFFF')).toBeLessThan(4.5);
    });

    it('memilih teks gelap untuk brand #0EAD69 (kontras ≥ 4.5)', () => {
        const on = pickOnColor('#0EAD69');
        expect(on).toBe('#0D1813');
        expect(contrastRatio('#0EAD69', on)).toBeGreaterThanOrEqual(4.5);
    });

    it('memilih putih untuk primaryDark #0A6E44', () => {
        expect(pickOnColor('#0A6E44')).toBe('#FFFFFF');
    });

    it('semua warna profil mendapat pasangan kontras ≥ 4.5', () => {
        const palette = ['#0EAD69', '#2563EB', '#F59E0B', '#DC2626', '#9333EA', '#0891B2', '#16A34A'];
        for (const bg of palette) {
            expect(contrastRatio(bg, pickOnColor(bg))).toBeGreaterThanOrEqual(4.5);
        }
    });
});
