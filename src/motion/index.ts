// Sistem motion Tabungin (PRD-v3 §6.1) — kosakata GSAP, implementasi Reanimated 4.
//
// Tiga jalur yang disebut PRD-v3 §4:
//   A. Native (utama)  → Reanimated 4 + modul ini
//   B. Web (prototipe) → GSAP asli (di luar repo ini)
//   C. Expo DOM        → opsional, default TIDAK dipakai (lihat PRD §4.2)
//
// Modul ini menyediakan:
//   - MotionTokens         : turunan dari `constants/theme.ts` (satu sumber)
//   - Ease                 : padanan `power3.out` dst. (lihat ./ease)
//   - useMasterTimeline    : padanan `gsap.timeline()` — MOT-1
//   - useTimelineTransform : per-step style worklet dari langkah timeline
//   - presets              : enterStack/enterTile/listItemIn/sheetIn/fadeSwap — MOT-2
//   - useReducedMotion     : setara `gsap.matchMedia({ reduce })` (Setelan ‖ sistem)
//   - useShake             : helper command-bar (PRD-v2 §9.3 #7)
//   - useCountUp           : helper angka berubah (PRD-v2 §9.3 #2)
//   - usePressScale        : umpan balik tekan 0.97
//
// `createTimeline` berbasis `setTimeout` SUDAH DIHAPUS (temuan M5, MOT-1):
// jadwal di thread JS rawan jank, tanpa pause/reverse/seek. Gunakan
// useMasterTimeline + useTimelineTransform.
//
// Aturan performa (Lampiran B + PRD-v2 §9.5):
//   - Hanya `transform` dan `opacity` yang dianimasikan
//   - Cleanup di unmount (analog `ctx.revert()`)
//   - Setiap animasi punya varian reduced-motion
import { AccessibilityInfo } from 'react-native';
import {
    Easing,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useEffect, useState } from 'react';
import { Motion as BaseMotion } from '../constants/theme';
import { useThemeStore } from '../store/useThemeStore';
import { Ease } from './ease';
import {
    enteringFor,
    enterStack,
    enterTile,
    listItemIn,
    listLayout,
    sheetIn,
    sheetOut,
    fadeSwap,
    fadeSwapOut,
    toastIn,
    toastOut,
    type RevealPreset,
    type PresetOptions,
} from './presets';
import {
    useMasterTimeline,
    useTimelineTransform,
    type MasterTimeline,
    type TimelineFromSpec,
    type TimelineStep,
} from './masterTimeline';

// Properti lintas-modul diekspor kembali agar pemakai cukup `import from '.../motion'`.
export {
    enteringFor,
    enterStack,
    enterTile,
    listItemIn,
    listLayout,
    sheetIn,
    sheetOut,
    fadeSwap,
    fadeSwapOut,
    toastIn,
    toastOut,
};
export type { RevealPreset, PresetOptions };
export { useMasterTimeline, useTimelineTransform };
export type { MasterTimeline, TimelineFromSpec, TimelineStep };
export { Ease } from './ease';
export type { EaseKey } from './ease';

export const MotionTokens = BaseMotion;

// === Reduced-motion detection ====================================================
//
// `useReducedMotion` adalah setara `gsap.matchMedia({ reducedMotion: … })`.
// Komponen motion-aware membaca nilai ini dan memilih varian instan/fade ≤ 120 ms.
//
// Sumber kebenaran ganda (PRD SET-2):
//   1. Preferensi pengguna "Kurangi gerakan" di Setelan.
//   2. Mode reduced-motion sistem (`AccessibilityInfo`).
//
// Kalau salah satu aktif, hasil `true` — jadi pengguna selalu menang atas default
// aplikasi, dan pergantian setelan langsung berlaku tanpa perlu restart.
//
// Di test/jsdom, `AccessibilityInfo` bisa null/undefined. Bungkus dengan try agar
// hook tetap aman dipanggil di luar runtime RN.
export function useReducedMotion(): boolean {
    // WAJIB `useState`, bukan `useRef`: nilai reduce-motion berubah saat listener
    // sistem dipicu atau saat pengguna mengubah setelan, dan pemanggil harus
    // render ulang agar varian reduced-motion benar-benar diterapkan.
    const [systemReduced, setSystemReduced] = useState(false);
    const userReduced = useThemeStore((state) => state.reduceMotion);

    useEffect(() => {
        const Acc = AccessibilityInfo as typeof AccessibilityInfo | undefined;
        if (!Acc) return;
        let mounted = true;
        try {
            const promise = Acc.isReduceMotionEnabled?.();
            if (promise && typeof (promise as Promise<boolean>).then === 'function') {
                (promise as Promise<boolean>).then((value) => {
                    if (mounted) setSystemReduced(value);
                }).catch(() => { /* abaikan — default false */ });
            }
        } catch { /* abaikan */ }
        let sub: { remove: () => void } | undefined;
        try {
            // Tipe handler `reduceMotionChanged` adalah `(boolean) => void` di
            // RN core, tetapi dideklarasikan longgar. Bypass dengan `unknown`
            // untuk kompatibilitas.
            const addListener = Acc.addEventListener as unknown as (
                event: string,
                handler: (event: unknown) => void
            ) => { remove: () => void } | undefined;
            sub = addListener?.('reduceMotionChanged', (event) => {
                const enabled =
                    typeof event === 'boolean'
                        ? event
                        : (event as { reduceMotionEnabled?: boolean })?.reduceMotionEnabled;
                if (typeof enabled === 'boolean' && mounted) {
                    setSystemReduced(enabled);
                }
            });
        } catch { /* abaikan */ }
        return () => {
            mounted = false;
            sub?.remove();
        };
    }, []);

    return userReduced || systemReduced;
}

// === useShake — command-bar error feedback ======================================
//
// Pola: keyframes seperti di GSAP, BUKAN delay berantai.
// withSequence() Reanimated menjalankan nilai-nilai ini secara berurutan.
export function useShake() {
    const offset = useSharedValue(0);
    const running = useSharedValue(false);

    const trigger = () => {
        if (running.value) return;
        running.value = true;
        offset.value = withSequence(
            withTiming(-8, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(8, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(-6, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(6, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(-3, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(3, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(0, { duration: 50, easing: Easing.inOut(Easing.quad) }, () => {
                running.value = false;
            })
        );
    };

    const reset = () => {
        running.value = false;
        offset.value = 0;
    };

    return { offset, trigger, reset };
}

// === useCountUp — angka berubah dengan animasi ==================================
//
// Nilai shared di-`withTiming` ke target. Pemakai cukup bind ke `useAnimatedProps`
// atau `Animated.Text` (lihat `AnimatedCurrency`).
export function useCountUp(target: number, duration: number = MotionTokens.duration.normal * 2.5) {
    const value = useSharedValue(target);
    const reduced = useReducedMotion();

    useEffect(() => {
        if (reduced) {
            value.value = target;
            return;
        }
        value.value = withTiming(target, { duration, easing: Ease.enter });
    }, [target, duration, reduced, value]);

    return value;
}

// === usePressScale — umpan balik tekan 0.97 =====================================
//
// Semua tombol dan ubin bento memakai ini. Area sentuh minimum 48 dp ditegakkan
// di layout, bukan di hook ini.
export function usePressScale(pressed: boolean) {
    const scale = useSharedValue(1);
    const reduced = useReducedMotion();
    useEffect(() => {
        if (reduced) {
            scale.value = 1;
            return;
        }
        scale.value = withSpring(pressed ? 0.97 : 1, MotionTokens.spring.snappy);
    }, [pressed, reduced, scale]);
    return scale;
}

// Re-export agar import dari satu tempat mudah dipakai: `import { motion } from '.../motion'`
export const motion = {
    tokens: MotionTokens,
    ease: Ease,
    useReducedMotion,
    useMasterTimeline,
    useTimelineTransform,
    useShake,
    useCountUp,
    usePressScale,
    presets: {
        enterStack,
        enterTile,
        listItemIn,
        listLayout,
        sheetIn,
        sheetOut,
        fadeSwap,
        fadeSwapOut,
        toastIn,
        toastOut,
    },
};

export default motion;
