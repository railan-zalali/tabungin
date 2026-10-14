// Unit test untuk accentTransition — regresi crash Android Okt 2026.
//
// Crash: `[Reanimated] Invalid color value: ""` di ScreenShell pada layar
// pertama. Penyebab: warna asal/tujuan adalah `let` modul biasa yang tidak
// tersinkron ke UI thread — worklet selalu melihat nilai awal `''`.
// Perbaikan: warna disimpan di shared value + fallback valid.
import {
    driveAccentTransition,
    getAccentState,
    interpolateAccent,
    resetAccentState,
} from '../../src/utils/accentTransition';

describe('accentTransition', () => {
    beforeEach(() => {
        resetAccentState();
    });

    it('seed instan pada drive pertama (tanpa animasi)', () => {
        driveAccentTransition('#0EAD69');
        const state = getAccentState();
        expect(state.seeded).toBe(true);
        expect(state.from).toBe('#0EAD69');
        expect(state.to).toBe('#0EAD69');
    });

    it('mengabaikan warna kosong — tidak pernah menyimpan string invalid', () => {
        driveAccentTransition('');
        const state = getAccentState();
        expect(state.from).not.toBe('');
        expect(state.to).not.toBe('');
    });

    it('no-op bila warna sama (tidak memicu animasi ulang)', () => {
        driveAccentTransition('#0EAD69');
        driveAccentTransition('#0EAD69');
        const state = getAccentState();
        expect(state.to).toBe('#0EAD69');
        expect(state.progress).toBe(1);
    });

    it('berpindah ke warna baru saat profil diganti', () => {
        driveAccentTransition('#0EAD69');
        driveAccentTransition('#2563EB');
        const state = getAccentState();
        expect(state.from).toBe('#0EAD69');
        expect(state.to).toBe('#2563EB');
    });

    it('interpolateAccent mengembalikan string warna valid', () => {
        driveAccentTransition('#0EAD69');
        const color = interpolateAccent();
        expect(typeof color).toBe('string');
        expect(color.length).toBeGreaterThan(0);
    });
});
