// Sistem motion Tabungin (PRD §9) — kosakata GSAP, implementasi Reanimated 4.
//
// Tiga jalur yang disebut PRD §9.4:
//   A. Native (utama)  → Reanimated 4 + modul ini
//   B. Web (prototipe) → GSAP asli (di luar repo ini)
//   C. Expo Web        → opsional, lihat PRD §15 #1
//
// Modul ini menyediakan:
//   - MotionTokens     : turunan dari `constants/theme.ts` (satu sumber)
//   - createTimeline   : orkestrasi multi-langkah ala `gsap.timeline()`
//   - useReducedMotion : hook setara `gsap.matchMedia({ '(prefers-reduced-motion: reduce)': … })`
//   - useShake         : helper untuk command-bar (PRD §9.3 #7)
//   - useCountUp       : helper untuk angka berubah (PRD §9.3 #2)
//
// Aturan performa (PRD §9.5):
//   - Hanya `transform` dan `opacity` yang dianimasikan
//   - Cleanup di unmount (analog `ctx.revert()`)
//   - Setiap animasi baru wajib punya varian reduced-motion
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
    Easing,
    LinearTransition,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import { Motion as BaseMotion } from '../constants/theme';
import { useThemeStore } from '../store/useThemeStore';

export const MotionTokens = BaseMotion;

// === Easing presets (setara `power3.out`, `power2.in`, `power2.inOut`) ============
//
// Reanimated menerima factory Easing. Kami membungkus agar pemanggil tidak perlu
// mengimpor `Easing` setiap kali, dan supaya reducer analytics bisa melacak varian
// yang dipakai (nama fungsi tetap, bukan objek anonim).
export const Ease = {
    enter: Easing.bezier(0.16, 1, 0.3, 1), // power3.out
    exit: Easing.bezier(0.55, 0, 1, 0.45), // power2.in
    move: Easing.bezier(0.45, 0, 0.55, 1), // power2.inOut
    standard: Easing.bezier(0.2, 0, 0, 1), // material standard
    emphasized: Easing.bezier(0.2, 0, 0, 1), // material emphasized
} as const;

// === Reduced-motion detection ====================================================
//
// `useReducedMotion` adalah setara `gsap.matchMedia({ reducedMotion: … })`.
// Komponen motion-aware membaca nilai ini dan memilih varian instan/fade ≤ 120 ms.
//
// Di test/jsdom, `AccessibilityInfo` bisa null/undefined. Bungkus dengan try agar
// hook tetap aman dipanggil di luar runtime RN.
/**
 * `useReducedMotion` adalah setara `gsap.matchMedia({ reducedMotion: … })`.
 * Komponen motion-aware membaca nilai ini dan memilih varian instan/fade ≤ 120 ms.
 *
 * Sumber kebenaran ganda (PRD SET-2):
 *   1. Preferensi pengguna "Kurangi gerakan" di Setelan.
 *   2. Mode reduced-motion sistem (`AccessibilityInfo`).
 *
 * Kalau salah satu aktif, hasil `true` — jadi pengguna selalu menang atas default
 * aplikasi, dan pergantian setelan langsung berlaku tanpa perlu restart.
 *
 * Di test/jsdom, `AccessibilityInfo` bisa null/undefined. Bungkus dengan try agar
 * hook tetap aman dipanggil di luar runtime RN.
 */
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
                const enabled = (event as { reduceMotionEnabled?: boolean })?.reduceMotionEnabled;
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

// === createTimeline — orkestrasi multi-langkah ==================================
//
// Mirip `gsap.timeline({ defaults, onComplete })`. Langkah memakai posisi relatif
// (`'<+' | '-=' | '<>'`) seperti di GSAP. Contoh:
//
//   const tl = createTimeline();
//   tl.add({ to: opacity, value: 1, duration: 240, ease: 'enter' }, 0);
//   tl.add({ to: scale,   value: 1, duration: 240, ease: 'enter' }, '<+40');
//   tl.play();
//
// `play()` memulai eksekusi. `kill()` membatalkan langkah yang belum jalan.
type EaseKey = keyof typeof Ease;

interface Step {
    to: SharedValue<number>;
    value: number;
    duration: number;
    ease: EaseKey | ((t: number) => number);
    position?: string; // e.g. '+=40', '-=80', '<+0.2'
}

export function createTimeline() {
    const steps: { step: Step; timeMs: number }[] = [];
    let cursor = 0;
    let timers: ReturnType<typeof setTimeout>[] = [];

    const resolvePosition = (position: string | undefined, baseTime: number): number => {
        if (!position || position === '<' || position.startsWith('<>')) return baseTime;
        if (position.startsWith('<+')) return baseTime + parseFloat(position.slice(2));
        if (position.startsWith('<-')) return baseTime - parseFloat(position.slice(2));
        if (position.startsWith('+=')) return cursor + parseFloat(position.slice(2));
        if (position.startsWith('-=')) return cursor - parseFloat(position.slice(2));
        return baseTime;
    };

    const add = (step: Step, position: number | string = 0) => {
        const baseTime = typeof position === 'number' ? position : resolvePosition(position, cursor);
        steps.push({ step, timeMs: Math.max(0, baseTime) });
        cursor = Math.max(cursor, baseTime + step.duration);
        return api;
    };

    const play = () => {
        timers.forEach(clearTimeout);
        timers = [];
        for (const { step, timeMs } of steps) {
            const easeFactory =
                typeof step.ease === 'string' ? Ease[step.ease] : (step.ease as (t: number) => number);
            const t = setTimeout(() => {
                step.to.value = withTiming(step.value, { duration: step.duration, easing: easeFactory });
            }, timeMs);
            timers.push(t);
        }
    };

    const kill = () => {
        timers.forEach(clearTimeout);
        timers = [];
    };

    const api = { add, play, kill, get duration() { return cursor; } };
    return api;
}

// === useShake — command-bar error feedback (PRD §9.3 #7) ========================
//
// Pola: keyframes seperti di GSAP, BUKAN delay ber rantai.
// withSequence() Reanimated menjalankan nilai-nilai ini secara berurutan.
export function useShake() {
    const offset = useSharedValue(0);
    const running = useRef(false);

    const trigger = () => {
        if (running.current) return;
        running.current = true;
        offset.value = withSequence(
            withTiming(-8, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(8, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(-6, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(6, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(-3, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(3, { duration: 50, easing: Easing.inOut(Easing.quad) }),
            withTiming(0, { duration: 50, easing: Easing.inOut(Easing.quad) }, (finished) => {
                if (finished) running.current = false;
            })
        );
    };

    // Kembalikan offset ke 0 seketika tanpa animasi. Dipakai sebelum memicu
    // shake berikutnya supaya posisi sisa dari shake sebelumnya tidak menambah
    // amplitudo (PRD §9.3 #7: keyframes harus selalu mulai dari 0).
    const reset = () => {
        offset.value = 0;
    };

    return { offset, trigger, reset };
}

// === useCountUp — angka berubah dengan animasi (PRD §9.3 #2) ====================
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

// === useFlipLayout — transisi layout ala plugin Flip GSAP (PRD §9.1/T11) ======
//
// Reanimated tidak punya plugin Flip; padanannya adalah layout transition:
// saat baris baru masuk (mis. transaksi dari command bar), baris lama
// "mendorong" turun secara otomatis. Hanya transform yang bergerak (§9.5).
//
// Pada reduced-motion mengembalikan `undefined` (tidak ada gerak) — pemanggil
// cukup menulis `layout={flipLayout}`.
export function useFlipLayout() {
    const reduced = useReducedMotion();
    return useMemo(
        () => (reduced ? undefined : LinearTransition.duration(MotionTokens.duration.normal)),
        [reduced]
    );
}

// === usePressScale — umpan balik tekan 0.97 (PRD §9.3 #9) =======================
//
// Semua tombol dan ubin bento memakai ini. Area sentuh minimum 48 dp ditegakkan
// di layout, bukan di hook ini.
export function usePressScale(pressed: boolean) {
    const scale = useSharedValue(1);
    useEffect(() => {
        scale.value = withSpring(pressed ? 0.97 : 1, MotionTokens.spring.snappy);
    }, [pressed, scale]);
    return scale;
}

// Re-export agar import dari satu tempat mudah dipakai: `import { motion } from '.../motion'`
export const motion = {
    tokens: MotionTokens,
    ease: Ease,
    useReducedMotion,
    useShake,
    useCountUp,
    useFlipLayout,
    usePressScale,
    createTimeline,
};

export default motion;
