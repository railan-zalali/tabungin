// Unit test untuk useFlipLayout — padanan plugin Flip GSAP (PRD §9.1 / T11).
//
// Kontrak:
//   - Gerakan penuh → mengembalikan layout transition (baris lama mendorong
//     turun saat baris baru masuk).
//   - Reduced-motion (setelan) → `undefined` (tidak ada gerak, §9.3 #10).
import { act, renderHook } from '@testing-library/react-native';
import { useFlipLayout } from '../../src/motion';
import { useThemeStore } from '../../src/store/useThemeStore';

describe('useFlipLayout (PRD T11)', () => {
    afterEach(() => {
        act(() => {
            useThemeStore.getState().setReduceMotion(false);
        });
    });

    it('mengembalikan transisi layout saat gerakan penuh', () => {
        act(() => {
            useThemeStore.getState().setReduceMotion(false);
        });
        const { result } = renderHook(() => useFlipLayout());
        expect(result.current).toBeDefined();
    });

    it('mengembalikan undefined saat "Kurangi gerakan" aktif', () => {
        act(() => {
            useThemeStore.getState().setReduceMotion(true);
        });
        const { result } = renderHook(() => useFlipLayout());
        expect(result.current).toBeUndefined();
    });
});
