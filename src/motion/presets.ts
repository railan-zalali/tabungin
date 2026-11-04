// Preset motion bertoken — PRD-v3 §6.1 MOT-2.
//
// SATU-SATUNYA sumber builder entri/keluar/berulang di aplikasi. Layar tidak
// boleh memanggil FadeInDown.delay(...).springify() langsung (guard test T7
// menegakkan); semua pemanggil lewat komponen <Reveal>/<RevealGroup> (MOT-3).
//
// Setiap preset:
//   1. Membaca token dari `Motion` (durasi, ease, stagger, spring) — tidak ada
//      angka ajaib di layar pemakai.
//   2. Punya varian reduced-motion: bila `reduced` (preferensi pengguna ATAU
//      sistem, dari `useReducedMotion()`) → fade ≤ `Motion.duration.reduce`
//      (≤ 120 ms), tanpa gerakan.
//   3. Meng-config `.reduceMotion(ReduceMotion.System)` sebagai pengaman tambahan
//      untuk perubahan setelan sistem di tengah mount (API terverifikasi di
//      Reanimated 4.2.1 — BaseAnimationBuilder.reduceMotion).
import {
    FadeIn,
    FadeInDown,
    FadeOut,
    LinearTransition,
    ReduceMotion,
    SlideInDown,
    SlideOutDown,
    type BaseAnimationBuilder,
    type EntryExitAnimationFunction,
} from 'react-native-reanimated';
import { Motion as M } from '../constants/theme';

export type RevealPreset = 'enterStack' | 'enterTile' | 'listItem' | 'sheet' | 'fade';

export interface PresetOptions {
    /** Bila true → varian fade ≤ 120 ms, tanpa transalasi/gerak. */
    reduced?: boolean;
    /**
     * Untuk preset `enterTile` dari tengah: jumlah total elemen dalam satu baris.
     * Tanpa ini, urutan tengah tidak bisa dihitung dan jatuh ke stagger linier xs.
     */
    total?: number;
}

type BuilderInstance = BaseAnimationBuilder;

/** Gate yang sama untuk semua builder: hormati setelan sistem (semantik gsap.matchMedia). */
const withSystemGate = (builder: BuilderInstance): BuilderInstance =>
    builder.reduceMotion(ReduceMotion.System);

/** Varian reduce standar: fade ≤ 120 ms untuk masuk, tanpa gerak. */
const reduceEnter = (): BuilderInstance => FadeIn.duration(M.duration.reduce);

/** Varian reduce standar untuk keluar. */
const reduceExit = (): BuilderInstance => FadeOut.duration(M.duration.reduce);

/**
 * Entri vertikal bertingkat — padanan stagger `from` kolom DFS halaman
 * (header → hero → blok). Urutan: index ke-0 pertama.
 */
export function enterStack(index: number, options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceEnter();
    const delay = Math.max(0, index) * M.stagger.sm;
    return withSystemGate(
        FadeInDown.springify(M.duration.slow)
            .damping(M.spring.soft.damping)
            .stiffness(M.spring.soft.stiffness)
            .delay(delay),
    );
}

/**
 * Entri ubin bento — geser lebih kecil & lebih lembut dari enterStack.
 * `from: 'center'` → stagger dari tengah baris ala gsap `stagger.from: 'center'`;
 * butuh `total`. `from: 'top'` → linier seperti biasa.
 */
export function enterTile(
    index: number,
    from: 'top' | 'center' = 'center',
    options?: PresetOptions,
): BuilderInstance {
    if (options?.reduced) return reduceEnter();
    // index = 0,1,2,... total T. Jarak dari pusat: |i - (T-1)/2|.
    const center = (options?.total ?? 0) > 1 ? (options!.total as number - 1) / 2 : index;
    const radius = Math.abs(index - center);
    // Tanpa total: jatuh ke stagger xs linier supaya tetap ada ritme.
    const delay = (options?.total ?? 0) > 1 ? radius * M.stagger.sm : Math.max(0, index) * M.stagger.xs;
    return withSystemGate(
        FadeInDown.springify(M.duration.slow)
            .damping(M.spring.lift.damping)
            .stiffness(M.spring.lift.stiffness)
            .delay(delay),
    );
}

/**
 * Entri item daftar (padanan Flip MOT-7 untuk entri; pemakaian bersama
 * `LinearTransition`). Delay dibatasi 8 item pertama supaya daftar panjang
 * hanya menganimasikan item terlihat (Lampiran B).
 */
export function listItemIn(index = 0, options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceEnter();
    const capped = Math.min(Math.max(0, index), 8);
    return withSystemGate(
        FadeInDown.springify(M.duration.fast)
            .damping(M.spring.snappy.damping)
            .stiffness(M.spring.snappy.stiffness)
            .delay(capped * M.stagger.xs),
    );
}

/**
 * Transisi layout penyisipan/penghapusan daftar (padanan `Flip` plugin).
 * Pemakaian: <Animated.View layout={listLayout()} entering={listItemIn(i)}>
 */
export function listLayout(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) {
        return LinearTransition.duration(M.duration.reduce).reduceMotion(ReduceMotion.System);
    }
    return LinearTransition.springify(M.duration.normal)
        .damping(M.spring.soft.damping)
        .stiffness(M.spring.lift.stiffness)
        .reduceMotion(ReduceMotion.System);
}

/**
 * Entri sheet/bottom-sheet (padanan `.springify().damping(18)` lama ContextSheet
 * dan QuickAddSheet yang kini di sini satu orang).
 */
export function sheetIn(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceEnter();
    return withSystemGate(
        SlideInDown.springify(M.duration.normal)
            .damping(M.spring.soft.damping)
            .stiffness(M.spring.soft.stiffness),
    );
}

/** Keluar sheet —mitra `sheetIn`. */
export function sheetOut(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceExit();
    return withSystemGate(SlideOutDown.duration(M.duration.fast));
}

/**
 * Crossfade pergantian state (segmen, tab, mentok) selalu aman: gerak minimal
 * oleh definisi, tetap di bawah ambang reduce.
 */
export function fadeSwap(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return FadeIn.duration(M.duration.reduce);
    return withSystemGate(FadeIn.duration(M.duration.fast));
}

/** Mitra keluar `fadeSwap`. */
export function fadeSwapOut(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return FadeOut.duration(M.duration.reduce);
    return withSystemGate(FadeOut.duration(M.duration.fast));
}

/**
 * Entri toast — muncul dari bawah dengan spring ringan (CMD-2). Animasi
 * toast sekali-jalan (enter/exit), bukan animasi berulang, jadi tidak
 * menyentuh aturan MOT-6 (loop).
 */
export function toastIn(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceEnter();
    return withSystemGate(
        FadeInDown.springify(M.duration.normal)
            .damping(M.spring.snappy.damping)
            .stiffness(M.spring.snappy.stiffness),
    );
}

/** Keluar toast — fade cepat (mitra `toastIn`). */
export function toastOut(options?: PresetOptions): BuilderInstance {
    if (options?.reduced) return reduceExit();
    return withSystemGate(FadeOut.duration(M.duration.fast));
}

/**
 * Pilih builder masuk berdasarkan nama preset (dipakai komponen <Reveal>).
 * Builder adalah objek Reanimated yang identik antar pemanggil — aman dibagikan.
 */
export function enteringFor(
    preset: RevealPreset,
    index: number,
    options?: PresetOptions,
): BuilderInstance | EntryExitAnimationFunction {
    switch (preset) {
        case 'enterTile': {
            // `from: 'center'` butuh `total` dari options.
            return enterTile(index, 'center', options);
        }
        case 'listItem':
            return listItemIn(index, options);
        case 'sheet':
            return sheetIn(options);
        case 'fade':
            return fadeSwap(options);
        case 'enterStack':
        default:
            return enterStack(index, options);
    }
}
