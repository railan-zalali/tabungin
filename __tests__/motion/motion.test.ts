// Unit test untuk sistem motion (PRD §9 + T1).
//
// Cakupan:
//   - Token tersedia dan konsisten dengan `constants/theme.ts`
//   - `useReducedMotion` mengembalikan boolean
//   - `useCountUp` & `useShake` (API surface saja, integrasi penuh dites manual)
//   - `createTimeline` mensimulasikan posisi parameter GSAP (`<`, `+=`, `-=`)
import { renderHook } from '@testing-library/react-native';
import {
    motion,
    useReducedMotion,
    createTimeline,
    MotionTokens,
} from '../../src/motion';

describe('Motion module (PRD §9 / T1)', () => {
    it('mengekspor token yang konsisten dengan constants/theme.ts', () => {
        expect(MotionTokens.duration.fast).toBe(160);
        expect(MotionTokens.duration.normal).toBe(240);
        expect(MotionTokens.duration.slow).toBe(360);
        expect(MotionTokens.spring.snappy.damping).toBe(14);
        expect(MotionTokens.spring.lift.damping).toBe(16);
        expect(MotionTokens.stagger.sm).toBe(70);
    });

    it('useReducedMotion mengembalikan boolean', () => {
        const { result } = renderHook(() => useReducedMotion());
        expect(typeof result.current).toBe('boolean');
    });

    it('motion namespace menyediakan semua helper', () => {
        expect(typeof motion.useReducedMotion).toBe('function');
        expect(typeof motion.useShake).toBe('function');
        expect(typeof motion.useCountUp).toBe('function');
        expect(typeof motion.useFlipLayout).toBe('function');
        expect(typeof motion.usePressScale).toBe('function');
        expect(typeof motion.createTimeline).toBe('function');
        expect(motion.tokens).toBeDefined();
        expect(motion.ease.enter).toBeDefined();
        expect(motion.ease.exit).toBeDefined();
        expect(motion.ease.move).toBeDefined();
    });

    describe('createTimeline', () => {
        it('menghitung durasi total dari steps', () => {
            // Tidak memanggil play() — hanya menghitung durasi offline.
            const tl = createTimeline();
            const fakeTo = { value: 0 } as any;
            tl.add({ to: fakeTo, value: 1, duration: 100, ease: 'enter' }, 0);
            tl.add({ to: fakeTo, value: 1, duration: 200, ease: 'enter' }, 50);
            // Steps kedua mulai di 50, selesai di 250; cursor maksimum.
            expect(tl.duration).toBe(250);
        });

        it('mendukung posisi relatif GSAP (+=)', () => {
            const tl = createTimeline();
            const fakeTo = { value: 0 } as any;
            tl.add({ to: fakeTo, value: 1, duration: 100, ease: 'enter' }, 0);
            tl.add({ to: fakeTo, value: 1, duration: 50, ease: 'enter' }, '+=30');
            // Langkah 2 mulai di cursor 100 + 30 = 130, selesai 180.
            expect(tl.duration).toBe(180);
        });

        it('mendukung posisi relatif GSAP (-=)', () => {
            const tl = createTimeline();
            const fakeTo = { value: 0 } as any;
            tl.add({ to: fakeTo, value: 1, duration: 200, ease: 'enter' }, 0);
            tl.add({ to: fakeTo, value: 1, duration: 50, ease: 'enter' }, '-=30');
            // cursor 200, posisi '-=30' = 200 - 30 = 170, selesai 220.
            expect(tl.duration).toBe(220);
        });

        it('kill() dapat dipanggil tanpa crash walau belum play()', () => {
            const tl = createTimeline();
            expect(() => tl.kill()).not.toThrow();
        });
    });
});
