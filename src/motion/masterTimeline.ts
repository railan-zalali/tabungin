// Padanan `gsap.timeline()` di Reanimated 4 — PRD-v3 §6.1 MOT-1.
//
// Menggantikan `createTimeline` berbasis `setTimeout` (temuan M5): setiap
// langkah tidak lagi dijadwalkan di thread JS langkah demi langkah (rawan jank
// saat thread sibuk, tidak bisa pause/reverse/seek), melainkan melalui SATU
// shared value `progress` (0 → 1) yang digerakkan oleh SATU `withTiming`.
// Setiap elemen memetakan rentang miliknya di worklet lewat
// `interpolate(..., Extrapolation.CLAMP)` (lihat `useTimelineTransform`).
//
// Padanan dari gsap-skills:
//   gsap.timeline()               → useMasterTimeline()
//   position parameter            → posisi ('<', '<+70', '+=40', '-=80', label)
//   tl.play()/pause()/reverse()   → play/pause/reverse
//   tl.progress(0.5)/tl.time(x)   → seek(ms)
//   tl.restart()                  → restart()
//   tl.kill() + ctx.revert()      → kill() (dipanggil otomatis saat unmount)
//
// Aturan PRD MOT-1:
//   - Posisi dan label DISELESAIKAN SEKALI di awal; timeline ter-*seal* saat
//     play/seek/reverse pertama. Menambah langkah setelah seal melempar error.
//   - '<' berarti MULAI langkah terakhir (semantik GSAP), bukan ujung cursor —
//     bug di createTimeline lama ('<' dan '-=' diperlakukan sama) diperbaiki di sini.
//
// Pola pemakaian (sketsa PRD §6.1):
//   const tl = useMasterTimeline();
//   const hero = tl.from({ y: 16, opacity: 0 }, 0, 'hero');
//   const tile = tl.from({ y: 12, opacity: 0 }, '<+70', 'tile'); // stagger.sm
//   const cmd  = tl.from({ y: 24, opacity: 0 }, '-=120', 'cmd');
//   useEffect(() => { tl.play(); }, [tl]);
import { useEffect, useMemo, useRef } from 'react';
import {
    cancelAnimation,
    Extrapolation,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import { Ease, type EaseKey, resolveEase } from './ease';
import { Motion as MotionTokens } from '../constants/theme';

/** Nilai "dari" ala `gsap.from()`: elemen mulai dari spec ini dan berakhir di identitas. */
export interface TimelineFromSpec {
    /** Offset awal vertikal (px), berakhir di 0. */
    y?: number;
    /** Offset awal horizontal (px), berakhir di 0. */
    x?: number;
    /** Skala awal, berakhir di 1. */
    scale?: number;
    /** Opacity awal (0–1), berakhir di 1. */
    opacity?: number;
    /** Rotasi awal (derajat), berakhir di 0. */
    rotate?: number;
}

/** Langkah timeline yang sudah selesai — window dan easing terkunci. */
export interface TimelineStep {
    readonly id: number;
    readonly label?: string;
    readonly from: Readonly<TimelineFromSpec>;
    readonly easing: (t: number) => number;
    /** [mulai, selesai] dalam ms, diseleksi sekali di awal. */
    readonly window: readonly [number, number];
}

export interface FromOptions {
    label?: string;
    ease?: EaseKey;
    /** Durasi langkah (ms); default `Motion.duration.normal`. */
    duration?: number;
}

export interface MasterTimeline {
    /** Progres 0→1 — satu shared value untuk SEMUA style yang ikut animasi. */
    progress: SharedValue<number>;
    /** Durasi total (ms) — ujung-ujung terakhir langkah yang mendaftar. */
    readonly duration: number;
    readonly sealed: boolean;
    readonly isPlaying: boolean;
    /** Daftarkan langkah ala `gsap.from()`. Mengembalikan objek yang stabil. */
    from(spec: TimelineFromSpec, position?: number | string, options?: FromOptions): TimelineStep;
    /** Daftarkan label waktu: posisi `'label'`, `'label+=40'`, `'label-=40'`. */
    addLabel(label: string, position?: number | string): void;
    /** `tl.play()` — satu `withTiming` dari posisi sekarang menuju 1. */
    play(onComplete?: (finished?: boolean) => void): void;
    /** `tl.pause()` — berhenti di posisi sekarang, bisa lanjut dengan play(). */
    pause(): void;
    /** `tl.reverse()` — menuju 0 dari posisi sekarang. */
    reverse(onComplete?: (finished?: boolean) => void): void;
    /** `tl.time(x)` / `tl.progress(0.5)` — set progres instan (tanpa animasi). */
    seek(ms: number): void;
    /** `tl.restart()` — kembali ke 0 lalu play(). */
    restart(onComplete?: (finished?: boolean) => void): void;
    /** `tl.kill()` — hentikan animasi. Otomatis dipanggil saat unmount. */
    kill(): void;
    /** Kembalikan progres ke 0 instan. */
    reset(): void;
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

/**
 * Padanan `gsap.timeline()`. Lihat header berkas untuk contoh pemakaian.
 *
 * Sifat penting:
 *  - `from()` aman dipanggil ulang di setiap render: langkah dengan kombinasi
 *    spesifikasi + posisi + label yang sama mengembalikan objek yang SAMA.
 *    Dua elemen yang butuh window sama boleh berbagi satu TimelineStep.
 *  - Closure worklet yang di-return `useTimelineTransform` hanya menangkap
 *    shared value + angka + fungsi easing — tidak menangkap objek timeline
 *    (yang berisi getter) agar tetap serializable ke UI thread.
 */
export function useMasterTimeline(): MasterTimeline {
    const progress = useSharedValue(0);
    const reg = useRef({
        counter: 0,
        steps: [] as TimelineStep[],
        cache: new Map<string, TimelineStep>(),
        labels: new Map<string, number>(),
        cursor: 0, // = ujung paling akhir timeline
        lastStart: 0, // = mulai langkah terakhir → basis '<' / '<±N'
        playing: false,
        sealed: false,
    });
    const api = useMemo(() => {
        const r = reg.current;
        const total = () => r.cursor;
        // Status playback tidak perlu memicu render — tak ada JSX yang membaca.
        const setBusy = (busy: boolean) => { r.playing = busy; };

        const resolvePosition = (position: number | string | undefined): number => {
            if (position === undefined || position === null) return r.cursor; // semantik GSAP: append di akhir
            if (typeof position === 'number') return Math.max(0, position);

            const pos = (position as string).trim();
            if (pos === '') return r.cursor;
            // Angka dalam bentuk string? (mis. dari param dinamis "300")
            if (/^\d+(\.\d+)?$/.test(pos)) return Math.max(0, parseFloat(pos));
            // '<' dan '<>' = MULAI langkah terakhir yang didaftarkan (GSAP).
            if (pos === '<' || pos === '<>') return r.lastStart;
            if (pos.startsWith('<+')) return Math.max(0, r.lastStart + parseFloat(pos.slice(2)));
            if (pos.startsWith('<-')) return Math.max(0, r.lastStart - parseFloat(pos.slice(2)));
            // '+=N' / '-=N' = relatif ke ujung timeline (cursor).
            if (pos.startsWith('+=')) return r.cursor + parseFloat(pos.slice(2));
            if (pos.startsWith('-=')) return Math.max(0, r.cursor - parseFloat(pos.slice(2)));
            // 'label' / 'label+=40' / 'label-=40'
            const labelMatch = /^([A-Za-z_][\w-]*)(\+=|-=)([\d.]+)?$|^([A-Za-z_][\w-]*)$/.exec(pos);
            if (labelMatch) {
                const name = labelMatch[4] ?? labelMatch[1];
                if (r.labels.has(name)) {
                    const base = r.labels.get(name) as number;
                    const op = labelMatch[3] !== undefined ? parseFloat(labelMatch[3]) : 0;
                    const sign = labelMatch[2] === '-=' ? -1 : 1;
                    const offset = labelMatch[2] !== undefined ? sign * (op || 0) : 0;
                    return Math.max(0, base + offset);
                }
            }
            throw new Error(`useMasterTimeline: posisi/label tidak dikenal: "${position}"`);
        };

        const registerLabel = (label: string, time: number) => {
            if (r.labels.has(label)) {
                throw new Error(`useMasterTimeline: label "${label}" sudah ada.`);
            }
            r.labels.set(label, time);
        };

        const timeline: MasterTimeline = {
            progress,
            get duration() { return total(); },
            get sealed() { return r.sealed; },
            get isPlaying() { return r.playing; },
            from(spec, position, options) {
                if (r.sealed) {
                    throw new Error(
                        'useMasterTimeline: timeline sudah disegel (play/seek/reverse/restart). ' +
                        'Daftarkan seluruh langkah sekali di awal, lalu play().'
                    );
                }
                const cacheKey = `${options?.label ?? ''}|${JSON.stringify(spec)}|` +
                    `${position ?? ''}|${options?.duration ?? ''}|${options?.ease ?? ''}`;
                const cached = r.cache.get(cacheKey);
                if (cached) return cached;

                const stepStart = resolvePosition(position);
                const stepDuration = options?.duration ?? MotionTokens.duration.normal;
                const easing = resolveEase(options?.ease ?? 'enter');
                const frozen: TimelineStep = Object.freeze({
                    id: r.counter++,
                    label: options?.label,
                    from: Object.freeze({ ...spec }) as Readonly<TimelineFromSpec>,
                    easing,
                    window: Object.freeze([stepStart, stepStart + stepDuration] as [number, number]),
                });
                r.steps.push(frozen);
                r.cache.set(cacheKey, frozen);
                r.cursor = Math.max(r.cursor, stepStart + stepDuration);
                r.lastStart = stepStart;
                if (options?.label) registerLabel(options.label, stepStart);
                return frozen;
            },
            addLabel(label, position) {
                if (r.sealed) throw new Error(`useMasterTimeline: label "${label}" daftar setelah seal.`);
                registerLabel(label, resolvePosition(position)); // default: ujung cursor
            },
            play(onComplete) {
                const totalMs = total();
                if (totalMs <= 0) return;
                r.sealed = true;
                const remainingMs = totalMs * (1 - clamp01(progress.value));
                if (remainingMs <= 0) { setBusy(false); onComplete?.(true); return; }
                setBusy(true);
                progress.value = withTiming(
                    1,
                    { duration: remainingMs, easing: Ease.standard },
                    (finished) => {
                        setBusy(false);
                        if (onComplete) onComplete(finished);
                    },
                );
            },
            pause() {
                setBusy(false);
                cancelAnimation(progress);
            },
            reverse(onComplete) {
                const totalMs = total();
                r.sealed = true;
                const remainingMs = totalMs * clamp01(progress.value);
                if (remainingMs <= 0) { setBusy(false); onComplete?.(true); return; }
                setBusy(true);
                progress.value = withTiming(
                    0,
                    { duration: remainingMs, easing: Ease.standard },
                    (finished) => {
                        setBusy(false);
                        if (onComplete) onComplete(finished);
                    },
                );
            },
            seek(ms) {
                const totalMs = total();
                r.sealed = true;
                setBusy(false);
                cancelAnimation(progress);
                progress.value = totalMs > 0 ? clamp01(ms / totalMs) : 0;
            },
            restart(onComplete) {
                timeline.reset();
                timeline.play(onComplete);
            },
            kill() {
                setBusy(false);
                cancelAnimation(progress);
            },
            reset() {
                setBusy(false);
                cancelAnimation(progress);
                progress.value = 0;
            },
        };
        return timeline;
    }, [progress]);

    // Cleanup ala `ctx.revert()`/`useGSAP`: hentikan animasi saat unmount.
    // Deps hanya progress (stabil) agar cleanup TIDAK berjalan di setiap render.
    useEffect(() => () => { cancelAnimation(progress); }, [progress]);

    return api;
}

/**
 * Turunkan style animasi dari satu langkah timeline, padanan hasil `.from()`
 * di GSAP. Hanya menganimasikan transform/opacity (Lampiran B).
 * Pemakaian:
 *   const hero = tl.from({ y: 16, opacity: 0 }, 0, 'hero');
 *   const heroStyle = useTimelineTransform(tl, hero);
 *   <Animated.View style={heroStyle}>…</Animated.View>
 */
export function useTimelineTransform(tl: MasterTimeline, step: TimelineStep): ReturnType<typeof useAnimatedStyle> {
    // Tangkap nilai primitif + shared value SAJA di luar worklet: objek `tl`
    // punya getter (tidak serializable) dan tidak boleh masuk closure worklet.
    const progress = tl.progress;
    const total = tl.duration || MotionTokens.duration.normal;
    const { from: spec, easing } = step;
    const s01 = step.window[0] / total;
    const e01 = step.window[1] / total;
    const baseOpacity = spec.opacity ?? 1;

    const updater = () => {
        // Worklet: satu-satunya nilai dinamis adalah progress.
        // interpolate mock di jest mengembalikan nilai apa adanya — cukup.
        const local = interpolate(progress.value, [s01, e01], [0, 1], Extrapolation.CLAMP);
        const f = easing(local);
        const transform: Array<Record<string, number | string>> = [];
        if (spec.y !== undefined) transform.push({ translateY: spec.y * (1 - f) });
        if (spec.x !== undefined) transform.push({ translateX: spec.x * (1 - f) });
        if (spec.scale !== undefined) transform.push({ scale: spec.scale + (1 - spec.scale) * f });
        if (spec.rotate !== undefined) transform.push({ rotate: `${spec.rotate * (1 - f)}deg` });
        // Tipe transform RN adalah union literal yang sempit; cast wajar di sini:
        // semuanya transform/opacity yang sah (Lampiran B).
        return transform.length
            ? { opacity: baseOpacity + (1 - baseOpacity) * f, transform }
            : { opacity: baseOpacity + (1 - baseOpacity) * f };
    };
    return useAnimatedStyle(updater as unknown as Parameters<typeof useAnimatedStyle>[0]);
}

export default useMasterTimeline;
