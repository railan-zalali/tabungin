import { useThemeStore, useTheme, mix } from '../../src/store/useThemeStore';
import { Colors as BaseColors } from '../../src/constants/colors';
import { renderHook, act } from '@testing-library/react-native';

function parseRgb(hex: string) {
    const clean = hex.replace('#', '');
    const value = parseInt(clean, 16);
    return {
        r: (value >> 16) & 255,
        g: (value >> 8) & 255,
        b: value & 255,
    };
}

describe('useThemeStore', () => {
    beforeEach(() => {
        useThemeStore.setState({ mode: 'light', textSize: 'normal', hapticEnabled: true });
    });

    it('starts with light mode defaults', () => {
        const { mode, textSize, hapticEnabled } = useThemeStore.getState();
        expect(mode).toBe('light');
        expect(textSize).toBe('normal');
        expect(hapticEnabled).toBe(true);
    });

    it('toggles to dark mode', () => {
        act(() => {
            useThemeStore.getState().setMode('dark');
        });
        expect(useThemeStore.getState().mode).toBe('dark');
    });

    it('toggles back to light mode', () => {
        act(() => {
            useThemeStore.getState().setMode('dark');
            useThemeStore.getState().setMode('light');
        });
        expect(useThemeStore.getState().mode).toBe('light');
    });

    it('updates text size', () => {
        act(() => {
            useThemeStore.getState().setTextSize('xlarge');
        });
        expect(useThemeStore.getState().textSize).toBe('xlarge');
    });

    it('updates haptic preference', () => {
        act(() => {
            useThemeStore.getState().setHapticEnabled(false);
        });
        expect(useThemeStore.getState().hapticEnabled).toBe(false);
    });
});

describe('useTheme', () => {
    beforeEach(() => {
        useThemeStore.setState({ mode: 'light', textSize: 'normal', hapticEnabled: true });
    });

    it('exposes light colors when mode is light', () => {
        const { result } = renderHook(() => useTheme());
        expect(result.current.isDark).toBe(false);
        expect(result.current.mode).toBe('light');
        expect(result.current.colors.background).toBeTruthy();
        expect(result.current.colors.textPrimary).toBeTruthy();
    });

    it('exposes dark colors when mode is dark', () => {
        const lightBackground = renderHook(() => useTheme()).result.current.colors.background;
        act(() => {
            useThemeStore.setState({ mode: 'dark' });
        });
        const { result } = renderHook(() => useTheme());
        expect(result.current.isDark).toBe(true);
        expect(result.current.colors.background).not.toBe(lightBackground);
        expect(result.current.colors.background).toBe('#07110C');
    });

    it('provides gradients with at least two stops', () => {
        const { result } = renderHook(() => useTheme());
        expect(result.current.gradients.hero.length).toBeGreaterThanOrEqual(2);
        expect(result.current.gradients.surface.length).toBeGreaterThanOrEqual(2);
    });

    it('derives primary color from active profile when available', () => {
        act(() => {
            useThemeStore.setState({ mode: 'light' });
        });
        const { result } = renderHook(() => useTheme());
        // tanpa profil aktif -> primary default tetap terpakai
        expect(result.current.colors.primary).toMatch(/^#/);
    });

    it('exposes motion and text scale', () => {
        const { result } = renderHook(() => useTheme());
        expect(result.current.motion).toBeDefined();
        expect(typeof result.current.textScale).toBe('number');
    });

    it('mix() applies weight to the first color so 0.08 produces a subtle 8% tint', () => {
        expect(mix('#0EAD69', '#FFFFFF', 0)).toBe('#ffffff');
        expect(mix('#0EAD69', '#FFFFFF', 1)).toBe('#0ead69');

        const subtleTint = parseRgb(mix('#0EAD69', '#FFFFFF', 0.08));
        // 8% #0EAD69 (14, 173, 105) + 92% #FFFFFF (255, 255, 255) ≈ (236, 248, 243)
        expect(subtleTint.r).toBeGreaterThan(225);
        expect(subtleTint.g).toBeGreaterThan(240);
        expect(subtleTint.b).toBeGreaterThan(235);
    });

    it('produces subtle light surface tints instead of 92% solid colors', () => {
        const { result } = renderHook(() => useTheme());
        const { colors } = result.current;

        for (const token of [
            colors.primaryBg,
            colors.heroSurface,
            colors.interactiveActive,
            colors.successSurface,
            colors.warningSurface,
            colors.dangerSurface,
            colors.formFieldError,
            colors.actionTint,
        ]) {
            const rgb = parseRgb(token);
            const avgChannel = (rgb.r + rgb.g + rgb.b) / 3;
            expect(avgChannel).toBeGreaterThan(220);
        }

        // heroStart & primaryDark tetap warna brand yang kaya (untuk teks putih di hero gradient)
        const heroStartRgb = parseRgb(colors.heroStart);
        expect(heroStartRgb.g).toBeGreaterThan(150);
        expect(heroStartRgb.r).toBeLessThan(80);
    });

    it('preserves dark glassOverlay and dark actionTint surface in dark mode', () => {
        act(() => {
            useThemeStore.setState({ mode: 'dark' });
        });
        const { result } = renderHook(() => useTheme());
        const { colors } = result.current;

        expect(colors.glassOverlay).toBe(BaseColors.dark.glassOverlay);
        expect(colors.glassOverlay).not.toBe(BaseColors.glassOverlay);

        // actionTint di dark mode tetap permukaan gelap agar textPrimary putih terbaca
        const darkActionRgb = parseRgb(colors.actionTint);
        const avgChannel = (darkActionRgb.r + darkActionRgb.g + darkActionRgb.b) / 3;
        expect(avgChannel).toBeLessThan(80);
    });

    it('memoizes useTheme() return value and palette across re-renders', () => {
        const { result, rerender } = renderHook(() => useTheme());
        const first = result.current;

        rerender({});
        expect(result.current).toBe(first);
        expect(result.current.colors).toBe(first.colors);
        expect(result.current.gradients).toBe(first.gradients);
        expect(result.current.shadow).toBe(first.shadow);
    });
});
