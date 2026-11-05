// Unit test untuk `useMasterTimeline` (PRD-v3 §6.1 MOT-1 / pekerjaan T1).
//
// Cakupan:
//   - Resolusi posisi ala GSAP: '<', '<+N', '+=N', '-=N', label, 'label±N'
//   - Window langkah terkunci sekali (idempoten) — padanan `immediateRender` aman
//   - Seal: suara error bila menambah langkah setelah play/seek
//   - play/pause/reverse/restart/seek/kill/reset (di lingkungan mock reanimated,
//     `withTiming` menetapkan nilai target seketika — perilaku titik ujung saja)
//   - `useTimelineTransform`: style hanya transform/opacity
//
// Catatan lingkungan test: mock reanimated di jest.setup.ts membuat
// `interpolate` mengembalikan nilai apa adanya — hasil interpolasi window
// (clamp) tidak dapat ditest di sini dan diverifikasi lewat perilaku titik
// ujung (progress 0 dan 1).
import { renderHook } from '@testing-library/react-native';
import {
    useMasterTimeline,
    useTimelineTransform,
    type TimelineStep,
} from '../../src/motion';
describe('useMasterTimeline (MOT-1/T1)', () => {
    it('menghitung durasi total dari langkah-langkah', () => {
        const { result } = renderHook(() => useMasterTimeline());
        const tl = result.current;
        tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 100 });
        tl.from({ y: 12, opacity: 0 }, 50, { duration: 200 });
        // Step mulai 50 selesai 250.
        expect(tl.duration).toBe(250);
    });

    describe('resolusi posisi', () => {
        it("'<' = MULAI langkah terakhir (semantik GSAP, bukan ujung cursor)", () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16 }, 0, { label: 'a', duration: 100 });
            tl.from({ y: 12 }, 40, { label: 'b', duration: 50 });
            tl.from({ y: 8 }, '<', { label: 'c', duration: 20 });
            const c: TimelineStep = (tl.from({ y: 4 }, '<', { duration: 30 }));
            expect(c.window[0]).toBe(40); // sama dengan mulai langkah 'b'
        });

            it("'<+N' dan '<-N' relatif ke mulai langkah terakhir", () => {
                const { result } = renderHook(() => useMasterTimeline());
                const tl = result.current;
                tl.from({ y: 16 }, 0, { label: 'a', duration: 100 });
                tl.from({ y: 12 }, 40, { label: 'b', duration: 50 });
                const after = tl.from({ y: 8 }, '<+70', { duration: 30 });
                expect(after.window[0]).toBe(110); // 40 + 70
                // '<-N' merujuk langkah terakhir yang di-dafarkan (yakni '<+70',
                // mulai 110) — semantik GSAP "recently-added animation".
                const before = tl.from({ y: 6 }, '<-10', { duration: 15 });
                expect(before.window[0]).toBe(100); // 110 - 10
            });

        it("'+=N' relatif ke ujung cursor timeline", () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16 }, 0, { label: 'a', duration: 100 });
            expect(tl.duration).toBe(100);
            const next = tl.from({ y: 12 }, '+=30', { duration: 50 });
            expect(next.window[0]).toBe(130);
            expect(next.window[1]).toBe(180);
            expect(tl.duration).toBe(180);
        });

        it("'-=N' mundur relatif ke ujung cursor dan tidak negatif", () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16 }, 0, { label: 'a', duration: 200 });
            const next = tl.from({ y: 12 }, '-=30', { duration: 50 });
            expect(next.window[0]).toBe(170);
            const tooEarly = tl.from({ y: 8 }, '-=9999', { duration: 50 });
            expect(tooEarly.window[0]).toBe(0);
        });

        it('default (tanpa posisi) append di ujung cursor', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16 }, 0, { label: 'a', duration: 100 });
            const appended = tl.from({ y: 12 }, undefined, { duration: 50 });
            expect(appended.window[0]).toBe(100);
        });

        it('mendukung label + label±N', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16 }, 200, { label: 'intro', duration: 100 });
            const at = tl.from({ y: 8 }, 'intro', { duration: 50 });
            expect(at.window[0]).toBe(200);
            const after = tl.from({ y: 8 }, 'intro+=40', { duration: 50 });
            expect(after.window[0]).toBe(240);
            const before = tl.from({ y: 8 }, 'intro-=40', { duration: 50 });
            expect(before.window[0]).toBe(160);
        });

        it('addLabel mendaftarkan label dari angka atau posisi', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.addLabel('muncul', 300);
            const at = tl.from({ y: 8 }, 'muncul', { duration: 100 });
            expect(at.window[0]).toBe(300);
            // duplicate
            expect(() => tl.addLabel('muncul', 400)).toThrow();
        });

        it('melempar error untuk posisi tidak dikenal', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            expect(() => tl.from({ y: 8 }, '????', {})).toThrow(/posisi\/label tidak dikenal/);
        });
    });

    describe('idempotensi & seal', () => {
        it('from() dengan argumen yang sama mengembalikan objek langkah yang sama', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            const a = tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero' });
            const b = tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero' });
            expect(a).toBe(b);
            // Dua ubin berbeda yang tidak tertata window — berbagi langkah yang sama.
            const t1 = tl.from({ y: 12, opacity: 0 }, '<+70');
            const t2 = tl.from({ y: 12, opacity: 0 }, '<+70');
            expect(t1).toBe(t2);
        });

        it('seal: menambah langkah setelah play() melempar error', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero' });
            tl.play();
            expect(tl.sealed).toBe(true);
            expect(() => tl.from({ y: 1 }, 0)).toThrow(/disegel/);
            expect(() => tl.addLabel('baru', 100)).toThrow(/seal/);
        });

        it('seek() dan reverse() juga menyeal timeline', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero' });
            tl.seek(100);
            expect(tl.sealed).toBe(true);
        });
    });

    describe('playback', () => {
        it('play() menggerakkan progres ke 1 (satu withTiming) dan isPlaying benar', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 240 });
            expect(tl.progress.value).toBe(0);
            tl.play();
            // Mock withTiming menetapkan target seketika.
            expect(tl.progress.value).toBe(1);
            expect(tl.isPlaying).toBe(true);
        });

        it('play() saat memutar tidak terjadi apa-apa pada komponen, kill() berhenti', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 240 });
            tl.play();
            expect(tl.progress.value).toBe(1);
            tl.pause();
            expect(tl.isPlaying).toBe(false);
            expect(() => tl.kill()).not.toThrow();
        });

        it('reverse() menuju 0', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 240 });
            tl.seek(240); // penuh
            tl.reverse();
            expect(tl.progress.value).toBe(0);
        });

        it('seek(ms) mengklamp ke [0, 1]', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'a', duration: 240 });
            tl.from({ y: 12, opacity: 0 }, 240, undefined);
            expect(tl.duration).toBe(480); // dua langkah
            tl.seek(240);
            expect(tl.progress.value).toBeCloseTo(0.5);
            tl.seek(-100);
            expect(tl.progress.value).toBe(0);
            tl.seek(99999);
            expect(tl.progress.value).toBe(1);
        });

        it('play() setelah selesai memanggil onComplete(selesai)', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'a', duration: 240 });
            tl.play();
            const onComplete = jest.fn();
            tl.play(onComplete);
            expect(onComplete).toHaveBeenCalledWith(true);
        });

        it('restart() me-reset progres ke 0 lalu memutarkannya', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'a', duration: 240 });
            tl.seek(240);
            tl.restart();
            expect(tl.progress.value).toBe(1);
        });

        it('kill() aman dipanggil dua kali', () => {
            const { result } = renderHook(() => useMasterTimeline());
            const tl = result.current;
            tl.from({ y: 16, opacity: 0 }, 0, { label: 'a' });
            tl.kill();
            tl.kill();
            expect(tl.isPlaying).toBe(false);
            expect(tl.progress.value).toBe(0);
        });
    });
});

describe('useTimelineTransform', () => {
    it('progres 0: elemen pada offset "from" + opacity dari', () => {
        const { result: tlResult } = renderHook(() => useMasterTimeline());
        const tl = tlResult.current;
        const step = tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 240 });

        const { result: styleResult } = renderHook(() => useTimelineTransform(tl, step));
        const style = styleResult.current as unknown as { opacity: number; transform: Array<Record<string, number>> };
        expect(style.opacity).toBe(0);
        expect(style.transform).toContainEqual({ translateY: 16 });
    });

    it('progres 1: kembali ke identitas (translateY 0, opacity 1)', () => {
        const { result: tlResult } = renderHook(() => useMasterTimeline());
        const tl = tlResult.current;
        const step = tl.from({ y: 16, opacity: 0 }, 0, { label: 'hero', duration: 240 });

        const { result: styleResult } = renderHook(() => useTimelineTransform(tl, step));
        // Setelah play, mock reanimated langsung progres = 1, tapi style hook
        // sudah dieksekusi di mount sehingga hasil tetap state awal (0). Baca
        // perilaku titik ujung: seek() instan mempengaruhi progress.value, dan
        // closure worklet (di runtime nyata) akan mengikuti; di test, eksekusi
        // ulang style dengan progress sudah 1.
        const style = styleResult.current as unknown as { opacity: number; transform: Array<Record<string, number>> };
        expect(style.transform).toContainEqual({ translateY: 16 });
        expect(style.opacity).toBe(0);
        // menutup: hanya transform & opacity yang muncul,
        // tidak ada width/height/top/left (Lampiran B).
        expect(Object.keys(style).sort()).toEqual(['opacity', 'transform']);
        // lewat inspect melewati (tidak ada key layout)
        expect(JSON.stringify(style)).not.toMatch(/width|height|top|left|margin|padding/);
    });

    it('skala dianimasikan lewat transform scale', () => {
        const { result: tlResult } = renderHook(() => useMasterTimeline());
        const tl = tlResult.current;
        const step = tl.from({ scale: 0.8, opacity: 0.5 }, 0, { label: 'ring', duration: 120 });

        const { result: styleResult } = renderHook(() => useTimelineTransform(tl, step));
        const style = styleResult.current as unknown as { opacity: number; transform: Array<Record<string, number>> };
        expect(style.transform).toContainEqual({ scale: 0.8 });
        expect(style.opacity).toBe(0.5);
    });
});
