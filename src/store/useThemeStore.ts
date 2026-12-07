import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import { Colors as BaseColors } from '../constants/colors';
import { useProfileStore } from './useProfileStore';
import { Motion, Shadow } from '../constants/theme';
import { getTextScale, setActiveTextScale } from '../constants/typography';
import { driveAccentTransition } from '../utils/accentTransition';

type ThemeMode = 'light' | 'dark';
export type TextSize = 'normal' | 'large' | 'xlarge';

interface ThemeState {
    mode: ThemeMode;
    textSize: TextSize;
    hapticEnabled: boolean;
    followSystem: boolean;
    /** PRD SET-2 — toggle "Tampilkan command bar" (default aktif). */
    showCommandBar: boolean;
    /**
     * PRD SET-2 — toggle "Kurangi gerakan". Menghormati mode reduced-motion
     * sistem (`AccessibilityInfo`) DAN preferensi pengguna di sini.
     */
    reduceMotion: boolean;

    setMode: (mode: ThemeMode) => void;
    setTextSize: (size: TextSize) => void;
    setHapticEnabled: (enabled: boolean) => void;
    setFollowSystem: (follow: boolean) => void;
    setShowCommandBar: (show: boolean) => void;
    setReduceMotion: (reduce: boolean) => void;
}

export const useThemeStore = create<ThemeState>()(
    persist(
        (set) => ({
            mode: 'light',
            textSize: 'normal',
            hapticEnabled: true,
            followSystem: false,
            showCommandBar: true,
            reduceMotion: false,

            setMode: (mode) => set({ mode, followSystem: false }),
            setTextSize: (textSize) => set({ textSize }),
            setHapticEnabled: (hapticEnabled) => set({ hapticEnabled }),
            setFollowSystem: (follow) => {
                if (follow) {
                    const sys = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
                    set({ followSystem: true, mode: sys });
                } else {
                    set({ followSystem: false });
                }
            },
            setShowCommandBar: (showCommandBar) => set({ showCommandBar }),
            setReduceMotion: (reduceMotion) => set({ reduceMotion }),
        }),
        {
            name: 'theme-storage',
            storage: createJSONStorage(() => AsyncStorage),
            version: 3,
            migrate: (persistedState, version) => {
                // Migrasi: lengkapi field baru yang mungkin belum ada di cache lama.
                const state = (persistedState ?? {}) as Partial<ThemeState>;
                const next: Partial<ThemeState> = { ...state };
                if (version < 2 && next.showCommandBar === undefined) {
                    next.showCommandBar = true;
                }
                if (version < 3 && next.reduceMotion === undefined) {
                    next.reduceMotion = false;
                }
                return next as ThemeState;
            },
            onRehydrateStorage: () => (state) => {
                if (state?.textSize) {
                    setActiveTextScale(state.textSize);
                }
            },
        }
    )
);

setActiveTextScale(useThemeStore.getState().textSize);
useThemeStore.subscribe((state, prev) => {
    if (state.textSize !== prev.textSize) {
        setActiveTextScale(state.textSize);
    }
});

// Daftarkan listener sistem sekali di module level (bukan di hook agar tidak
// muncul duplikat subscription tiap render).
Appearance.addChangeListener(({ colorScheme }) => {
    const { followSystem } = useThemeStore.getState();
    if (followSystem) {
        useThemeStore.getState().setMode(colorScheme === 'dark' ? 'dark' : 'light');
        // Jangan menonaktifkan followSystem — override manual saja yang boleh
        useThemeStore.setState({ followSystem: true });
    }
});

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function hexToRgb(hex: string) {
    const normalized = hex.replace('#', '');
    const safeHex = normalized.length === 3
        ? normalized.split('').map((char) => char + char).join('')
        : normalized;

    const value = parseInt(safeHex, 16);
    return {
        r: (value >> 16) & 255,
        g: (value >> 8) & 255,
        b: value & 255,
    };
}

function rgba(hex: string, alpha: number) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

/**
 * Campurkan `hexA` ke atas `hexB` dengan bobot `weight` (0..1) untuk `hexA`.
 * Contoh: `mix(primary, surface, 0.08)` → 8% `primary` + 92% `surface`.
 */
export function mix(hexA: string, hexB: string, weight: number) {
    const ratio = clamp(weight, 0, 1);
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);

    const toHex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
    const mixed = {
        r: a.r * ratio + b.r * (1 - ratio),
        g: a.g * ratio + b.g * (1 - ratio),
        b: a.b * ratio + b.b * (1 - ratio),
    };

    return `#${toHex(mixed.r)}${toHex(mixed.g)}${toHex(mixed.b)}`;
}

function buildThemePalette(isDark: boolean, primaryColor: string) {
    const neutralBase = isDark ? BaseColors.dark : BaseColors;
    const primaryDark = mix(isDark ? '#08110D' : '#10231A', primaryColor, isDark ? 0.42 : 0.35);
    const primarySoft = rgba(primaryColor, isDark ? 0.28 : 0.14);
    const primaryStrong = rgba(primaryColor, isDark ? 0.4 : 0.2);
    const surfaceGlass = neutralBase.surfaceGlass;
    const shadowColor = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 23, 20, 0.16)';

    const colors = {
        ...BaseColors,
        primary: primaryColor,
        primaryDark,
        primaryLight: primarySoft,
        primaryBg: mix(primaryColor, neutralBase.surface, isDark ? 0.18 : 0.08),
        background: neutralBase.background,
        backgroundAlt: neutralBase.backgroundAlt,
        backgroundCanvas: neutralBase.backgroundCanvas,
        surface: neutralBase.surface,
        surfaceAlt: neutralBase.surfaceAlt,
        surfaceElevated: neutralBase.surfaceElevated,
        surfaceCard: neutralBase.surfaceCard,
        surfaceGlass,
        surfaceInset: neutralBase.surfaceInset,
        surfaceMuted: neutralBase.surfaceMuted,
        glassOverlay: neutralBase.glassOverlay,
        textPrimary: neutralBase.textPrimary,
        textSecondary: neutralBase.textSecondary,
        textTertiary: neutralBase.textTertiary,
        textDisabled: neutralBase.textDisabled,
        border: neutralBase.border,
        borderStrong: neutralBase.borderStrong,
        divider: neutralBase.divider,
        overlay: neutralBase.overlay,
        overlayLight: neutralBase.overlayLight,
        shadowColor,
        textInverse: neutralBase.textInverse ?? BaseColors.textInverse,
        success: BaseColors.success,
        warning: BaseColors.warning,
        danger: BaseColors.danger,
        info: BaseColors.info,
        successBg: isDark ? BaseColors.dark.successBg : BaseColors.successBg,
        warningBg: isDark ? BaseColors.dark.warningBg : BaseColors.warningBg,
        dangerBg: isDark ? BaseColors.dark.dangerBg : BaseColors.dangerBg,
        infoBg: isDark ? BaseColors.dark.infoBg : BaseColors.infoBg,
        successLight: rgba(BaseColors.success, isDark ? 0.28 : 0.16),
        warningLight: rgba(BaseColors.warning, isDark ? 0.28 : 0.16),
        dangerLight: rgba(BaseColors.danger, isDark ? 0.28 : 0.16),
        infoLight: rgba(BaseColors.info, isDark ? 0.28 : 0.16),
        glassStroke: isDark ? rgba('#FFFFFF', 0.08) : rgba(BaseColors.border, 0.88),
        glassTint: surfaceGlass,
        // Overlay putih transparan — hanya dipakai di atas surface berwarna/gradien
        // (hero card, gradient header). Konsisten di light & dark karena gradien
        // primary sama di kedua mode.
        heroGlow: 'rgba(255,255,255,0.10)',
        heroOverlaySoft: 'rgba(255,255,255,0.14)',
        heroStroke: 'rgba(255,255,255,0.16)',
        onHeroMuted: 'rgba(255,255,255,0.82)',
        heroPill: 'rgba(255,255,255,0.94)',
        heroStart: mix(isDark ? '#FFFFFF' : neutralBase.surface, primaryColor, isDark ? 0.08 : 0.10),
        heroEnd: primaryDark,
        heroSoft: primaryStrong,
        pageHeader: rgba(neutralBase.surfaceElevated, isDark ? 0.88 : 0.78),
        heroSurface: mix(primaryColor, neutralBase.surfaceElevated, isDark ? 0.18 : 0.08),
        heroOverlay: rgba(primaryColor, isDark ? 0.22 : 0.1),
        panelSurface: neutralBase.surfaceElevated,
        panelSurfaceAlt: neutralBase.surfaceAlt,
        interactiveIdle: neutralBase.surface,
        interactiveActive: mix(primaryColor, neutralBase.surface, isDark ? 0.2 : 0.12),
        successSurface: isDark ? rgba(BaseColors.success, 0.22) : mix(BaseColors.success, neutralBase.surface, 0.1),
        warningSurface: isDark ? rgba(BaseColors.warning, 0.22) : mix(BaseColors.warning, neutralBase.surface, 0.12),
        dangerSurface: isDark ? rgba(BaseColors.danger, 0.22) : mix(BaseColors.danger, neutralBase.surface, 0.1),
        focusRing: rgba(primaryColor, isDark ? 0.34 : 0.2),
        stickyHeader: rgba(neutralBase.background, isDark ? 0.92 : 0.88),
        tabBarGlass: isDark ? rgba('#08110D', 0.94) : rgba('#FFFFFF', 0.94),
        formFieldBg: isDark ? rgba('#FFFFFF', 0.04) : neutralBase.surface,
        formFieldError: isDark ? rgba(BaseColors.danger, 0.2) : mix(BaseColors.danger, neutralBase.surface, 0.08),
        listRowPressed: isDark ? rgba('#FFFFFF', 0.06) : rgba(primaryColor, 0.05),
        actionTint: mix(primaryColor, neutralBase.surface, isDark ? 0.16 : 0.08),
        energeticHighlight: isDark ? rgba(BaseColors.warning, 0.18) : 'rgba(255, 149, 0, 0.12)',
        energeticBorder: isDark ? rgba(BaseColors.warning, 0.3) : 'rgba(255, 149, 0, 0.26)',
    };

    // Token bayangan dari constants/theme.ts, di-tint ke shadowColor tema
    // supaya dark mode tidak memakai bayangan hitam-terang yang salah.
    const shadow = {
        sm: { ...Shadow.sm, shadowColor },
        md: { ...Shadow.md, shadowColor },
        lg: { ...Shadow.lg, shadowColor },
        xl: { ...Shadow.xl, shadowColor },
    };

    const gradients = {
        hero: [colors.heroStart, colors.primary, colors.heroEnd] as const,
        surface: [colors.surfaceElevated, colors.surfaceGlass] as const,
        success: [rgba(BaseColors.success, 0.12), rgba(BaseColors.success, 0.03)] as const,
        warning: [rgba(BaseColors.warning, 0.12), rgba(BaseColors.warning, 0.03)] as const,
        info: [rgba(BaseColors.info, 0.12), rgba(BaseColors.info, 0.03)] as const,
        premiumPanel: [colors.panelSurface, colors.surfaceGlass] as const,
        heroMuted: [colors.heroSurface, colors.surfaceElevated, colors.heroOverlay] as const,
    };

    return { colors, gradients, shadow };
}

export function useTheme() {
    const mode = useThemeStore((state) => state.mode);
    const textSize = useThemeStore((state) => state.textSize);
    const hapticEnabled = useThemeStore((state) => state.hapticEnabled);
    const rawPrimaryColor = useProfileStore((state) => {
        const activeProfile = state?.profiles?.find((profile) => profile.id === state.activeProfileId);
        return activeProfile?.color || BaseColors.primary;
    });
    const primaryColor =
        typeof rawPrimaryColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(rawPrimaryColor)
            ? rawPrimaryColor
            : BaseColors.primary;

    // Warna profil berganti → interpolate dari warna lama (Konsep C §C.1.4).
    useEffect(() => {
        driveAccentTransition(primaryColor);
    }, [primaryColor]);

    const isDark = mode === 'dark';
    const palette = useMemo(
        () => buildThemePalette(isDark, primaryColor),
        [isDark, primaryColor]
    );

    return useMemo(
        () => ({
            colors: palette.colors,
            gradients: palette.gradients,
            shadow: palette.shadow,
            motion: Motion,
            isDark,
            mode,
            textSize,
            textScale: getTextScale(textSize),
            hapticEnabled,
        }),
        [palette, isDark, mode, textSize, hapticEnabled]
    );
}
