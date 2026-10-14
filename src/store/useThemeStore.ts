import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { Colors as BaseColors } from '../constants/colors';
import { useProfileStore } from './useProfileStore';
import { Motion, Shadow } from '../constants/theme';
import { getTextScale, setActiveTextScale } from '../constants/typography';
import { driveAccentTransition } from '../utils/accentTransition';
import { pickOnColor } from '../utils/contrast';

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
            // Q4 PRD §15: ikuti sistem secara default.
            mode: Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',
            textSize: 'normal',
            hapticEnabled: true,
            followSystem: true,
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
            version: 4,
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
                // v4 tidak mengubah pilihan eksplisit pengguna lama
                // (followSystem yang sudah tersimpan dihormati).
                return next as ThemeState;
            },
        }
    )
);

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

function mix(hexA: string, hexB: string, weight: number) {
    const ratio = clamp(weight, 0, 1);
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);

    const toHex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
    const mixed = {
        r: a.r * (1 - ratio) + b.r * ratio,
        g: a.g * (1 - ratio) + b.g * ratio,
        b: a.b * (1 - ratio) + b.b * ratio,
    };

    return `#${toHex(mixed.r)}${toHex(mixed.g)}${toHex(mixed.b)}`;
}

export function useTheme() {
    const { mode, textSize, hapticEnabled } = useThemeStore();
    const { profiles, activeProfileId } = useProfileStore();

    // published ke constants/typography supaya FontSize/LineHeight/Typography
    // ikut skala di seluruh app (lihat catatan di typography.ts).
    setActiveTextScale(textSize);

    const activeProfile = profiles.find((profile) => profile.id === activeProfileId);
    const primaryColor = activeProfile?.color || BaseColors.primary;

    // Warna profil berganti → interpolate dari warna lama (Konsep C §C.1.4).
    // Dijalankan di effect, BUKAN saat render: drive membaca/menulis shared
    // value Reanimated, dan akses itu di fase render memicu warning
    // strict-mode ("Reading from `value` during component render") serta
    // berisiko tearing bila render dibatalkan. Satu frame delay tak terlihat.
    useEffect(() => {
        driveAccentTransition(primaryColor);
    }, [primaryColor]);
    const isDark = mode === 'dark';
    const neutralBase = isDark ? BaseColors.dark : BaseColors;
    const primaryDark = mix(primaryColor, isDark ? '#08110D' : '#10231A', isDark ? 0.42 : 0.28);
    const primarySoft = rgba(primaryColor, isDark ? 0.28 : 0.14);
    const primaryStrong = rgba(primaryColor, isDark ? 0.4 : 0.2);
    const surfaceGlass = neutralBase.surfaceGlass;
    const shadowColor = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 23, 20, 0.16)';

    const colors = {
        ...BaseColors,
        primary: primaryColor,
        // Teks/ikon di atas primary solid — dipilih via kontras WCAG, bukan
        // asumsi putih (brand #0EAD69 + putih hanya 2.92:1). Q2 PRD §15.
        onPrimary: pickOnColor(primaryColor),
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
        heroStart: mix(primaryColor, isDark ? '#FFFFFF' : neutralBase.surface, isDark ? 0.08 : 0.10),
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
        actionTint: mix(primaryColor, isDark ? '#D8FFE8' : '#FFFFFF', isDark ? 0.22 : 0.18),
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

    return {
        colors,
        gradients,
        shadow,
        motion: Motion,
        isDark,
        mode,
        textSize,
        textScale: getTextScale(textSize),
        hapticEnabled,
    };
}
