// Kosakata easing Tabungin — satu sumber untuk semua modul motion.
//
// Pemetaan dari GSAP (gsap-core):
//   power3.out        → enter
//   power2.in         → exit
//   power2.inOut      → move
//
// Reanimated menerima factory Easing. Kami membungkus agar pemanggil tidak perlu
// mengimpor `Easing` setiap kali, dan supaya reducer analytics bisa melacak varian
// yang dipakai (nama fungsi tetap, bukan objek anonim).
//
// Fungsi hasil factory di sini dipakai di dalam worklet oleh
// `useMasterTimeline`/`useAnimatedStyle`; factory `Easing.bezier` aman diclosure
// di worklet karena murni matematika (file ini diproses plugin reanimated babel).
//
// PENTING: `Easing.bezier` di Reanimated 4 mengembalikan FACTORY
// `{ factory(): EasingFunction }` (bukan fungsi biasa — lihat Easing.js).
// `resolveEase` menyelesaikannya sekali di sini sehingga semua konsumen
// (worklet maupun config) menerima fungsi yang benar-benar callable.
import { Easing } from 'react-native-reanimated';

export const Ease = {
    enter: Easing.bezier(0.16, 1, 0.3, 1), // power3.out
    exit: Easing.bezier(0.55, 0, 1, 0.45), // power2.in
    move: Easing.bezier(0.45, 0, 0.55, 1), // power2.inOut
    standard: Easing.bezier(0.2, 0, 0, 1), // material standard
    emphasized: Easing.bezier(0.2, 0, 0, 1), // material emphasized
} as const;

export type EaseKey = keyof typeof Ease;

/** Selesaikan kunci easing dari: token nama | fungsi murni. */
export function resolveEase(ease: EaseKey | ((t: number) => number)): (t: number) => number {
    if (typeof ease === 'function') return ease;
    const value: unknown = Ease[ease];
    if (typeof value === 'function') return value as (t: number) => number;
    const factory = value as { factory?: () => (t: number) => number };
    if (typeof factory?.factory === 'function') return factory.factory();
    throw new Error(`[ease.ts] easing "${String(ease)}" tidak dapat diselesaikan`);
}

